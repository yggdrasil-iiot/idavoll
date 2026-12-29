"""The published replay of the run of E30 against what Sindri wrote."""

import collections
import json
import shutil

import pytest

from replay.build import OUT
from replay.collect import lines
from replay.end_of_line import KEPT, SOURCES, build

EVENTS = lines(OUT / "end-of-line.jsonl")


def of(kind):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("end-of-line.jsonl", "end-of-line.manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()


@pytest.mark.parametrize("name", KEPT)
def test_a_changed_file_is_refused(tmp_path, name):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / name
    path.write_bytes(path.read_bytes() + b"\n")
    with pytest.raises(SystemExit, match="is not the file that E30 recorded"):
        build(tmp_path / "s", tmp_path / "o")


def test_the_events_are_named_once():
    assert len({e["id"] for e in EVENTS}) == len(EVENTS)


def test_every_quality_event_is_told_once():
    """One EPCIS event is an inspection, a repair or a shipment. None is left out."""
    told = [e["sourceline"] for e in of("unit.inspected") + of("unit.repaired") + of("unit.shipped")]
    assert len(told) == len(set(told)) == 33
    assert collections.Counter(e["type"].split(".")[-2] for e in of("unit.inspected") + of("unit.repaired") + of("unit.shipped")) == {"inspected": 27, "repaired": 2, "shipped": 4}


def test_a_result_says_what_its_limits_say():
    """The viewer shows both and compares neither."""
    for e in of("unit.inspected"):
        for r in e["data"]["results"]:
            if "value" in r:
                assert r["conforms"] == (r.get("min", -1e9) <= r["value"] <= r.get("max", 1e9)), e


def test_the_answers_are_the_ones_of_the_run():
    said = json.loads((SOURCES / "answers.json").read_text(encoding="utf-8"))
    assert len(of("release.answered")) == sum(len(a["cars"]) for a in said.values()) == 18
    left = {f"UNIT{int(car):013}" for car, why in said["final"]["cars"].items() if why == "has left"}
    assert left == {e["subject"] for e in of("unit.shipped")}


def test_a_car_that_sindri_held_back_had_not_left():
    gone = {e["subject"]: e["time"] for e in of("unit.shipped")}
    for e in of("release.answered"):
        assert (e["data"]["why"] == "has left") == (gone.get(e["subject"], "9") <= e["time"])
