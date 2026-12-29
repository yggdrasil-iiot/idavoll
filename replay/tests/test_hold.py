"""The published replay of the run of E27 against what the products and the gate wrote."""

import json
import shutil

import pytest

from replay.build import OUT
from replay.collect import lines
from replay.hold import KEPT, SOURCES, build

EVENTS = lines(OUT / "hold.jsonl")


def of(kind):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("hold.jsonl", "hold.manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()


@pytest.mark.parametrize("name", KEPT)
def test_a_changed_file_is_refused(tmp_path, name):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / name
    path.write_bytes(path.read_bytes() + b"\n")
    with pytest.raises(SystemExit, match="is not the file that E27 recorded"):
        build(tmp_path / "s", tmp_path / "o")


def test_the_events_are_named_once():
    assert len({e["id"] for e in EVENTS}) == len(EVENTS)


def test_each_line_of_a_product_is_told():
    tables = json.loads((SOURCES / "hermod.json").read_text(encoding="utf-8"))
    assert [e["subject"] for e in of("attempt.sent")] == [a["cmd_id"] for a in tables["command_attempt"]]
    assert {e["subject"] for e in of("attempt.sent")} <= {e["subject"] for e in of("setpoint.recorded")}
    assert [e["data"]["outcome"] for e in of("setpoint.restored")] == ["RESTORED", "RESTORED"]


def test_the_mixer_is_never_activated():
    assert not any(e["data"]["activation"] for e in of("mixer.read"))
    assert not any(v for r in lines(SOURCES / "device.jsonl") for k, v in r["values"].items() if k.startswith("Recipe/Apply"))


def test_the_first_reading_is_of_the_values_before_the_run():
    first, last = of("mixer.read")[0]["data"], of("mixer.read")[-1]["data"]
    assert first == last == {"rpm": 1400.0, "temp": 190.0, "activation": False}
