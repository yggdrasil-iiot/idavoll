"""Writes the replay of a tag that a command changed and that something else changed after it: what yggdrasil-integration recorded in its gate E21.

    python -m replay.history [REPORT]     # REPORT: reports/<run-id> of run-e21.sh; without it, the kept files are used

The history of each tag is the one that Bifrost's `gates tag-history` wrote. Nothing is judged here: a change is explained
by a command, or missing from the ledger, because the history says so. It was written after the run, so what it says of a
change is an event of its own, known from the end of the run and not before. The rest is the same as in the replay of E15.
"""

import json
import shutil
import sys
from hashlib import sha256
from pathlib import Path

from .build import OUT, ROOT
from .collect import lines
from .command import BIFROST, bodies, collect, commands, event, millis, permits, readings, verified, visits, write

SOURCES = ROOT / "replay" / "sources-history"
KEPT = ("plant.jsonl", "occupancy.jsonl", "permits.jsonl", "genealogy.jsonl", "refused.json", "ordered.json", "steps.json")
#: The histories a report has: of the two tags that the Method changes, and of the torque, which changes by itself.
HISTORIES = ("history", "history-torque")
#: What the replay keeps of each entry.
TOLD = {
    "definition": ("defined", ("device", "metric", "valueType", "release")),
    "reading": ("read", ("value", "statusCode")),
    "command": ("commanded", ("cmdId", "requested", "outcome", "reason", "before", "after")),
    "change": ("changed", ("from", "to", "after", "observedGap")),
}
#: What the history says of a change to a tag that a command can change.
JUDGED = ("verdict", "cmdId", "reason")


def digest(path: Path) -> str:
    return sha256(path.read_bytes()).hexdigest()


def tags(sources: Path):
    """Every entry of the histories. A command counts from its answer on, a change from the reading that showed it, a verdict from the end."""
    ended = millis(json.loads((sources / "steps.json").read_text(encoding="utf-8"))["ended"])
    for name in HISTORIES:
        judged = {t["tag"] for t in json.loads((sources / f"{name}.manifest.json").read_text(encoding="utf-8"))["tags"] if "changes" in t}
        for n, e in enumerate(lines(sources / f"{name}.jsonl"), 1):
            kind, kept = TOLD[e["type"].rsplit(".", 1)[1]]
            data = {k: e["data"][k] for k in kept if e["data"].get(k) is not None}
            if kind == "defined":
                data |= {"judged": e["subject"] in judged, "release": f"{data['release']['id']} {data['release']['version']}"}
            for side in ("before", "after"):
                if kind == "commanded" and side in data:
                    data[side] = data[side].get("value")
            yield event(BIFROST, f"tag.{kind}", e["subject"], millis(e["time"]), f"{name}.jsonl", n, data, millis(e["data"].get("doneAt", e["time"])))
            if kind == "changed" and "verdict" in e["data"]:
                verdict = {k: e["data"][k] for k in JUDGED if e["data"].get(k) is not None}
                yield event(BIFROST, "tag.judged", e["subject"], millis(e["time"]), f"{name}.jsonl", n, verdict, ended) | {"id": f"{name}.jsonl:{n}:verdict"}


def checked(sources: Path) -> str:
    """The gate's id, once each history is the one its manifest names and was made from the ledger that is kept here."""
    gate = verified(sources)["id"]
    for name in HISTORIES:
        manifest = json.loads((sources / f"{name}.manifest.json").read_text(encoding="utf-8"))
        if digest(sources / f"{name}.jsonl") != manifest["historySha256"]:
            raise SystemExit(f"{name}.jsonl is not the history that its manifest names")
        if [x["sha256"] for x in manifest["ledger"]] != [digest(sources / "commands.jsonl")]:
            raise SystemExit(f"{name}.jsonl was not made from the ledger that is kept here")
    return gate


def gather(report: Path, out: Path = SOURCES) -> None:
    collect(report, out, "E21", KEPT)
    segment, = (report / "recording/ledger/commands").rglob("*.jsonl")
    shutil.copyfile(segment, out / "commands.jsonl")
    for name in HISTORIES:
        shutil.copyfile(report / name / "history.jsonl", out / f"{name}.jsonl")
        shutil.copyfile(report / name / "manifest.json", out / f"{name}.manifest.json")
    checked(out)


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    gate = checked(sources)
    begun = millis(json.loads((sources / "steps.json").read_text(encoding="utf-8"))["begun"])
    sent = commands(sources, ("refused", "ordered"))
    events = [e for part in (sent, bodies(sources), visits(sources), permits(sources), readings(sources)) for e in part if millis(e["time"]) >= begun]
    # A definition was approved and a value was first read before the car came. The replay needs both.
    return write(events + list(tags(sources)), "history", {"gate": gate}, ("bifrost", "forseti", "muninn", "sindri"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        gather(Path(sys.argv[1]))
    print(build()["events"])
