"""Writes the replay of the end of the line, where cars are inspected, put right and shipped: what yggdrasil-integration recorded in
its gate E30.

    python -m replay.end_of_line [REPORT]     # REPORT: reports/<run-id> of run-e30.sh; without it, the kept files are used

Sindri tells every result with its limits, what was repaired, and which cars left. The gate asked it three times whether each car may
leave, and kept its answers. Nothing is judged here: a car may not leave because Sindri refused it, and the reason is Sindri's.
"""

import json
import re
import sys
from pathlib import Path

from .assembly import KEPT, incidents, last, parts
from .build import OUT, ROOT
from .collect import lines
from .command import SINDRI, bodies, collect, event, millis, verified, visits, write

SOURCES = ROOT / "replay" / "sources-end-of-line"
LINE = "synthetic-site:eol-line:"
REASONS = ("not inspected after its repair", "not inspected after work on its parts", "failed and not repaired", "not inspected")


def quality(sources: Path):
    """Results, repairs, and the cars that left."""
    for n, e in enumerate(lines(sources / "genealogy.jsonl"), 1):
        v = e["data"]
        step = v.get("bizStep")
        if step not in ("inspecting", "repairing", "shipping"):
            continue
        data = {} if step == "shipping" else {"station": v["readPoint"]["id"].removeprefix("urn:sindri:loc:"), "startedAt": v["sindri:startTime"]}
        if step == "inspecting":
            data["results"] = [result(r) for element in v["sensorElementList"] for r in element["sensorReport"]]
        if step == "repairing":
            data["repaired"] = v["sindri:repaired"]
        yield event(SINDRI, {"inspecting": "unit.inspected", "repairing": "unit.repaired", "shipping": "unit.shipped"}[step], last(v["epcList"][0]), millis(e["time"]),
                    "genealogy.jsonl", n, data, millis(e["knownat"]))


def result(r: dict) -> dict:
    """A measured value with its limits, or only whether it was good."""
    limits = {k: v for k, v in r.get("sindri:limits", {}).items()}
    return {"of": last(r["type"]), "conforms": r["sindri:conforms"]} | ({"value": r["value"], "uom": r["uom"], **limits} if "value" in r else {})


def reason(text: str) -> dict:
    """Why Sindri let a car not leave, in the words that the gate kept."""
    if text == "has left":
        return {"why": "has left"}
    if text == "its order has not ended":
        return {"why": "order"}
    if held := re.fullmatch(r"held: (\S+)", text):
        return {"why": "held", "of": held[1]}
    of, _, why = text.partition(": ")
    if why not in REASONS:
        raise SystemExit(f"an answer that this replay does not know: {text}")
    return {"why": why, "of": of}


def answers(sources: Path):
    for asked in json.loads((sources / "answers.json").read_text(encoding="utf-8")).values():
        at = millis(asked["askedAt"])
        for car, text in asked["cars"].items():
            unit = f"UNIT{int(car):013}"
            yield event(SINDRI, "release.answered", unit, at, "answers.json", 1, reason(text)) | {"id": f"answers.json:{unit}:{at}"}
        for incident, found in asked["holds"].items():
            data = {{"units": "seen"}.get(k, k): [f"UNIT{n:013}" for n in cars] for k, cars in found.items()}
            yield event(SINDRI, "hold.answered", incident, at, "answers.json", 1, data) | {"id": f"answers.json:{incident}:{at}"}


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    gate = verified(sources)["id"]
    on_line = (e for e in visits(sources) if e["data"]["station"].startswith(LINE))  # the seats were fitted in another building
    events = [*bodies(sources), *parts(sources), *on_line, *quality(sources), *incidents(sources), *answers(sources)]
    return write(events, "end-of-line", {"gate": gate}, ("bifrost", "sindri"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        collect(Path(sys.argv[1]), SOURCES, "E30", KEPT)
    print(build()["events"])
