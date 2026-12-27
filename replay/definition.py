"""Writes what changed between the two approved definitions behind the example 'revised'.

    python -m replay.definition

Both releases are in the signed test registry that the checker reads. The equipment that the change concerns is the one that
the checker's report names; what the change is comes from the definitions themselves.
"""

import json
from pathlib import Path

from .build import ROOT

REGISTRY = ROOT / "checker" / "tests" / "fixtures" / "definition-revision" / "revised" / "registry" / "mappings"
REPORT = ROOT / "public" / "examples" / "revised.json"
OUT = ROOT / "public" / "examples" / "revised-change.json"


def read(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def definition(release: dict, named: dict) -> dict:
    """The definition of that name and version, from the payload of a release."""
    for path in sorted((REGISTRY / "releases" / release["id"] / release["version"] / "payload" / "semantics").glob("*.json")):
        if (found := read(path))["id"] == named["id"] and found["version"] == named["version"]:
            return found
    raise SystemExit(f"{named['id']} {named['version']} is not in {release['id']} {release['version']}")


def differences(before: dict, after: dict) -> list[dict]:
    """Every field of a member that is not the same, as a path and two values."""
    def fields(value, path=()):
        if isinstance(value, dict):
            return {k: v for name, part in value.items() for k, v in fields(part, (*path, name)).items()}
        return {".".join(path): value}

    old, new = ({m["memberId"]: m for m in d["members"]} for d in (before, after))
    found = []
    for member in sorted(old.keys() | new.keys()):
        a, b = fields(old.get(member, {})), fields(new.get(member, {}))
        unit = new.get(member, old.get(member))["unit"].get("code")
        found += [{"member": member, "field": f, "before": a.get(f), "after": b.get(f), "unit": unit} for f in sorted(a.keys() | b.keys()) if a.get(f) != b.get(f)]
    return found


def build(out: Path = OUT) -> dict:
    report = read(REPORT)
    releases = [report["authoredAgainst"], report["current"]]
    changed = [e for e in report["equipment"] if e["status"] == "definition-changed"]
    told = []
    for e in changed:
        for a, b in zip(e["authoredDefinitions"], e["currentDefinitions"], strict=True):
            old, new = definition(releases[0], a), definition(releases[1], b)
            told.append({"equipment": e["equipmentInstanceId"], "definition": a["id"], "versions": [a["version"], b["version"]],
                         "ranges": {m["memberId"]: [next(o for o in old["members"] if o["memberId"] == m["memberId"])["range"], m["range"]] for m in new["members"] if m["range"]},
                         "changes": differences(old, new)})
    record = {"releases": [{**{k: r[k] for k in ("id", "version")}, "publishedAt": read(REGISTRY / "releases" / r["id"] / r["version"] / "release.json")["at"]} for r in releases],
              "sceneSha256": report["sceneSha256"], "changed": told}
    out.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8", newline="\n")
    return record


if __name__ == "__main__":
    print(json.dumps(build(), indent=1))
