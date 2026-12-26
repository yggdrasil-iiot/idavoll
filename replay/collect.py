"""Copies what the replay needs from a Forseti recording and a run on it into replay/sources.

    python -m replay.collect RECORDING RUN SCENARIO_LOCK

Raw messages are too large to keep, so cuts.json keeps the one message per cut that arrived last.
"""

import json
import shutil
import sys
from hashlib import sha256
from pathlib import Path

SOURCES = Path(__file__).parent / "sources"


def lines(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


def last_arrivals(recording: Path, manifest: dict) -> list[dict]:
    """For each cut, the raw message that arrived last among those the cut covers."""
    messages = {p.stem: lines(p) for p in sorted((recording / "ot.messages").glob("*.jsonl"))}
    cuts = []
    for batch in manifest["batches"]:
        through = batch["throughOffsets"]["ot.messages"]
        at, partition, offset = max((messages[p][o]["value"]["bridgeReceivedAt"], p, o) for p, o in through.items() if o >= 0)
        cuts.append({"cutId": batch["cutId"], "receivedAt": at, "file": f"ot.messages/{partition}.jsonl", "line": offset + 1})
    return cuts


def collect(recording: Path, run: Path, lock: Path, out: Path = SOURCES) -> None:
    pinned = json.loads(lock.read_text(encoding="utf-8"))["files"]
    for name, digest in pinned.items():
        if sha256((recording / name).read_bytes()).hexdigest() != digest:
            raise SystemExit(f"{name} is not the file that Forseti's scenario lock names")
    out.mkdir(parents=True, exist_ok=True)

    def keep(source: Path, name: str) -> None:
        (out / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, out / name)

    keep(lock, "scenario.lock.json")
    keep(lock.with_name("stage2.json"), "stage2.json")
    keep(recording / "manifest.json", "manifest.json")
    for topic in ("mfg.occupancy", "quality.incidents"):
        for file in sorted((recording / topic).glob("*.jsonl")):
            if lines(file):
                keep(file, f"{topic}/{file.name}")
    for file in sorted((run / "journals" / "forseti.affected").glob("*.jsonl")):
        if any(line["key"] for line in lines(file)):
            keep(file, f"forseti.affected/{file.name}")
    manifest = json.loads((recording / "manifest.json").read_text(encoding="utf-8"))
    text = json.dumps({"cuts": last_arrivals(recording, manifest)}, indent=1) + "\n"
    (out / "cuts.json").write_text(text, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    collect(*map(Path, sys.argv[1:4]))
