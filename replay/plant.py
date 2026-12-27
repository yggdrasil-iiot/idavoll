"""Writes the replay of eight cars from press to assembly: what yggdrasil-integration recorded in its gate E20.

    python -m replay.plant [REPORT]     # REPORT: reports/<run-id> of run-e20.sh; without it, the kept files are used

Sindri recorded the work in the press, the weld cell and the paint booth with its place and time, and who stood in the weld
cell and at the stations. resequence-twin-lab recorded the painted body store. The gate took from the robots' signals when
each of them reported that it was running. Between two recorded stays nothing is known, and nothing is added here.
"""

import sys
from pathlib import Path

from .build import OUT, ROOT, stamp
from .collect import lines
from .command import GATE, SINDRI, bodies, collect, event, millis, verified, visits, write
from .store import store

SOURCES = ROOT / "replay" / "sources-plant"
KEPT = ("buffer.jsonl", "genealogy.jsonl", "occupancy.jsonl", "running.jsonl")


def short(name: str) -> str:
    return name.rsplit(":", 1)[1]


def works(sources: Path):
    """Work with a place and a start: pressing, welding and every coat of paint. used and made name coils, panels, lots, bodies and batches."""
    for n, e in enumerate(lines(sources / "genealogy.jsonl"), 1):
        v = e["data"]
        if "sindri:startTime" not in v:
            continue
        if coat := v.get("sindri:paint"):
            subject, used, made = short(v["epcList"][0]), coat["batches"], v["epcList"]
        else:
            subject = v["eventID"]
            used, made = ([*v.get(f"{side}EPCList", []), *(q["epcClass"] for q in v.get(f"{side}QuantityList", []))] for side in ("input", "output"))
        data = {"station": v["readPoint"]["id"].removeprefix("urn:sindri:loc:"), "startedAt": stamp(millis(v["sindri:startTime"])),
                "used": [short(x) for x in used], "made": [short(x) for x in made], **({"colour": coat["colour"]} if coat else {})}
        # The same line also says what was built or painted, and an event has an id of its own.
        yield event(SINDRI, "work.recorded", subject, millis(e["time"]), "genealogy.jsonl", n, data, millis(e["knownat"])) | {"id": f"genealogy.jsonl:{n}:work"}


def robots(sources: Path):
    for n, r in enumerate(lines(sources / "running.jsonl"), 1):
        yield event(GATE, "robot.ran", r["device"], r["to"], "running.jsonl", n, {"startedAt": stamp(r["from"])})


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    recording = verified(sources)
    events = [*works(sources), *robots(sources), *store(sources), *bodies(sources), *visits(sources)]
    return write(events, "plant", {"gate": recording["id"], "release": recording["release"]}, ("forseti", "resequence-twin-lab", "sindri"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        collect(Path(sys.argv[1]), SOURCES, "E20", KEPT)
    print(build()["events"])
