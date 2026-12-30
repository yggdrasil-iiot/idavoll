"""Writes the replay of twelve cars that go through the whole plant in one run: what yggdrasil-integration recorded in its gate E34.

    python -m replay.whole_plant [REPORT]     # REPORT: reports/<run-id> of run-e34.sh; without it, the kept files are used

Sindri tells the work, the parts, the coats, the results and where each car was; resequence-twin-lab tells the painted body store; the
welds are the ones that the robots reported, as Forseti gave them to the visits. The gate asked Sindri three times why each car may not
leave and which cars an incident concerns, and compared what each robot did with its permit. Nothing is judged or joined here.
"""

import json
import re
import sys
from pathlib import Path

from .assembly import incidents, parts
from .body_line import unit, works
from .build import OUT, ROOT
from .collect import lines
from .command import GATE, SINDRI, collect, event, millis, permits, verified, visits, write
from .end_of_line import quality
from .paint_line import coats
from .plant import FORSETI
from .store import store

SOURCES = ROOT / "replay" / "sources-whole-plant"
KEPT = ("answers.json", "buffer.jsonl", "genealogy.jsonl", "incidents.jsonl", "occupancy.jsonl", "permits.jsonl", "welds.jsonl")
MOMENTS = ("paint", "line", "end")
REASONS = ("not applied", "not baked long enough", "failed and not repaired", "not inspected after its repair", "not inspected after work on its parts",
           "not inspected after the last coat", "not inspected")
UNWORKED = "not-affected-within-scope"


def colours(sources: Path):
    """The colour of a car is that of its base coat. The other layers have colours of their own."""
    for e in coats(sources):
        if e["data"]["layer"] == "base":
            yield e | {"id": f"{e['id']}:colour", "type": "yggdrasil.sindri.body.painted.v1", "data": {"colour": e["data"]["colour"]}}


def welds(sources: Path):
    """Every weld that a robot reported, and for every visit whether each robot ran the program of its permit."""
    said = json.loads((sources / "answers.json").read_text(encoding="utf-8"))["robots"]
    arrived = sorted((e for e in visits(sources) if e["type"].endswith(".visit.arrived.v1") and e["data"]["station"].endswith(":weld-cell")), key=lambda e: e["time"])
    if len(arrived) != len(said):
        raise SystemExit("the visits to the framing cell are not the ones that the gate compared")
    visit = {f"V{n}": e for n, e in enumerate(arrived, 1)}
    last = {}
    for n, w in enumerate(lines(sources / "welds.jsonl"), 1):
        if visit[w["visit"]]["subject"] != w["unitId"]:
            raise SystemExit(f"{w['visit']} is not a visit of {w['unitId']}")
        last[w["visit"]] = max(w["at"], last.get(w["visit"], 0))
        yield event(FORSETI, "weld.recorded", w["unitId"], w["at"], "welds.jsonl", n, {k: w[k] for k in ("robot", "program", "ok")} | {"arrivalEventId": visit[w["visit"]]["data"]["arrivalEventId"]})
    for name, robots in said.items():
        yield event(GATE, "robots.compared", visit[name]["subject"], last[name], "answers.json", 1, {"arrivalEventId": visit[name]["data"]["arrivalEventId"], "robots": robots}) | {"id": f"answers.json:{name}"}


def reason(text: str) -> dict:
    """Why Sindri let a car not leave, in the words that the gate kept: of its paint, its work, its results or an incident."""
    if text == "has left":
        return {"why": "has left"}
    if text == "its order has not ended":
        return {"why": "order"}
    if held := re.fullmatch(r"held: (\S+)", text):
        return {"why": "held", "of": held[1]}
    of, _, why = text.partition(": ")
    if under := re.fullmatch(r"not applied after (\S+)", why):
        return {"why": "not applied after", "of": of, "under": under[1]}
    if why not in REASONS:
        raise SystemExit(f"an answer that this replay does not know: {text}")
    return {"why": why, "of": of}


def answers(sources: Path):
    said = json.loads((sources / "answers.json").read_text(encoding="utf-8"))
    told = lambda kind, subject, at, data: event(SINDRI, kind, subject, at, "answers.json", 1, data) | {"id": f"answers.json:{kind}:{subject}:{at}"}
    spared = [unit(n) for n, status in said["affected"].items() if status == UNWORKED]
    for asked in (said[m] for m in MOMENTS):
        at = millis(asked["askedAt"])
        for car, text in asked["cars"].items():
            yield told("release.answered", unit(car), at, reason(text))
        for incident, found in asked["holds"].items():
            data = {basis: [unit(n) for n in cars] for basis, cars in found.items()}
            # Forseti spoke of the one incident with a robot. The cars that it named are cleared by then.
            if set(spared) & set(data.get("cleared", [])):
                data["spared"] = spared
            yield told("hold.answered", incident, at, data)
    for thing, found in said["went"].items():
        yield told("batch.answered", thing, millis(said["end"]["askedAt"]), {basis: [unit(n) for n in cars] for basis, cars in found.items()})


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    recording = verified(sources)
    events = [*works(sources), *parts(sources), *visits(sources), *store(sources), *permits(sources, "permits.jsonl"), *welds(sources), *coats(sources), *colours(sources),
              *quality(sources), *incidents(sources), *answers(sources)]
    return write(events, "whole-plant", {"gate": recording["id"], "release": recording["release"]}, ("bifrost", "forseti", "muninn", "resequence-twin-lab", "sindri", "tyr"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        # E34 keeps what the scene needs in a folder of its own, beside the recording of the live cell.
        collect(Path(sys.argv[1]), SOURCES, "E34", KEPT, "scene")
    print(build()["events"])
