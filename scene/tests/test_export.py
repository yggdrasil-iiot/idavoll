"""The exporter must refuse a scene whose other layers change the binding, and its output must be repeatable."""

import json
import shutil

import pytest
from pxr import Sdf, Usd

from scene.export import BINDING, OUT, STAGE, ExportError, export, export_car, index_bytes

TOOL2 = "/World/Line2/Tools/Nutrunner2"
ID = "yggdrasil:equipmentInstanceId"


def build(tmp_path, change=lambda stage: None):
    """The binding layer as it is, under a stronger layer that change() writes to."""
    binding = tmp_path / "line2.usda"
    shutil.copyfile(BINDING, binding)
    root = Sdf.Layer.CreateNew(str(tmp_path / "root.usda"))
    root.subLayerPaths = ["./line2.usda"]
    root.defaultPrim = "World"
    root.Save()
    stage = Usd.Stage.Open(root)
    change(stage)
    root.Save()
    return export(tmp_path / "root.usda", binding, baked=False)


def test_the_committed_index_is_current():
    """The GLB is not committed; the index pins the bytes every machine must build."""
    index = export()[1] | export_car()[1]
    assert (OUT / "hall.json").read_bytes() == index_bytes(index)


def test_two_builds_give_the_same_bytes():
    """The index test repeats a build with baked light, usually on another machine than the one that wrote the index."""
    assert export(baked=False) == export(baked=False)


def test_an_unchanged_layer_is_accepted(tmp_path):
    _, index = build(tmp_path)
    assert len(index["equipment"]) == 5


def _set(path, name, value):
    return lambda stage: stage.GetPrimAtPath(path).GetAttribute(name).Set(value)


def _add_id(stage):
    stage.DefinePrim("/World/Extra", "Xform").CreateAttribute(ID, Sdf.ValueTypeNames.String).Set("station9")


@pytest.mark.parametrize(("change", "message"), [
    (_set(TOOL2, ID, "nutrunner1"), "changes the equipment id"),
    (_set(TOOL2, "xformOp:translate", (0, 0, 0)), "moves"),
    (_set("/World", "yggdrasil:authoredRelease:version", "9.0.0"), "authored against"),
    (_add_id, "adds or removes"),
    (lambda s: s.GetPrimAtPath(TOOL2).SetActive(False), "without anything to draw"),
    (lambda s: s.GetPrimAtPath(TOOL2).CreateAttribute("visibility", Sdf.ValueTypeNames.Token).Set("invisible"),
     "without anything to draw"),
], ids=["id", "position", "release", "second id", "inactive", "hidden"])
def test_a_stronger_layer_cannot_change_the_binding(tmp_path, change, message):
    with pytest.raises(ExportError, match=message):
        build(tmp_path, change)


def test_the_judged_layer_must_be_part_of_the_scene(tmp_path):
    other = tmp_path / "line2.usda"
    shutil.copyfile(BINDING, other)
    with pytest.raises(ExportError, match="is not a layer"):
        export(STAGE, other)


def test_the_skid_keeps_its_floats():
    """The viewer draws moving skids from the geometry alone, so a scale on their node would be lost."""
    glb, _ = export(baked=False)
    document = json.loads(glb[20:20 + int.from_bytes(glb[12:16], "little")])
    kinds = {mesh["name"]: {document["accessors"][p["attributes"]["POSITION"]]["componentType"] for p in mesh["primitives"]} for mesh in document["meshes"]}
    assert kinds["Skid"] == {5126}
    assert 5122 in kinds["/World/Line2/Tools/Nutrunner2"]


def test_the_hall_stays_within_its_draw_budget():
    """A frame that redraws the shadows draws a mesh twice, and the plan allows 300 draw calls."""
    glb, _ = export(baked=False)
    document = json.loads(glb[20:20 + int.from_bytes(glb[12:16], "little")])
    assert sum(len(mesh["primitives"]) for mesh in document["meshes"]) <= 150
