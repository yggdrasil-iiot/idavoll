"""The published replay of the run of E28 against what Sindri wrote."""

import json
import shutil

import pytest

from replay.assembly import KEPT, LINE, SOURCES, build
from replay.build import OUT
from replay.collect import lines

EVENTS = lines(OUT / "assembly.jsonl")


def of(kind):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("assembly.jsonl", "assembly.manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()


@pytest.mark.parametrize("name", KEPT)
def test_a_changed_file_is_refused(tmp_path, name):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / name
    path.write_bytes(path.read_bytes() + b"\n")
    with pytest.raises(SystemExit, match="is not the file that E28 recorded"):
        build(tmp_path / "s", tmp_path / "o")


def test_the_events_are_named_once():
    assert len({e["id"] for e in EVENTS}) == len(EVENTS)


def test_every_change_of_parts_is_told():
    written = [e["data"] for e in lines(SOURCES / "genealogy.jsonl") if e["data"]["type"] == "AssociationEvent"]
    told = {e["sourceline"]: e for e in of("part.installed") + of("part.removed")}
    assert len(told) == len(written) == 61
    received = {p for e in of("part.received") for p in e["data"]["parts"]}
    assert {p for e in told.values() for p in e["data"]["parts"]} == received - {"D199"}  # a door that no car got


def test_only_the_line_has_visits():
    assert {e["data"]["station"].startswith(LINE) for e in of("visit.arrived")} == {True}


def test_the_parts_on_each_car_are_the_ones_that_sindri_answered():
    """The viewer adds up the same events. Sindri was asked after the last car."""
    on = {}
    for e in sorted(of("part.installed") + of("part.removed"), key=lambda e: e["sourceline"]):
        parts = on.setdefault(e["subject"], set())
        (parts.update if e["type"].endswith("installed.v1") else parts.difference_update)(e["data"]["parts"])
    final = json.loads((SOURCES / "answers.json").read_text(encoding="utf-8"))["final"]["parts"]
    for car, parts in final.items():
        own = on[f"UNIT{int(car):013}"]
        assert sorted(own | {inner for p in own for inner in on.get(p, ())}) == parts
