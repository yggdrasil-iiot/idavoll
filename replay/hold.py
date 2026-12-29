"""Writes the replay of one run of Hermod in which a command's answer does not come and in which values are put back later: what
yggdrasil-integration recorded in its gate E27.

    python -m replay.hold [REPORT]     # REPORT: reports/<run-id> of run-e27.sh; without it, the kept files are used

Each product tells its own part: Hermod what it asked for and how it went on, Heimdall's ledger what was applied, and the gate what it
read of the mixer. Nothing is judged and nothing is joined: Hermod names no command for a value that it put back, so neither does the
replay. The states of the steps have no times of their own. They stand at the time at which the gate first read them.
"""

import json
import sys
from pathlib import Path

from .build import OUT, ROOT
from .collect import lines
from .command import BIFROST, GATE, collect, event, millis, verified, write

HERMOD = "https://github.com/yggdrasil-iiot/hermod"
SOURCES = ROOT / "replay" / "sources-hold"
KEPT = ("device.jsonl", "hermod.json", "nodes.jsonl", "relay.log", "run.json", "steps.json", "workflow.json")
LEDGER = "ledger/commands/Bifrost-Line1/recipe-edge-cmd/*.jsonl"
MIXER = "Line1/Mixer1"
TARGETS = {"ns=2;s=Recipe/Rpm": "rpm", "ns=2;s=Recipe/Temp": "temp"}
#: What the gate did itself, from its own notes.
DID = ("asked", "workerStopped", "workerStarted", "answerReleased", "rejected")
#: How long before the request the replay begins, in milliseconds.
BEFORE = 3000


def readings(sources: Path, begins: int):
    """The first reading, and then each one that differs from the one before it."""
    told = None
    rows = [(n, millis(r["at"]), r["values"]) for n, r in enumerate(lines(sources / "device.jsonl"), 1)]
    first = max(n for n, at, _ in rows if at <= begins)
    for n, at, v in rows[first - 1:]:
        data = {"rpm": v[f"{MIXER}.Rpm"], "temp": v[f"{MIXER}.Temp"], "activation": v["Recipe/ApplyRecipe"] or v["Recipe/ApplyDone"]}
        if data != told or n == len(rows):
            yield event(GATE, "mixer.read", MIXER, max(at, begins), "device.jsonl", n, data)
        told = data


def steps(sources: Path, run: str):
    order = [s["id"] for s in json.loads((sources / "workflow.json").read_text(encoding="utf-8"))["steps"]]
    for n, r in enumerate(lines(sources / "nodes.jsonl"), 1):
        yield event(GATE, "saga.read", run, millis(r["at"]), "nodes.jsonl", n, {"steps": [{"id": s, "state": r["nodes"][s]} for s in order]})


def written(sources: Path, begins: int):
    """What Heimdall wrote that it applied."""
    for path in sorted(sources.glob(LEDGER)):
        for n, line in enumerate(lines(path), 1):
            e = line["event"]
            if e["phase"] == "outcome" and millis(e["at"]) >= begins:
                yield event(BIFROST, "setpoint.recorded", e["cmdId"], millis(e["at"]), path.relative_to(sources).as_posix(), n, {"target": TARGETS[e["command"]], "value": float(e["value"]), "outcome": e["outcome"]})


def kept_back(sources: Path):
    """The relay between Hermod and the broker kept one answer."""
    for n, line in enumerate((sources / "relay.log").read_text(encoding="utf-8").splitlines(), 1):
        at, what, *rest = line.split()
        if what == "HOLD":
            yield event(GATE, "gate.did", rest[0], int(at), "relay.log", n, {"what": "answerKept"})


def hermod(sources: Path):
    tables = json.loads((sources / "hermod.json").read_text(encoding="utf-8"))

    def told(table: str, kind: str, subject: str, at: int, n: int, data: dict) -> dict:
        return event(HERMOD, kind, subject, at, "hermod.json", n, data) | {"id": f"hermod.json:{table}:{n}:{kind}"}

    for n, a in enumerate(tables["command_attempt"], 1):
        data = {"target": TARGETS[a["target"]], "value": float(a["value"]), "prior": float(a["prior"]), "attempt": a["attempt_no"]}
        yield told("command_attempt", "attempt.sent", a["cmd_id"], a["created_at_ms"], n, data)
        yield told("command_attempt", "attempt.closed", a["cmd_id"], a["answered_at_ms"], n, {"state": a["state"], "detail": a["detail"]})
    for n, r in enumerate(tables["command_late_response"], 1):
        yield told("command_late_response", "attempt.late", r["cmd_id"], r["arrived_at_ms"], n, {"ok": r["ok"]})
    for n, r in enumerate(tables["command_resolution"], 1):
        yield told("command_resolution", "attempt.resolved", r["cmd_id"], r["resolved_at_ms"], n, {"outcome": r["outcome"], "evidence": r["evidence"]})
    for n, r in enumerate(tables["command_audit"], 1):
        if r["cmd_id"] is None:
            yield told("command_audit", "setpoint.restored", r["run_id"], r["at_millis"], n, {"target": TARGETS[r["opcua_node"]], "value": float(r["value"]), "outcome": r["outcome"]})
    for n, c in enumerate(json.loads((sources / "run.json").read_text(encoding="utf-8"))["compensation"], 1):
        yield event(HERMOD, "step.compensated", c["nodeId"], c["atMillis"], "run.json", n, {"outcome": c["outcome"]})


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    gate, notes = verified(sources)["id"], json.loads((sources / "steps.json").read_text(encoding="utf-8"))
    begins = millis(notes["at"]["asked"]) - BEFORE
    did = [event(GATE, "gate.did", notes["runId"], millis(notes["at"][w]), "steps.json", 1, {"what": w}) | {"id": f"steps.json:{w}"} for w in DID]
    events = [*readings(sources, begins), *steps(sources, notes["runId"]), *written(sources, begins), *kept_back(sources), *hermod(sources), *did]
    return write(events, "hold", {"gate": gate}, ("bifrost", "hermod"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        report = Path(sys.argv[1])
        collect(report, SOURCES, "E27", (*KEPT, *(p.relative_to(report / "recording").as_posix() for p in (report / "recording").glob(LEDGER))))
    print(build()["events"])
