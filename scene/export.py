"""
export.py — composes the layered USD scene and writes what the browser loads: a GLB and an index.

Usage::

    python -m scene.export

The checker judges only the binding layer (public/examples/line2.usda). Every other layer adds geometry
over it. A stronger layer could also change an equipment id or move a machine without a warning, so the
export stops when the composed scene says anything about the binding that the binding layer does not.
"""
from __future__ import annotations

import hashlib
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
from pxr import Gf, Usd, UsdGeom, UsdShade

from checker.check_binding import EQUIPMENT, SCENE_VALUES

from .author import author
from .car import SOURCE, convert
from .fetch import fetch
from .glb import Glb
from .kit import bodies

ROOT = Path(__file__).parents[1]
STAGE = ROOT / "scene" / "hall" / "root.usda"
BINDING = ROOT / "public" / "examples" / "line2.usda"
OUT = ROOT / "public" / "hall"
FORMAT_VERSION = 1

CUBE_FACES = [((1, 0, 0), (0, 1, 0)), ((-1, 0, 0), (0, 1, 0)), ((0, 1, 0), (0, 0, 1)),
              ((0, -1, 0), (0, 0, 1)), ((0, 0, 1), (0, 1, 0)), ((0, 0, -1), (0, 1, 0))]


class ExportError(Exception):
    """The scene must not be published."""


def _binding_of(stage: Usd.Stage) -> tuple[dict, dict]:
    root = stage.GetDefaultPrim()
    cache = UsdGeom.XformCache()
    values = {name: root.GetAttribute(name).Get() for name in SCENE_VALUES}
    prims = {str(p.GetPath()): (p.GetAttribute(EQUIPMENT).Get(), cache.GetLocalToWorldTransform(p))
             for p in stage.TraverseAll() if p.HasAttribute(EQUIPMENT)}
    return values, prims


def require_same_binding(stage: Usd.Stage, binding: Usd.Stage) -> dict[str, str]:
    """Returns prim path -> equipment id, the same in both stages."""
    (values, prims), (judged_values, judged) = _binding_of(stage), _binding_of(binding)
    if values != judged_values:
        raise ExportError("another layer changes what the scene was authored against")
    if prims.keys() != judged.keys():
        raise ExportError(f"another layer adds or removes bound prims: {sorted(prims.keys() ^ judged.keys())}")
    for path, (equipment, transform) in judged.items():
        if prims[path][0] != equipment:
            raise ExportError(f"another layer changes the equipment id of {path}")
        if not Gf.IsClose(prims[path][1], transform, 1e-9):
            raise ExportError(f"another layer moves {path}")
    return {path: equipment for path, (equipment, _) in judged.items()}


def _cube(size: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    points, normals, indices = [], [], []
    for normal, up in CUBE_FACES:
        n, u = np.array(normal, float), np.array(up, float)
        r = np.cross(u, n)
        start = len(points)
        points += [(n + a * r + b * u) * size / 2 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        normals += [n] * 4
        indices += [start, start + 1, start + 2, start, start + 2, start + 3]
    return np.array(points), np.array(normals), np.array(indices)


def _geometry(prim: Usd.Prim) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    if prim.IsA(UsdGeom.Cube):
        return _cube(UsdGeom.Cube(prim).GetSizeAttr().Get())
    if not prim.IsA(UsdGeom.Mesh):
        raise ExportError(f"{prim.GetPath()}: {prim.GetTypeName()} is not exported")
    mesh = UsdGeom.Mesh(prim)
    points, normals = np.array(mesh.GetPointsAttr().Get()), np.array(mesh.GetNormalsAttr().Get())
    if set(mesh.GetFaceVertexCountsAttr().Get()) != {3} or normals.shape != points.shape:
        raise ExportError(f"{prim.GetPath()}: only triangles with one normal per point are exported")
    return points, normals, np.array(mesh.GetFaceVertexIndicesAttr().Get())


def _material(prim: Usd.Prim) -> dict:
    bound, _ = UsdShade.MaterialBindingAPI(prim).ComputeBoundMaterial()
    if not bound:
        color = (UsdGeom.Gprim(prim).GetDisplayColorAttr().Get() or [(0.7, 0.7, 0.7)])[0]
        return {"pbrMetallicRoughness": {"baseColorFactor": [*(round(float(c), 4) for c in color), 1.0],
                                         "metallicFactor": 0.0, "roughnessFactor": 0.7}}
    surface, _, _ = bound.ComputeSurfaceSource()

    def value(name: str, default):
        given = surface.GetInput(name)
        given = default if not given or given.Get() is None else given.Get()
        return round(float(given), 4) if isinstance(default, float) else [round(float(c), 4) for c in given]

    opacity = value("opacity", 1.0)
    out = {"name": bound.GetPrim().GetName(), "pbrMetallicRoughness": {
        "baseColorFactor": [*value("diffuseColor", (0.7, 0.7, 0.7)), opacity],
        "metallicFactor": value("metallic", 0.0), "roughnessFactor": value("roughness", 0.7)}}
    if any(emissive := value("emissiveColor", (0.0, 0.0, 0.0))):
        out["emissiveFactor"] = emissive
    if opacity < 1:
        out |= {"alphaMode": "BLEND", "doubleSided": True}
    return out


def _drawn(prim: Usd.Prim) -> bool:
    image = UsdGeom.Imageable(prim)
    return (image.ComputeVisibility() != UsdGeom.Tokens.invisible
            and image.ComputePurpose() in (UsdGeom.Tokens.default_, UsdGeom.Tokens.render))


def key_of(material: dict) -> str:
    return json.dumps(material, sort_keys=True)


class Part:
    """Meshes merged by material, in the space of one owner."""

    def __init__(self) -> None:
        self.pieces: dict[str, list] = defaultdict(list)

    def add(self, prim: Usd.Prim, to_owner: Gf.Matrix4d) -> None:
        points, normals, indices = _geometry(prim)
        matrix = np.array(to_owner)
        linear = matrix[:3, :3]
        moved = np.linalg.inv(linear).T
        normals = normals @ moved
        if np.linalg.det(linear) < 0:
            indices = indices.reshape(-1, 3)[:, ::-1].reshape(-1)
        self.pieces[key_of(_material(prim))].append(
            (points @ linear + matrix[3, :3], normals / np.linalg.norm(normals, axis=1, keepdims=True), indices))

    def write(self, glb: Glb, name: str, shared: bool = False) -> int:
        """shared: puts plain materials that shine alike into one draw call and keeps their colours per vertex.
        A judged machine keeps its own materials, because the viewer recolours them."""
        groups: dict[str, list] = defaultdict(list)
        for key in sorted(self.pieces):
            material = json.loads(key)
            if shared and not {"emissiveFactor", "alphaMode"} & material.keys():
                surface = material["pbrMetallicRoughness"]
                key = json.dumps({"pbrMetallicRoughness": {"metallicFactor": float(surface["metallicFactor"] >= 0.5) * 0.75,
                                                           "roughnessFactor": 0.35 if surface["roughnessFactor"] < 0.43 else 0.6}})
                groups[key] += [(*piece, surface["baseColorFactor"][:3]) for piece in self.pieces[key_of(material)]]
            else:
                groups[key] += [(*piece, None) for piece in self.pieces[key]]
        parts = []
        for key in sorted(groups):
            points, normals, indices, colors = zip(*groups[key], strict=True)
            offsets = np.cumsum([0, *(len(p) for p in points[:-1])])
            part = {"material": glb.material(json.loads(key)), "points": np.concatenate(points), "normals": np.concatenate(normals),
                    "indices": np.concatenate([i + o for i, o in zip(indices, offsets, strict=True)])}
            if colors[0]:
                part["colors"] = np.concatenate([np.tile(c, (len(p), 1)) for c, p in zip(colors, points, strict=True)])
            parts.append(part)
        return glb.mesh(name, parts)


def _placement(matrix: Gf.Matrix4d) -> tuple[list, list, list]:
    transform = Gf.Transform(matrix)
    q = transform.GetRotation().GetQuat()
    sign = -1 if q.GetReal() < 0 else 1
    return (list(transform.GetTranslation()), [*(sign * c for c in q.GetImaginary()), sign * q.GetReal()],
            list(transform.GetScale()))


def compose(stage: Usd.Stage, equipment: dict[str, str]) -> bytes:
    cache = UsdGeom.XformCache()
    owned: dict[str, Part] = {path: Part() for path in equipment}
    scenery = Part()
    prototypes: dict[str, Part] = {}
    instances: dict[str, list] = defaultdict(list)

    def owner_of(prim: Usd.Prim) -> Usd.Prim | None:
        while prim and not prim.IsPseudoRoot():
            if str(prim.GetPath()) in equipment:
                return prim
            prim = prim.GetParent()
        return None

    for prim in stage.Traverse():
        if prim.IsInstance():
            if owner_of(prim):
                raise ExportError(f"{prim.GetPath()}: a bound machine cannot contain an instance")
            if not _drawn(prim):
                continue
            name = prim.GetAssetInfoByKey("name")
            if not name:
                raise ExportError(f"{prim.GetPath()}: the referenced asset has no name")
            if name not in prototypes:
                prototypes[name] = Part()
                inverse = cache.GetLocalToWorldTransform(prim).GetInverse()
                for proxy in Usd.PrimRange(prim, Usd.TraverseInstanceProxies()):
                    if proxy.IsA(UsdGeom.Gprim) and _drawn(proxy):
                        prototypes[name].add(proxy, cache.GetLocalToWorldTransform(proxy) * inverse)
            instances[name].append(_placement(cache.GetLocalToWorldTransform(prim)))
        elif prim.IsA(UsdGeom.Gprim) and _drawn(prim):
            owner = owner_of(prim)
            world = cache.GetLocalToWorldTransform(prim)
            if owner:
                owned[str(owner.GetPath())].add(prim, world * cache.GetLocalToWorldTransform(owner).GetInverse())
            else:
                scenery.add(prim, world)

    if empty := [path for path, part in owned.items() if not part.pieces]:
        raise ExportError(f"bound prims without anything to draw: {empty}")
    glb = Glb()
    for path, part in sorted(owned.items()):
        translation, rotation, scale = _placement(cache.GetLocalToWorldTransform(stage.GetPrimAtPath(path)))
        glb.node(path.rsplit("/", 1)[1], part.write(glb, path), translation, rotation, scale, extras={"primPath": path})
    if scenery.pieces:
        glb.node("Scenery", scenery.write(glb, "Scenery"))
    for name in sorted(prototypes):
        t, r, s = zip(*instances[name], strict=True)
        glb.node(name, prototypes[name].write(glb, name, shared=True), instances={"TRANSLATION": t, "ROTATION": r, "SCALE": s})
    return glb.to_bytes()


def export(stage_file: Path = STAGE, binding_file: Path = BINDING) -> tuple[bytes, dict]:
    stage, binding = Usd.Stage.Open(str(stage_file)), Usd.Stage.Open(str(binding_file))
    if errors := stage.GetCompositionErrors():
        raise ExportError(f"the scene does not compose: {errors[0]}")
    if binding_file.resolve() not in {Path(layer.realPath).resolve() for layer in stage.GetLayerStack(False)}:
        raise ExportError(f"{binding_file.name} is not a layer of the scene")
    equipment = require_same_binding(stage, binding)
    glb = compose(stage, equipment)
    index = {"kind": "idavoll-scene", "formatVersion": FORMAT_VERSION,
             "bindingLayerSha256": hashlib.sha256(binding_file.read_bytes()).hexdigest(),
             "glbSha256": hashlib.sha256(glb).hexdigest(),
             "equipment": [{"equipmentInstanceId": equipment[path], "primPath": path} for path in sorted(equipment)]}
    return glb, index


def export_car() -> tuple[bytes, dict]:
    car = convert(SOURCE.read_bytes())
    return car, {"carSha256": hashlib.sha256(car).hexdigest(), "bodies": list(bodies())}


def index_bytes(index: dict) -> bytes:
    return (json.dumps(index, indent=2, ensure_ascii=False) + "\n").encode()


def main() -> None:
    fetch()
    author()
    glb, index = export()
    car, listed = export_car()
    index |= listed
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "hall.glb").write_bytes(glb)
    (OUT / "car.glb").write_bytes(car)
    (OUT / "hall.json").write_bytes(index_bytes(index))
    print(f"hall.glb {len(glb):,} bytes, car.glb {len(car):,} bytes, {len(index['equipment'])} machines")


if __name__ == "__main__":
    main()
