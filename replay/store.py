"""Writes the replay of the painted body store: what yggdrasil-integration recorded in its gate E18.

    python -m replay.store [REPORT]     # REPORT: reports/<run-id> of run-e18.sh; without it, the kept files are used

resequence-twin-lab recorded when each body stood in a lane and on the lift, and Sindri recorded the bodies and the stations
of the line. Where a body stood within its lane is not in the record; the viewer works that out from the order.
"""

import sys
from pathlib import Path

from .build import OUT, ROOT
from .collect import lines
from .command import bodies, collect, event, millis, verified, visits, write

SOURCES = ROOT / "replay" / "sources-store"
TWIN = "https://github.com/yggdrasil-iiot/resequence-twin-lab"
KEPT = ("floor.json", "buffer.jsonl", "genealogy.jsonl", "occupancy.jsonl")
STEPS = {"arriving": "visit.arrived", "departing": "visit.departed"}


def store(sources: Path, file: str = "buffer.jsonl"):
    arrived: dict[tuple[str, str], str] = {}  # the arrival that a departure ends, by unit and place
    for n, e in enumerate(lines(sources / file), 1):
        v = e["data"]
        unit, place = v["epcList"][1].rsplit(":", 1)[1], v["readPoint"]["id"]
        if v["bizStep"] == "arriving":
            arrival = arrived[unit, place] = v["eventID"]
        else:
            arrival = arrived.pop((unit, place))
        data = {"station": place, "arrivalEventId": arrival}
        yield event(TWIN, STEPS[v["bizStep"]], unit, millis(v["eventTime"]), file, n, data, millis(v["recordTime"]))


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    recording = verified(sources)
    events = [*store(sources), *bodies(sources), *visits(sources)]
    return write(events, "store", {"gate": recording["id"], "release": recording["release"]}, ("resequence-twin-lab", "sindri"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        collect(Path(sys.argv[1]), SOURCES, "E18", KEPT)
    print(build()["events"])
