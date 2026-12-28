"""The records behind the scenes of undeclared traffic, the blocked lane and the changed definition, and the steps of the videos."""

import json
import re
import shutil

import pytest

from replay import definition, drift, traffic
from replay.build import OUT, ROOT
from replay.collect import lines
from video.record import script


@pytest.mark.parametrize(("module", "name"), [(traffic, "traffic"), (drift, "drift")])
def test_the_committed_replay_is_what_the_sources_give(tmp_path, module, name):
    module.build(out=tmp_path)
    for file in (f"{name}.jsonl", f"{name}.manifest.json"):
        assert (tmp_path / file).read_bytes() == (OUT / file).read_bytes()


@pytest.mark.parametrize(("module", "name", "old", "new"), [(traffic, "traffic.json", b"10.20.9.77", b"10.20.2.30"), (traffic, "huginn-declared.txt", b"HIGH", b"LOW"),
                                                            (drift, "difference.json", b"pbs-lane3", b"pbs-lane2")])
def test_a_changed_recording_is_refused(tmp_path, module, name, old, new):
    shutil.copytree(module.SOURCES, tmp_path / "s")
    path = tmp_path / "s" / name
    path.write_bytes(path.read_bytes().replace(old, new))
    with pytest.raises(SystemExit, match=name):
        module.build(tmp_path / "s", tmp_path / "out")


def test_the_undeclared_requests_are_the_ones_huginn_reported():
    report = (traffic.SOURCES / "huginn-declared.txt").read_text(encoding="utf-8")
    reported = re.findall(r"\[(\w+)\] ([\d.]+):\d+ \S+ \S+\s+MODBUS_TCP (\w+)\s+(\S+)", report)
    told = [e["data"] for e in lines(OUT / "traffic.jsonl") if e["type"].endswith(".traffic.seen.v1")]
    assert sorted(reported) == sorted((d["severity"], d["from"], d["access"], d["object"]) for d in told if not d["declared"])
    assert len(reported) == 3 and len(told) == 12


def test_the_twin_reports_only_the_lane_that_was_blocked():
    events = lines(OUT / "drift.jsonl")
    changed = {e["subject"] for e in events if e["type"].endswith(".store.changed.v1")}
    found = [f["equipment"] for e in events if e["type"].endswith(".store.compared.v1") for f in e["data"]["findings"]]
    assert set(found) == changed == {"synthetic-site:pbs:pbs-lane3"}


def test_the_committed_change_is_what_the_two_releases_say(tmp_path):
    record = definition.build(tmp_path / "change.json")
    assert (tmp_path / "change.json").read_bytes() == definition.OUT.read_bytes()
    assert [r["version"] for r in record["releases"]] == ["1.0.0", "1.1.0"]


def test_a_definition_that_a_release_does_not_have_is_refused():
    with pytest.raises(SystemExit, match="is not in"):
        definition.definition({"id": "line2-release", "version": "1.0.0"}, {"id": "tool-model", "version": "1.1.0"})


SCENES = json.loads((ROOT / "src" / "scenes.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("scene", [name for name, s in SCENES.items() if "video" in s])
def test_a_video_is_short_and_its_steps_are_in_order(scene):
    length, steps = script(scene)
    assert 25 <= length <= 35
    shown = [s["second"] for s in steps if "title" in s] + [length]
    assert all(b - a >= 0.6 for a, b in zip(shown, shown[1:]))


def test_five_scenes_have_a_video():
    assert {name for name, s in SCENES.items() if "video" in s} == {"write", "definition", "quality", "communication", "drift"}
