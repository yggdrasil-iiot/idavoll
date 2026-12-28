"""The published replay of the run of E26 against what the gate recorded: when each reading of the tool arrived, and what was known by then."""

import json
import shutil
from datetime import datetime
from hashlib import sha256

import pytest

from replay.build import OUT
from replay.cell import INCIDENTS, VISITS
from replay.collect import lines
from replay.outage import BEFORE, SIGNAL, SOURCES, build

EVENTS = lines(OUT / "outage.jsonl")
DID = json.loads((SOURCES / "steps.json").read_text(encoding="utf-8"))["did"]


def of(kind):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def ms(text):
    return round(datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp() * 1000)


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("outage.jsonl", "outage.manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()


@pytest.mark.parametrize("name", [SIGNAL, VISITS, INCIDENTS, "steps.json"])
def test_a_changed_file_is_refused(tmp_path, name):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / name
    path.write_bytes(path.read_bytes() + b"\n")
    with pytest.raises(SystemExit, match="is not the file that E26 recorded"):
        build(tmp_path / "s", tmp_path / "out")


def test_every_reading_is_the_first_message_with_its_number():
    streams, first = [], {}
    for m in lines(SOURCES / SIGNAL):
        if m["sampleStream"] not in streams:
            streams.append(m["sampleStream"])
        first.setdefault((streams.index(m["sampleStream"]) + 1, m["sampleSeq"]), m)
    told = {(e["data"]["reader"], e["data"]["number"]): e for e in of("signal.received")}
    begins = min(ms(e["time"]) for e in of("visit.arrived")) - BEFORE
    assert len(told) == len(of("signal.received"))
    assert set(told) == {k for k, m in first.items() if m["sourceTs"] >= begins}
    for key, e in told.items():
        m = first[key]
        assert (e["sourcefile"], e["sourceline"], ms(e["time"]), e["data"]["running"], e["data"].get("late", False)) == (m["file"], m["line"], m["sourceTs"], m["Running"], m["isHistorical"])


def test_no_number_is_missing_and_what_was_read_behind_the_cut_came_after_it():
    first = [e for e in of("signal.received") if e["data"]["reader"] == 1]
    numbers = sorted(e["data"]["number"] for e in first)
    assert numbers == list(range(numbers[0], numbers[-1] + 1))
    behind = [e for e in first if DID["cut"] + 1000 < ms(e["time"]) < DID["restored"]]
    assert len(behind) > 60 and all(e["data"].get("late") and ms(e["knownat"]) > DID["restored"] for e in behind)
    assert {e["id"] for e in first if e["data"]["running"]} <= {e["id"] for e in behind}


def test_only_the_last_reading_is_marked_as_the_last():
    readings = of("signal.received")
    [last] = [e for e in readings if e["data"].get("last")]
    assert last["time"] == max(e["time"] for e in readings) and readings[-1] is last


def test_what_the_gate_did_is_known_when_the_run_is_over():
    told = {e["data"]["what"]: e for e in of("reader.changed")}
    assert {k: ms(e["time"]) for k, e in told.items()} == DID
    end = max(e["knownat"] for e in EVENTS if e not in told.values())
    assert {e["knownat"] for e in told.values()} == {end}


def test_a_verdict_says_what_the_work_record_lacks():
    held = [e["data"] for e in of("verdict.recorded") if e["data"]["reason"] == "basis-insufficient"]
    assert held and all("session-gap" in v["works"][0]["lacks"] for v in held)
    assert all("lacks" not in w for e in of("verdict.recorded") if e["data"]["status"] != "insufficient-evidence" for w in e["data"]["works"])


def test_an_act_that_is_not_known_is_refused(tmp_path):
    shutil.copytree(SOURCES, tmp_path / "s")
    steps, recording = tmp_path / "s/steps.json", tmp_path / "s/recording.json"
    steps.write_text(steps.read_text(encoding="utf-8").replace('"cut"', '"slowed"'), encoding="utf-8")
    listed = json.loads(recording.read_text(encoding="utf-8"))
    listed["files"]["steps.json"] = sha256(steps.read_bytes()).hexdigest()
    recording.write_text(json.dumps(listed), encoding="utf-8")
    with pytest.raises(SystemExit, match="slowed is not known here"):
        build(tmp_path / "s", tmp_path / "out")
