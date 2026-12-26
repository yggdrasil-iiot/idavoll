"""The published replay against the Forseti records it was made from."""

import json
import shutil
from hashlib import sha256

import pytest

from replay.build import OUT, SCENARIO, build, stamp
from replay.collect import SOURCES, lines

EVENTS = lines(OUT / "line2.jsonl")
MANIFEST = json.loads((OUT / "manifest.json").read_text(encoding="utf-8"))
SCENE = json.loads(SCENARIO.read_text(encoding="utf-8"))
T0 = SCENE["T0"]


def of(kind):
    return [e for e in EVENTS if e["type"] == f"yggdrasil.forseti.{kind}.v1"]


def source_line(e):
    return json.loads((SOURCES / e["sourcefile"]).read_text(encoding="utf-8").splitlines()[e["sourceline"] - 1])


def final(incident):
    state = {}
    for e in of("verdict.recorded"):
        if e["data"]["incidentId"] == incident:
            state[e["subject"][-3:]] = e["data"]["status"]
    return sorted(unit for unit, status in state.items() if status == "affected-candidate")


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("line2.jsonl", "manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()
    assert MANIFEST["events"]["sha256"] == sha256((OUT / "line2.jsonl").read_bytes()).hexdigest()


def test_the_recording_files_are_the_ones_forseti_pinned():
    pinned = json.loads((SOURCES / "scenario.lock.json").read_text(encoding="utf-8"))["files"]
    kept = [n for n in MANIFEST["sources"] if n in pinned]
    assert len(kept) == 6  # three visit files, two incident files and the manifest
    for name in kept:
        assert MANIFEST["sources"][name] == pinned[name]


def test_every_event_is_a_cloudevent_that_names_its_line():
    assert len({(e["source"], e["id"]) for e in EVENTS}) == len(EVENTS)
    for e in EVENTS:
        assert e["specversion"] == "1.0" and e["type"] and e["source"]
        assert all(name.isalnum() and name == name.lower() for name in e)
        line = source_line(e)
        if "visit" in e["type"]:
            assert line["value"]["unitId"] == e["subject"]
            assert stamp(line["value"]["eventTime"]) == e["time"]
        elif "incident" in e["type"]:
            assert (line["value"]["incidentId"], line["value"]["status"]) == (e["subject"], e["data"]["status"])
        else:
            assert (line["key"]["unitId"], line["key"]["incidentId"]) == (e["subject"], e["data"]["incidentId"])
            assert (line["value"]["body"]["status"], line["value"]["bodyDigest"]) == (e["data"]["status"], e["data"]["bodyDigest"])


def test_no_record_of_forseti_is_left_out():
    named = {(e["sourcefile"], e["sourceline"]) for e in EVENTS}
    for path in SOURCES.rglob("*.jsonl"):
        for n, line in enumerate(lines(path), 1):
            if line["value"].get("type") != "progress":
                assert (path.relative_to(SOURCES).as_posix(), n) in named


def test_the_visits_are_those_of_the_scenario():
    got = {(e["subject"], e["data"]["station"], e["type"].split(".")[3], e["time"]) for e in EVENTS if "visit" in e["type"]}
    want = {(v["unit"], v["station"], word, stamp(T0 + v[key])) for v in SCENE["visits"] for word, key in (("arrived", "enter"), ("departed", "leave"))}
    assert got == want


def test_nothing_is_known_before_it_arrived():
    assert [e["knownat"] for e in EVENTS] == sorted(e["knownat"] for e in EVENTS)
    assert all(e["time"] <= e["knownat"] for e in EVENTS)
    arrived = {(e["subject"], e["data"]["revision"]): e["knownat"] for e in of("incident.revised")}
    for e in of("verdict.recorded"):
        assert e["knownat"] >= arrived[e["data"]["incidentId"], e["data"]["revision"]]


def test_forseti_said_what_the_scene_shows():
    assert final("inc-1") == ["001", "003", "005"]
    assert final("inc-2") == ["003", "005"]
    assert final("inc-3") == []
    before = {e["subject"][-3:] for e in of("verdict.recorded") if e["data"]["incidentId"] == "inc-3" and e["data"]["status"] == "affected-candidate"}
    assert before == {"002", "003", "006"}


def test_an_unknown_kind_of_record_stops_the_build(tmp_path):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = next((tmp_path / "s" / "forseti.affected").glob("*.jsonl"))
    rows = path.read_text(encoding="utf-8").splitlines()
    rows[0] = json.dumps({"key": {"unitId": "U"}, "value": {"delete": {}}})
    path.write_text("\n".join(rows) + "\n", encoding="utf-8")
    with pytest.raises(SystemExit, match="not supported"):
        build(tmp_path / "s", tmp_path / "out")
