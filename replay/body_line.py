"""Writes the replay of the press line and the body line, where a body comes from a floor, sides, a roof, doors and a hood: what
yggdrasil-integration recorded in its gate E32.

    python -m replay.body_line [REPORT]     # REPORT: reports/<run-id> of run-e32.sh; without it, the kept files are used

Sindri tells what every piece of work used and made: blanks from a coil, panels from a lot of blanks, parts from panels, a body from a
floor. The gate asked it three times what each body was made of, where some panels, lots and coils went, and which bodies a report
concerns, and kept its answers. Nothing is joined here: a lot does not tell which of its blanks became which panel, so Sindri answers
with bodies that are sure and bodies that are possible, and both are kept as it gave them.
"""

import json
import sys
from pathlib import Path

from .assembly import KEPT as SHARED
from .assembly import incidents, last, parts
from .build import OUT, ROOT
from .collect import lines
from .command import SINDRI, collect, event, millis, permits, verified, visits, write
from .end_of_line import quality

SOURCES = ROOT / "replay" / "sources-body-line"
KEPT = (*SHARED, "permits.jsonl")
unit = lambda n: f"UNIT{int(n):013}"


def works(sources: Path):
    """Every piece of work that turned something into something else, and what came out of it: a body with its model, or a numbered part."""
    for n, e in enumerate(lines(sources / "genealogy.jsonl"), 1):
        v = e["data"]
        if v["type"] != "TransformationEvent":
            continue
        used = [last(x) for x in v.get("inputEPCList", [])] + [last(q["epcClass"]) for q in v.get("inputQuantityList", [])]
        made = [last(x) for x in v.get("outputEPCList", [])]
        lots = [last(q["epcClass"]) for q in v.get("outputQuantityList", [])]
        station = v["readPoint"]["id"].removeprefix("urn:sindri:loc:")
        at, known = millis(e["time"]), millis(e["knownat"])
        yield event(SINDRI, "work.recorded", last(station), at, "genealogy.jsonl", n, {"station": station, "startedAt": v["sindri:startTime"], "used": used, "made": made + lots}, known)
        said = v.get("ilmd", {})
        if "sindri:model" in said:
            yield event(SINDRI, "body.built", made[0], at, "genealogy.jsonl", n, {"model": said["sindri:model"]}, known) | {"id": f"genealogy.jsonl:{n}:body"}
        if "sindri:partNumber" in said:
            yield event(SINDRI, "part.received", said["sindri:partNumber"], at, "genealogy.jsonl", n, {"parts": made}, known) | {"id": f"genealogy.jsonl:{n}:part"}


def answers(sources: Path):
    said = json.loads((sources / "answers.json").read_text(encoding="utf-8"))
    for name, asked in said.items():
        if name == "permits":
            continue
        at = millis(asked["askedAt"])
        told = lambda kind, subject, data: event(SINDRI, kind, subject, at, "answers.json", 1, data) | {"id": f"answers.json:{kind}:{subject}:{at}"}
        for car, found in asked["cars"].items():
            yield told("origin.answered", unit(car), found)
        for thing, found in asked["went"].items():
            yield told("went.answered", thing, {k: found[k] if k == "parts" else [unit(n) for n in found[k]] for k in ("parts", "sure", "maybe")})
        for incident, found in asked["holds"].items():
            yield told("hold.answered", incident, {basis: [unit(n) for n in cars] for basis, cars in found.items()})


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    gate = verified(sources)["id"]
    events = [*works(sources), *parts(sources), *visits(sources), *permits(sources, "permits.jsonl"), *quality(sources), *incidents(sources), *answers(sources)]
    return write(events, "body-line", {"gate": gate}, ("bifrost", "sindri"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        collect(Path(sys.argv[1]), SOURCES, "E32", KEPT)
    print(build()["events"])
