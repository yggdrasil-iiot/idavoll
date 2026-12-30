"""The published replay of the crowded body store against what E35 recorded."""

import json
import shutil

import pytest

from replay.build import OUT
from replay.collect import lines
from replay.crowded import SOURCES, build

EVENTS = lines(OUT / "crowded.jsonl")
of = lambda kind: [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("crowded.jsonl", "crowded.manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()


def test_a_changed_recording_is_refused(tmp_path):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / "answers.json"
    path.write_bytes(path.read_bytes().replace(b"R1", b"R2"))
    with pytest.raises(SystemExit, match="answers.json"):
        build(tmp_path / "s", tmp_path / "out")


def test_every_movement_and_every_wrong_reading_is_in_it_once():
    buffer = lines(SOURCES / "swapped-buffer.jsonl")
    assert sorted(e["sourceline"] for e in EVENTS if e["sourcefile"] == "swapped-buffer.jsonl") == list(range(1, len(buffer) + 1))
    record = lines(SOURCES / "swapped-genealogy.jsonl")
    wrong = [n for n, e in enumerate(record, 1) if e["data"].get("disposition") == "mismatch_instance"]
    assert [e["sourceline"] for e in of("identity.read")] == wrong and len(wrong) == 4


def test_the_skids_of_the_correction_are_the_ones_that_were_read():
    assert {(e["data"]["carrier"], e["subject"]) for e in of("carrier.corrected")} == {(e["data"]["carrier"], e["subject"]) for e in of("identity.read")}


def test_the_answers_are_the_ones_of_sindri():
    said = json.loads((SOURCES / "answers.json").read_text(encoding="utf-8"))["swapped"]
    assert len(of("origin.answered")) == 48
    for e in of("origin.answered"):
        asked, = (a for a in said.values() if a["askedAt"] == e["time"])
        assert e["data"] == asked["paint"][str(int(e["subject"][4:]))]
