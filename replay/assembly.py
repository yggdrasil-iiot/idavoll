"""Writes the replay of the assembly line on which the doors leave their car and come back to it: what yggdrasil-integration recorded in
its gate E28.

    python -m replay.assembly [REPORT]     # REPORT: reports/<run-id> of run-e28.sh; without it, the kept files are used

Sindri tells which part went into which car and where, and which cars a report concerns. The gate asked it twice: when the reports had
come in, and after the last car. Nothing is joined here. That a window lift is in a car follows from two records of Sindri, the lift into
the door and the door onto the car, and the viewer reads them one after the other.
"""

import json
import sys
from pathlib import Path

from .build import OUT, ROOT
from .collect import lines
from .command import SINDRI, bodies, collect, event, millis, verified, visits, write

SOURCES = ROOT / "replay" / "sources-assembly"
KEPT = ("answers.json", "genealogy.jsonl", "incidents.jsonl", "occupancy.jsonl")
LINE = "synthetic-site:line2:"
DONE = {"ADD": "part.installed", "DELETE": "part.removed"}
last = lambda urn: urn.rsplit(":", 1)[1]


def parts(sources: Path):
    """What came in, by part number, and every time that parts were put on or taken off. The doors are parents of parts of their own."""
    for n, e in enumerate(lines(sources / "genealogy.jsonl"), 1):
        v = e["data"]
        if "sindri:partNumber" in v:
            yield event(SINDRI, "part.received", v["sindri:partNumber"], millis(e["time"]), "genealogy.jsonl", n, {"parts": [last(p) for p in v["epcList"]]}, millis(e["knownat"]))
        elif v["type"] == "AssociationEvent":
            data = {"station": v["readPoint"]["id"].removeprefix("urn:sindri:loc:"), "startedAt": v["sindri:startTime"], "parts": [last(p) for p in v["childEPCs"]]}
            yield event(SINDRI, DONE[v["action"]], last(v["parentID"]), millis(e["time"]), "genealogy.jsonl", n, data, millis(e["knownat"]))


def incidents(sources: Path):
    for n, e in enumerate(lines(sources / "incidents.jsonl"), 1):
        v = e["data"]
        data = {k: v[k] for k in ("revision", "kind", "status", "stationRef", "equipmentRef", "detectedAt", "suspectFrom", "suspectTo")}
        yield event(SINDRI, "incident.revised", v["incidentId"], millis(e["time"]), "incidents.jsonl", n, data, millis(e["knownat"]))


def answers(sources: Path):
    """sure and maybe: the cars whose door was worked on. seen: the cars that stood at the station."""
    for asked in json.loads((sources / "answers.json").read_text(encoding="utf-8")).values():
        for incident, found in asked["holds"].items():
            at = millis(asked["askedAt"])
            data = {basis: [f"UNIT{n:013}" for n in cars] for basis, cars in found.items()}
            yield event(SINDRI, "hold.answered", incident, at, "answers.json", 1, data) | {"id": f"answers.json:{incident}:{at}"}


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    gate = verified(sources)["id"]
    on_line = (e for e in visits(sources) if e["data"]["station"].startswith(LINE))  # the cars were welded in another building
    events = [*bodies(sources), *parts(sources), *on_line, *incidents(sources), *answers(sources)]
    return write(events, "assembly", {"gate": gate}, ("bifrost", "sindri"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        collect(Path(sys.argv[1]), SOURCES, "E28", KEPT)
    print(build()["events"])
