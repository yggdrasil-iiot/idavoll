"""The history of a tag: what was read, what was commanded, and what changed, as Bifrost's `gates tag-history` wrote it.

Nothing is judged here: a change is explained by a command, or missing from the ledger, because the history says so. It was
written after the run, so what it says of a change is an event of its own, known from the end of the run and not before.
"""

import json
from hashlib import sha256
from pathlib import Path

from .collect import lines
from .command import BIFROST, event, millis

#: The histories a recording has: of the two tags that the Method changes, and of the torque, which changes by itself.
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
    """Every entry of the histories. A command counts from its answer on, a change from the reading that showed it, a verdict from the end.

    A run that goes on has no verdicts yet, and perhaps not every history."""
    for name in HISTORIES:
        if not (sources / f"{name}/history.jsonl").exists():
            continue
        for n, e in enumerate(lines(sources / f"{name}/history.jsonl"), 1):
            kind, kept = TOLD[e["type"].rsplit(".", 1)[1]]
            data = {k: e["data"][k] for k in kept if e["data"].get(k) is not None}
            if kind == "defined":
                data |= {"judged": bool(e["data"]["changedBy"]), "release": f"{data['release']['id']} {data['release']['version']}"}
            for side in ("before", "after"):
                if kind == "commanded" and side in data:
                    data[side] = data[side].get("value")
            yield event(BIFROST, f"tag.{kind}", e["subject"], millis(e["time"]), f"{name}/history.jsonl", n, data, millis(e["data"].get("doneAt", e["time"])))
            if kind == "changed" and "verdict" in e["data"]:
                verdict = {k: e["data"][k] for k in JUDGED if e["data"].get(k) is not None}
                ended = millis(json.loads((sources / "steps.json").read_text(encoding="utf-8"))["ended"])
                yield event(BIFROST, "tag.judged", e["subject"], millis(e["time"]), f"{name}/history.jsonl", n, verdict, ended) | {"id": f"{name}/history.jsonl:{n}:verdict"}


def check(sources: Path, ledger: str) -> None:
    """Stops when a history is not the one its manifest names, or was made from another ledger than the one that is kept here."""
    for name in HISTORIES:
        manifest = json.loads((sources / f"{name}/manifest.json").read_text(encoding="utf-8"))
        if digest(sources / f"{name}/history.jsonl") != manifest["historySha256"]:
            raise SystemExit(f"{name}/history.jsonl is not the history that its manifest names")
        if [x["sha256"] for x in manifest["ledger"]] != [digest(sources / ledger)]:
            raise SystemExit(f"{name}/history.jsonl was not made from the ledger that is kept here")
