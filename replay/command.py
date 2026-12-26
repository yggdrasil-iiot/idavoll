"""Writes the replay of a refused and an applied command: what yggdrasil-integration recorded in its gate E15.

    python -m replay.command [REPORT]     # REPORT: reports/<run-id> of run-e15.sh; without it, the kept files are used

The record is Heimdall's ledger, Sindri's files, the two signed commands and one reading of the tool per second. Nothing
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
KEPT = ("plant.jsonl", "commands.jsonl", "occupancy.jsonl", "permits.jsonl", "blocked.json", "ordered.json", "steps.json")
ORDER = ("visit.departed", "visit.arrived", "permit.issued", "command.proposed", "command.recorded", "tool.read")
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


def commands(sources: Path):
    steps = json.loads((sources / "steps.json").read_text(encoding="utf-8"))
    for name in ("blocked", "ordered"):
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


def orders(sources: Path):
    for n, e in enumerate(lines(sources / "occupancy.jsonl"), 1):
        v = e["data"]
        kind = {"arriving": "visit.arrived", "departing": "visit.departed"}[v["bizStep"].rsplit(":", 1)[1]]
        data = {"station": v["readPoint"], "arrivalEventId": v.get("arrivalEventId", v["eventId"])}
        yield event(SINDRI, kind, v["unitId"], v["eventTime"], "occupancy.jsonl", n, data, v["recordTime"])
    for n, e in enumerate(lines(sources / "permits.jsonl"), 1):
        data = {k: e["data"][k] for k in ("orderId", "equipment", "joiningProcessId")}
        yield event(SINDRI, "permit.issued", e["data"]["unitId"], millis(e["time"]), "permits.jsonl", n, data, millis(e["knownat"]))


def readings(sources: Path):
    for n, line in enumerate(lines(sources / "plant.jsonl"), 1):
        data = {name: line["values"][node]["value"] for name, node in VALUES.items()}
        yield event(GATE, "tool.read", "synthetic-site:line2:station1:nutrunner1", millis(line["at"]), "plant.jsonl", n, data)


def collect(report: Path, out: Path = SOURCES) -> None:
    recording = report / "recording"
    if json.loads((report / "summary.json").read_text(encoding="utf-8"))["outcome"] != "PASS":
        raise SystemExit("E15 did not pass on this recording")
    out.mkdir(parents=True, exist_ok=True)
    recorded = json.loads((recording / "recording.json").read_text(encoding="utf-8"))["files"]
    for name in KEPT:
        if sha256((recording / name).read_bytes()).hexdigest() != recorded[name]:
            raise SystemExit(f"{name} is not the file that E15 recorded")
        shutil.copyfile(recording / name, out / name)
    text = json.dumps({"id": "E15", "files": {name: recorded[name] for name in KEPT}}, indent=2) + "\n"
    (out / "recording.json").write_text(text, encoding="utf-8", newline="\n")
    shutil.copyfile(report / "versions.json", out / "stack-lock.json")


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    for name, digest in json.loads((sources / "recording.json").read_text(encoding="utf-8"))["files"].items():
        if sha256((sources / name).read_bytes()).hexdigest() != digest:
            raise SystemExit(f"{name} is not the file that E15 recorded")
    begun = millis(json.loads((sources / "steps.json").read_text(encoding="utf-8"))["begun"])
    events = [e for e in (*commands(sources), *orders(sources), *readings(sources)) if millis(e["time"]) >= begun]
    events.sort(key=lambda e: (e["knownat"], ORDER.index(e["type"].split(".", 2)[2].removesuffix(".v1")), e["sourceline"]))
    text = "".join(json.dumps(e, separators=(",", ":")) + "\n" for e in events).encode()
    repos = json.loads((sources / "stack-lock.json").read_text(encoding="utf-8"))["repos"]
    manifest = {
        "replayVersion": 1,
        "events": {"file": "command.jsonl", "sha256": sha256(text).hexdigest(), "count": len(events)},
        "origin": {"repository": GATE, "gate": "E15", "commits": {n: repos[n]["commit"] for n in ("bifrost", "sindri")}, "synthetic": True},
        "sources": {p.name: sha256(p.read_bytes()).hexdigest() for p in sorted(sources.iterdir())},
    }
    out.mkdir(parents=True, exist_ok=True)
    (out / "command.jsonl").write_bytes(text)
    (out / "command.manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
    return manifest


if __name__ == "__main__":
    if len(sys.argv) > 1:
        collect(Path(sys.argv[1]))
    print(build()["events"])
