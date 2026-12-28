"""Writes the replay of two refused commands and an applied one: what yggdrasil-integration recorded in its gate E15.

    python -m replay.command [REPORT]     # REPORT: reports/<run-id> of run-e15.sh; without it, the kept files are used

The record is Heimdall's ledger, Sindri's files, the three signed commands and one reading of the tool per second. Nothing
is judged here: a command is refused because Heimdall wrote that it refused it, and the reason is the one it wrote.
"""

import base64
import json
import re
import shutil
import sys
from datetime import datetime
from hashlib import sha256
from pathlib import Path

from .build import OUT, ROOT, stamp
from .collect import lines

SOURCES = ROOT / "replay" / "sources-command"
BIFROST, SINDRI, GATE = (f"https://github.com/yggdrasil-iiot/{n}" for n in ("bifrost", "sindri", "yggdrasil-integration"))
KEPT = ("plant.jsonl", "commands.jsonl", "occupancy.jsonl", "permits.jsonl", "genealogy.jsonl", "blocked.json", "mismatched.json", "ordered.json",
        "steps.json")
ORDER = ("work.recorded", "robot.ran", "body.built", "body.painted", "visit.departed", "visit.arrived", "incident.revised", "verdict.recorded", "run.completed", "permit.issued", "command.proposed", "command.recorded", "tag.defined", "tag.commanded", "tag.read", "tag.changed", "tag.judged", "tool.read", "traffic.captured", "traffic.seen", "store.expected", "store.changed", "store.compared", "record.ended")
TOOL = "Line2/Station1/Nutrunner1"
VALUES = {
    "running": f"{TOOL}.Running", "torque": f"{TOOL}.Torque", "unitId": f"{TOOL}.UnitId",
    "selected": f"{TOOL}/JoiningProcessManagement.SelectedJoiningProcessId", "selections": f"{TOOL}/JoiningProcessManagement.SelectionCount",
}


def millis(text: str) -> int:
    """Heimdall and the readings carry nanoseconds; the replay keeps milliseconds."""
    whole = re.sub(r"(\.\d{1,3})\d*Z$", r"\1Z", text)
    return round(datetime.fromisoformat(whole.replace("Z", "+00:00")).timestamp() * 1000)


def event(product: str, kind: str, subject: str, time: int, file: str, line: int, data: dict, known: int | None = None) -> dict:
    return {
        "specversion": "1.0", "id": f"{file}:{line}", "source": product, "type": f"yggdrasil.{product.rsplit('/', 1)[1].removeprefix('yggdrasil-')}.{kind}.v1", "subject": subject,
        "time": stamp(time), "knownat": stamp(time if known is None else known), "sourcefile": file, "sourceline": line,
        "datacontenttype": "application/json", "data": data,
    }


def commands(sources: Path, names: tuple[str, ...] = ("blocked", "mismatched", "ordered")):
    steps = json.loads((sources / "steps.json").read_text(encoding="utf-8"))
    for name in names:
        envelope = json.loads((sources / f"{name}.json").read_text(encoding="utf-8"))
        p = json.loads(base64.b64decode(envelope["payload"]))["predicate"]
        permit = p["evidence"] and json.loads(base64.b64decode(p["evidence"]["base64"]))["data"]
        data = {"device": p["target"]["device"], "value": p["method"]["joiningProcessId"], "signers": [s["keyid"] for s in envelope["signatures"]],
                "orderId": permit["orderId"] if permit else None}
        yield event(BIFROST, "command.proposed", p["cmdId"], millis(steps[f"{name}Sent"]), f"{name}.json", 1, data)
    for n, line in enumerate(lines(sources / "commands.jsonl"), 1):
        e = line["event"]
        data = {"phase": e["phase"], "outcome": e["outcome"], "reason": e.get("reason")}
        yield event(BIFROST, "command.recorded", e["cmdId"], millis(e["at"]), "commands.jsonl", n, data)


def bodies(sources: Path):
    """What Sindri recorded about each body: the car model it was built as, and every coat of paint."""
    for n, e in enumerate(lines(sources / "genealogy.jsonl"), 1):
        v = e["data"]
        if "ilmd" in v:
            kind, units, data = "body.built", v["outputEPCList"], {"model": v["ilmd"]["sindri:model"]}
        elif "sindri:paint" in v:
            kind, units, data = "body.painted", v["epcList"], {"colour": v["sindri:paint"]["colour"]}
        else:
            continue
        for unit in units:
            yield event(SINDRI, kind, unit.rsplit(":", 1)[1], millis(e["time"]), "genealogy.jsonl", n, data, millis(e["knownat"]))


def visits(sources: Path):
    for n, e in enumerate(lines(sources / "occupancy.jsonl"), 1):
        v = e["data"]
        kind = {"arriving": "visit.arrived", "departing": "visit.departed"}[v["bizStep"].rsplit(":", 1)[1]]
        data = {"station": v["readPoint"], "arrivalEventId": v.get("arrivalEventId", v["eventId"])}
        yield event(SINDRI, kind, v["unitId"], v["eventTime"], "occupancy.jsonl", n, data, v["recordTime"])


def permits(sources: Path):
    for n, e in enumerate(lines(sources / "permits.jsonl"), 1):
        data = {k: e["data"][k] for k in ("orderId", "equipment", "joiningProcessId")}
        yield event(SINDRI, "permit.issued", e["data"]["unitId"], millis(e["time"]), "permits.jsonl", n, data, millis(e["knownat"]))


def readings(sources: Path):
    for n, line in enumerate(lines(sources / "plant.jsonl"), 1):
        data = {name: line["values"][node]["value"] for name, node in VALUES.items()}
        yield event(GATE, "tool.read", "synthetic-site:line2:station1:nutrunner1", millis(line["at"]), "plant.jsonl", n, data)


def collect(report: Path, out: Path = SOURCES, gate: str = "E15", kept: tuple[str, ...] = KEPT) -> None:
    recording = report / "recording"
    if json.loads((report / "summary.json").read_text(encoding="utf-8"))["outcome"] != "PASS":
        raise SystemExit(f"{gate} did not pass on this recording")
    out.mkdir(parents=True, exist_ok=True)
    recorded = json.loads((recording / "recording.json").read_text(encoding="utf-8"))
    for name in kept:
        if sha256((recording / name).read_bytes()).hexdigest() != recorded["files"][name]:
            raise SystemExit(f"{name} is not the file that {gate} recorded")
        shutil.copyfile(recording / name, out / name)
    text = json.dumps(recorded | {"files": {name: recorded["files"][name] for name in kept}}, indent=2) + "\n"
    (out / "recording.json").write_text(text, encoding="utf-8", newline="\n")
    shutil.copyfile(report / "versions.json", out / "stack-lock.json")


def verified(sources: Path) -> dict:
    """The recording's own list, once every kept file is the one it names."""
    recording = json.loads((sources / "recording.json").read_text(encoding="utf-8"))
    for name, digest in recording["files"].items():
        if sha256((sources / name).read_bytes()).hexdigest() != digest:
            raise SystemExit(f"{name} is not the file that {recording['id']} recorded")
    return recording


def write(events: list[dict], name: str, origin: dict, products: tuple[str, ...], sources: Path, out: Path) -> dict:
    events.sort(key=lambda e: (e["knownat"], e["time"], ORDER.index(e["type"].split(".", 2)[2].removesuffix(".v1")), e["sourceline"]))
    text = "".join(json.dumps(e, separators=(",", ":")) + "\n" for e in events).encode()
    repos = json.loads((sources / "stack-lock.json").read_text(encoding="utf-8"))["repos"]
    manifest = {
        "replayVersion": 1,
        "events": {"file": f"{name}.jsonl", "sha256": sha256(text).hexdigest(), "count": len(events)},
        "origin": {"repository": GATE, **origin, "commits": {n: repos[n]["commit"] for n in products}, "synthetic": True},
        "sources": {p.relative_to(sources).as_posix(): sha256(p.read_bytes()).hexdigest() for p in sorted(sources.rglob("*")) if p.is_file()},
    }
    out.mkdir(parents=True, exist_ok=True)
    (out / f"{name}.jsonl").write_bytes(text)
    (out / f"{name}.manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
    return manifest


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    gate = verified(sources)["id"]
    begun = millis(json.loads((sources / "steps.json").read_text(encoding="utf-8"))["begun"])
    events = [e for part in (commands, bodies, visits, permits, readings) for e in part(sources) if millis(e["time"]) >= begun]
    return write(events, "command", {"gate": gate}, ("bifrost", "sindri"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        collect(Path(sys.argv[1]))
    print(build()["events"])
