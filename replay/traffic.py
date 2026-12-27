"""Writes the replay of the requests that reached a tool's controller: what yggdrasil-integration recorded in its gate E22.

    python -m replay.traffic [REPORT]     # REPORT: reports/<run-id> of run-e22.sh; without it, the kept files are used

The capture is synthetic, and so are its addresses. The policy is the one Bifrost wrote from the approved release, and Huginn
compared the capture with it. Its report has no times; the gate read those from the capture. Nothing is judged here.
"""

import json
import sys
from pathlib import Path

from .build import OUT, ROOT
from .command import GATE, collect, event, millis, verified, write

SOURCES = ROOT / "replay" / "sources-traffic"
KEPT = ("huginn-declared.txt", "policy-declared.yaml", "traffic.json")
FILE = "traffic.json"


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    gate = verified(sources)["id"]
    seen = json.loads((sources / FILE).read_text(encoding="utf-8"))
    equipment, release = seen["equipment"], seen["release"]
    captured = {"address": f"{equipment['address']}:{equipment['port']}", "release": f"{release['id']} {release['version']}", "captureSha256": seen["captureSha256"], **seen["seen"]}
    events = [event(GATE, "traffic.captured", equipment["ref"], millis(seen["from"]), FILE, 0, captured)]
    for n, r in enumerate(seen["requests"], 1):
        data = {"from": r["from"].rsplit(":", 1)[0], "declaredAs": r["declaredAs"], "access": r["access"], "object": r["object"], "declared": r["declared"], "severity": r.get("severity")}
        events.append(event(GATE, "traffic.seen", equipment["ref"], millis(r["at"]), FILE, n, data))
    return write(events, "traffic", {"gate": gate, "release": release}, ("bifrost", "huginn"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        collect(Path(sys.argv[1]), SOURCES, "E22", KEPT)
    print(build()["events"])
