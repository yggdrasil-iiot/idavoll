"""The published replay of the run of E25 against what the gate recorded, and every link of a verdict."""

import json
import shutil
from hashlib import sha256

import pytest

from replay.build import OUT
from replay.cell import AFFECTED, INCIDENTS, RECORDS, SOURCES, VISITS, build
from replay.collect import lines

EVENTS = lines(OUT / "cell.jsonl")
CAR = "UNIT000000000000{}".format


def of(kind):
    return [e for e in EVENTS if e["type"].endswith(f".{kind}.v1")]


def renamed(folder):
    """Makes recording.json agree with the changed files, so that only the links between them can tell."""
    path = folder / "recording.json"
    recording = json.loads(path.read_text(encoding="utf-8"))
    recording["files"] = {name: sha256((folder / name).read_bytes()).hexdigest() for name in recording["files"]}
    path.write_text(json.dumps(recording), encoding="utf-8")


def test_the_committed_replay_is_what_the_sources_give(tmp_path):
    build(out=tmp_path)
    for name in ("cell.jsonl", "cell.manifest.json"):
        assert (tmp_path / name).read_bytes() == (OUT / name).read_bytes()


def test_a_changed_file_is_refused(tmp_path):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / VISITS
    path.write_bytes(path.read_bytes().replace(b"V1-arrive", b"V9-arrive"))
    with pytest.raises(SystemExit, match="is not the file that E25 recorded"):
        build(tmp_path / "s", tmp_path / "out")


@pytest.mark.parametrize(("name", "old", "new", "told"), [
    ("definitions/recipe/tool-model/1.0.0/recipe-setpoints.yaml", b"Torque", b"Torqua", "is not the definition of"),
    ("registry/mappings/releases/line2-rules/1.1.0/payload/attribution-rules/0.json", b"40000", b"40001", "is not the attribution rule"),
    ("registry/mappings/releases/line2-rules/1.1.0/payload/impact-rules/0.json", b'"1.1.0"', b'"1.1.1"', "is not the impact rule"),
    ("registry/mappings/releases/line2-rules/1.1.0/release.json", b"line2-rules", b"line3-rules", "is not the release"),
    ("registry/mappings/heads/line2-quality.json", b"1.1.0", b"1.1.1", "is not the head"),
    ("registry/mappings/head-attestations/line2-quality.dsse.json", b"keyid", b"keyed", "is not the attestation"),
    (AFFECTED, b"equipment-activity", b"equipment-activitz", "names other verdicts"),
    ("capture/manifest.json", b"batches", b"batchez", "names another capture"),
    (VISITS, b"V1-arrive", b"V9-arrive", "is not what was captured"),
    (INCIDENTS, b"tool-check-failed", b"tool-check-faileD", "is not what was captured"),
    ("basis.jsonl", b'"observedPeriods":25', b'"observedPeriods":24', "does not have the digest it names"),
    ("history/history.jsonl", b"not-in-ledger", b"explained", "the history that its manifest names"),
    ("ledger/**/*.jsonl", b'"denied"', b'"applied"', "the ledger that is kept here"),
])
def test_a_broken_link_is_refused(tmp_path, name, old, new, told):
    shutil.copytree(SOURCES, tmp_path / "s")
    [path] = (tmp_path / "s").glob(name)
    before = path.read_bytes()
    assert old in before
    path.write_bytes(before.replace(old, new))
    renamed(tmp_path / "s")
    with pytest.raises(SystemExit, match=told):
        build(tmp_path / "s", tmp_path / "out")


def test_a_cited_record_that_is_missing_is_refused(tmp_path):
    shutil.copytree(SOURCES, tmp_path / "s")
    path = tmp_path / "s" / "basis.jsonl"
    path.write_text("".join(path.read_text(encoding="utf-8").splitlines(keepends=True)[1:]), encoding="utf-8", newline="\n")
    renamed(tmp_path / "s")
    with pytest.raises(SystemExit, match="cites a work record that is not there"):
        build(tmp_path / "s", tmp_path / "out")


def test_every_verdict_is_the_one_of_its_line():
    record = lines(SOURCES / AFFECTED)
    assert len(of("verdict.recorded")) == sum(line["key"] is not None for line in record)
    for e in of("verdict.recorded"):
        row = record[e["sourceline"] - 1]
        assert (e["subject"], e["data"]["status"], e["data"]["reason"]) == (row["key"]["unitId"], row["value"]["body"]["status"], row["value"]["body"]["reason"])
        assert [w["sha256"] for w in e["data"]["works"]] == [b["bodyDigest"] for b in row["value"]["body"]["basis"]]
        assert all(w["file"] == RECORDS for w in e["data"]["works"])


def test_the_first_car_leaves_and_the_third_stays():
    told = {}
    for e in of("verdict.recorded"):
        told.setdefault(e["subject"], []).append((e["data"]["status"], len(e["data"]["works"])))
    assert (told[CAR(1)][0], told[CAR(1)][-1]) == (("affected-candidate", 1), ("not-affected-within-scope", 0))
    assert told[CAR(2)][-1][0] == "not-affected-within-scope"
    assert told[CAR(3)][-1] == ("affected-candidate", 1)


def test_the_run_is_known_only_after_its_verdicts():
    [run] = of("run.completed")
    assert {e["data"]["runId"] for e in of("verdict.recorded")} == {run["subject"]}
    # What Bifrost says of the changes comes last of all.
    assert all(e["knownat"] <= run["knownat"] for e in EVENTS if not e["type"].endswith(".tag.judged.v1"))
    assert len(run["data"]["definitions"]) == 5
    captured = {k: v for k, v in run["data"]["captured"]["messages"].items()}
    assert captured["mfg.occupancy"] == len(lines(SOURCES / VISITS)) and captured["quality.incidents"] == len(lines(SOURCES / INCIDENTS))
