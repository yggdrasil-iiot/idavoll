"""The tightening results of the kept recording: one event per result, and what Forseti said of each."""

import json
import shutil
from hashlib import sha256

import pytest

from replay import joining
from replay.build import OUT
from replay.cell import SOURCES, build
from replay.collect import lines

EVENTS = lines(OUT / "cell.jsonl")
MESSAGES = lines(SOURCES / joining.RESULTS)


def of(kind):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def test_every_result_is_the_one_of_its_line():
    told = of("tightening.recorded")
    assert len(told) == sum(m["recordKind"] == "joining-result" for m in {m["sampleSeq"]: m for m in MESSAGES}.values()) >= 7
    for e in told:
        v = {x["metric"]: x["value"] for x in MESSAGES[e["sourceline"] - 1]["members"]}
        assert (e["subject"], e["data"]["unit"], e["data"]["torque"], e["data"]["program"]) == (v["ResultId"], v["VehicleId"], v["Torque"], v["ProgramId"])
    assert [e["data"]["number"] for e in told] == list(range(1, len(told) + 1))


def test_a_result_that_was_sent_again_is_told_once(tmp_path):
    (tmp_path / "joining").mkdir()
    text = (SOURCES / joining.RESULTS).read_text(encoding="utf-8")
    (tmp_path / joining.RESULTS).write_text(text + text, encoding="utf-8")
    assert len(list(joining.results(tmp_path))) == len(of("tightening.recorded"))


def test_forseti_gave_every_result_to_the_visit_of_its_car():
    unit = {e["subject"]: e["data"]["unit"] for e in of("tightening.recorded")}
    visits = {e["data"]["arrivalEventId"]: e["subject"] for e in of("visit.arrived")}
    given = {e["subject"]: e["data"] for e in of("tightening.attributed")}
    assert set(given) == set(unit)
    assert all(g["state"] == "attributed" and visits[g["visit"]] == unit[i] for i, g in given.items())


def test_a_changed_result_is_refused(tmp_path):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / joining.RESULTS
    path.write_bytes(path.read_bytes().replace(b"TP-17", b"TP-18"))
    with pytest.raises(SystemExit, match="is not the file that E25 recorded"):
        build(tmp_path / "s", tmp_path / "out")


def test_the_results_and_the_rows_name_each_other(tmp_path):
    """A result that Forseti did not see, or judged under other contents, breaks the build even when the list of files agrees."""
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / joining.RESULTS
    path.write_bytes(path.read_bytes().replace(b"TP-17", b"TP-18"))
    listed = tmp_path / "s/recording.json"
    recording = json.loads(listed.read_text(encoding="utf-8"))
    recording["files"][joining.RESULTS] = sha256(path.read_bytes()).hexdigest()
    listed.write_text(json.dumps(recording), encoding="utf-8")
    with pytest.raises(SystemExit, match="is not the result that Forseti judged"):
        build(tmp_path / "s", tmp_path / "out")
