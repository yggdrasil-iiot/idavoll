"""What the replays share: the commands that Heimdall answered, what Sindri recorded, and how a replay is checked and written.

Nothing is judged here: a command is refused because Heimdall wrote that it refused it, and the reason is the one it wrote.
"""

import base64
import json
import re
import shutil
from datetime import datetime
from hashlib import sha256
from pathlib import Path

from .build import stamp
from .collect import lines

BIFROST, SINDRI, GATE = (f"https://github.com/yggdrasil-iiot/{n}" for n in ("bifrost", "sindri", "yggdrasil-integration"))
ORDER = ("store.expected", "work.recorded", "robot.ran", "body.built", "body.painted", "body.coated", "part.received", "part.removed", "part.installed", "unit.repaired", "unit.inspected", "visit.departed", "visit.arrived", "identity.read", "carrier.corrected", "lane.asked", "incident.revised", "unit.shipped", "release.answered", "paint.answered", "hold.answered", "batch.answered", "origin.answered", "went.answered", "verdict.recorded", "run.completed", "permit.issued", "weld.recorded", "robots.compared", "command.proposed", "command.recorded", "tag.defined", "tag.commanded", "tag.read", "tag.changed", "tag.judged", "tightening.recorded", "tightening.attributed", "signal.received", "reader.changed", "traffic.captured", "traffic.seen", "store.changed", "store.compared", "mixer.read", "gate.did", "attempt.sent", "setpoint.recorded", "attempt.closed", "attempt.late", "attempt.resolved", "setpoint.restored", "step.compensated", "saga.read", "record.ended")


def millis(text: str) -> int:
    """Heimdall writes nanoseconds; the replay keeps milliseconds."""
    whole = re.sub(r"(\.\d{1,3})\d*Z$", r"\1Z", text)
    return round(datetime.fromisoformat(whole.replace("Z", "+00:00")).timestamp() * 1000)


def event(product: str, kind: str, subject: str, time: int, file: str, line: int, data: dict, known: int | None = None) -> dict:
    return {
        "specversion": "1.0", "id": f"{file}:{line}", "source": product, "type": f"yggdrasil.{product.rsplit('/', 1)[1].removeprefix('yggdrasil-')}.{kind}.v1", "subject": subject,
        "time": stamp(time), "knownat": stamp(time if known is None else known), "sourcefile": file, "sourceline": line,
        "datacontenttype": "application/json", "data": data,
    }


def commands(sources: Path, names: tuple[str, ...], ledger: str | None):
    """The signed commands of the folder commands, and every line of the ledger. Before the first command there is no ledger."""
    steps = json.loads((sources / "steps.json").read_text(encoding="utf-8"))
    for name in names:
        envelope = json.loads((sources / f"commands/{name}.json").read_text(encoding="utf-8"))
        p = json.loads(base64.b64decode(envelope["payload"]))["predicate"]
        permit = p["evidence"] and json.loads(base64.b64decode(p["evidence"]["base64"]))["data"]
        data = {"device": p["target"]["device"], "value": p["method"]["joiningProcessId"], "signers": [s["keyid"] for s in envelope["signatures"]],
                "orderId": permit["orderId"] if permit else None}
        yield event(BIFROST, "command.proposed", p["cmdId"], millis(steps[f"{name}Sent"]), f"commands/{name}.json", 1, data)
    for n, line in enumerate(lines(sources / ledger) if ledger else [], 1):
        e = line["event"]
        data = {"phase": e["phase"], "outcome": e["outcome"], "reason": e.get("reason")}
        yield event(BIFROST, "command.recorded", e["cmdId"], millis(e["at"]), ledger, n, data)


def bodies(sources: Path, file: str = "genealogy.jsonl"):
    """What Sindri recorded about each body: the car model it was built as, and every coat of paint."""
    for n, e in enumerate(lines(sources / file), 1):
        v = e["data"]
        if "ilmd" in v:
            kind, units, data = "body.built", v["outputEPCList"], {"model": v["ilmd"]["sindri:model"]}
        elif "sindri:paint" in v:
            kind, units, data = "body.painted", v["epcList"], {"colour": v["sindri:paint"]["colour"]}
        else:
            continue
        for unit in units:
            yield event(SINDRI, kind, unit.rsplit(":", 1)[1], millis(e["time"]), file, n, data, millis(e["knownat"]))


def visits(sources: Path):
    for n, e in enumerate(lines(sources / "occupancy.jsonl"), 1):
        v = e["data"]
        kind = {"arriving": "visit.arrived", "departing": "visit.departed"}[v["bizStep"].rsplit(":", 1)[1]]
        data = {"station": v["readPoint"], "arrivalEventId": v.get("arrivalEventId", v["eventId"])}
        yield event(SINDRI, kind, v["unitId"], v["eventTime"], "occupancy.jsonl", n, data, v["recordTime"])


def permits(sources: Path, file: str):
    for n, e in enumerate(lines(sources / file), 1):
        data = {k: e["data"][k] for k in ("orderId", "equipment", "joiningProcessId")}
        yield event(SINDRI, "permit.issued", e["data"]["unitId"], millis(e["time"]), file, n, data, millis(e["knownat"]))


def collect(report: Path, out: Path, gate: str, kept: tuple[str, ...], folder: str = "recording") -> None:
    recording = report / folder
    if json.loads((report / "summary.json").read_text(encoding="utf-8"))["outcome"] != "PASS":
        raise SystemExit(f"{gate} did not pass on this recording")
    out.mkdir(parents=True, exist_ok=True)
    recorded = json.loads((recording / "recording.json").read_text(encoding="utf-8"))
    for name in kept:
        if sha256((recording / name).read_bytes()).hexdigest() != recorded["files"][name]:
            raise SystemExit(f"{name} is not the file that {gate} recorded")
        (out / name).parent.mkdir(parents=True, exist_ok=True)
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
