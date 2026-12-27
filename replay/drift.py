"""Writes the replay of a lane that is blocked although the twin did not expect it: what yggdrasil-integration recorded in its gate E23.

    python -m replay.drift [REPORT]     # REPORT: reports/<run-id> of run-e23.sh; without it, the kept files are used

The store's controller is a stand-in. The twin, resequence-twin-lab, read it twice a second; what it expects is what it read
first. An answer is kept when it said something else than the one before. Nothing is compared here.
"""

import json
import sys
from pathlib import Path

from .build import OUT, ROOT
from .command import GATE, collect, event, millis, verified, write
from .store import TWIN

SOURCES = ROOT / "replay" / "sources-drift"
KEPT = ("difference.json", "store.jsonl")
FILE = "difference.json"


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    gate = verified(sources)["id"]
    told = json.loads((sources / FILE).read_text(encoding="utf-8"))
    name, begun = told["equipment"], millis(told["from"])
    expected = {"capacity": {name[lane]: n for lane, n in told["expected"]["lanes"].items()}, "blocked": [name[lane] for lane in told["expected"]["expectedBlocked"]]}
    events = [event(TWIN, "store.expected", "store", begun, FILE, 0, expected)]
    for n, c in enumerate(told["changes"], 1):
        events.append(event(GATE, "store.changed", name[c["lane"]], millis(c["at"]), FILE, n, {"name": c["name"], "value": c["value"]}))
    for n, a in enumerate(told["answers"], 1):
        findings = [{**{k: f[k] for k in ("equipment", "kind", "expected", "observed")}, "action": f["proposal"]["action"]} for f in a["findings"]]
        data = {"available": a["sourceAvailable"], "blocked": [name[lane] for lane in a["blocked"]], "findings": findings}
        events.append(event(TWIN, "store.compared", "store", millis(a["at"]), FILE, n, data) | {"id": f"{FILE}:{n}:answer"})
    # The last answer was the same as the one before, so the end is told on its own.
    events.append(event(GATE, "record.ended", "store", millis(told["to"]), FILE, 0, {}) | {"id": f"{FILE}:end"})
    return write(events, "drift", {"gate": gate}, ("resequence-twin-lab",), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        collect(Path(sys.argv[1]), SOURCES, "E23", KEPT)
    print(build()["events"])
