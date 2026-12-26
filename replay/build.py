"""Writes the replay the viewer plays: CloudEvents 1.0, one per line, and a manifest.

    python -m replay.build

Every event names the file and line of the Forseti record it was made from. Nothing is judged here: the state of a car
is the one Forseti wrote. An event has two times:

- time     when it happened, or the event time a verdict speaks for
- knownat  when it had arrived; a verdict is known once every input of its cut had arrived
"""

import json
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path

from .collect import SOURCES, lines

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "replay"
SCENARIO = ROOT / "public" / "examples" / "line2-visits.json"
FORSETI = "https://github.com/yggdrasil-iiot/forseti"
COMMIT = "1e398a2"
ACTIONS = {"arriving": "arrived", "departing": "departed"}


def stamp(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def event(kind: str, subject: str, time: int, known: int, file: str, line: int, data: dict) -> dict:
    return {
        "specversion": "1.0",
        "id": f"{file}:{line}",
        "source": f"{FORSETI}/scenarios/stage2",
        "type": f"yggdrasil.forseti.{kind}.v1",
        "subject": subject,
        "time": stamp(time),
        "knownat": stamp(known),
        "sourcefile": file,
        "sourceline": line,
        "datacontenttype": "application/json",
        "data": data,
    }


def visits(sources: Path):
    for path in sorted((sources / "mfg.occupancy").glob("*.jsonl")):
        for n, line in enumerate(lines(path), 1):
            v = line["value"]
            kind = "visit." + ACTIONS[v["bizStep"].rsplit(":", 1)[1]]
            data = {"station": v["readPoint"], "arrivalEventId": v.get("arrivalEventId", v["eventId"])}
            yield event(kind, v["unitId"], v["eventTime"], v["recordTime"], f"mfg.occupancy/{path.name}", n, data)


def incidents(sources: Path, scenario: dict):
    delivered = {(i["incidentId"], r["revision"]): scenario["T0"] + r["deliverAt"] for i in scenario["incidents"] for r in i["revisions"]}
    for path in sorted((sources / "quality.incidents").glob("*.jsonl")):
        for n, line in enumerate(lines(path), 1):
            v = line["value"]
            data = {k: v[k] for k in ("revision", "kind", "status", "stationRef", "equipmentRef", "detectedAt", "suspectFrom", "suspectTo")}
            known = delivered[v["incidentId"], v["revision"]]
            yield event("incident.revised", v["incidentId"], v["revisionEventTime"], known, f"quality.incidents/{path.name}", n, data)


def verdicts(sources: Path):
    received = {c["cutId"]: c["receivedAt"] for c in json.loads((sources / "cuts.json").read_text(encoding="utf-8"))["cuts"]}
    for path in sorted((sources / "forseti.affected").glob("*.jsonl")):
        waiting = []  # a cut's rows come before the progress record that names the cut
        for n, line in enumerate(lines(path), 1):
            value = line["value"]
            if value.get("type") == "progress":
                for number, key, v in waiting:
                    body = v["body"]
                    data = {
                        "incidentId": key["incidentId"], "revision": body["incident"]["revision"], "status": body["status"], "reason": body["reason"],
                        "basis": [b["visitRef"]["arrivalEventId"] for b in body["basis"]], "bodyDigest": v["bodyDigest"], "cutId": value["cutId"],
                    }
                    yield event("verdict.recorded", key["unitId"], v["envelope"]["eventTimeAt"], received[value["cutId"]],
                                f"forseti.affected/{path.name}", number, data)
                waiting = []
            elif "body" in value:
                waiting.append((n, line["key"], value))
            else:
                raise SystemExit(f"{path.name}:{n}: this kind of record is not supported")
        if waiting:
            raise SystemExit(f"{path.name}: records after the last cut")


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    scenario_bytes = SCENARIO.read_bytes()
    scenario = json.loads(scenario_bytes)
    if json.loads((sources / "scenario.lock.json").read_text(encoding="utf-8"))["scenarioSha256"] != sha256(scenario_bytes).hexdigest():
        raise SystemExit("the visits example is not the scenario of this recording")
    order = {"visit.departed": 0, "visit.arrived": 1, "incident.revised": 2, "verdict.recorded": 3}
    events = [*visits(sources), *incidents(sources, scenario), *verdicts(sources)]
    events.sort(key=lambda e: (e["knownat"], order[e["type"].split(".", 2)[2].rsplit(".", 1)[0]], e["sourcefile"], e["sourceline"]))
    text = "".join(json.dumps(e, separators=(",", ":")) + "\n" for e in events).encode()
    files = sorted(p for p in sources.rglob("*") if p.is_file())
    manifest = {
        "replayVersion": 1,
        "events": {"file": "line2.jsonl", "sha256": sha256(text).hexdigest(), "count": len(events)},
        "origin": {"repository": FORSETI, "commit": COMMIT, "scenario": "fixtures/scenarios/stage2.json", "synthetic": True},
        "sources": {p.relative_to(sources).as_posix(): sha256(p.read_bytes()).hexdigest() for p in files},
    }
    out.mkdir(parents=True, exist_ok=True)
    (out / "line2.jsonl").write_bytes(text)
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
    return manifest


if __name__ == "__main__":
    print(build()["events"])
