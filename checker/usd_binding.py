"""Judges whether a scene names the approved equipment and still matches the definitions it was authored against.

A scene names, per prim, one equipment (``yggdrasil:equipmentInstanceId``) and, once, the Bifrost
mapping release it was authored against. This module compares that release with the current head of
the registry: an equipment whose semantic definitions differ is reported, the others are not.

Which prim stands for which equipment is approved too: the current release carries one table per scene
(Bifrost document kind ``scene-binding``), and the scene must bind exactly those pairs. The caller, not
the scene, says which stream and scene are checked, so a scene cannot choose an easier table.

It reads published files only (head, release.json, payload), recomputes every SHA-256 on the way,
and uses no Bifrost code. It takes the scene's bindings as plain values and does not open USD.
Whether the head itself is trusted (signatures, version, expiry) is decided in bifrost_head.py; when
it is not, no equipment is judged.

Not covered here: what a prim looks like and where it stands. The table approves prim paths.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

from .bifrost_head import (HeadError, HeadTrust, RegistryError, ReleaseRef, TrustedHead, parse_object,
                           pinned, read_file, trusted_head)

RULE_VERSION = "2.1.0"
# Rules a scene may say it was written for. 2.1.0 reads the same scene values as 2.0.0; it also judges a scope whose
# equipment has no target instance, and refuses a table approved for less than the caller asks about.
SCENE_RULES = ("2.0.0", "2.1.0")
REPORT_KIND = "usd-binding-report"

MATCH, REFUSED, UNVERIFIABLE = 0, 1, 2


@dataclass(frozen=True)
class SceneBinding:
    """What a scene says about itself: scene-wide values, and (prim path, equipment id) pairs."""

    rule_version: str
    stream_id: str
    scene_id: str
    hierarchy_id: str
    authored_against: ReleaseRef
    prims: tuple[tuple[str, str], ...]
    scene_sha256: str


@dataclass(frozen=True)
class Expected:
    """What the caller asks to have checked. Every equipment under ``scope_root`` that has a target instance in the
    current release must be bound by exactly one prim, and so must every equipment the approved table lists."""

    stream_id: str
    scene_id: str
    scope_root: str


@dataclass(frozen=True)
class Table:
    """The approved prim of each equipment in one scene."""

    id: str
    version: str
    sha256: str
    scope_root: str
    prims: dict[str, str]


@dataclass(frozen=True)
class Release:
    ref: ReleaseRef
    tables: dict[str, Table]
    parents: dict[str, str | None]
    definitions: dict[str, frozenset[tuple[str, str, str]]]


def _documents(release: dict, files: dict[str, tuple[bytes, str]]) -> list[tuple[dict, str]]:
    """The documents the approved proposal lists. A release also carries evidence files, and one of
    those may be JSON that calls itself anything, so a file's own ``kind`` does not make it a document."""
    raw, sha = files["payload/proposal.json"]
    if sha != release["proposalSha256"]:
        raise RegistryError("proposal.json is not the approved proposal")
    documents = []
    for entry in parse_object(raw, "proposal.json")["files"]:
        raw, sha = files[f"payload/{entry['path']}"]
        document = parse_object(raw, entry["path"])
        if sha != entry["sha256"] or any(document[k] != entry[k] for k in ("kind", "id", "version")):
            raise RegistryError(f"{entry['path']} is not the document the proposal lists")
        documents.append((document, sha))
    return documents


def _table(document: dict, sha: str, hierarchy: dict) -> Table:
    """Bifrost refuses other tables before publishing; one that broke these rules could hide a swap."""
    rows = document["prims"]
    prims = {row["equipmentInstanceId"]: row["primPath"] for row in rows}
    named = document["equipmentRef"]["id"], document["equipmentRef"]["version"]
    if named != (hierarchy["id"], hierarchy["version"]) or not len(rows) == len(prims) == len(set(prims.values())):
        raise RegistryError(f"scene-binding {document['id']} is not a one-to-one table over the release's hierarchy")
    return Table(document["id"], document["version"], sha, document["scopeRoot"], prims)


def read_release(registry: Path, ref: ReleaseRef, stream_id: str, hierarchy_id: str) -> Release:
    """Reads one release through its hash chain: ref -> release.json -> every file it lists."""
    ref.validate()
    folder = f"mappings/{ref.folder}"
    release = parse_object(
        pinned(read_file(registry, f"{folder}/release.json"), ref.sha256, "release.json"), "release.json")
    try:
        if (release["id"], release["version"], release["streamId"]) != (ref.id, ref.version, stream_id):
            raise RegistryError("release.json names another release or stream")
        files = {}
        for entry in release["files"]:
            path = entry["path"]
            files[path] = pinned(read_file(registry, f"{folder}/{path}"), entry["sha256"], path), entry["sha256"]
        targets, semantics, hierarchies, scenes = [], {}, [], []
        for document, sha in _documents(release, files):
            kind = document["kind"]
            if kind == "target-instance":
                targets.append(document)
            elif kind == "semantic-definition":
                semantics[document["id"], document["version"]] = sha
            elif kind == "equipment-hierarchy" and document["id"] == hierarchy_id:
                hierarchies.append(document)
            elif kind == "scene-binding":
                scenes.append((document, sha))
        if len(hierarchies) != 1:
            raise RegistryError(f"release holds {len(hierarchies)} hierarchies named {hierarchy_id}")
        parents = {n["equipmentInstanceId"]: n["parentEquipmentInstanceId"] for n in hierarchies[0]["nodes"]}
        tables = {document["id"]: _table(document, sha, hierarchies[0]) for document, sha in scenes}
        if len(tables) != len(scenes):
            raise RegistryError("release holds two tables for one scene")
        definitions = defaultdict(set)
        for target in targets:
            pin = target["semanticDefinitionRef"]
            key = pin["id"], pin["version"]
            definitions[target["equipmentInstanceId"]].add((*key, semantics[key]))
    except (KeyError, TypeError, AttributeError, ValueError) as e:
        raise RegistryError(f"release {ref.id}@{ref.version} is malformed: {e!r}") from e
    return Release(ref, tables, parents, {k: frozenset(v) for k, v in definitions.items()})


def _under(parents: dict[str, str | None], equipment: str, root: str) -> bool:
    seen = set()
    current: str | None = equipment
    while current is not None and current not in seen:
        if current == root:
            return True
        seen.add(current)
        current = parents.get(current)
    return False


def _listed(definitions: frozenset[tuple[str, str, str]]) -> list[dict]:
    return [{"id": i, "version": v, "sha256": s} for i, v, s in sorted(definitions)]


def judge(scene: SceneBinding, registry: Path, expected: Expected, trust: HeadTrust) -> dict:
    """Returns the report. ``exitCode``: 0 match, 1 refused, 2 not verifiable (takes precedence)."""
    findings: list[dict] = []
    equipment: list[dict] = []
    unverifiable = False

    def find(code: str, detail: str, equipment_id: str | None = None, prims: list[str] | None = None) -> None:
        findings.append({"code": f"usd-binding.{code}", "equipmentInstanceId": equipment_id,
                         "primPaths": prims or [], "detail": detail})

    def report(head: TrustedHead | None, table: Table | None = None) -> dict:
        code = UNVERIFIABLE if unverifiable else REFUSED if findings else MATCH
        return {
            "kind": REPORT_KIND, "ruleVersion": RULE_VERSION, "sceneSha256": scene.scene_sha256,
            "streamId": expected.stream_id, "sceneId": expected.scene_id, "scopeRoot": expected.scope_root,
            "approvedTable": {"id": table.id, "version": table.version, "sha256": table.sha256} if table else None,
            "authoredAgainst": vars(scene.authored_against), "current": vars(head.release) if head else None,
            "head": head.report(trust.now) if head else None,
            "exitCode": code, "findings": findings, "equipment": equipment,
        }

    if scene.rule_version not in SCENE_RULES:
        unverifiable = True
        find("rule-version", f"scene uses rule {scene.rule_version}, this checker reads {' and '.join(SCENE_RULES)}")
        return report(None)
    if (scene.stream_id, scene.scene_id) != (expected.stream_id, expected.scene_id):
        find("scene-mismatch", f"the scene says it is {scene.stream_id}/{scene.scene_id}, "
                               f"not {expected.stream_id}/{expected.scene_id}")
        return report(None)
    try:
        head = trusted_head(registry, expected.stream_id, trust)
        current = read_release(registry, head.release, expected.stream_id, scene.hierarchy_id)
    except HeadError as e:
        unverifiable = True
        find(e.rule, str(e))
        return report(None)
    except RegistryError as e:
        unverifiable = True
        find("current-release-unreadable", str(e))
        return report(None)
    try:
        basis = read_release(registry, scene.authored_against, expected.stream_id, scene.hierarchy_id)
    except RegistryError as e:
        basis = None
        unverifiable = True
        find("authored-release-unreadable", str(e))

    table = current.tables.get(expected.scene_id)
    if table is None:
        unverifiable = True
        find("table-missing", f"the current release approves no prim table for scene {expected.scene_id}")
    approved = table.prims if table else {}
    approved_for = {prim: e for e, prim in approved.items()}

    bound: dict[str, list[str]] = defaultdict(list)
    for prim, equipment_id in scene.prims:
        bound[equipment_id].append(prim)
    required = {e for e in current.definitions if _under(current.parents, e, expected.scope_root)}
    if not required and not any(_under(current.parents, e, expected.scope_root) for e in approved):
        find("scope-empty", f"no approved equipment and none with a target instance under {expected.scope_root}")
    elif table and not _under(current.parents, expected.scope_root, table.scope_root):
        find("scope-mismatch", f"the table is approved for {table.scope_root}, which does not contain {expected.scope_root}")

    for equipment_id in sorted(required | bound.keys() | approved.keys()):
        prims = sorted(bound.get(equipment_id, []))
        before = basis.definitions.get(equipment_id, frozenset()) if basis else None
        now = current.definitions.get(equipment_id, frozenset())
        if equipment_id not in current.parents:
            status = "unresolved"
            find("equipment-unresolved", "not in the current equipment hierarchy", equipment_id, prims)
        elif not prims:
            status = "missing"
            find("equipment-missing", "no prim carries this id", equipment_id)
        elif before is None:
            status = "unverifiable"
        elif before != now:
            status = "definition-changed"
            find("definition-changed", "definitions differ from the authored release", equipment_id, prims)
        else:
            status = "match" if now else "no-definition"
        if len(prims) > 1:
            find("equipment-duplicate", f"{len(prims)} prims carry this id", equipment_id, prims)
        elsewhere = [p for p in prims if p != approved.get(equipment_id)]
        if table is None:
            place = "unverifiable"
        elif equipment_id not in approved:
            place = "not-approved"
            if equipment_id in current.parents:
                find("equipment-not-approved", "the approved table does not list this equipment", equipment_id, prims)
        elif elsewhere:
            place = "elsewhere"
            others = ", ".join(f"{p} is approved for {approved_for.get(p, 'nothing')}" for p in elsewhere)
            find("prim-mismatch", f"approved on {approved[equipment_id]}; {others}", equipment_id, elsewhere)
        else:
            place = "match" if prims else "missing"
        equipment.append({
            "equipmentInstanceId": equipment_id, "primPaths": prims, "status": status,
            "approvedPrimPath": approved.get(equipment_id), "primStatus": place,
            "authoredDefinitions": None if before is None else _listed(before), "currentDefinitions": _listed(now),
        })
    return report(head, table)
