"""
car.py — turns the third-party car model into the four states a body has in the hall.

The model is City Compact '95 by Daniel Zhabotinsky, CC BY 4.0; see scene/assets.json. Changes: badges and number
plates are left out, pictures are stored as WebP, meshes are merged by material, the car faces +x with its wheels on y = 0, and the body paint is
white so that the viewer can give each car its own colour.
"""
from __future__ import annotations

import io
import json
import re
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image

from .bake import part_light, webp
from .glb import Glb
from .shapes import box, union

SOURCE = Path(__file__).parent / "third-party" / "city-compact-95" / "model.glb"
SHELL = re.compile(r"Body_body|Bottom|Door_F[LR]_body|Door_inner|Hood_(body|inner)|Trunkdoor_(body|inner)")
BRANDED = re.compile(r"badge|Numberplate", re.I)
LATER = re.compile(r"Door|Wheel|Seats|Bumper_(front|rear)|Headlight|Taillight")  # taken off, or not fitted yet
TURN = np.diag([-1.0, 1.0, -1.0])  # the first model looks towards -x
GROUND = 1.437  # from the model's origin down to its tyres

STEEL = {"name": "Steel", "doubleSided": True, "pbrMetallicRoughness": {
    "baseColorFactor": [0.3, 0.32, 0.335, 1.0], "metallicFactor": 0.75, "roughnessFactor": 0.42}}
PAINT = {"name": "Paint", "doubleSided": True, "extensions": {"KHR_materials_clearcoat": {"clearcoatFactor": 1.0, "clearcoatRoughnessFactor": 0.08}},
         "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "metallicFactor": 0.25, "roughnessFactor": 0.38}}

STATES = {  # which parts are there, and the one material all of them wear
    "welded": (SHELL.match, STEEL),
    "painted": (SHELL.match, PAINT),
    "doors-off": (lambda name: not LATER.match(name), None),
    "finished": (lambda name: True, None),
}


class Model:
    def __init__(self, data: bytes, walk: bool = True) -> None:
        length = int.from_bytes(data[12:16], "little")
        self.json, self.data = json.loads(data[20:20 + length]), data[28 + length:]
        self.parts: dict[str, tuple[np.ndarray, dict]] = {}
        for node in self.json["scenes"][self.json["scene"]]["nodes"] if walk else []:
            self._walk(node, np.eye(4))

    def _walk(self, index: int, parent: np.ndarray) -> None:
        node = self.json["nodes"][index]
        if {"rotation", "translation", "scale"} & node.keys():
            raise ValueError("only matrices are read")
        matrix = np.array(node["matrix"]).reshape(4, 4) @ parent if "matrix" in node else parent
        if "mesh" in node:
            mesh = self.json["meshes"][node["mesh"]]
            if mesh["name"] in self.parts or len(mesh["primitives"]) != 1:
                raise ValueError(f"{mesh['name']}: unexpected structure")
            self.parts[mesh["name"]] = (matrix, mesh["primitives"][0])
        for child in node.get("children", []):
            self._walk(child, matrix)

    def read(self, index: int) -> np.ndarray:
        accessor = self.json["accessors"][index]
        view = self.json["bufferViews"][accessor["bufferView"]]
        kind = {5126: "<f4", 5125: "<u4", 5123: "<u2"}[accessor["componentType"]]
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[accessor["type"]]
        size = np.dtype(kind).itemsize
        return np.ndarray((accessor["count"], width), kind, self.data, view.get("byteOffset", 0) + accessor.get("byteOffset", 0),
                          (view.get("byteStride", width * size), size))

    def image(self, texture: int) -> bytes:
        texture = self.json["textures"][texture]
        image = self.json["images"][texture.get("extensions", {}).get("EXT_texture_webp", texture)["source"]]
        view = self.json["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        return bytes(self.data[start:start + view["byteLength"]])


SUV = Path(__file__).parent / "third-party" / "mmc-small-suv" / "model.glb"
SUV_SHELL = re.compile(r"chassis-sunroof|fender-|hood_|trunk_|door-(front|rear)|glass-rear-frame")
SUV_LATER = re.compile(r"door-|glass-door|mirror-|seat-|wheel-|tire-|brake-|bumper-|front-gr|head|tail|rear-splitter|chassis-mechanics")
SUV_STATES = {
    "painted": SUV_SHELL.match,
    "doors-off": lambda name: not SUV_LATER.match(name),
    "finished": lambda name: True,
}


def convert_suv(data: bytes, baked: bool = True, states: tuple[str, ...] = tuple(SUV_STATES)) -> bytes:
    """The second car, from the reduced copy that scene/slim.py makes. Its black trim is part of the paint's picture."""
    model, glb = Model(data), Glb()
    material = _suv_material(model, glb)
    for state, present in ((s, SUV_STATES[s]) for s in states):
        groups: dict[int, list] = defaultdict(list)
        for name, (matrix, primitive) in sorted(model.parts.items()):
            if present(name):
                groups[material(primitive["material"])].append(_read(model, matrix, primitive, True))
        _state(glb, state, groups, baked)
    return glb.to_bytes()


def _read(model: Model, matrix: np.ndarray, primitive: dict, suv: bool) -> tuple:
    """Points, normals, uvs and indices, with the car facing +x and its wheels on y = 0. The second car is stored that way."""
    attributes = primitive["attributes"]
    points, normals, uvs = (model.read(attributes[k]) for k in ("POSITION", "NORMAL", "TEXCOORD_0"))
    if not suv:
        linear = matrix[:3, :3] @ TURN
        normals = normals @ np.linalg.inv(linear).T
        normals = normals / np.linalg.norm(normals, axis=1, keepdims=True)
        points = points @ linear + matrix[3, :3] @ TURN + (0, GROUND, 0)
    return points, normals, uvs, model.read(primitive["indices"])[:, 0]


def _suv_material(model: Model, glb: Glb):
    def material(index: int) -> int:
        copy = json.loads(json.dumps(model.json["materials"][index]))
        surface = copy["pbrMetallicRoughness"]
        if copy["name"] == "body":
            copy |= {"name": "Paint", "extensions": PAINT["extensions"]}
            surface["metallicFactor"] = PAINT["pbrMetallicRoughness"]["metallicFactor"]
        for slot in (surface.get("baseColorTexture"), surface.get("metallicRoughnessTexture"), copy.get("normalTexture")):
            if slot:
                slot["index"] = glb.texture(model.image(slot["index"]))
        return glb.material(copy)
    return material


def _copied(model: Model, glb: Glb):
    """The model's own materials, with their pictures carried over. The body wears a paint that takes any colour."""
    def copied(index: int) -> int:
        material = json.loads(json.dumps(model.json["materials"][index]))
        if material["name"] == "body":
            return glb.material(PAINT)
        surface = material["pbrMetallicRoughness"]
        # Loss in a normal map bends the light by several degrees, so that one is kept exactly.
        for slot, exact in ((surface.get("baseColorTexture"), False), (surface.get("metallicRoughnessTexture"), False), (material.get("normalTexture"), True)):
            if slot:
                slot["index"] = glb.texture(webp(Image.open(io.BytesIO(model.image(slot["index"]))), exact))
        return glb.material(material)
    return copied


# What the record of assembly names on a car, by the name of its node. What the record does not name is on the body from the start.
PARTS = {
    "door-lh": re.compile(r"Door_(FL|inner_FL)_|Doorcard_FL"), "door-rh": re.compile(r"Door_(FR|inner_FR)_|Doorcard_FR"),
    "window-lift-lh": re.compile(r"Door_Glass_FL"), "window-lift-rh": re.compile(r"Door_Glass_FR"),
    "cockpit": re.compile(r"Dashboard|Steering_wheel"), "windshield": re.compile(r"Windshield"), "drive": re.compile(r"Engine|Exhaust|Suspension"),
    **{f"wheel-{i}": re.compile(f"Wheel_{at}") for i, at in enumerate(("FL", "FR", "RL", "RR"), 1)},
}
SUV_PARTS = {
    "door-lh": re.compile(r"door-front-left|door-panel-front-left|mirror-left"), "door-rh": re.compile(r"door-front-right|door-panel-front-right|mirror-right"),
    "window-lift-lh": re.compile(r"glass-door-front-left"), "window-lift-rh": re.compile(r"glass-door-front-right"),
    "cockpit": re.compile(r"dashboard|steering-wheel|center-console"), "windshield": re.compile(r"glass-windshield"), "drive": re.compile(r"chassis-mechanics"),
    "seat-1": re.compile(r"seat-front-left"), "seat-2": re.compile(r"seat-front-right"),
    **{f"wheel-{i}": re.compile(f"(tire-low|wheel|brake-disc)-{at}_") for i, at in enumerate(("fl", "fr", "rl", "rr"), 1)},
}


def part_of(name: str, parts: dict[str, re.Pattern]) -> str:
    return next((part for part, pattern in parts.items() if pattern.match(name)), "base")


def _seats(points: np.ndarray, indices: np.ndarray) -> dict[str, np.ndarray]:
    """The first car has all seats in one mesh. The two in front are fitted one by one; the bench behind them stays with the body."""
    triangles = indices.reshape(-1, 3)
    root = np.arange(len(points))  # joins the points that touch, so that a seat is never cut
    _, same = np.unique(np.round(points, 4), axis=0, return_inverse=True)
    first = np.full(same.max() + 1, len(points))
    np.minimum.at(first, same.reshape(-1), root)
    root = first[same.reshape(-1)]
    while True:
        low = root[triangles].min(axis=1)
        new = root.copy()
        for corner in range(3):
            np.minimum.at(new, root[triangles[:, corner]], low)
        new = new[new[root]]
        if (new == root).all():
            break
        root = new
    out: dict[str, list] = defaultdict(list)
    for piece in np.unique(root[triangles[:, 0]]):
        mine = triangles[root[triangles[:, 0]] == piece]
        middle = (points[mine.reshape(-1)].min(axis=0) + points[mine.reshape(-1)].max(axis=0)) / 2
        out["base" if middle[0] < SEATS_IN_FRONT else "seat-1" if middle[2] < 0 else "seat-2"].append(mine)
    return {name: np.concatenate(found).reshape(-1) for name, found in out.items()}


SEATS_IN_FRONT = -0.55  # x
BATTERY = {"name": "Battery", "pbrMetallicRoughness": {"baseColorFactor": [0.42, 0.44, 0.45, 1.0], "metallicFactor": 0.7, "roughnessFactor": 0.4}}


def battery() -> list[tuple]:
    """The second car has no battery of its own, so it gets a plain flat one between its axles. Points, normals, uvs and indices."""
    pack = box(1.75, 0.13, 1.16, 0.03).at(-0.08, 0.19, 0) + union(box(0.05, 0.02, 1.1, 0.006).at(-0.8 + 0.24 * i, 0.178, 0) for i in range(7))
    points, normals, triangles = pack.merged()
    return [(points, normals, np.zeros((len(points), 2)), np.asarray(triangles).reshape(-1))]


def convert_parts(data: bytes, suv: bool, baked: bool = True) -> bytes:
    """A finished car in the pieces that the record of assembly names: one node for each, all in the place that they have on the car."""
    model, glb = Model(data), Glb()
    copied = _suv_material(model, glb) if suv else _copied(model, glb)
    nodes: dict[str, dict[int, list]] = defaultdict(lambda: defaultdict(list))
    for name, (matrix, primitive) in sorted(model.parts.items()):
        if not suv and BRANDED.search(name):
            continue
        material = copied(primitive["material"])
        points, normals, uvs, indices = _read(model, matrix, primitive, suv)
        whole = {part_of(name, SUV_PARTS if suv else PARTS): indices}
        for part, some in (_seats(points, indices) if not suv and name.startswith("Seats") else whole).items():
            used, renumbered = np.unique(some, return_inverse=True)
            nodes[part][material].append((points[used], normals[used], uvs[used], renumbered.reshape(-1)))
    if suv:
        nodes["drive"][glb.material(BATTERY)] += battery()
    for part in sorted(nodes):
        _state(glb, part, nodes[part], baked)
    return glb.to_bytes()


def side_of(name: str, middles: np.ndarray, suv: bool) -> np.ndarray:
    """Which welded part each triangle of the shell belongs to, by the middle of the triangle. A shell comes in few meshes, and a real body is
    not cut along these lines."""
    x, y, z = middles.T
    if re.match(r"Hood|hood", name):
        return np.full(len(x), "hood")
    if door := re.match(r"Door_(?:inner_)?F([LR])|door-front-(left|right)", name):
        return np.full(len(x), "door-lh" if door[1] == "L" or door[2] == "left" else "door-rh")
    roof, back = (1.4, -1.55) if suv else (1.33, -1.35)
    lean = np.clip(y - 0.95, 0, None) * 0.5  # the pillars lean inwards
    beside = (np.abs(z) > 0.63 - lean) & (x < 0.8) & (x > back - 0.35) & (y > 0.3)
    return np.where((y > roof - 0.05) & (np.abs(z) < 0.5), "roof", np.where(beside, np.where(z < 0, "side-lh", "side-rh"), "floor"))


def convert_body(data: bytes, suv: bool, baked: bool = True) -> bytes:
    """The bare body in the parts that the record of the body shop names, each in its place on the body."""
    model, glb = Model(data), Glb()
    steel = glb.material(STEEL)
    nodes: dict[str, dict[int, list]] = defaultdict(lambda: defaultdict(list))
    for name, (matrix, primitive) in sorted(model.parts.items()):
        if BRANDED.search(name) or not (SUV_SHELL if suv else SHELL).match(name):
            continue
        points, normals, uvs, indices = _read(model, matrix, primitive, suv)
        triangles = indices.reshape(-1, 3)
        sides = side_of(name, points[triangles].mean(axis=1), suv)
        for part in np.unique(sides):
            used, renumbered = np.unique(triangles[sides == part], return_inverse=True)
            nodes[str(part)][steel].append((points[used], normals[used], uvs[used], renumbered.reshape(-1)))
    for part in sorted(nodes):
        _state(glb, part, nodes[part], baked)
    return glb.to_bytes()


def _state(glb: Glb, state: str, groups: dict[int, list], baked: bool) -> None:
    """One mesh for one state. groups: per material its points, normals, uvs and indices."""
    pieces = [(points, normals, indices, (0.4, 0.4, 0.4)) for material in sorted(groups) for points, normals, _, indices in groups[material]]
    light = iter(part_light(pieces) if baked else [np.ones(p.shape) for p, *_ in pieces])
    parts = []
    for material in sorted(groups):
        points, normals, uvs, indices = zip(*groups[material], strict=True)
        offsets = np.cumsum([0, *(len(p) for p in points[:-1])])
        parts.append({"material": material, "points": np.concatenate(points), "normals": np.concatenate(normals), "smooth": True,
                      "colors": np.concatenate([next(light) for _ in points]),
                      "uvs": np.concatenate(uvs), "indices": np.concatenate([i + o for i, o in zip(indices, offsets, strict=True)])})
    glb.node(state, glb.mesh(state, parts, grid=False), extras={"state": state})


def convert(data: bytes, baked: bool = True) -> bytes:
    model, glb = Model(data), Glb()
    copied = _copied(model, glb)
    for state, (present, only) in STATES.items():
        groups: dict[int, list] = defaultdict(list)
        for name, (matrix, primitive) in sorted(model.parts.items()):
            if BRANDED.search(name) or not present(name):
                continue
            groups[glb.material(only) if only else copied(primitive["material"])].append(_read(model, matrix, primitive, False))
        _state(glb, state, groups, baked)
    return glb.to_bytes()
