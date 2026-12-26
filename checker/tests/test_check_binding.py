"""check_binding end to end: real .usda files, the command line, and the report it writes."""

import hashlib
import json

import pytest
from pxr import Sdf, Usd, UsdGeom

from checker.check_binding import EQUIPMENT, bind_equipment, main, write_scene_values
from checker.tests.test_usd_binding import BASE, NOW, PRIMS, codes, registry, write_trust

GOLDEN = {prim: e for e, prim in PRIMS.items()}


def build(path, bindings=GOLDEN, edit=None):
    stage = Usd.Stage.CreateInMemory()
    world = UsdGeom.Xform.Define(stage, "/World").GetPrim()
    stage.SetDefaultPrim(world)
    write_scene_values(world, "line2", "line2-cell", "line2-plant", BASE)
    for prim, equipment_id in bindings.items():
        bind_equipment(UsdGeom.Cube.Define(stage, prim).GetPrim(), equipment_id)
    if edit:
        edit(stage)
    stage.GetRootLayer().Export(str(path))
    return path


def run(tmp_path, case="revised", scene=None, **kwargs):
    scene = scene or build(tmp_path / "scene.usda", **kwargs)
    out = tmp_path / "usd-binding-report.json"
    trust = write_trust(tmp_path / "trust")
    code = main([str(scene), "--registry", str(registry(case)), "--stream", "line2", "--scene-id", "line2-cell",
                 "--scope-root", "line2", "--out", str(out),
                 "--head-trust", str(trust.trust_file), "--trusted-heads", str(trust.state_file)], now=NOW)
    report = json.loads(out.read_text(encoding="utf-8"))
    assert report["exitCode"] == code
    return code, report


def test_only_nutrunner2_is_refused_after_the_revision(tmp_path):
    code, report = run(tmp_path)
    assert (code, codes(report)) == (1, [("definition-changed", "nutrunner2")])
    assert report["findings"][0]["primPaths"] == [PRIMS["nutrunner2"]]
    assert report["sceneSha256"] == hashlib.sha256((tmp_path / "scene.usda").read_bytes()).hexdigest()


def test_the_same_scene_matches_a_release_that_changed_no_definition(tmp_path):
    assert run(tmp_path, "republished")[0] == 0


def test_the_attributes_are_custom_uniform_strings(tmp_path):
    text = build(tmp_path / "scene.usda").read_text(encoding="utf-8")
    assert 'custom uniform string yggdrasil:equipmentInstanceId = "nutrunner2"' in text
    assert f'custom uniform string yggdrasil:authoredRelease:sha256 = "{BASE.sha256}"' in text


def test_a_deactivated_prim_still_counts(tmp_path):
    def edit(stage):
        bind_equipment(stage.DefinePrim("/World/Hidden"), "station1")
        stage.GetPrimAtPath("/World/Hidden").SetActive(False)
    code, report = run(tmp_path, "republished", edit=edit)
    assert (code, codes(report)) == (1, [("equipment-duplicate", "station1"), ("prim-mismatch", "station1")])


def test_a_scene_with_two_ids_swapped_is_refused(tmp_path):
    swapped = {**GOLDEN, PRIMS["station2"]: "station3", PRIMS["station3"]: "station2"}
    code, report = run(tmp_path, "republished", bindings=swapped)
    assert (code, codes(report)) == (1, [("prim-mismatch", "station2"), ("prim-mismatch", "station3")])


@pytest.mark.parametrize("edit, code", [
    (lambda p: p.GetAttribute("yggdrasil:bindingRuleVersion").Set("1.0.0"), 2),
    (lambda p: p.RemoveProperty("yggdrasil:sceneId"), 2),
    (lambda p: p.GetAttribute("yggdrasil:sceneId").Set("other-cell"), 1),
], ids=["older-rule", "no-scene-id", "other-scene-id"])
def test_a_swapped_scene_cannot_talk_its_way_out(tmp_path, edit, code):
    swapped = {**GOLDEN, PRIMS["station2"]: "station3", PRIMS["station3"]: "station2"}
    assert run(tmp_path, "republished", bindings=swapped, edit=lambda s: edit(s.GetPrimAtPath("/World")))[0] == code


def _other(stage):
    return stage.DefinePrim("/World/Other")


def _variant(stage):
    variants = _other(stage).GetVariantSets().AddVariantSet("look")
    variants.AddVariant("a")


@pytest.mark.parametrize("edit", [
    lambda s: s.GetRootLayer().subLayerPaths.append("other.usda"),
    lambda s: _other(s).GetReferences().AddReference("other.usda"),
    lambda s: _other(s).GetReferences().AddInternalReference("/World/Line2"),
    lambda s: _other(s).GetPayloads().AddPayload("other.usda"),
    lambda s: _other(s).GetInherits().AddInherit("/World/Line2"),
    _variant,
    lambda s: s.ClearDefaultPrim(),
    lambda s: s.GetPrimAtPath("/World").RemoveProperty("yggdrasil:streamId"),
    lambda s: _other(s).CreateAttribute(EQUIPMENT, Sdf.ValueTypeNames.Int).Set(3),
    lambda s: s.GetPrimAtPath("/World/Line2/Station1").GetAttribute(EQUIPMENT).Set("station2", 1.0),
], ids=["sublayer", "reference", "internal-reference", "payload", "inherit", "variant", "no-default-prim",
        "no-stream", "not-a-string", "time-sampled"])
def test_scenes_that_are_not_one_plain_layer_are_unverifiable(tmp_path, edit):
    code, report = run(tmp_path, "republished", edit=edit)
    assert (code, codes(report)) == (2, [("scene-unreadable", None)])


@pytest.mark.parametrize("raw", [b"", b"#usda 1.0\n(", b"PXR-USDC\x00\x01", b"#usda 1.0\n\xff"])
def test_bytes_that_are_not_a_scene_are_unverifiable(tmp_path, raw):
    scene = tmp_path / "bad.usda"
    scene.write_bytes(raw)
    assert run(tmp_path, scene=scene)[0] == 2


def test_a_missing_scene_is_unverifiable(tmp_path):
    code, report = run(tmp_path, scene=tmp_path / "absent.usda")
    assert (code, report["sceneSha256"]) == (2, None)
