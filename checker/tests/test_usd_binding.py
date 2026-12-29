"""usd_binding against two signed Bifrost registries copied into tests/fixtures/definition-revision.

``revised`` changes one definition (tool-model, used by nutrunner2 only); ``republished`` publishes
a new release without changing any definition. No USD library is needed.
"""

import dataclasses
import hashlib
import json
import shutil
from datetime import UTC, datetime
from pathlib import Path

import pytest

from checker import usd_binding
from checker.bifrost_head import HeadTrust, RegistryError, ReleaseRef
from checker.usd_binding import Expected, SceneBinding

FIXTURES = Path(__file__).parent / "fixtures" / "definition-revision"
SUMMARY = json.loads((FIXTURES / "summary.json").read_text(encoding="utf-8"))
BASE = ReleaseRef(**SUMMARY["cases"]["base"]["head"])
EQUIPMENT = ("nutrunner1", "nutrunner2", "station1", "station2", "station3")
# The pairs the current releases approve, written out here so that the tests do not read them from the file under test.
PRIMS = {"nutrunner1": "/World/Line2/Tools/Nutrunner1", "nutrunner2": "/World/Line2/Tools/Nutrunner2",
         "station1": "/World/Line2/Station1", "station2": "/World/Line2/Station2", "station3": "/World/Line2/Station3"}
BASE_DIR = "mappings/releases/line2-release/1.0.0"
# Inside the signed window of the fixtures. They expire on 2027-03-26, so no test reads the real clock.
NOW = datetime(2026, 12, 27, tzinfo=UTC)


KEYS = FIXTURES / "revised/registry/identity/authorized-keys.jsonl"


def write_trust(folder, publishers=("proposer",), approvers=("approver",), stream="line2", keys=KEYS):
    """The operator's own copy of the keys, outside the registry under test."""
    folder.mkdir(parents=True, exist_ok=True)
    shutil.copy(keys, folder / "keys.jsonl")
    document = {"authorizedKeys": "keys.jsonl", "streams": {stream: {"publishers": publishers, "approvers": approvers}}}
    (folder / "head-trust.json").write_text(json.dumps(document), encoding="utf-8")
    return HeadTrust(folder / "head-trust.json", folder / "trusted-heads.json", NOW)


@pytest.fixture
def judge(tmp_path):
    trust = write_trust(tmp_path / "trust")
    return lambda scene, registry, root: usd_binding.judge(scene, registry, Expected("line2", "line2-cell", root), trust)


def scene(prims=None, **changes):
    prims = tuple((p, e) for e, p in PRIMS.items()) if prims is None else tuple(prims)
    return dataclasses.replace(SceneBinding("2.0.0", "line2", "line2-cell", "line2-plant", BASE, prims, "0" * 64), **changes)


def swapped():
    swap = {"station2": "station3", "station3": "station2"}
    return [(path, swap.get(e, e)) for path, e in scene().prims]


def registry(case):
    return FIXTURES / case / "registry"


PBS = Path(__file__).parent / "fixtures" / "pbs-exit"
PLANT = Path(__file__).parent / "fixtures" / "plant"
ASSEMBLY = Path(__file__).parent / "fixtures" / "assembly"
ENDING = Path(__file__).parent / "fixtures" / "end-of-line"
PAINTING = Path(__file__).parent / "fixtures" / "paint-line"
MAKING = Path(__file__).parent / "fixtures" / "body-line"
PBS_HEAD = ReleaseRef(**json.loads((PBS / "summary.json").read_bytes())["head"])
STORE = {"pbs": "/Pbs/Exit", **{f"pbs-lane{n}": f"/Pbs/Lane{n}" for n in (1, 2, 3, 4)}, "pbs-lift1": "/Pbs/Lift1"}


@pytest.fixture
def store(tmp_path):
    """Judges the painted body store. None of its equipment has a target instance, only rows in an approved table."""
    trust = write_trust(tmp_path / "trust", keys=PBS / "registry/identity/authorized-keys.jsonl")
    def run(prims=None, root="pbs", scene_id="pbs-exit", **changes):
        bound = scene([(p, e) for e, p in (STORE if prims is None else prims).items()], scene_id=scene_id, authored_against=PBS_HEAD, **changes)
        return usd_binding.judge(bound, PBS / "registry", Expected("line2", scene_id, root), trust)
    return run


@pytest.fixture
def copied(tmp_path):
    shutil.copytree(registry("revised"), tmp_path / "registry")
    return tmp_path / "registry"


def codes(report):
    return [(f["code"].removeprefix("usd-binding."), f["equipmentInstanceId"]) for f in report["findings"]]


def statuses(report):
    return {e["equipmentInstanceId"]: e["status"] for e in report["equipment"]}


@pytest.mark.parametrize("folder", [FIXTURES, PBS, PLANT, ASSEMBLY, ENDING, PAINTING, MAKING], ids=lambda f: f.name)
def test_fixture_bytes_equal_their_pins(folder):
    lines = (folder / "SHA256SUMS").read_text(encoding="utf-8").splitlines()
    pins = {name.lstrip("*"): sha for sha, name in (line.split(None, 1) for line in lines)}
    files = {p.relative_to(folder).as_posix(): p for p in folder.rglob("*")
             if p.is_file() and p.name not in ("SHA256SUMS", "summary.json")}
    assert files.keys() == pins.keys()
    assert {n: hashlib.sha256(p.read_bytes()).hexdigest() for n, p in files.items()} == pins


def test_only_the_equipment_whose_definition_changed_is_reported(judge):
    report = judge(scene(), registry("revised"), "line2")
    assert (report["exitCode"], codes(report)) == (1, [("definition-changed", "nutrunner2")])
    assert statuses(report) == {**dict.fromkeys(EQUIPMENT, "match"), "nutrunner2": "definition-changed"}
    assert report["findings"][0]["primPaths"] == [PRIMS["nutrunner2"]]
    row, = [e for e in report["equipment"] if e["equipmentInstanceId"] == "nutrunner2"]
    assert [d["version"] for d in row["authoredDefinitions"] + row["currentDefinitions"]] == ["1.0.0", "1.1.0"]


def test_a_new_release_without_a_definition_change_matches(judge):
    report = judge(scene(), registry("republished"), "line2")
    assert (report["exitCode"], report["findings"]) == (0, [])
    assert report["current"]["version"] == "1.0.1"


def test_a_scene_authored_against_the_current_release_matches(judge):
    current = ReleaseRef(**SUMMARY["cases"]["revised"]["head"])
    assert judge(scene(authored_against=current), registry("revised"), "line2")["exitCode"] == 0


def test_removing_an_id_or_prim_is_reported_as_missing(judge):
    prims = [p for p in scene().prims if p[1] != "nutrunner2"]
    report = judge(scene(prims), registry("revised"), "line2")
    assert (report["exitCode"], codes(report)) == (1, [("equipment-missing", "nutrunner2")])


def test_a_smaller_scope_does_not_excuse_prims_the_table_lists(judge):
    assert judge(scene(), registry("republished"), "station1")["exitCode"] == 0
    prims = [p for p in scene().prims if p[1] in ("station1", "nutrunner1", "nutrunner2")]
    report = judge(scene(prims), registry("republished"), "station1")
    assert (report["exitCode"], codes(report)) == (1, [("equipment-missing", "station2"), ("equipment-missing", "station3")])


@pytest.mark.parametrize("root", ["no-such-equipment", ""])
def test_an_empty_scope_is_refused(judge, root):
    report = judge(scene(), registry("republished"), root)
    assert (report["exitCode"], codes(report)) == (1, [("scope-empty", None)])


def test_unknown_and_duplicate_ids_are_reported(judge):
    prims = [*scene().prims, ("/World/Extra", "press9"), ("/World/Copy", "station3")]
    report = judge(scene(prims), registry("republished"), "line2")
    assert codes(report) == [("equipment-unresolved", "press9"), ("equipment-duplicate", "station3"),
                             ("prim-mismatch", "station3")]


def test_equipment_without_a_target_instance_needs_a_row_too(judge):
    report = judge(scene([*scene().prims, ("/World/Line2", "line2")]), registry("republished"), "line2")
    assert (report["exitCode"], codes(report)) == (1, [("equipment-not-approved", "line2")])
    assert statuses(report)["line2"] == "no-definition"


def test_a_scene_binds_exactly_the_approved_pairs(judge):
    """station2 and station3 share a definition, so only the approved table can tell a swap."""
    straight, crossed = judge(scene(), registry("republished"), "line2"), judge(scene(swapped()), registry("republished"), "line2")
    assert (straight["exitCode"], straight["findings"]) == (0, [])
    assert (crossed["exitCode"], codes(crossed)) == (1, [("prim-mismatch", "station2"), ("prim-mismatch", "station3")])
    assert [f["primPaths"] for f in crossed["findings"]] == [[PRIMS["station3"]], [PRIMS["station2"]]]
    assert set(statuses(crossed).values()) == {"match"} and straight["approvedTable"] == crossed["approvedTable"]
    assert {e["equipmentInstanceId"]: e["primStatus"] for e in crossed["equipment"]} == {
        **dict.fromkeys(EQUIPMENT, "match"), "station2": "elsewhere", "station3": "elsewhere"}


def test_the_current_release_decides_not_the_authored_one(judge):
    """Both scenes name release 1.0.0. Release 1.2.0 approved the two stations the other way round."""
    assert judge(scene(swapped()), registry("rebound"), "line2")["exitCode"] == 0
    report = judge(scene(), registry("rebound"), "line2")
    assert (report["exitCode"], report["approvedTable"]["version"]) == (1, "1.1.0")


@pytest.mark.parametrize("change", [{"scene_id": "other-cell"}, {"scene_id": ""}, {"stream_id": "other"}])
def test_a_scene_cannot_choose_what_it_is_checked_against(judge, change):
    report = judge(scene(swapped(), **change), registry("republished"), "line2")
    assert (report["exitCode"], codes(report), report["sceneId"]) == (1, [("scene-mismatch", None)], "line2-cell")


def test_without_an_approved_table_nothing_matches(tmp_path):
    report = usd_binding.judge(scene(scene_id="hall"), registry("republished"), Expected("line2", "hall", "line2"), write_trust(tmp_path))
    assert (report["exitCode"], codes(report), report["approvedTable"]) == (2, [("table-missing", None)], None)
    assert {e["primStatus"] for e in report["equipment"]} == {"unverifiable"}


def test_a_prim_outside_the_table_is_reported(judge):
    prims = [p for p in scene().prims if p[1] != "station3"] + [("/World/Copy", "station3")]
    report = judge(scene(prims), registry("republished"), "line2")
    assert (report["exitCode"], codes(report)) == (1, [("prim-mismatch", "station3")])
    assert "/World/Copy is approved for nothing" in report["findings"][0]["detail"]


def test_a_table_that_covers_less_than_the_caller_asks_is_refused(judge, monkeypatch):
    """The same machine left out of the table and of the scene must not pass."""
    read = usd_binding._table
    def shorter(*args):
        table = read(*args)
        return dataclasses.replace(table, prims={e: p for e, p in table.prims.items() if e != "nutrunner2"})
    monkeypatch.setattr(usd_binding, "_table", shorter)
    prims = [p for p in scene().prims if p[1] != "nutrunner2"]
    report = judge(scene(prims), registry("republished"), "line2")
    assert (report["exitCode"], codes(report)) == (1, [("equipment-missing", "nutrunner2"), ("equipment-not-approved", "nutrunner2")])


def test_equipment_with_rows_and_no_target_instance_can_match(store):
    report = store()
    assert (report["exitCode"], report["findings"], report["approvedTable"]["version"]) == (0, [], "1.0.0")
    assert statuses(report) == dict.fromkeys(STORE, "no-definition")
    assert {e["primStatus"] for e in report["equipment"]} == {"match"}


@pytest.mark.parametrize(("change", "expected"), [
    ({"pbs-lift1": None}, [("equipment-missing", "pbs-lift1")]),
    ({"pbs-lane1": STORE["pbs-lane2"], "pbs-lane2": STORE["pbs-lane1"]}, [("prim-mismatch", "pbs-lane1"), ("prim-mismatch", "pbs-lane2")]),
    ({"pbs-lane5": "/Pbs/Lane5"}, [("equipment-unresolved", "pbs-lane5")]),
    ({"station1": "/Pbs/Station1"}, [("equipment-not-approved", "station1")]),
], ids=["lift left out", "lanes swapped", "unknown lane", "machine of another scene"])
def test_a_store_that_is_not_the_approved_one_is_refused(store, change, expected):
    report = store({e: p for e, p in (STORE | change).items() if p})
    assert (report["exitCode"], codes(report)) == (1, expected)


def test_a_table_does_not_answer_for_more_than_it_is_approved_for(store):
    """The site holds the line and the store. The table of the store says nothing about the line."""
    report = store(root="synthetic-site")
    assert report["exitCode"] == 1 and ("scope-mismatch", None) in codes(report)
    assert store(root="pbs-lane1")["exitCode"] == 0


@pytest.mark.parametrize("rule", usd_binding.SCENE_RULES)
def test_a_scene_may_be_written_for_either_rule(store, rule):
    assert store(rule_version=rule)["exitCode"] == 0


def test_the_line_still_matches_after_the_store_was_added(store):
    report = store(PRIMS, root="line2", scene_id="line2-cell")
    assert (report["exitCode"], report["head"]["headVersion"]) == (0, 3)


ROBOTS = {f"weld-robot{n}": f"/BodyShop/Robot{n}" for n in (1, 2, 3, 4)}
SHOPS = {"press-shop": ("press-line", {"press-cell": "/PressShop/Guard", "press1": "/PressShop/Press1"}),
         "body-shop": ("body-line", {"weld-cell": "/BodyShop/Cell"} | ROBOTS),
         "paint-shop": ("paint-line", {"paint-booth": "/PaintShop/Booth", "paint-oven": "/PaintShop/Oven"})}


@pytest.fixture
def shop(tmp_path):
    """Judges one of the shops before the assembly hall. Each has a table of its own."""
    head = ReleaseRef(**json.loads((PLANT / "summary.json").read_bytes())["head"])
    trust = write_trust(tmp_path / "trust", keys=PLANT / "registry/identity/authorized-keys.jsonl")
    def run(name, change=None, root=None, trust=trust):
        prims = tuple((p, e) for e, p in (SHOPS[name][1] | (change or {})).items() if p)
        return usd_binding.judge(scene(prims, scene_id=name, authored_against=head), PLANT / "registry", Expected("line2", name, root or SHOPS[name][0]), trust)
    return run


@pytest.mark.parametrize("name", SHOPS)
def test_every_shop_is_judged_against_its_own_table(shop, name):
    report = shop(name)
    assert (report["exitCode"], report["findings"], report["head"]["headVersion"]) == (0, [], 4)
    assert {e["primStatus"] for e in report["equipment"]} == {"match"}


@pytest.mark.parametrize(("change", "expected"), [
    ({"weld-robot1": ROBOTS["weld-robot2"], "weld-robot2": ROBOTS["weld-robot1"]}, [("prim-mismatch", "weld-robot1"), ("prim-mismatch", "weld-robot2")]),
    ({"weld-robot3": None}, [("equipment-missing", "weld-robot3")]),
    ({"weld-robot5": "/BodyShop/Robot5"}, [("equipment-unresolved", "weld-robot5")]),
    ({"press1": "/BodyShop/Press1"}, [("equipment-not-approved", "press1")]),
], ids=["robots swapped", "robot left out", "unknown robot", "machine of another shop"])
def test_a_body_shop_that_is_not_the_approved_one_is_refused(shop, change, expected):
    report = shop("body-shop", change)
    assert (report["exitCode"], codes(report)) == (1, expected)


@pytest.mark.parametrize(("root", "code"), [("press-line", "scope-empty"), ("synthetic-site", "scope-mismatch")])
def test_the_table_of_one_shop_does_not_answer_for_another(shop, root, code):
    report = shop("body-shop", root=root)
    assert report["exitCode"] == 1 and (code, None) in codes(report)


def test_a_shop_is_not_judged_after_its_head_expired(shop, tmp_path):
    trust = write_trust(tmp_path / "late", keys=PLANT / "registry/identity/authorized-keys.jsonl")
    report = shop("press-shop", trust=dataclasses.replace(trust, now=trust.now.replace(year=2028)))
    assert report["exitCode"] == 2 and report["equipment"] == []


DOOR_LINE = {"door-station1": "/DoorLine/Station1"}


@pytest.mark.parametrize(("root", "bound", "code", "expected"), [
    ("door-line", DOOR_LINE, 0, []),
    ("door-line", {}, 1, [("equipment-missing", "door-station1")]),
    ("line2", DOOR_LINE, 1, None),
], ids=["door line", "station left out", "line in place of the door line"])
def test_the_door_line_has_a_table_of_its_own(tmp_path, root, bound, code, expected):
    head = ReleaseRef(**json.loads((ASSEMBLY / "summary.json").read_bytes())["head"])
    trust = write_trust(tmp_path / "trust", keys=ASSEMBLY / "registry/identity/authorized-keys.jsonl")
    prims = tuple((p, e) for e, p in bound.items())
    trust = dataclasses.replace(trust, now=datetime.fromisoformat("2026-12-29T06:30:00Z"))  # its head was signed that day
    report = usd_binding.judge(scene(prims, scene_id="door-line", authored_against=head), ASSEMBLY / "registry", Expected("line2", "door-line", root), trust)
    assert report["exitCode"] == code and (expected is None or codes(report) == expected)


def _republish(root, change):
    """Rewrites release 1.0.1 so that its hash chain holds again; only the head's signature no longer covers it."""
    folder = root / "mappings/releases/line2-release/1.0.1"
    change(folder / "payload")
    sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
    release = json.loads((folder / "release.json").read_bytes())
    listed = {e["path"]: e for e in release["files"]}
    for path in (p.relative_to(folder).as_posix() for p in (folder / "payload").rglob("*") if p.is_file()):
        listed.setdefault(path, {"path": path})["sha256"] = sha(folder / path)
    release["files"], release["proposalSha256"] = list(listed.values()), sha(folder / "payload/proposal.json")
    (folder / "release.json").write_text(json.dumps(release), encoding="utf-8")
    return ReleaseRef("line2-release", "1.0.1", sha(folder / "release.json"))


def _read(root, change):
    return usd_binding.read_release(root, _republish(root, change), "line2", "line2-plant")


def test_an_evidence_file_cannot_pass_as_an_approved_document(tmp_path):
    """An approved release may carry JSON evidence, and that JSON may call itself a table."""
    shutil.copytree(registry("republished"), tmp_path / "r")
    def claim(payload):
        table = json.loads((payload / "scene-bindings/line2-cell.json").read_bytes())
        (payload / "data/claim.json").write_text(json.dumps({**table, "id": "claimed"}), encoding="utf-8")
    assert list(_read(tmp_path / "r", claim).tables) == ["line2-cell"]


@pytest.mark.parametrize("change", [
    lambda t: t["prims"].append({"primPath": "/World/Copy", "equipmentInstanceId": "station3"}),
    lambda t: t["prims"][0].update(primPath=t["prims"][1]["primPath"]),
    lambda t: t["equipmentRef"].update(version="9.0.0"),
], ids=["equipment-twice", "prim-twice", "other-hierarchy"])
def test_a_table_that_is_not_one_to_one_is_refused(tmp_path, change):
    shutil.copytree(registry("republished"), tmp_path / "r")
    def edit(payload):
        path = payload / "scene-bindings/line2-cell.json"
        table = json.loads(path.read_bytes())
        change(table)
        path.write_text(json.dumps(table), encoding="utf-8")
        proposal = json.loads((payload / "proposal.json").read_bytes())
        entry, = [e for e in proposal["files"] if e["kind"] == "scene-binding"]
        entry["sha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
        (payload / "proposal.json").write_text(json.dumps(proposal), encoding="utf-8")
    with pytest.raises(RegistryError, match="one-to-one"):
        _read(tmp_path / "r", edit)


def test_an_unreadable_authored_release_never_yields_a_match(judge, copied):
    shutil.rmtree(copied / BASE_DIR)
    report = judge(scene(scene().prims[1:]), copied, "line2")
    assert report["exitCode"] == 2
    assert codes(report) == [("authored-release-unreadable", None), ("equipment-missing", "nutrunner1")]
    assert set(statuses(report).values()) == {"missing", "unverifiable"}


@pytest.mark.parametrize("path", ["release.json", "payload/semantics/tool.json", "payload/data/manual-line2.txt"])
def test_an_altered_file_of_the_authored_release_is_unverifiable(judge, copied, path):
    file = copied / BASE_DIR / path
    file.write_bytes(file.read_bytes() + b" ")
    report = judge(scene(), copied, "line2")
    assert (report["exitCode"], codes(report)) == (2, [("authored-release-unreadable", None)])


def test_an_altered_current_release_is_unverifiable(judge, copied):
    file = copied / "mappings/releases/line2-release/1.1.0/payload/targets/station1.json"
    file.write_bytes(file.read_bytes().replace(b"Station 1", b"Station 9"))
    report = judge(scene(), copied, "line2")
    assert (report["exitCode"], codes(report), report["equipment"]) == (2, [("current-release-unreadable", None)], [])


@pytest.mark.parametrize("change", [
    {"hierarchy_id": "other"}, {"rule_version": "1.0.0"},
    {"authored_against": dataclasses.replace(BASE, version="../1.0.0")},
    {"authored_against": dataclasses.replace(BASE, sha256="0" * 64)},
])
def test_scene_values_that_do_not_resolve_are_unverifiable(judge, change):
    assert judge(scene(**change), registry("republished"), "line2")["exitCode"] == 2


def test_the_report_is_json(judge):
    report = judge(scene(), registry("revised"), "line2")
    assert json.loads(json.dumps(report)) == report
