"""The history of the tool's tags in the published replay against what E25 recorded."""

import json

from replay.build import OUT
from replay.cell import SOURCES, ledger_of
from replay.collect import lines
from replay.command import millis
from replay.tags import HISTORIES, TOLD

EVENTS = lines(OUT / "cell.jsonl")
STEPS = json.loads((SOURCES / "steps.json").read_text(encoding="utf-8"))


def of(kind):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def test_every_entry_of_the_histories_is_in_the_replay():
    for name in HISTORIES:
        file = f"{name}/history.jsonl"
        entries = lines(SOURCES / file)
        own = [e for e in EVENTS if e["sourcefile"] == file]
        ours = {e["sourceline"]: e for e in own if not e["type"].endswith(".judged.v1")}
        verdicts = {e["sourceline"]: e["data"] for e in own if e["type"].endswith(".judged.v1")}
        assert sorted(ours) == list(range(1, len(entries) + 1))
        for n, e in enumerate(entries, 1):
            assert ours[n]["type"] == f"yggdrasil.bifrost.tag.{TOLD[e['type'].rsplit('.', 1)[1]][0]}.v1"
            assert ours[n]["subject"] == e["subject"]
            assert verdicts.get(n, {}).get("verdict") == e["data"].get("verdict")


def test_the_commands_of_the_history_are_those_of_the_ledger():
    recording = json.loads((SOURCES / "recording.json").read_text(encoding="utf-8"))
    ledger = {(x["event"]["cmdId"], x["event"]["outcome"]) for x in lines(SOURCES / ledger_of(recording))}
    assert of("tag.commanded")
    assert {(e["data"]["cmdId"], e["data"]["outcome"]) for e in of("tag.commanded")} <= ledger


def test_an_answer_is_not_known_before_it_was_given():
    """The value after is read, then the answer is written: the ledger's line comes a moment later than the reading."""
    for e in of("tag.commanded"):
        answer = max(millis(x["time"]) for x in of("command.recorded") if x["subject"] == e["data"]["cmdId"])
        assert abs(millis(e["knownat"]) - answer) < 100


def test_a_verdict_is_known_only_after_the_run():
    """Bifrost wrote the history once the run had ended. The change itself was read when it happened."""
    verdicts, ended = of("tag.judged"), millis(STEPS["ended"])
    assert verdicts and {millis(e["knownat"]) for e in verdicts} == {ended} and all(millis(e["time"]) < ended for e in verdicts)
    assert not any({"verdict", "cmdId", "reason"} & e["data"].keys() for e in of("tag.changed"))
    assert {(e["subject"], e["time"]) for e in verdicts} <= {(e["subject"], e["time"]) for e in of("tag.changed")}


def test_the_change_without_a_command_is_the_one_the_panel_made():
    panel = STEPS["panel"]
    alone = {(e["subject"], e["time"]) for e in of("tag.judged") if e["data"]["verdict"] == "not-in-ledger"}
    assert len(alone) == 2  # the program and the count
    for e in (c for c in of("tag.changed") if (c["subject"], c["time"]) in alone):
        assert millis(e["data"]["after"]) <= millis(panel["after"]) and millis(panel["before"]) <= millis(e["time"])
