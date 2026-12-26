"""The published replay of the three commands against what E15 recorded."""

import base64
import json
import shutil

import pytest

from replay.build import OUT
from replay.collect import lines
from replay.command import SOURCES, TOOL, build, millis

EVENTS = lines(OUT / "command.jsonl")


def of(kind):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("command.jsonl", "command.manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()


def test_a_changed_recording_is_refused(tmp_path):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / "commands.jsonl"
    path.write_bytes(path.read_bytes().replace(b'"denied"', b'"applied"'))
    with pytest.raises(SystemExit, match="commands.jsonl"):
        build(tmp_path / "s", tmp_path / "out")


def test_each_command_says_what_heimdall_wrote():
    ledger = lines(SOURCES / "commands.jsonl")
    assert len(of("command.recorded")) == len(ledger)
    for e in of("command.recorded"):
        entry = ledger[e["sourceline"] - 1]["event"]
        assert (e["subject"], e["data"]["outcome"], e["data"]["reason"]) == (entry["cmdId"], entry["outcome"], entry.get("reason"))
        assert millis(e["time"]) == millis(entry["at"])


def test_what_each_command_carried():
    blocked, mismatched, ordered = of("command.proposed")
    order = of("permit.issued")[0]["data"]
    assert (blocked["data"]["signers"], blocked["data"]["orderId"]) == (["line-controller", "operator"], None)
    assert (ordered["data"]["signers"], ordered["data"]["orderId"]) == (["line-controller", "sindri"], order["orderId"])
    assert blocked["data"]["value"] == ordered["data"]["value"] == order["joiningProcessId"]
    # The permit is real, and the program is another one. Sindri did not sign it.
    assert (mismatched["data"]["signers"], mismatched["data"]["orderId"]) == (["line-controller"], order["orderId"])
    assert mismatched["data"]["value"] != order["joiningProcessId"]
    for e in (blocked, mismatched, ordered):
        payload = json.loads(base64.b64decode(json.loads((SOURCES / e["sourcefile"]).read_text(encoding="utf-8"))["payload"]))
        assert payload["predicate"]["cmdId"] == e["subject"]


def test_the_two_refusals_have_different_reasons():
    denied = [e["data"]["reason"] for e in of("command.recorded") if e["data"]["outcome"] == "denied"]
    assert [reason.split(":")[0] for reason in denied] == ["command.workorder.required", "command.workorder.mismatch"]


def test_the_car_is_the_one_that_sindri_built():
    built, = of("body.built")
    assert (built["subject"], built["data"]) == (of("visit.arrived")[0]["subject"], {"model": "suv"})


def test_every_reading_is_the_one_of_its_line():
    plant = lines(SOURCES / "plant.jsonl")
    for e in of("tool.read"):
        assert e["data"]["selected"] == plant[e["sourceline"] - 1]["values"][f"{TOOL}/JoiningProcessManagement.SelectedJoiningProcessId"]["value"]
    assert [e["sourceline"] for e in of("tool.read")] == list(range(of("tool.read")[0]["sourceline"], len(plant) + 1))


def test_nothing_is_known_before_it_happened():
    assert [e["knownat"] for e in EVENTS] == sorted(e["knownat"] for e in EVENTS)
    assert all(e["time"] <= e["knownat"] for e in EVENTS)
    assert len({(e["source"], e["id"]) for e in EVENTS}) == len(EVENTS)
