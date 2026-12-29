"""Writes the replay of the whole paint line, where bodies get their layers, are baked and checked: what yggdrasil-integration recorded
in its gate E31.

    python -m replay.paint_line [REPORT]     # REPORT: reports/<run-id> of run-e31.sh; without it, the kept files are used

Sindri tells every coat with its layer, its batches and its station, and when a body came into an oven and left it. The gate asked it
three times what the paint of each body lacks, and which bodies got a batch, and kept its answers. Nothing is judged here.
"""

import json
import re
import sys
from pathlib import Path

from .assembly import KEPT, incidents, last
from .build import OUT, ROOT
from .collect import lines
from .command import SINDRI, bodies, collect, event, millis, verified, visits, write
from .end_of_line import quality

SOURCES = ROOT / "replay" / "sources-paint-line"
REASONS = ("not applied", "not baked long enough", "failed and not repaired", "not inspected after its repair", "not inspected after the last coat", "not inspected")


def coats(sources: Path):
    """Every coat, with the work that made it. command.bodies() tells only its colour."""
    for n, e in enumerate(lines(sources / "genealogy.jsonl"), 1):
        v = e["data"]
        if "sindri:paint" not in v:
            continue
        paint = v["sindri:paint"]
        data = {"station": v["readPoint"]["id"].removeprefix("urn:sindri:loc:"), "startedAt": v["sindri:startTime"], "layer": paint["layer"], "colour": paint["colour"],
                "batches": [last(b) for b in paint["batches"]]} | ({"reason": paint["repaintReason"]} if "repaintReason" in paint else {})
        yield event(SINDRI, "body.coated", last(v["epcList"][0]), millis(e["time"]), "genealogy.jsonl", n, data, millis(e["knownat"]))


def reason(text: str) -> dict:
    """What the paint of a body lacks, in the words that the gate kept."""
    if text == "its paint is finished":
        return {"why": "finished"}
    of, _, why = text.partition(": ")
    if under := re.fullmatch(r"not applied after (\S+)", why):
        return {"why": "not applied after", "of": of, "under": under[1]}
    if why not in REASONS:
        raise SystemExit(f"an answer that this replay does not know: {text}")
    return {"why": why, "of": of}


def answers(sources: Path):
    said = json.loads((sources / "answers.json").read_text(encoding="utf-8"))
    asked = [a for name, a in said.items() if name != "batches"]
    units = lambda found: {basis: [f"UNIT{n:013}" for n in cars] for basis, cars in found.items()}
    for a in asked:
        at = millis(a["askedAt"])
        for car, text in a["cars"].items():
            unit = f"UNIT{int(car):013}"
            yield event(SINDRI, "paint.answered", unit, at, "answers.json", 1, reason(text)) | {"id": f"answers.json:{unit}:{at}"}
        for incident, found in a["holds"].items():
            yield event(SINDRI, "hold.answered", incident, at, "answers.json", 1, units(found)) | {"id": f"answers.json:{incident}:{at}"}
    at = millis(asked[-1]["askedAt"])
    for batch, found in said["batches"].items():
        yield event(SINDRI, "batch.answered", batch, at, "answers.json", 1, units(found)) | {"id": f"answers.json:{batch}:{at}"}


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    gate = verified(sources)["id"]
    built = (e for e in bodies(sources) if ".body.built." in e["type"])
    events = [*built, *coats(sources), *visits(sources), *quality(sources), *incidents(sources), *answers(sources)]
    return write(events, "paint-line", {"gate": gate}, ("bifrost", "sindri"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        collect(Path(sys.argv[1]), SOURCES, "E31", KEPT)
    print(build()["events"])
