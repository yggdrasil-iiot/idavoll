"""
export.py — composes the layered USD scene and writes what the browser loads: a GLB and an index.

Usage::

    python -m scene.export
    python -m scene.export body-shop      # only this building; "hall" is the assembly hall

The checker judges only the binding layers (BINDINGS). Every other layer adds geometry over them. A stronger
layer could also change an equipment id or move a machine without a warning, so the export stops when the
composed scene says anything about a binding that its own layer does not (checker/composition.py).
"""
from __future__ import annotations

import hashlib
import json
import os
import pickle
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from pxr import Gf, Usd, UsdGeom, UsdShade

from checker.composition import INDEX_FORMAT, Unreadable, compare_layers

from .author import SHOPS, author
from .bake import Voxels, part_light, refine, samples, srgb, webp
from .building import ASSEMBLY, BODY_LINE, BUILDINGS
from .car import SOURCE, SUV, convert, convert_body, convert_parts, convert_suv
from .fetch import fetch
from .glb import Glb
from .kit import LINE_HEIGHTS, bodies

ROOT = Path(__file__).parents[1]
STAGE = ROOT / "scene" / "hall" / "root.usda"
# The judged layers, by the scene id of their approved prim table.
BINDINGS = {"line2-cell": ROOT / "public" / "examples" / "line2.usda", "pbs-exit": ROOT / "public" / "examples" / "pbs.usda"}
OUT = ROOT / "public" / "hall"
# The other buildings: one stage, one GLB and one index each, over their judged layers.
SHOP_LAYERS = {b.id: {scene: ROOT / "public" / "examples" / layer for scene, layer in b.layers.items()} for b in BUILDINGS}
SHOP_OUT = ROOT / "public" / "shops"

CUBE_FACES = [((1, 0, 0), (0, 1, 0)), ((-1, 0, 0), (0, 1, 0)), ((0, 1, 0), (0, 0, 1)),
              ((0, -1, 0), (0, 0, 1)), ((0, 0, 1), (0, 1, 0)), ((0, 0, -1), (0, 1, 0))]


class ExportError(Exception):
    """The scene must not be published."""


def require_same_binding(stage_file: Path, bindings: dict[str, Path]) -> dict[str, dict[str, str]]:
    """By scene, prim path -> equipment id: the same in the composed scene and in its binding layers."""
    try:
        findings, machines = compare_layers(stage_file, list(bindings.items()))
    except Unreadable as e:
        raise ExportError(str(e)) from e
    if findings:
        raise ExportError("; ".join(f"{code} {path or '-'}: {detail}" for code, path, detail in findings))
    return {scene: {path: m.equipment for path, m in sorted(machines.items()) if m.scene_id == scene} for scene in bindings}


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
        self.light: dict[tuple[str, int], np.ndarray] = {}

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

    @property
    def low(self) -> np.ndarray:
        return np.min([p.min(axis=0) for pieces in self.pieces.values() for p, *_ in pieces], axis=0)

    @property
    def high(self) -> np.ndarray:
        return np.max([p.max(axis=0) for pieces in self.pieces.values() for p, *_ in pieces], axis=0)

    def colored(self) -> list[tuple]:
        """Points, normals, indices and colour of every piece, in the order in which lit_by() takes the results."""
        return [(*piece, json.loads(key)["pbrMetallicRoughness"]["baseColorFactor"][:3]) for key in sorted(self.pieces) for piece in self.pieces[key]]

    def refine(self) -> None:
        longest = max(1.0, float((self.high - self.low).max()) / 24)
        self.pieces = {key: [refine(*piece, longest) for piece in pieces] for key, pieces in self.pieces.items()}

    def lit_by(self, light: list[np.ndarray]) -> None:
        """Takes the soft light on every point. Without it a part is written evenly lit."""
        self.light = dict(zip([(key, i) for key in sorted(self.pieces) for i in range(len(self.pieces[key]))], light, strict=True))

    def take(self, other: Part, matrix: np.ndarray) -> None:
        """Adds a copy of another part, with the light it already has."""
        turn = np.linalg.inv(matrix[:3, :3]).T
        for key, pieces in other.pieces.items():
            for i, (points, normals, indices) in enumerate(pieces):
                normals = normals @ turn
                if (key, i) in other.light:
                    self.light[key, len(self.pieces[key])] = other.light[key, i]
                self.pieces[key].append((points @ matrix[:3, :3] + matrix[3, :3], normals / np.linalg.norm(normals, axis=1, keepdims=True), indices))

    def write(self, glb: Glb, name: str, machine: bool = False, floor: np.ndarray | None = None) -> int:
        """Puts plain materials that shine alike into one draw call and keeps their colours, times the light, per vertex.
        machine: writes the light by itself as alpha too, because the viewer may give a judged machine one colour.
        floor: a picture of the light on the whole floor, for the part that is the floor."""
        groups: dict[str, list] = defaultdict(list)
        for key in sorted(self.pieces):
            material = json.loads(key)
            if not {"emissiveFactor", "alphaMode"} & material.keys():
                surface = material["pbrMetallicRoughness"]
                key = json.dumps({"pbrMetallicRoughness": {"metallicFactor": float(surface["metallicFactor"] >= 0.5) * 0.75,
                                                           "roughnessFactor": 0.35 if surface["roughnessFactor"] < 0.43 else 0.6}})
                source, tint = key_of(material), np.array(surface["baseColorFactor"][:3])
            else:
                source, tint = key, np.ones(3)
            for i, piece in enumerate(self.pieces[source]):
                light = np.broadcast_to(self.light.get((source, i), 1.0), piece[0].shape)
                groups[key].append((*piece, np.concatenate([tint * light, light.mean(axis=1, keepdims=True)], axis=1) if machine else tint * light))
        parts = []
        for key in sorted(groups):
            points, normals, indices, colors = zip(*groups[key], strict=True)
            offsets = np.cumsum([0, *(len(p) for p in points[:-1])])
            material = json.loads(key)
            part = {"points": np.concatenate(points), "normals": np.concatenate(normals), "colors": np.concatenate(colors),
                    "indices": np.concatenate([i + o for i, o in zip(indices, offsets, strict=True)])}
            if floor is not None:
                material["pbrMetallicRoughness"]["baseColorTexture"] = {"index": glb.texture(webp(Image.fromarray(floor), exact=True))}
                part["uvs"] = ((part["points"] - self.low) / (self.high - self.low))[:, [0, 2]]
            parts.append(part | {"material": glb.material(material)})
        return glb.mesh(name, parts, grid=name not in MOVED)


def _placement(matrix: Gf.Matrix4d) -> tuple[list, list, list]:
    transform = Gf.Transform(matrix)
    q = transform.GetRotation().GetQuat()
    sign = -1 if q.GetReal() < 0 else 1
    return (list(transform.GetTranslation()), [*(sign * c for c in q.GetImaginary()), sign * q.GetReal()],
            list(transform.GetScale()))


FLOOR_TEXEL = 0.1
UNBAKED = {"Floor", "BackWall", "EndWall", "Roof", "Purlin"}  # the floor has a picture instead; the others are too large and plain
COPIED = 5000  # scenery whose copies add no more points than this goes into one mesh: each asset by itself costs draw calls
MOVED = {"Skid", "DoorCarrier", "Hanger"}  # the viewer takes these by their names and moves them by their geometry alone
REACH = 2.5  # how far above the floor something still darkens it


def floor_light(floor: Part, standing: list[tuple[Part, np.ndarray]]) -> np.ndarray:
    """The light on the hall floor among everything that stands on it. standing: parts and their matrices."""
    low, high = floor.low, floor.high
    voxels = Voxels(low, (high[0], REACH, high[2]), FLOOR_TEXEL, floor=False)
    sampled: dict[int, list] = {}
    for part, matrix in standing:
        m = np.round(matrix, 6)
        if id(part) not in sampled:
            sampled[id(part)] = [(samples(points, indices.reshape(-1, 3), FLOOR_TEXEL * 0.7), color) for points, _, indices, color in part.colored()]
        for p, color in sampled[id(part)]:
            p = np.stack([p[:, 0] * m[0, i] + p[:, 1] * m[1, i] + p[:, 2] * m[2, i] + m[3, i] for i in range(3)], axis=1)
            voxels.fill(p[(p[:, 1] > 0.02) & (p[:, 1] < REACH)], color)
    width, depth = (int(round((high[i] - low[i]) / FLOOR_TEXEL)) for i in (0, 2))
    x, z = np.meshgrid(low[0] + (np.arange(width) + 0.5) * FLOOR_TEXEL, low[2] + (np.arange(depth) + 0.5) * FLOOR_TEXEL)
    points = np.stack([x.ravel(), np.zeros(x.size), z.ravel()], axis=1)
    return srgb(voxels.light(points, np.tile([0.0, 1.0, 0.0], (len(points), 1)), REACH, rays=96)).reshape(depth, width, 3)


_LIGHT: dict[bytes, list] = {}  # by the pickled part; many parts stand in more than one building


def compose(stage: Usd.Stage, equipment: set[str], baked: bool = True) -> bytes:
    """equipment: the paths of the bound prims."""
    cache = UsdGeom.XformCache()
    owned: dict[str, Part] = {path: Part() for path in sorted(equipment)}
    scenery = Part()
    prototypes: dict[str, Part] = {}
    # By asset, then by the bound prim that holds the instance, or None for scenery.
    instances: dict[str, dict[str | None, list]] = defaultdict(lambda: defaultdict(list))
    standing: list[tuple[Part, np.ndarray]] = []
    loose: dict[str, list[np.ndarray]] = defaultdict(list)

    def owner_of(prim: Usd.Prim) -> Usd.Prim | None:
        while prim and not prim.IsPseudoRoot():
            if str(prim.GetPath()) in equipment:
                return prim
            prim = prim.GetParent()
        return None

    for prim in stage.Traverse():
        if prim.IsInstance():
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
            owner, world = owner_of(prim), cache.GetLocalToWorldTransform(prim)
            if owner:
                world = world * cache.GetLocalToWorldTransform(owner).GetInverse()
            instances[name][str(owner.GetPath()) if owner else None].append(_placement(world))
            if name != "Floor":
                standing.append((prototypes[name], np.array(cache.GetLocalToWorldTransform(prim))))
                if not owner:
                    loose[name].append(standing[-1][1])
        elif prim.IsA(UsdGeom.Gprim) and _drawn(prim):
            owner = owner_of(prim)
            world = cache.GetLocalToWorldTransform(prim)
            if owner:
                owned[str(owner.GetPath())].add(prim, world * cache.GetLocalToWorldTransform(owner).GetInverse())
            else:
                scenery.add(prim, world)

    if empty := [path for path, part in owned.items() if not part.pieces]:
        raise ExportError(f"bound prims without anything to draw: {empty}")
    floor = None
    if baked:
        standing += [(part, np.array(cache.GetLocalToWorldTransform(stage.GetPrimAtPath(path)))) for path, part in owned.items()]
        parts = [*owned.values(), *(p for name, p in prototypes.items() if name not in UNBAKED), *([scenery] if scenery.pieces else [])]
        for part in parts:
            part.refine()
        # The three stations are the same shape, so one of them is computed.
        work = {pickle.dumps(part.colored()): part.colored() for part in parts}
        with ProcessPoolExecutor(min(6, os.cpu_count() or 1)) as pool:
            shining = pool.submit(floor_light, prototypes["Floor"], standing) if "Floor" in prototypes else None
            new = {shape: colored for shape, colored in work.items() if shape not in _LIGHT}
            _LIGHT.update(zip(new, pool.map(part_light, new.values()), strict=True))
            floor = shining.result() if shining else None
        for part in parts:
            part.lit_by(_LIGHT[pickle.dumps(part.colored())])
    glb = Glb()
    groups: dict[str | None, int | None] = {None: None}
    meshes: dict[bytes, int] = {}
    for path, part in sorted(owned.items()):
        name = path.rsplit("/", 1)[1]
        groups[path] = glb.group(name, *_placement(cache.GetLocalToWorldTransform(stage.GetPrimAtPath(path))), extras={"primPath": path})
        # Machines of the same shape share one mesh. The viewer gives a recoloured machine materials of its own.
        shape = pickle.dumps(part.colored())
        if shape not in meshes:
            meshes[shape] = part.write(glb, path, machine=True)
        glb.node(f"{name}Body", meshes[shape], parent=groups[path])
    for name, matrices in sorted(loose.items()):
        points = sum(len(p) for p, *_ in prototypes[name].colored())
        if (len(matrices) - 1) * points <= COPIED and name not in UNBAKED | MOVED:
            for matrix in matrices:
                scenery.take(prototypes[name], matrix)
            del instances[name][None]
    if scenery.pieces:
        glb.node("Scenery", scenery.write(glb, "Scenery"))
    for name in sorted(prototypes):
        if not instances[name]:
            continue
        mesh = prototypes[name].write(glb, name, floor=floor if name == "Floor" else None)
        for owner, placed in instances[name].items():
            t, r, s = zip(*placed, strict=True)
            glb.node(name, mesh, instances={"TRANSLATION": t, "ROTATION": r, "SCALE": s}, parent=groups[owner])
    return glb.to_bytes()


def export(stage_file: Path = STAGE, bindings: dict[str, Path] | None = None, baked: bool = True) -> tuple[bytes, dict]:
    bindings = bindings or BINDINGS
    equipment = require_same_binding(stage_file, bindings)
    glb = compose(Usd.Stage.Open(str(stage_file)), {path for rows in equipment.values() for path in rows}, baked)
    index = {"kind": "idavoll-scene", "formatVersion": INDEX_FORMAT,
             "glbSha256": hashlib.sha256(glb).hexdigest(),
             "bindings": [{"sceneId": scene, "layerSha256": hashlib.sha256(bindings[scene].read_bytes()).hexdigest(),
                           "equipment": [{"equipmentInstanceId": e, "primPath": path} for path, e in rows.items()]}
                          for scene, rows in equipment.items()]}
    return glb, index


def export_cars() -> tuple[dict[str, bytes], dict]:
    """By file name, and what the index says about them. Of the second car only the states that the viewer draws are written."""
    with ProcessPoolExecutor(2) as pool:
        car = pool.submit(convert, SOURCE.read_bytes())
        suv = pool.submit(convert_suv, SUV.read_bytes(), states=("painted", "doors-off"))
        files = {"car.glb": car.result(), "suv.glb": suv.result()}
    hashes = {f"{name.removesuffix('.glb')}Sha256": hashlib.sha256(data).hexdigest() for name, data in files.items()}
    return files, hashes | {"bodies": list(bodies()), "lineHeights": LINE_HEIGHTS}


def index_bytes(index: dict) -> bytes:
    return (json.dumps(index, indent=2, ensure_ascii=False) + "\n").encode()


def export_shop(name: str, baked: bool = True) -> tuple[bytes, dict]:
    return export(SHOPS / name / "root.usda", SHOP_LAYERS[name], baked)


def export_car_parts() -> tuple[dict[str, bytes], dict]:
    """Both cars in the pieces that a record of assembly names, and what the index of the assembly building says about them."""
    with ProcessPoolExecutor(2) as pool:
        made = {f"{model}-parts.glb": pool.submit(convert_parts, source.read_bytes(), model == "suv") for model, source in (("sedan", SOURCE), ("suv", SUV))}
        files = {name: found.result() for name, found in made.items()}
    return files, {"carParts": {name.removesuffix("-parts.glb"): hashlib.sha256(data).hexdigest() for name, data in files.items()}, "lineHeights": LINE_HEIGHTS}


def export_bodies() -> tuple[dict[str, bytes], dict]:
    """Both bodies in the parts that a record of the body shop names."""
    files = {f"{model}-body.glb": convert_body(source.read_bytes(), model == "suv") for model, source in (("sedan", SOURCE), ("suv", SUV))}
    return files, {"bodyParts": {name.removesuffix("-body.glb"): hashlib.sha256(data).hexdigest() for name, data in files.items()}, "lineHeights": LINE_HEIGHTS}


def main() -> None:
    wanted = sys.argv[1:] or ["hall", *SHOP_LAYERS]
    if unknown := set(wanted) - {"hall", *SHOP_LAYERS}:
        raise SystemExit(f"no such building: {sorted(unknown)}")
    fetch()
    author()
    for name in wanted:
        if name == "hall":
            write_hall()
            continue
        glb, index = export_shop(name)
        SHOP_OUT.mkdir(parents=True, exist_ok=True)
        if name in (ASSEMBLY, BODY_LINE):
            cars, listed = export_car_parts() if name == ASSEMBLY else export_bodies()
            index |= listed
            for file, data in cars.items():
                (SHOP_OUT / file).write_bytes(data)
        (SHOP_OUT / f"{name}.glb").write_bytes(glb)
        (SHOP_OUT / f"{name}.json").write_bytes(index_bytes(index))
        print(f"{name}.glb {len(glb):,} bytes, {sum(len(b['equipment']) for b in index['bindings'])} machines")


def write_hall() -> None:
    glb, index = export()
    cars, listed = export_cars()
    index |= listed
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "hall.glb").write_bytes(glb)
    for name, data in cars.items():
        (OUT / name).write_bytes(data)
    (OUT / "hall.json").write_bytes(index_bytes(index))
    print(", ".join(f"{name} {len(data):,} bytes" for name, data in {"hall.glb": glb, **cars}.items()), f"{sum(len(b['equipment']) for b in index['bindings'])} machines", sep=", ")


if __name__ == "__main__":
    main()
