"""The published replay of the painted body store against what E18 recorded."""

import json
import shutil

import pytest

from replay.build import OUT
from replay.collect import lines
from replay.store import SOURCES, build

EVENTS = lines(OUT / "store.jsonl")
PBS = "synthetic-site:pbs:pbs-"


def of(kind, place=""):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1") and e["data"].get("station", "").startswith(place)]


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("store.jsonl", "store.manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()


def test_a_changed_recording_is_refused(tmp_path):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / "buffer.jsonl"
    path.write_bytes(path.read_bytes().replace(b"pbs-lane1", b"pbs-lane4"))
    with pytest.raises(SystemExit, match="buffer.jsonl"):
        build(tmp_path / "s", tmp_path / "out")


def test_every_movement_is_the_one_of_its_line():
    record = lines(SOURCES / "buffer.jsonl")
    moved = [e for e in EVENTS if e["sourcefile"] == "buffer.jsonl"]
    assert sorted(e["sourceline"] for e in moved) == list(range(1, len(record) + 1))
    for e in moved:
        data = record[e["sourceline"] - 1]["data"]
        assert (e["time"], e["data"]["station"]) == (data["eventTime"], data["readPoint"]["id"])
        assert data["epcList"][1].endswith(e["subject"])
        assert e["type"].split(".")[-2] == {"arriving": "arrived", "departing": "departed"}[data["bizStep"]]


def test_a_departure_ends_the_arrival_of_the_same_car_at_the_same_place():
    arrivals = {e["data"]["arrivalEventId"]: e for e in of("visit.arrived")}
    assert len(arrivals) == len(of("visit.arrived")) == len(of("visit.departed"))
    for e in of("visit.departed"):
        arrival = arrivals[e["data"]["arrivalEventId"]]
        assert (arrival["subject"], arrival["data"]["station"]) == (e["subject"], e["data"]["station"])
        assert arrival["time"] < e["time"]


def test_every_car_goes_from_a_lane_over_the_lift_through_the_stations():
    for unit in {e["subject"] for e in EVENTS}:
        places = [e["data"]["station"].rsplit(":", 1)[1] for e in of("visit.arrived") if e["subject"] == unit]
        assert places[0].startswith("pbs-lane")
        assert places[1:] == ["pbs-lift1", "station1", "station2", "station3"]


def test_the_cars_leave_in_the_order_of_the_floor():
    order = json.loads((SOURCES / "floor.json").read_text(encoding="utf-8"))["assemblyOrder"]
    assert [e["subject"] for e in of("visit.departed", f"{PBS}lane")] == order


def test_every_body_was_built_and_painted_before_it_entered():
    entered = {e["subject"]: e["time"] for e in of("visit.arrived", f"{PBS}lane")}
    for kind, values in (("body.built", {"sedan", "suv"}), ("body.painted", {"red", "white", "blue"})):
        assert {e["subject"] for e in of(kind)} == set(entered)
        assert {v for e in of(kind) for v in e["data"].values()} == values
        assert all(e["time"] < entered[e["subject"]] for e in of(kind))


def test_nothing_is_known_before_it_happened():
    assert [e["knownat"] for e in EVENTS] == sorted(e["knownat"] for e in EVENTS)
    assert all(e["time"] <= e["knownat"] for e in EVENTS)
    assert len({(e["source"], e["id"], e["subject"]) for e in EVENTS}) == len(EVENTS)
