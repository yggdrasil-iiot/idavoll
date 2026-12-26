"""
author.py — writes the hall's own USD layers: one file per part in scene/hall/kit and the layout that places them.

python -m scene.export runs it first.

Nothing here carries an equipment id. The machines the checker judges are placed by the layers in public/examples.
"""
from __future__ import annotations

from collections import defaultdict
from pathlib import Path

import numpy as np
from pxr import Gf, Sdf, Usd, UsdGeom, UsdShade, Vt

from .equipment import MACHINES
from .glb import settle
from .kit import KIT, MATERIALS, PLACEHOLDERS, placements
from .shapes import Shape

HALL = Path(__file__).parent / "hall"


def _stage(path: Path, root: str) -> Usd.Stage:
    path.unlink(missing_ok=True)
    stage = Usd.Stage.CreateNew(str(path))
    UsdGeom.SetStageUpAxis(stage, UsdGeom.Tokens.y)
    UsdGeom.SetStageMetersPerUnit(stage, 1)
    stage.SetDefaultPrim(stage.DefinePrim(root, "Xform") if root != "/World" else stage.OverridePrim(root))
    return stage


def _material(stage: Usd.Stage, root: str, name: str) -> UsdShade.Material:
    material = UsdShade.Material.Define(stage, f"{root}/Looks/{name}")
    surface = UsdShade.Shader.Define(stage, f"{root}/Looks/{name}/Surface")
    surface.CreateIdAttr("UsdPreviewSurface")
    for key, value in MATERIALS[name].items():
        kind = Sdf.ValueTypeNames.Float if isinstance(value, float) else Sdf.ValueTypeNames.Color3f
        surface.CreateInput(key, kind).Set(value if isinstance(value, float) else Gf.Vec3f(*value))
    material.CreateSurfaceOutput().ConnectToSource(surface.ConnectableAPI(), "surface")
    return material


def write_part(folder: Path, name: str, looks: dict[str, Shape]) -> None:
    root = f"/{name}"
    path = folder / f"{name}.usda"
    stage = _stage(path, root)
    stage.GetDefaultPrim().SetAssetInfoByKey("name", name)
    for look, shape in looks.items():
        points, normals, triangles = shape.merged()
        mesh = UsdGeom.Mesh.Define(stage, f"{root}/{look}")
        mesh.CreatePointsAttr(Vt.Vec3fArray.FromNumpy(settle(points)))
        mesh.CreateNormalsAttr(Vt.Vec3fArray.FromNumpy(settle(normals)))
        mesh.SetNormalsInterpolation(UsdGeom.Tokens.vertex)
        mesh.CreateFaceVertexIndicesAttr(Vt.IntArray.FromNumpy(np.asarray(triangles, "i4").reshape(-1)))
        mesh.CreateFaceVertexCountsAttr([3] * len(triangles))
        mesh.CreateSubdivisionSchemeAttr(UsdGeom.Tokens.none)
        UsdShade.MaterialBindingAPI.Apply(mesh.GetPrim()).Bind(_material(stage, root, look))
    _save(stage, path)


def write_layout(path: Path) -> None:
    stage = _stage(path, "/World")
    for prim in PLACEHOLDERS:
        over = stage.OverridePrim(prim)
        over.CreateAttribute("purpose", Sdf.ValueTypeNames.Token, custom=False, variability=Sdf.VariabilityUniform).Set("proxy")
    counts: dict[str, int] = defaultdict(int)
    for part, parent, (x, y, z), yaw in placements():
        counts[parent + part] += 1
        prim = stage.DefinePrim(f"{parent}/{part}_{counts[parent + part]:03}", "Xform")
        prim.GetReferences().AddReference(f"./kit/{part}.usda")
        prim.SetInstanceable(part not in MACHINES)
        placed = UsdGeom.Xformable(prim)
        placed.AddTranslateOp().Set(Gf.Vec3d(x, y, z))
        if yaw:
            placed.AddRotateYOp().Set(float(yaw))
    _save(stage, path)


def _save(stage: Usd.Stage, path: Path) -> None:
    path.write_bytes(stage.GetRootLayer().ExportToString().encode())


def author(folder: Path = HALL) -> None:
    kit = folder / "kit"
    kit.mkdir(parents=True, exist_ok=True)
    for stale in kit.glob("*.usda"):
        if stale.stem not in KIT:
            stale.unlink()
    for name, looks in KIT.items():
        write_part(kit, name, looks)
    write_layout(folder / "layout.usda")

