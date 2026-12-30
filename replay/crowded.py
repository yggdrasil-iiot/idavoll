"""Writes the replay of the crowded body store: what yggdrasil-integration recorded in its gate E35, in the run with two swapped skids.

    python -m replay.crowded [REPORT]     # REPORT: reports/<run-id> of run-e35.sh; without it, the kept files are used

resequence-twin-lab recorded the lanes and the lift, and how many places a lane has. Sindri recorded which body it knows on each skid,
every reading that said otherwise and the correction, and answered twice which paint two bodies have. The gate asked which bodies
were in a lane while water dripped on it. Nothing is judged here.
"""

import json
import sys
from pathlib import Path

from .build import OUT, ROOT
from .collect import lines
from .command import GATE, SINDRI, bodies, collect, event, millis, verified, write
from .store import TWIN, store

SOURCES = ROOT / "replay" / "sources-crowded"
KEPT = ("swapped-floor.json", "swapped-buffer.jsonl", "swapped-genealogy.jsonl", "corrected-genealogy.jsonl", "answers.json")
last = lambda urn: urn.rsplit(":", 1)[1]
unit = lambda n: f"UNIT{int(n):013d}"


def floor(sources: Path):
    told = json.loads((sources / "swapped-floor.json").read_text(encoding="utf-8"))
    begun = min(millis(e["data"]["eventTime"]) for e in lines(sources / "swapped-buffer.jsonl"))
    yield event(TWIN, "store.expected", "store", begun, "swapped-floor.json", 1, {"capacity": {x["equipment"]: x["capacity"] for x in told["lanes"]}, "blocked": []})


def skids(sources: Path):
    """The bodies that were read on a skid on which Sindri knew another, and the skids of them after the correction."""
    before = lines(sources / "swapped-genealogy.jsonl")
    after = lines(sources / "corrected-genealogy.jsonl")
    if after[:len(before)] != before:
        raise SystemExit("the corrected record does not begin with the record that was corrected")
    for n, e in enumerate(before, 1):
        if e["data"].get("disposition") == "mismatch_instance":
            v = e["data"]["sindri:identity"]
            yield event(SINDRI, "identity.read", last(v["unit"]), millis(e["time"]), "swapped-genealogy.jsonl", n, {"carrier": last(v["carrier"]), "recorded": last(v["recordedUnit"])}, millis(e["knownat"]))
    for n, e in enumerate(after[len(before):], len(before) + 1):
        v = e["data"]
        if v.get("bizStep") == "loading" and "errorDeclaration" not in v:
            yield event(SINDRI, "carrier.corrected", last(v["childEPCs"][0]), millis(e["knownat"]), "corrected-genealogy.jsonl", n, {"carrier": last(v["parentID"])})


def answers(sources: Path):
    said = json.loads((sources / "answers.json").read_text(encoding="utf-8"))
    lane = {x["id"]: x["equipment"] for x in json.loads((sources / "swapped-floor.json").read_text(encoding="utf-8"))["lanes"]}
    for asked in said["swapped"].values():
        at = millis(asked["askedAt"])
        for n, paint in asked["paint"].items():
            yield event(SINDRI, "origin.answered", unit(n), at, "answers.json", 1, paint) | {"id": f"answers.json:{n}:{at}"}
    wet = said["wet"]
    data = {"from": wet["from"], "units": [unit(n) for n in wet["cars"]]}
    yield event(GATE, "lane.asked", lane[wet["lane"]], millis(wet["to"]), "answers.json", 1, data) | {"id": "answers.json:wet"}


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    recording = verified(sources)
    events = [*floor(sources), *store(sources, "swapped-buffer.jsonl"), *bodies(sources, "swapped-genealogy.jsonl"), *skids(sources), *answers(sources)]
    return write(events, "crowded", {"gate": recording["id"]}, ("resequence-twin-lab", "sindri"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        collect(Path(sys.argv[1]), SOURCES, "E35", KEPT)
    print(build()["events"])
