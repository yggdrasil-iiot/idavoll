"""The exporter must refuse a scene whose other layers change the binding, and its output must be repeatable."""

import json
import shutil

import pytest
from pxr import Sdf, Usd, UsdGeom

from scene.assembly import ASSEMBLY_MACHINES
from scene.body_line import BODY_MACHINES
from scene.body_store import STORE_MACHINES
from scene.building import ASSEMBLY, BODY_LINE, BUILDINGS, ROOM, missing_parts
from scene.export import BINDINGS, OUT, SHOP_LAYERS, SHOP_OUT, ExportError, export, export_bodies, export_car_parts, export_cars, export_shop, index_bytes
from scene.end_of_line import END_MACHINES
from scene.kit import MATERIALS
from scene.paint_line import PAINT_MACHINES
from scene.shops import SHOP_MACHINES

TOOL2 = "/World/Line2/Tools/Nutrunner2"
ID = "yggdrasil:equipmentInstanceId"


def build(tmp_path, change=lambda stage: None):
    """A binding layer as it is, under a stronger layer that change() writes to."""
    binding = tmp_path / "line2.usda"
    shutil.copyfile(BINDINGS["line2-cell"], binding)
    root = Sdf.Layer.CreateNew(str(tmp_path / "root.usda"))
    root.subLayerPaths = ["./line2.usda"]
    root.defaultPrim = "World"
    root.Save()
    stage = Usd.Stage.Open(root)
    UsdGeom.SetStageUpAxis(stage, UsdGeom.Tokens.y)
    UsdGeom.SetStageMetersPerUnit(stage, 1)
    change(stage)
    root.Save()
    return export(tmp_path / "root.usda", {"line2-cell": binding}, baked=False)


def test_the_committed_index_is_current():
    """The GLB is not committed; the index pins the bytes every machine must build."""
    index = export()[1] | export_cars()[1]
    assert (OUT / "hall.json").read_bytes() == index_bytes(index)


def test_two_builds_give_the_same_bytes():
    """The index test repeats a build with baked light, usually on another machine than the one that wrote the index."""
    assert export(baked=False) == export(baked=False)


def test_an_unchanged_layer_is_accepted(tmp_path):
    _, index = build(tmp_path)
    assert [len(b["equipment"]) for b in index["bindings"]] == [5]


@pytest.mark.parametrize(("change", "code"), [
    (lambda s: s.GetPrimAtPath(TOOL2).GetAttribute(ID).Set("nutrunner1"), "id-changed"),
    (lambda s: s.GetPrimAtPath(TOOL2).GetAttribute("xformOp:translate").Set((0, 0, 0)), "moved"),
], ids=["id", "position"])
def test_a_scene_that_changes_the_binding_is_not_exported(tmp_path, change, code):
    """Every such change is tried in checker/tests/test_composition.py; here it must stop the export."""
    with pytest.raises(ExportError, match=code):
        build(tmp_path, change)


def test_the_skid_keeps_its_floats():
    """The viewer draws moving skids from the geometry alone, so a scale on their node would be lost."""
    glb, _ = export(baked=False)
    document = json.loads(glb[20:20 + int.from_bytes(glb[12:16], "little")])
    kinds = {mesh["name"]: {document["accessors"][p["attributes"]["POSITION"]]["componentType"] for p in mesh["primitives"]} for mesh in document["meshes"]}
    assert kinds["Skid"] == {5126}
    assert 5122 in kinds["/World/Line2/Tools/Nutrunner1"]


def test_the_hall_stays_within_its_draw_budget():
    """A frame that redraws the shadows draws most meshes twice, and the plan allows 300 draw calls with the cars in it."""
    glb, _ = export(baked=False)
    document = json.loads(glb[20:20 + int.from_bytes(glb[12:16], "little")])
    drawn = [len(document["meshes"][node["mesh"]]["primitives"]) for node in document["nodes"] if "mesh" in node]
    assert sum(drawn) <= 115


def test_a_machine_is_a_few_draw_calls_and_carries_its_light_by_itself():
    """Its colours are per vertex. The viewer needs the light without them to draw a machine in one colour."""
    glb, _ = export(baked=False)
    document = json.loads(glb[20:20 + int.from_bytes(glb[12:16], "little")])
    machines = {node["name"]: document["meshes"][node["mesh"]]["primitives"] for node in document["nodes"] if node["name"].endswith("Body")}
    assert len(machines) == 11 and max(map(len, machines.values())) <= 5
    assert {document["accessors"][p["attributes"]["COLOR_0"]]["type"] for parts in machines.values() for p in parts} == {"VEC4"}


@pytest.mark.parametrize("name", SHOP_LAYERS)
def test_a_shop_is_what_its_index_says_and_stays_within_its_budget(name):
    glb, index = export_shop(name)
    if name == ASSEMBLY:
        index |= export_car_parts()[1]
    if name == BODY_LINE:
        index |= export_bodies()[1]
    assert (SHOP_OUT / f"{name}.json").read_bytes() == index_bytes(index)
    document = json.loads(glb[20:20 + int.from_bytes(glb[12:16], "little")])
    drawn = [len(document["meshes"][node["mesh"]]["primitives"]) for node in document["nodes"] if "mesh" in node]
    assert sum(drawn) <= 115


def test_shops_use_only_parts_and_materials_that_exist():
    assert missing_parts() == set()
    for building in BUILDINGS:
        assert {material for looks in building.kit().values() for material in looks} <= set(MATERIALS)
        bound = tuple(p.rsplit("/", 1)[0] for p in building.placeholders)
        assert {parent for _, parent, *_ in building.placements()} == {ROOM, *bound}
        assert all((part in SHOP_MACHINES | ASSEMBLY_MACHINES | END_MACHINES | PAINT_MACHINES | BODY_MACHINES | STORE_MACHINES | {"Station": None, "Nutrunner": None, "Transfer": None, "Lift": None}) == (parent != ROOM) for part, parent, *_ in building.placements() if part not in ("FencePanel", "LightCurtain", "LineRobot", "LineRobotHigh", "LaneBed", "RollerBed"))
