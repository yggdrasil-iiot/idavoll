"""Every way in which a composed scene or its GLB may say something else than the judged layers, tried one at a time.

The scene is a small one: two binding layers with a machine each under a root layer, and a GLB written by hand. The real
scene is checked in CI with check_composition. What must pass is tried too: a check that refuses everything finds nothing.
"""
from __future__ import annotations

import hashlib
import json
import struct

import pytest
from pxr import Sdf, Usd, UsdGeom

from checker.check_binding import EQUIPMENT, bind_equipment, write_scene_values
from checker.bifrost_head import ReleaseRef
from checker.check_composition import main
from checker.composition import Judged, judge

A, B = "/World/Press", "/Store/Lane"
IDENTITY = {"translation": [0, 0, 0], "rotation": [0, 0, 0, 1], "scale": [1, 1, 1]}


def sha(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def glb_bytes(document: dict) -> bytes:
    text = json.dumps(document).encode()
    text += b" " * (-len(text) % 4)
    return struct.pack("<4sII", b"glTF", 2, 20 + len(text)) + struct.pack("<I4s", len(text), b"JSON") + text


class Scene:
    """Files on disk, with the hashes set right again after a change unless a test says otherwise."""

    def __init__(self, folder):
        self.folder, self.root, self.glb_file, self.index_file = folder, folder / "root.usda", folder / "hall.glb", folder / "hall.json"
        for name, path, machine, at in (("line", A, "press1", (2, 0, 1)), ("store", B, "lane1", (-4, 0, 3))):
            stage = Usd.Stage.CreateNew(str(folder / f"{name}.usda"))
            UsdGeom.SetStageUpAxis(stage, UsdGeom.Tokens.y)
            UsdGeom.SetStageMetersPerUnit(stage, 1)
            top = stage.DefinePrim("/" + path.split("/")[1], "Xform")
            stage.SetDefaultPrim(top)
            write_scene_values(top, "plant", name, "plant", ReleaseRef("r", "1.0.0", "0" * 64))
            prim = UsdGeom.Xform.Define(stage, path)
            prim.AddTranslateOp().Set(at)
            bind_equipment(prim.GetPrim(), machine)
            UsdGeom.Cube.Define(stage, f"{path}/Box")
            stage.GetRootLayer().Save()
        layer = Sdf.Layer.CreateNew(str(self.root))
        layer.subLayerPaths = ["./line.usda", "./store.usda"]
        layer.defaultPrim = "World"
        layer.Save()
        with self.stage() as stage:
            UsdGeom.SetStageUpAxis(stage, UsdGeom.Tokens.y)
            UsdGeom.SetStageMetersPerUnit(stage, 1)
        self.glb = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0, 1, 4]}],
                    "nodes": [{"name": "Press", "extras": {"primPath": A}, **IDENTITY, "translation": [2, 0, 1], "children": [2]},
                              {"name": "Lane", "extras": {"primPath": B}, **IDENTITY, "translation": [-4, 0, 3], "children": [3]},
                              {"name": "PressBody", "mesh": 0, "scale": [0.001] * 3}, {"name": "LaneBody", "mesh": 0}, {"name": "Floor", "mesh": 0}],
                    "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}], "accessors": [{"count": 3}]}
        self.seal()

    def stage(self):
        class Editing:
            def __enter__(inner):
                inner.stage = Usd.Stage.Open(Sdf.Layer.FindOrOpen(str(self.root)))
                return inner.stage

            def __exit__(inner, *_):
                inner.stage.GetRootLayer().Save()
        return Editing()

    def seal(self) -> None:
        """Writes the GLB, the index and the binding reports for what the layers are now."""
        self.glb_file.write_bytes(glb_bytes(self.glb))
        rows = {"line": (A, "press1"), "store": (B, "lane1")}
        self.index = {"kind": "idavoll-scene", "formatVersion": 2, "glbSha256": sha(self.glb_file.read_bytes()),
                      "bindings": [{"sceneId": s, "layerSha256": sha((self.folder / f"{s}.usda").read_bytes()),
                                    "equipment": [{"primPath": p, "equipmentInstanceId": e}]} for s, (p, e) in rows.items()]}
        self.write_index()
        for s in rows:
            self.write_report(s)

    def write_index(self) -> None:
        self.index_file.write_text(json.dumps(self.index), encoding="utf-8")

    def write_report(self, name: str, **changes) -> None:
        report = {"kind": "usd-binding-report", "sceneId": name, "sceneSha256": sha((self.folder / f"{name}.usda").read_bytes()), "exitCode": 0}
        (self.folder / f"{name}.json").write_text(json.dumps(report | changes), encoding="utf-8")

    def judged(self) -> list[Judged]:
        return [Judged(s, self.folder / f"{s}.usda", self.folder / f"{s}.json") for s in ("line", "store")]

    def judge(self) -> tuple[int, set[str]]:
        report = judge(self.root, self.judged(), self.index_file, self.glb_file)
        return report["exitCode"], {f["code"].removeprefix("usd-composition.") for f in report["findings"]}


@pytest.fixture
def scene(tmp_path):
    return Scene(tmp_path)


def test_a_scene_that_only_adds_geometry_matches(scene):
    assert scene.judge() == (0, set())


def _attribute(prim, name, kind, value):
    prim.CreateAttribute(name, kind).Set(value)


def _reference(stage, kind):
    other = Sdf.Layer.CreateNew(stage.GetRootLayer().realPath.replace("root", kind))
    Usd.Stage.Open(other).DefinePrim("/Part", "Xform")
    other.Save()
    prim = stage.GetPrimAtPath(A)
    getattr(prim, {"references": "GetReferences", "payload": "GetPayloads"}[kind])()\
        .__getattribute__({"references": "AddReference", "payload": "AddPayload"}[kind])(f"./{kind}.usda", "/Part")


def _instance_with_id(stage):
    """An id inside an instance is not found by an ordinary traversal."""
    source = stage.DefinePrim("/Part", "Xform")
    bind_equipment(stage.DefinePrim("/Part/Inner", "Xform"), "hidden9")
    source.SetActive(True)
    copy = stage.DefinePrim("/World/Copy", "Xform")
    copy.GetReferences().AddInternalReference("/Part")
    copy.SetInstanceable(True)


HARMFUL = {
    "id changed": (lambda s: s.GetPrimAtPath(A).GetAttribute(EQUIPMENT).Set("press9"), "id-changed"),
    "id time-sampled": (lambda s: s.GetPrimAtPath(A).GetAttribute(EQUIPMENT).Set("press9", 5), "id-changed"),
    "id swapped between scenes": (lambda s: [s.GetPrimAtPath(p).GetAttribute(EQUIPMENT).Set(e) for p, e in ((A, "lane1"), (B, "press1"))], "id-changed"),
    "id added": (lambda s: bind_equipment(s.DefinePrim("/World/Extra", "Xform"), "press2"), "id-added"),
    "id in an instance": (_instance_with_id, "id-added"),
    "machine moved": (lambda s: s.GetPrimAtPath(A).GetAttribute("xformOp:translate").Set((0, 0, 0)), "moved"),
    "machine moves over time": (lambda s: s.GetPrimAtPath(A).GetAttribute("xformOp:translate").Set((9, 0, 0), 5), "time-sampled"),
    "machine hidden at a time": (lambda s: UsdGeom.Imageable(s.GetPrimAtPath(A)).CreateVisibilityAttr().Set("invisible", 5), "time-sampled"),
    "parent moved": (lambda s: UsdGeom.Xformable(s.GetPrimAtPath("/Store")).AddTranslateOp().Set((0, 0, 0.01)), "moved"),
    "scene value changed": (lambda s: s.GetPrimAtPath("/Store").GetAttribute("yggdrasil:authoredRelease:version").Set("9.0.0"), "scene-value-changed"),
    "inactive": (lambda s: s.GetPrimAtPath(A).SetActive(False), "not-drawn"),
    "parent invisible": (lambda s: UsdGeom.Imageable(s.GetPrimAtPath("/Store")).MakeInvisible(), "not-drawn"),
    "guide purpose": (lambda s: UsdGeom.Imageable(s.GetPrimAtPath(A)).CreatePurposeAttr().Set("guide"), "not-drawn"),
    "reference": (lambda s: _reference(s, "references"), "composed-elsewhere"),
    "payload": (lambda s: _reference(s, "payload"), "composed-elsewhere"),
    "variant": (lambda s: s.GetPrimAtPath("/World").GetVariantSets().AddVariantSet("look").AddVariant("a"), "composed-elsewhere"),
    "unit": (lambda s: UsdGeom.SetStageMetersPerUnit(s, 0.01), "units-differ"),
    "up axis": (lambda s: UsdGeom.SetStageUpAxis(s, UsdGeom.Tokens.z), "units-differ"),
}


@pytest.mark.parametrize(("change", "code"), HARMFUL.values(), ids=HARMFUL.keys())
def test_a_layer_that_changes_what_was_judged_is_refused(scene, change, code):
    with scene.stage() as stage:
        change(stage)
    exit_code, codes = scene.judge()
    assert exit_code == 1 and code in codes, codes


HARMLESS = {
    "geometry below a machine": lambda s: UsdGeom.Sphere.Define(s, f"{A}/Knob"),
    "a referenced part below a machine": lambda s: s.DefinePrim(f"{A}/Copy", "Xform").GetReferences().AddInternalReference(f"{B}/Box"),
    "a hidden placeholder": lambda s: UsdGeom.Imageable(s.GetPrimAtPath(f"{A}/Box")).CreatePurposeAttr().Set("proxy"),
    "scenery": lambda s: UsdGeom.Cube.Define(s, "/World/Wall"),
    "a colour": lambda s: UsdGeom.Gprim(s.GetPrimAtPath(f"{A}/Box")).CreateDisplayColorAttr().Set([(1, 0, 0)]),
    "the same place said again": lambda s: s.GetPrimAtPath(A).GetAttribute("xformOp:translate").Set((2, 0, 1)),
    "an attribute of its own": lambda s: _attribute(s.GetPrimAtPath(A), "note", Sdf.ValueTypeNames.String, "text"),
}


@pytest.mark.parametrize("change", HARMLESS.values(), ids=HARMLESS.keys())
def test_a_layer_that_changes_nothing_judged_passes(scene, change):
    with scene.stage() as stage:
        change(stage)
    assert scene.judge() == (0, set())


def test_a_layer_whose_bytes_are_not_the_judged_ones_is_refused(scene):
    file = scene.folder / "line.usda"
    file.write_bytes(file.read_bytes() + b"\n")
    assert scene.judge() == (1, {"report-stale", "index-stale"})


def test_a_judged_layer_must_be_part_of_the_scene(scene):
    layer = Sdf.Layer.FindOrOpen(str(scene.root))
    layer.subLayerPaths = ["./line.usda"]
    layer.Save()
    exit_code, codes = scene.judge()
    assert exit_code == 1 and codes == {"layer-not-used", "scene-value-changed", "prim-lost"}


def test_one_machine_in_two_layers_is_refused(scene):
    layer = Usd.Stage.Open(str(scene.folder / "store.usda"))
    layer.GetPrimAtPath(B).GetAttribute(EQUIPMENT).Set("press1")
    layer.GetRootLayer().Save()
    scene.seal()
    assert "bound-twice" in scene.judge()[1]


def test_a_missing_sublayer_is_not_verifiable(scene):
    layer = Sdf.Layer.FindOrOpen(str(scene.root))
    layer.subLayerPaths = [*layer.subLayerPaths, "./gone.usda"]
    layer.Save()
    assert scene.judge() == (2, {"unreadable"})


@pytest.mark.parametrize(("changes", "code"), [({"exitCode": 1}, "binding-not-matched"), ({"exitCode": 2}, "binding-not-matched"),
                                               ({"sceneId": "line"}, "report-stale")])
def test_every_layer_needs_a_matching_binding_report(scene, changes, code):
    scene.write_report("store", **changes)
    assert scene.judge() == (1, {code})


GLB = {
    "node missing": (lambda g: g["nodes"][1].pop("extras"), "glb-node-count"),
    "node twice": (lambda g: g["nodes"][4].update(extras={"primPath": A}), "glb-node-count"),
    "paths swapped": (lambda g: [g["nodes"][i].update(extras={"primPath": p}) for i, p in ((0, B), (1, A))], "glb-moved"),
    "path on scenery": (lambda g: g["nodes"][4].update(extras={"primPath": "/World/Wall"}), "glb-extra"),
    "node moved": (lambda g: g["nodes"][0].update(translation=[2, 0, 1.01]), "glb-moved"),
    "node turned": (lambda g: g["nodes"][0].update(rotation=[0, 0.7071068, 0, 0.7071068]), "glb-moved"),
    "node scaled": (lambda g: g["nodes"][0].update(scale=[0.001] * 3), "glb-moved"),
    "nothing to draw": (lambda g: g["nodes"][0].update(children=[]), "glb-empty"),
    "empty mesh": (lambda g: g["accessors"][0].update(count=0), "glb-empty"),
    "not in the scene": (lambda g: g["scenes"][0].update(nodes=[1, 4]), "glb-empty"),
}


@pytest.mark.parametrize(("change", "code"), GLB.values(), ids=GLB.keys())
def test_a_glb_that_draws_a_machine_otherwise_is_refused(scene, change, code):
    """The hashes are set right again, so only the content can give it away."""
    change(scene.glb)
    scene.seal()
    exit_code, codes = scene.judge()
    assert exit_code == 1 and code in codes, codes


INDEX = {
    "row missing": (lambda i: i["bindings"][0].update(equipment=[]), "index-row"),
    "row twice": (lambda i: i["bindings"][0]["equipment"].append(i["bindings"][0]["equipment"][0]), "index-row"),
    "ids swapped": (lambda i: [b["equipment"][0].update(equipmentInstanceId=e) for b, e in zip(i["bindings"], ("lane1", "press1"), strict=True)], "index-row"),
    "scene missing": (lambda i: i["bindings"].pop(), "index-scenes"),
    "another GLB": (lambda i: i.update(glbSha256="0" * 64), "index-stale"),
    "another layer": (lambda i: i["bindings"][1].update(layerSha256="0" * 64), "index-stale"),
}


@pytest.mark.parametrize(("change", "code"), INDEX.values(), ids=INDEX.keys())
def test_an_index_that_does_not_fit_is_refused(scene, change, code):
    change(scene.index)
    scene.write_index()
    assert scene.judge() == (1, {code})


@pytest.mark.parametrize("damage", [
    lambda s: s.glb_file.write_bytes(s.glb_file.read_bytes()[:-3]), lambda s: s.glb_file.write_bytes(b"glTF"), lambda s: s.glb_file.unlink(),
    lambda s: s.index_file.write_text("{"), lambda s: s.index_file.write_text('{"kind": "idavoll-scene", "formatVersion": 1}'),
    lambda s: s.root.write_text("#usda 1.0\n{"), lambda s: s.root.unlink(), lambda s: (s.folder / "line.json").unlink(),
    lambda s: (s.folder / "store.usda").unlink(), lambda s: (s.folder / "line.json").write_text('{"kind": "other"}'),
], ids=["cut GLB", "GLB header", "no GLB", "index", "old index", "stage", "no stage", "no report", "no layer", "other report"])
def test_a_damaged_file_is_never_a_match(scene, damage):
    damage(scene)
    assert scene.judge()[0] == 2


def test_the_command_writes_the_report_and_returns_its_exit_code(scene, capsys):
    out = scene.folder / "report.json"
    arguments = ["--stage", str(scene.root), "--index", str(scene.index_file), "--glb", str(scene.glb_file), "--out", str(out)]
    for one in scene.judged():
        arguments += ["--binding", one.scene_id, str(one.layer), str(one.report)]
    assert main(arguments) == 0
    report = json.loads(out.read_bytes())
    assert report["glbSha256"] == sha(scene.glb_file.read_bytes())
    assert report["bindings"][0]["bindingReportSha256"] == sha((scene.folder / "line.json").read_bytes())
    scene.write_report("line", exitCode=1)
    assert main(arguments) == 1
    assert "usd-composition.binding-not-matched" in capsys.readouterr().out
