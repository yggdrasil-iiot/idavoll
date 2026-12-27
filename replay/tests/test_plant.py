"""The published replay of the whole plant against what E20 recorded."""

import json
import re
import shutil

import pytest

from replay.build import OUT
from replay.collect import lines
from replay.command import millis
from replay.plant import SOURCES, build

EVENTS = lines(OUT / "plant.jsonl")
UNITS = {f"UNIT{n:013d}" for n in range(1, 9)}


def of(kind, place=""):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1") and e["data"].get("station", "").endswith(place)]


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("plant.jsonl", "plant.manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()


@pytest.mark.parametrize(("name", "old", "new"), [("running.jsonl", b"weld-robot1", b"weld-robot4"), ("genealogy.jsonl", b"coil:C1", b"coil:C3"), ("affected.jsonl", b"UNIT0000000000003", b"UNIT0000000000002")])
def test_a_changed_recording_is_refused(tmp_path, name, old, new):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / name
    path.write_bytes(path.read_bytes().replace(old, new))
    with pytest.raises(SystemExit, match=name):
        build(tmp_path / "s", tmp_path / "out")


def test_every_work_is_the_one_of_its_line():
    record = lines(SOURCES / "genealogy.jsonl")
    works = of("work.recorded")
    assert [len(of("work.recorded", place)) for place in ("press-cell", "weld-cell", "paint-booth")] == [3, 8, 9]
    assert len(works) == sum("sindri:startTime" in line["data"] for line in record)
    for e in works:
        line = record[e["sourceline"] - 1]
        v = line["data"]
        assert (e["data"]["startedAt"], e["time"]) == (v["sindri:startTime"], line["time"])
        assert v["readPoint"]["id"].endswith(e["data"]["station"])
        named = set(re.findall(r"urn:sindri:[a-z]+(?::[a-z0-9]+)*:([A-Z][A-Za-z0-9]*)", json.dumps(v)))
        assert set(e["data"]["used"]) | set(e["data"]["made"]) <= named


def test_every_run_of_a_robot_is_the_one_of_its_line():
    record = lines(SOURCES / "running.jsonl")
    runs = [e for e in EVENTS if e["sourcefile"] == "running.jsonl"]
    assert len(runs) == len(record) == 17
    for e in runs:
        assert e["subject"] == record[e["sourceline"] - 1]["device"]
        assert e["data"]["startedAt"] < e["time"]


def test_every_car_is_built_of_pressed_panels_and_goes_through_the_whole_plant():
    pressed = {m for e in of("work.recorded", "press-cell") for m in e["data"]["made"]}
    welded = {e["data"]["made"][0]: e for e in of("work.recorded", "weld-cell")}
    assert set(welded) == UNITS == {e["subject"] for e in of("work.recorded", "paint-booth")}
    for unit, weld in welded.items():
        assert set(weld["data"]["used"]) <= pressed
        places = [e["data"]["station"].rsplit(":", 1)[1] for e in of("visit.arrived") if e["subject"] == unit]
        assert places[0] == "weld-cell" and places[1].startswith("pbs-lane")
        assert places[2:] == ["pbs-lift1", "station1", "station2", "station3"]


def test_every_verdict_is_the_one_forseti_wrote_and_stands_on_a_visit_to_the_cell_of_that_car():
    record = lines(SOURCES / "affected.jsonl")
    verdicts = of("verdict.recorded")
    incident, = of("incident.revised")
    arrived = {e["data"]["arrivalEventId"]: e for e in of("visit.arrived", "weld-cell")}
    assert len(verdicts) == len(record) == 6
    for e in verdicts:
        line = record[e["sourceline"] - 1]
        assert (e["subject"], e["data"]["status"], e["data"]["basis"]) == (line["unitId"], line["status"], line["basis"])
        assert e["knownat"] >= incident["knownat"]
        assert [arrived[b]["subject"] for b in line["basis"]] == [e["subject"]]
    candidates = {e["subject"] for e in verdicts if e["data"]["status"] == "affected-candidate"}
    robot, ended = incident["data"]["equipmentRef"], incident["data"]["suspectTo"]
    begun = {e["time"]: e["data"]["startedAt"] for e in EVENTS if e["type"].endswith(".robot.ran.v1") and e["subject"] == robot and e["knownat"] < incident["knownat"]}
    welded = {e["data"]["made"][0] for e in of("work.recorded", "weld-cell") for end, start in begun.items()
              if e["data"]["startedAt"] <= start and end <= e["time"] and incident["data"]["suspectFrom"] < millis(end) and millis(start) < ended}
    assert candidates == welded == {f"UNIT{n:013d}" for n in (2, 4, 6)}


def test_no_car_is_in_two_places_at_once():
    for unit in UNITS:
        stays = [(e["data"]["startedAt"], e["time"]) for e in of("work.recorded", "paint-booth") if e["subject"] == unit]
        ended = {e["data"]["arrivalEventId"]: e["time"] for e in of("visit.departed")}
        stays += [(e["time"], ended[e["data"]["arrivalEventId"]]) for e in of("visit.arrived") if e["subject"] == unit]
        stays.sort()
        assert all(a[1] <= b[0] for a, b in zip(stays, stays[1:]))


def test_nothing_is_known_before_it_happened():
    assert [e["knownat"] for e in EVENTS] == sorted(e["knownat"] for e in EVENTS)
    assert all(e["time"] <= e["knownat"] for e in EVENTS)
    assert len({(e["source"], e["id"], e["subject"]) for e in EVENTS}) == len(EVENTS)
