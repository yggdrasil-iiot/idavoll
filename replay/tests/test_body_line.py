"""The published replay of the run of E32 against what Sindri wrote."""

import json
import shutil

import pytest

from replay.body_line import KEPT, SOURCES, build, unit
from replay.build import OUT
from replay.collect import lines

EVENTS = lines(OUT / "body-line.jsonl")


def of(kind):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("body-line.jsonl", "body-line.manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()


@pytest.mark.parametrize("name", KEPT)
def test_a_changed_file_is_refused(tmp_path, name):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / name
    path.write_bytes(path.read_bytes() + b"\n")
    with pytest.raises(SystemExit, match="is not the file that E32 recorded"):
        build(tmp_path / "s", tmp_path / "o")


def test_the_events_are_named_once():
    assert len({e["id"] for e in EVENTS}) == len(EVENTS)


def test_every_piece_of_work_is_told_once_with_all_that_went_in_and_came_out():
    written = [e["data"] for e in lines(SOURCES / "genealogy.jsonl") if e["data"]["type"] == "TransformationEvent"]
    told = of("work.recorded")
    assert len(told) == len(written)
    names = lambda v, side: sorted(x.rsplit(":", 1)[1] for x in v.get(f"{side}EPCList", []) + [q["epcClass"] for q in v.get(f"{side}QuantityList", [])])
    assert sorted((names(v, "input"), names(v, "output")) for v in written) == sorted((sorted(e["data"]["used"]), sorted(e["data"]["made"])) for e in told)


def test_a_part_that_is_put_on_a_body_was_made_before():
    made = {part: e["time"] for e in of("part.received") for part in e["data"]["parts"]}
    for e in of("part.installed"):
        assert all(made[part] <= e["data"]["startedAt"] or made[part] <= e["time"] for part in e["data"]["parts"])


def test_the_answers_are_the_ones_of_the_run():
    said = {name: a for name, a in json.loads((SOURCES / "answers.json").read_text(encoding="utf-8")).items() if name != "permits"}
    assert [(e["subject"], e["data"]) for e in of("origin.answered")] == [(unit(car), found) for a in said.values() for car, found in a["cars"].items()]
    assert len(of("went.answered")) == sum(len(a["went"]) for a in said.values()) == 24
    assert len(of("hold.answered")) == sum(len(a["holds"]) for a in said.values()) == 21


def test_the_permits_are_the_ones_that_the_run_worked_out():
    said = json.loads((SOURCES / "answers.json").read_text(encoding="utf-8"))["permits"]
    for car, visits in said.items():
        told = [(e["data"]["equipment"].rsplit(":", 1)[1], e["data"]["joiningProcessId"]) for e in of("permit.issued") if e["subject"] == unit(car)]
        assert sorted(told) == sorted(pair for visit in visits for pair in visit.items())
