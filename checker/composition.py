"""Judges whether what is drawn is still what the binding layers say (rule ``usd-composition``).

usd_binding judges one layer on its own. The picture comes from more: a composed USD stage, where a stronger layer may
move a machine or change its id, and a GLB made from that stage. This module compares

* the composed stage with every judged binding layer: the scene values, which prims carry an equipment id, their ids and
  where they stand, and that they are drawn at all;
* the GLB and its index with the composed stage: one node per bound prim, at the same place, with something to draw.

``judge`` returns the report; ``exitCode`` is 0 match, 1 refused, 2 not verifiable (takes precedence).

Not covered here: what a machine looks like, and whether the ids are the approved ones. The second is the binding
report's answer, so the caller passes one report per layer and a report that is not a match refuses the scene too.
"""
from __future__ import annotations

import hashlib
import json
import struct
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from pxr import Gf, Sdf, Tf, Usd, UsdGeom

from .check_binding import EQUIPMENT, SCENE_VALUES
from .usd_binding import MATCH, REFUSED, UNVERIFIABLE
from .usd_binding import REPORT_KIND as BINDING_REPORT

RULE_VERSION = "1.0.0"
REPORT_KIND = "usd-composition-report"
INDEX_FORMAT = 2
PLACE = 1e-9  # metres and matrix entries, between layers of one stage
DRAWN_PLACE = 1e-4  # between the stage and the GLB, which stores translation, rotation and scale


class Unreadable(Exception):
    """A file cannot be read as what it should be."""


@dataclass(frozen=True)
class Judged:
    """One binding layer, the scene it is, and the report usd_binding wrote about exactly these bytes."""

    scene_id: str
    layer: Path
    report: Path


@dataclass(frozen=True)
class Machine:
    equipment: str
    scene_id: str
    transform: np.ndarray


def _bytes(path: Path) -> bytes:
    try:
        return path.read_bytes()
    except OSError as e:
        raise Unreadable(f"{path.name}: {type(e).__name__}") from e


def _json(path: Path) -> dict:
    try:
        value = json.loads(_bytes(path))
    except ValueError as e:
        raise Unreadable(f"{path.name} is not JSON") from e
    if not isinstance(value, dict):
        raise Unreadable(f"{path.name} is not a JSON object")
    return value


def _open(path: Path) -> Usd.Stage:
    if not path.is_file():
        raise Unreadable(f"{path.name} does not exist")
    try:
        stage = Usd.Stage.Open(str(path))
    except Tf.ErrorException as e:
        raise Unreadable(f"{path.name} does not open as USD") from e
    if errors := stage.GetCompositionErrors():
        raise Unreadable(f"{path.name} does not compose: {str(errors[0]).splitlines()[0]}")
    return stage


def _uniform(prim: Usd.Prim, name: str) -> str | None:
    """The value, or None where the attribute is absent, of another type, or changes over time."""
    a = prim.GetAttribute(name)
    plain = a and a.GetTypeName() == Sdf.ValueTypeNames.String and a.GetVariability() == Sdf.VariabilityUniform
    return a.Get() if plain and not a.GetNumTimeSamples() else None


def _composed_elsewhere(prim: Usd.Prim) -> str | None:
    """Names the arc when something other than the scene's own layers has a say in a prim or in what holds it."""
    while prim and not prim.IsPseudoRoot():
        query = Usd.PrimCompositionQuery(prim)
        for arc in query.GetCompositionArcs():
            if arc.GetArcType().displayName != "root":
                return f"{prim.GetPath()} has a {arc.GetArcType().displayName}"
        if prim.HasVariantSets():
            return f"{prim.GetPath()} has a variant set"
        prim = prim.GetParent()
    return None


def _changes_over_time(prim: Usd.Prim) -> bool:
    """Whether place or visibility has a time sample. USD calls one with a single sample constant, but at any time code
    that sample wins over the default value compared here."""
    while prim and not prim.IsPseudoRoot():
        attributes = [op.GetAttr() for op in UsdGeom.Xformable(prim).GetOrderedXformOps()] if UsdGeom.Xformable(prim) else []
        if UsdGeom.Imageable(prim):
            attributes.append(UsdGeom.Imageable(prim).GetVisibilityAttr())
        if any(a.GetNumTimeSamples() for a in attributes):
            return True
        prim = prim.GetParent()
    return False


def _hidden(prim: Usd.Prim) -> str | None:
    if not prim.IsActive() or not prim.IsDefined() or prim.IsAbstract():
        return "is not active"
    image = UsdGeom.Imageable(prim)
    if image and image.ComputeVisibility() == UsdGeom.Tokens.invisible:
        return "is invisible"
    if image and image.ComputePurpose() not in (UsdGeom.Tokens.default_, UsdGeom.Tokens.render):
        return f"has the purpose {image.ComputePurpose()}"
    return None


def _bound(stage: Usd.Stage) -> list[Usd.Prim]:
    # An inactive prim that carries an id must not disappear from the check, nor one inside an instance.
    every = Usd.PrimRange.Stage(stage, Usd.TraverseInstanceProxies(Usd.PrimAllPrimsPredicate))
    return [p for p in every if p.HasAttribute(EQUIPMENT)]


def compare_layers(stage_file: Path, layers: list[tuple[str, Path]]) -> tuple[list[tuple[str, str | None, str]], dict[str, Machine]]:
    """Findings (code, prim path, detail), and the machines of the binding layers by prim path."""
    findings: list[tuple[str, str | None, str]] = []
    find = lambda code, path, detail: findings.append((code, path, detail))  # noqa: E731
    stage = _open(stage_file)
    used = {Path(layer.realPath).resolve() for layer in stage.GetLayerStack(False)}
    places = UsdGeom.XformCache()
    machines: dict[str, Machine] = {}
    owner: dict[str, str] = {}
    for scene_id, file in layers:
        layer = _open(file)
        if file.resolve() not in used:
            find("layer-not-used", None, f"{file.name} is not a layer of {stage_file.name}")
        if (UsdGeom.GetStageUpAxis(stage), UsdGeom.GetStageMetersPerUnit(stage)) != (UsdGeom.GetStageUpAxis(layer), UsdGeom.GetStageMetersPerUnit(layer)):
            find("units-differ", None, f"{stage_file.name} and {file.name} do not share up axis and unit")
        root = layer.GetDefaultPrim()
        if not root:
            raise Unreadable(f"{file.name} has no default prim")
        there = stage.GetPrimAtPath(root.GetPath())
        for name in SCENE_VALUES:
            if not there or _uniform(root, name) is None or _uniform(there, name) != _uniform(root, name):
                find("scene-value-changed", str(root.GetPath()), f"{name} is not what {file.name} says")
        own = UsdGeom.XformCache()
        for prim in _bound(layer):
            path, equipment = str(prim.GetPath()), _uniform(prim, EQUIPMENT)
            if equipment is None:
                raise Unreadable(f"{file.name}: the id of {path} is not a uniform string")
            if path in machines or equipment in owner:
                find("bound-twice", path, f"{equipment} or its prim is in two binding layers")
            owner[equipment] = path
            machines[path] = Machine(equipment, scene_id, np.array(own.GetLocalToWorldTransform(prim)))

    seen = {str(p.GetPath()): p for p in _bound(stage)}
    for path in sorted(seen.keys() - machines.keys()):
        find("id-added", path, "another layer gives this prim an equipment id")
    for path, machine in sorted(machines.items()):
        prim = seen.get(path)
        if prim is None:
            find("prim-lost", path, f"the prim of {machine.equipment} is not in the composed scene")
            continue
        if _uniform(prim, EQUIPMENT) != machine.equipment:
            find("id-changed", path, f"{machine.equipment} is another value, another type or time-sampled")
        if elsewhere := _composed_elsewhere(prim):
            find("composed-elsewhere", path, elsewhere)
        if hidden := _hidden(prim):
            find("not-drawn", path, f"{machine.equipment} {hidden}")
        elif _changes_over_time(prim):
            find("time-sampled", path, f"the place or visibility of {machine.equipment} changes over time")
        elif not Gf.IsClose(places.GetLocalToWorldTransform(prim), Gf.Matrix4d(machine.transform.tolist()), PLACE):
            find("moved", path, f"{machine.equipment} does not stand where its binding layer puts it")
    return findings, machines


def _document(raw: bytes) -> dict:
    """The JSON part of a GLB whose lengths hold."""
    try:
        magic, version, total = struct.unpack_from("<4sII", raw)
        length, kind = struct.unpack_from("<I4s", raw, 12)
        if (magic, version, total, kind) != (b"glTF", 2, len(raw), b"JSON"):
            raise Unreadable("the GLB header does not fit the file")
        return json.loads(raw[20:20 + length])
    except (struct.error, ValueError) as e:
        raise Unreadable("the GLB cannot be read") from e


def _matrix(node: dict) -> np.ndarray:
    """Row vectors, like USD: point * matrix."""
    if "matrix" in node:
        return np.array(node["matrix"], float).reshape(4, 4)
    x, y, z, w = node.get("rotation", (0, 0, 0, 1))
    turn = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
                     [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
                     [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]])
    out = np.eye(4)
    out[:3, :3] = np.diag(node.get("scale", (1, 1, 1))) @ turn
    out[3, :3] = node.get("translation", (0, 0, 0))
    return out


def _drawable(document: dict, node: dict) -> bool:
    """Whether the node, or one below it that is not another machine, has a mesh."""
    if "mesh" in node:
        counts = [document["accessors"][p["attributes"]["POSITION"]]["count"] for p in document["meshes"][node["mesh"]]["primitives"]]
        if any(n >= 3 for n in counts):
            return True
    below = [document["nodes"][c] for c in node.get("children", [])]
    return any(_drawable(document, n) for n in below if "primPath" not in (n.get("extras") or {}))


def compare_glb(raw: bytes, machines: dict[str, Machine]) -> list[tuple[str, str | None, str]]:
    findings: list[tuple[str, str | None, str]] = []
    document = _document(raw)
    try:
        nodes = document["nodes"]
        parents = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
        reached, todo = set(), list(document["scenes"][document.get("scene", 0)]["nodes"])
        while todo:
            reached.add(i := todo.pop())
            todo += nodes[i].get("children", [])
        carriers: dict[str, list[int]] = {}
        for i, node in enumerate(nodes):
            if "primPath" in (node.get("extras") or {}):
                carriers.setdefault(str(node["extras"]["primPath"]), []).append(i)
        for path in sorted(carriers.keys() - machines.keys()):
            findings.append(("glb-extra", path, "a node of the GLB claims a prim that no binding layer binds"))
        for path, machine in sorted(machines.items()):
            found = carriers.get(path, [])
            if len(found) != 1:
                findings.append(("glb-node-count", path, f"{len(found)} nodes of the GLB stand for {machine.equipment}"))
                continue
            i, matrix = found[0], np.eye(4)
            if i not in reached or not _drawable(document, nodes[i]):
                findings.append(("glb-empty", path, f"the GLB draws nothing for {machine.equipment}"))
            at: int | None = i
            while at is not None:
                matrix = matrix @ _matrix(nodes[at])
                at = parents.get(at)
            if not np.allclose(matrix, machine.transform, rtol=0, atol=DRAWN_PLACE):
                findings.append(("glb-moved", path, f"the GLB draws {machine.equipment} somewhere else"))
    except (KeyError, IndexError, TypeError, ValueError, AttributeError) as e:
        raise Unreadable(f"the GLB is malformed: {e!r}") from e
    return findings


def _compare_index(index: dict, judged: list[Judged], layer_sha: dict[str, str], glb_sha: str,
                   machines: dict[str, Machine]) -> list[tuple[str, str | None, str]]:
    findings: list[tuple[str, str | None, str]] = []
    if (index.get("kind"), index.get("formatVersion")) != ("idavoll-scene", INDEX_FORMAT):
        raise Unreadable(f"the index is not an idavoll-scene of format {INDEX_FORMAT}")
    if index.get("glbSha256") != glb_sha:
        findings.append(("index-stale", None, "the index names another GLB"))
    try:
        listed = {b["sceneId"]: b for b in index["bindings"]}
        if len(listed) != len(index["bindings"]) or listed.keys() != {j.scene_id for j in judged}:
            findings.append(("index-scenes", None, f"the index lists the scenes {sorted(listed)}"))
        for scene_id, entry in sorted(listed.items()):
            if scene_id not in layer_sha:
                continue
            if entry["layerSha256"] != layer_sha[scene_id]:
                findings.append(("index-stale", None, f"the index names another binding layer of {scene_id}"))
            rows = sorted((e["primPath"], e["equipmentInstanceId"]) for e in entry["equipment"])
            expected = sorted((p, m.equipment) for p, m in machines.items() if m.scene_id == scene_id)
            for path, equipment in sorted(set(expected).symmetric_difference(rows)):
                findings.append(("index-row", path, f"{equipment} is in the index of {scene_id} or in its layer, not in both"))
            if len(rows) != len(set(rows)):
                findings.append(("index-row", None, f"the index of {scene_id} repeats a row"))
    except (KeyError, TypeError, AttributeError) as e:
        raise Unreadable(f"the index is malformed: {e!r}") from e
    return findings


def _compare_report(one: Judged, report: dict, layer_sha: str) -> list[tuple[str, str | None, str]]:
    if report.get("kind") != BINDING_REPORT:
        raise Unreadable(f"{one.report.name} is not a {BINDING_REPORT}")
    if (report.get("sceneId"), report.get("sceneSha256")) != (one.scene_id, layer_sha):
        return [("report-stale", None, f"the binding report of {one.scene_id} is about another scene or other bytes")]
    if report.get("exitCode") != MATCH:
        return [("binding-not-matched", None, f"the binding layer of {one.scene_id} does not match what is approved")]
    return []


def judge(stage: Path, judged: list[Judged], index: Path, glb: Path) -> dict:
    sha = lambda raw: hashlib.sha256(raw).hexdigest()  # noqa: E731
    findings: list[tuple[str, str | None, str]] = []
    unreadable: list[str] = []
    layer_sha: dict[str, str] = {}
    machines: dict[str, Machine] = {}
    bindings, glb_sha = [], None

    def attempt(work):
        """Runs one comparison. One that cannot be made does not hide what the others find."""
        try:
            return work()
        except Unreadable as e:
            unreadable.append(str(e))
            return None

    for one in judged:
        raw, report = attempt(lambda one=one: _bytes(one.layer)), attempt(lambda one=one: _json(one.report))
        if raw is not None:
            layer_sha[one.scene_id] = sha(raw)
            if report is not None:
                findings += attempt(lambda one=one, report=report: _compare_report(one, report, layer_sha[one.scene_id])) or []
        bindings.append({"sceneId": one.scene_id, "layerSha256": layer_sha.get(one.scene_id),
                         "bindingReportSha256": sha(_bytes(one.report)) if report is not None else None})
    composed = attempt(lambda: compare_layers(stage, [(one.scene_id, one.layer) for one in judged]))
    raw = attempt(lambda: _bytes(glb))
    if composed:
        found, machines = composed
        findings += found
        if raw is not None:
            glb_sha = sha(raw)
            findings += attempt(lambda: compare_glb(raw, machines)) or []
            read = attempt(lambda: _json(index))
            if read is not None:
                findings += attempt(lambda: _compare_index(read, judged, layer_sha, glb_sha, machines)) or []
    if not judged or (composed and not machines):
        unreadable.append("no binding layer binds anything")
    return {
        "kind": REPORT_KIND, "ruleVersion": RULE_VERSION,
        "stageSha256": sha(stage.read_bytes()) if stage.is_file() else None,
        "glbSha256": glb_sha, "bindings": bindings,
        "exitCode": UNVERIFIABLE if unreadable else REFUSED if findings else MATCH,
        "findings": [{"code": f"{REPORT_KIND.removesuffix('-report')}.unreadable", "primPath": None, "detail": d} for d in unreadable]
        + [{"code": f"{REPORT_KIND.removesuffix('-report')}.{c}", "primPath": p, "detail": d} for c, p, d in findings],
        "equipment": [{"equipmentInstanceId": m.equipment, "sceneId": m.scene_id, "primPath": p} for p, m in sorted(machines.items())],
    }
