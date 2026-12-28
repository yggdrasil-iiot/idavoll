"""The commands of the published replay against what E25 recorded."""

import base64
import json

from replay.build import OUT
from replay.cell import SOURCES, ledger_of
from replay.collect import lines
from replay.command import millis

EVENTS = lines(OUT / "cell.jsonl")
LEDGER = lines(SOURCES / ledger_of(json.loads((SOURCES / "recording.json").read_text(encoding="utf-8"))))


def of(kind):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def test_each_command_says_what_heimdall_wrote():
    assert len(of("command.recorded")) == len(LEDGER)
    for e in of("command.recorded"):
        entry = LEDGER[e["sourceline"] - 1]["event"]
        assert (e["subject"], e["data"]["outcome"], e["data"]["reason"]) == (entry["cmdId"], entry["outcome"], entry.get("reason"))
        assert millis(e["time"]) == millis(entry["at"])


def test_what_each_command_carried():
    refused, mismatched, ordered = of("command.proposed")
    [permit] = of("permit.issued")
    order = permit["data"]
    assert (refused["data"]["signers"], refused["data"]["orderId"]) == (["line-controller", "operator"], None)
    assert (ordered["data"]["signers"], ordered["data"]["orderId"]) == (["line-controller", "sindri"], order["orderId"])
    assert refused["data"]["value"] == ordered["data"]["value"] == order["joiningProcessId"]
    # The permit is real, and the program is another one. Sindri did not sign it.
    assert (mismatched["data"]["signers"], mismatched["data"]["orderId"]) == (["line-controller"], order["orderId"])
    assert mismatched["data"]["value"] != order["joiningProcessId"]
    for e in (refused, mismatched, ordered):
        payload = json.loads(base64.b64decode(json.loads((SOURCES / e["sourcefile"]).read_text(encoding="utf-8"))["payload"]))
        assert payload["predicate"]["cmdId"] == e["subject"]


def test_the_two_refusals_have_different_reasons():
    denied = [e["data"]["reason"] for e in of("command.recorded") if e["data"]["outcome"] == "denied"]
    assert [reason.split(":")[0] for reason in denied] == ["command.workorder.required", "command.workorder.mismatch"]


def test_the_cars_are_the_ones_that_sindri_built():
    assert [(b["subject"], b["data"]) for b in of("body.built")] == [(v["subject"], {"model": "suv"}) for v in of("visit.arrived")]


def test_nothing_is_known_before_it_happened():
    assert [e["knownat"] for e in EVENTS] == sorted(e["knownat"] for e in EVENTS)
    assert all(e["time"] <= e["knownat"] for e in EVENTS)
    assert len({(e["source"], e["id"]) for e in EVENTS}) == len(EVENTS)
