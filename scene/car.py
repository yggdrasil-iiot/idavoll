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

SOURCE = Path(__file__).parent / "third-party" / "city-compact-95" / "model.glb"
SHELL = re.compile(r"Body_body|Bottom|Door_F[LR]_body|Door_inner|Hood_(body|inner)|Trunkdoor_(body|inner)")
BRANDED = re.compile(r"badge|Numberplate", re.I)
LATER = re.compile(r"Door|Wheel|Seats|Bumper_(front|rear)|Headlight|Taillight")  # taken off, or not fitted yet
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

    for state, present in ((s, SUV_STATES[s]) for s in states):
        groups: dict[int, list] = defaultdict(list)
        for name, (_, primitive) in sorted(model.parts.items()):
            if present(name):
                a = primitive["attributes"]
                groups[material(primitive["material"])].append((*(model.read(a[k]) for k in ("POSITION", "NORMAL", "TEXCOORD_0")), model.read(primitive["indices"])[:, 0]))
        _state(glb, state, groups, baked)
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
    turn = np.diag([-1.0, 1.0, -1.0])  # the model looks towards -x

    def copied(index: int) -> dict:
        """The model's own material, with its pictures carried over."""
        material = json.loads(json.dumps(model.json["materials"][index]))
        surface = material["pbrMetallicRoughness"]
        # Loss in a normal map bends the light by several degrees, so that one is kept exactly.
        for slot, exact in ((surface.get("baseColorTexture"), False), (surface.get("metallicRoughnessTexture"), False), (material.get("normalTexture"), True)):
            if slot:
                slot["index"] = glb.texture(webp(Image.open(io.BytesIO(model.image(slot["index"]))), exact))
        return material

    for state, (present, only) in STATES.items():
        groups: dict[int, list] = defaultdict(list)
        for name, (matrix, primitive) in sorted(model.parts.items()):
            if BRANDED.search(name) or not present(name):
                continue
            body = model.json["materials"][primitive["material"]]["name"] == "body"
            material = glb.material(only or (PAINT if body else copied(primitive["material"])))
            attributes = primitive["attributes"]
            linear = matrix[:3, :3] @ turn
            normals = model.read(attributes["NORMAL"]) @ np.linalg.inv(linear).T
            points = model.read(attributes["POSITION"]) @ linear + matrix[3, :3] @ turn + (0, GROUND, 0)
            groups[material].append((points, normals / np.linalg.norm(normals, axis=1, keepdims=True),
                                     model.read(attributes["TEXCOORD_0"]), model.read(primitive["indices"])[:, 0]))
        _state(glb, state, groups, baked)
    return glb.to_bytes()
