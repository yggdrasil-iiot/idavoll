"""Writes the replay of one run of the line in which the readings of a tool are cut off, and later its reader is stopped: what
yggdrasil-integration recorded in its gate E26.

    python -m replay.outage [REPORT]     # REPORT: reports/<run-id> of run-e26.sh; without it, the kept files are used

The cars, the incidents and the verdicts are read as in replay.cell. New here are the readings: each with the time it is from and the
time it arrived, which differ by most of a minute for those that Muninn kept on disk. Nothing is judged. A number that is missing, and a
reader that is another than before, is what Muninn wrote on the messages. That the gate had cut the connection, or stopped the reader,
nobody on the line was told; the replay knows it from the end of the run on.
"""

import json
import sys
from pathlib import Path

from .build import OUT, ROOT, stamp
from .cell import AFFECTED, INCIDENTS, VISITS, incidents, judged, keep, load, must, verdicts, visits
from .collect import lines
from .command import GATE, verified, write

SOURCES = ROOT / "replay" / "sources-outage"
MUNINN = "https://github.com/yggdrasil-iiot/muninn"
TOOL = "synthetic-site:line2:station1:nutrunner1"
KEPT = (AFFECTED, VISITS, INCIDENTS, "capture/manifest.json", "judged/run.json", "lineage.jsonl", "steps.json")
#: What is taken of each message of the tool, one per line: where it is in the capture, and what the replay shows of it.
SIGNAL = "signal.jsonl"
#: How long before the first car the replay begins, in milliseconds.
BEFORE = 5000


def collect_signal(recording: Path, out: Path) -> str:
    rows = [{"file": p.relative_to(recording).as_posix(), "line": n, "arrived": m["timestamp"], "sampleStream": m["value"]["sampleStream"], "sampleSeq": m["value"]["sampleSeq"],
             "isHistorical": m["value"].get("isHistorical", False), "sourceTs": max(x["sourceTs"] for x in m["value"]["members"]),
             "Running": next(x["value"] for x in m["value"]["members"] if x["metric"] == "Running")}
            for p in sorted((recording / "capture/ot.messages").glob("*.jsonl")) for n, m in enumerate(lines(p), 1) if m["key"] == TOOL]
    (out / SIGNAL).write_text("".join(json.dumps(r, separators=(",", ":")) + "\n" for r in rows), encoding="utf-8", newline="\n")
    return SIGNAL


def signal(sources: Path):
    """Each reading once, when it first arrived: Muninn sends one again when nobody confirmed it. reader: the first or the second process that read the tool. last: the capture has none after it.
    The replay begins shortly before the first car, when the reader had caught up with what it read while it was still connecting."""
    begins = min(line["value"]["eventTime"] for line in lines(sources / VISITS)) - BEFORE
    readers, seen, messages = [], set(), lines(sources / SIGNAL)
    last = max(messages, key=lambda m: (m["sourceTs"], m["arrived"]))
    for m in messages:
        if m["sampleStream"] not in readers:
            readers.append(m["sampleStream"])
        reader, number = readers.index(m["sampleStream"]) + 1, m["sampleSeq"]
        if (reader, number) in seen or m["sourceTs"] < begins:
            continue
        seen.add((reader, number))
        yield {
            "specversion": "1.0", "id": f"{m['file']}:{m['line']}", "source": MUNINN, "type": "yggdrasil.muninn.signal.received.v1", "subject": TOOL,
            "time": stamp(m["sourceTs"]), "knownat": stamp(max(m["sourceTs"], m["arrived"])), "sourcefile": m["file"], "sourceline": m["line"], "datacontenttype": "application/json",
            "data": {"reader": reader, "number": number, "running": m["Running"], **({"late": True} if m["isHistorical"] else {}), **({"last": True} if m is last else {})},
        }


def changes(sources: Path, known: str):
    """What the gate did to the connection and to the reader."""
    for name, at in load(sources / "steps.json")["did"].items():
        must(name in ("cut", "restored", "killed", "startedAgain"), f"steps.json: {name} is not known here")
        yield {
            "specversion": "1.0", "id": f"steps.json:{name}", "source": GATE, "type": "yggdrasil.integration.reader.changed.v1", "subject": TOOL,
            "time": stamp(at), "knownat": known, "sourcefile": "steps.json", "sourceline": 1, "datacontenttype": "application/json", "data": {"what": name},
        }


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    recording, run = verified(sources), load(sources / "judged/run.json")
    told = [*visits(sources), *signal(sources), *incidents(sources), *verdicts(sources, run), *judged(sources, run)]
    events = [*told, *changes(sources, max(e["knownat"] for e in told))]
    return write(events, "outage", {"gate": recording["id"]}, ("bifrost", "forseti", "muninn"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        keep(Path(sys.argv[1]), SOURCES, KEPT, collect_signal, "summary.json", "versions.json")
    print(build()["events"])
