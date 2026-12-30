"""The published replay of the run of E31 against what Sindri wrote."""

import json
import shutil

import pytest

from replay.build import OUT
from replay.collect import lines
from replay.paint_line import KEPT, SOURCES, build, reason

EVENTS = lines(OUT / "paint-line.jsonl")


def of(kind):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("paint-line.jsonl", "paint-line.manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()


@pytest.mark.parametrize("name", KEPT)
def test_a_changed_file_is_refused(tmp_path, name):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / name
    path.write_bytes(path.read_bytes() + b"\n")
    with pytest.raises(SystemExit, match="is not the file that E31 recorded"):
        build(tmp_path / "s", tmp_path / "o")


def test_the_events_are_named_once():
    assert len({e["id"] for e in EVENTS}) == len(EVENTS)


def test_every_coat_is_told_once():
    written = [e["data"] for e in lines(SOURCES / "genealogy.jsonl") if "sindri:paint" in e["data"]]
    told = of("body.coated")
    assert len(told) == len(written) == 33
    for e, v in zip(told, sorted(written, key=lambda v: v["eventTime"])):
        assert e["data"]["layer"] in ("e-coat", "sealer", "primer", "base", "clear")
        assert e["subject"].startswith("UNIT") and e["data"]["batches"]
    assert sorted(b for e in told for b in e["data"]["batches"]) == sorted(b.rsplit(":", 1)[-1] for v in written for b in v["sindri:paint"]["batches"])


def test_the_answers_are_the_ones_of_the_run():
    said = json.loads((SOURCES / "answers.json").read_text(encoding="utf-8"))
    asked = [a for name, a in said.items() if name != "batches"]
    assert len(of("paint.answered")) == sum(len(a["cars"]) for a in asked) == 18
    assert {e["subject"] for e in of("batch.answered")} == set(said["batches"])
    done = {f"UNIT{int(car):013}" for car, why in said["final"]["cars"].items() if why == "its paint is finished"}
    last = max(e["time"] for e in of("paint.answered"))
    assert done == {e["subject"] for e in of("paint.answered") if e["time"] == last and e["data"]["why"] == "finished"}


def test_an_unknown_answer_is_refused():
    assert reason("clear: not applied after base") == {"why": "not applied after", "of": "clear", "under": "base"}
    with pytest.raises(SystemExit, match="does not know"):
        reason("clear: looks fine")
