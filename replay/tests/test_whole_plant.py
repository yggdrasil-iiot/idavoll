"""The published replay of the run of E34 against what Sindri wrote."""

import json
import shutil

import pytest

from replay.build import OUT
from replay.collect import lines
from replay.whole_plant import KEPT, MOMENTS, SOURCES, build, reason, unit

EVENTS = lines(OUT / "whole-plant.jsonl")


def of(kind):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("whole-plant.jsonl", "whole-plant.manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()


@pytest.mark.parametrize("name", KEPT)
def test_a_changed_file_is_refused(tmp_path, name):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / name
    path.write_bytes(path.read_bytes() + b"\n")
    with pytest.raises(SystemExit, match="is not the file that E34 recorded"):
        build(tmp_path / "s", tmp_path / "o")


def test_the_events_are_named_once():
    assert len({e["id"] for e in EVENTS}) == len(EVENTS)


def test_the_answers_are_the_ones_of_the_run():
    said = json.loads((SOURCES / "answers.json").read_text(encoding="utf-8"))
    assert [(e["subject"], e["data"]) for e in of("release.answered")] == [(unit(car), reason(text)) for m in MOMENTS for car, text in said[m]["cars"].items()]
    assert len(of("hold.answered")) == sum(len(said[m]["holds"]) for m in MOMENTS)
    assert {e["subject"]: e["data"] for e in of("batch.answered")} == {thing: {k: [unit(n) for n in cars] for k, cars in found.items()} for thing, found in said["went"].items()}


def test_every_robot_is_compared_once_on_every_visit_to_the_cell():
    said = json.loads((SOURCES / "answers.json").read_text(encoding="utf-8"))["robots"]
    assert [e["data"]["robots"] for e in of("robots.compared")] == list(said.values())
    visits = {e["data"]["arrivalEventId"] for e in of("visit.arrived") if e["data"]["station"].endswith(":weld-cell")}
    assert {e["data"]["arrivalEventId"] for e in of("robots.compared")} == visits
    assert len(of("weld.recorded")) == len(lines(SOURCES / "welds.jsonl"))


def test_only_the_base_coat_gives_a_car_its_colour():
    base = {e["subject"]: e["data"]["colour"] for e in of("body.coated") if e["data"]["layer"] == "base"}
    assert {e["subject"]: e["data"]["colour"] for e in of("body.painted")} == base
    assert len(base) == 12


def test_every_car_that_left_was_let_go_before():
    left = {e["subject"]: e["time"] for e in of("unit.shipped")}
    assert len(left) == 8
    for e in of("release.answered"):
        assert (e["data"]["why"] == "has left") == (left.get(e["subject"], "9") <= e["time"])


def test_an_unknown_answer_is_refused():
    with pytest.raises(SystemExit, match="does not know"):
        reason("front-toe: lost")
