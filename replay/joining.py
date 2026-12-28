"""The tightening results: one event per tightening, as Muninn sent it, and the visit that Forseti gave it to.

Nothing is judged here. Whether a tightening was good is what the tool said of it, and the car it belongs to is the one that the
tool named; that this car stood there at that time is Forseti's word, which comes with one of its cuts.
"""

import json
from pathlib import Path

from .build import stamp
from .collect import lines

MUNINN, FORSETI = (f"https://github.com/yggdrasil-iiot/{n}" for n in ("muninn", "forseti"))
DEVICE = "synthetic-site:line2:station1:nutrunner1-joining"
#: The messages of the device, one per line, as the gate captured them; and the rows that Forseti wrote about them.
RESULTS, GIVEN = "joining/results.jsonl", "judged/journals/forseti.joining-results/0.jsonl"
#: ResultEvaluationEnum of OPC 40001-101. None: the message has no evaluation, which is not a verdict either way.
EVALUATION = {None: "missing", 0: "undefined", 1: "ok", 2: "not-ok", 3: "not-decidable"}


def event(product: str, kind: str, subject: str, time: int, known: int, file: str, line: int, data: dict) -> dict:
    return {
        "specversion": "1.0", "id": f"{file}:{line}", "source": product, "type": f"yggdrasil.{product.rsplit('/', 1)[1]}.{kind}.v1", "subject": subject,
        "time": stamp(time), "knownat": stamp(known), "sourcefile": file, "sourceline": line, "datacontenttype": "application/json", "data": data,
    }


def collect(recording: Path, out: Path) -> str:
    """The messages of the device, out of the capture. The rest of the capture is too large to keep. Returns the name of the file."""
    found = [m["value"] for p in sorted((recording / "capture/ot.messages").glob("*.jsonl")) for m in lines(p) if m["key"] == DEVICE]
    (out / RESULTS).parent.mkdir(parents=True, exist_ok=True)
    (out / RESULTS).write_text("".join(json.dumps(m, separators=(",", ":")) + "\n" for m in found), encoding="utf-8", newline="\n")
    return RESULTS


def results(sources: Path):
    """Each result once, although a message that was not confirmed in time is sent again."""
    if not (sources / RESULTS).exists():
        return
    seen = set()
    for n, m in enumerate(lines(sources / RESULTS), 1):
        if m["recordKind"] != "joining-result":
            continue
        v = {x["metric"]: x["value"] for x in m["members"]}
        if v["ResultId"] in seen:
            continue
        seen.add(v["ResultId"])
        data = {"number": int(v["SequenceNumber"]), "unit": v["VehicleId"], "joint": v["JointId"], "program": v["ProgramId"], "tool": v["ToolId"],
                "torque": v["Torque"], "low": v["TorqueLow"], "high": v["TorqueHigh"], "evaluation": EVALUATION[v["ResultEvaluation"]]}
        at = m["members"][0]["sourceTs"]
        yield event(MUNINN, "tightening.recorded", v["ResultId"], at, max(at, m["publishTs"]), RESULTS, n, data)


def same(value, judged) -> bool:
    """Forseti writes an integer as its digits."""
    return value == judged or (isinstance(value, int) and not isinstance(value, bool) and str(value) == judged)


def check(sources: Path) -> None:
    """Stops when a row of Forseti is about another content than the message that it names has."""
    messages = {(m["sampleStream"], m["sampleSeq"]): {x["metric"]: x["value"] for x in m["members"]} for m in lines(sources / RESULTS)}
    rows = {line["key"]["resultId"]: line["value"]["body"] for line in lines(sources / GIVEN) if line["key"] and line["key"]["kind"] == "result"}
    told = {e["subject"] for e in results(sources)}
    if told != set(rows):
        raise SystemExit(f"{GIVEN} is about other results than {RESULTS} has")
    for name, body in rows.items():
        for content in body["contents"]:
            for r in content["records"]:
                sent = messages.get((r["sampleStream"], r["sampleSeq"]), {})
                if any(not same(sent.get(v["name"]), v["value"]) for v in content["members"]):
                    raise SystemExit(f"{RESULTS}: number {r['sampleSeq']} is not the result that Forseti judged as {name}")


def given(sources: Path):
    """What Forseti said of each result, every time it said something new. A cut's rows come before the progress record that names the cut."""
    if not (sources / GIVEN).exists():
        return
    received, waiting = json.loads((sources / "arrivals.json").read_text(encoding="utf-8")), []
    for n, line in enumerate(lines(sources / GIVEN), 1):
        if line["key"] is None:
            for number, key, body in waiting:
                at = max(t for c in body["contents"] for t in c["eventTimes"])
                data = {"state": body["state"], "reason": body["reason"], "visit": body["attributedTo"] and body["attributedTo"]["arrivalEventId"]}
                yield event(FORSETI, "tightening.attributed", key["resultId"], at, max(at, received[str(line["value"]["cutId"])]), GIVEN, number, data)
            waiting = []
        elif line["key"]["kind"] == "result" and line["value"].get("body", {}).get("contents"):
            waiting.append((n, line["key"], line["value"]["body"]))
    if waiting:
        raise SystemExit(f"{GIVEN}: records after the last cut")
