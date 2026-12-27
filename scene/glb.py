"""Writes the small part of glTF 2.0 the exporter needs. The same input always gives the same bytes."""
from __future__ import annotations

import json
import struct

import numpy as np

COMPONENTS = {"f": 5126, "u4": 5125, "i2": 5122, "u2": 5123, "i1": 5120, "u1": 5121}
FINEST = 2.0 ** -11  # about half a millimetre; a part too large for a grid this fine keeps its floats
SHAPES = {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4"}


def settle(values: object, digits: int = 4) -> np.ndarray:
    """Rounds away the last bits, which differ between platforms' sine and cosine, and turns -0 into 0."""
    return (np.round(np.asarray(values, dtype=np.float64) + 1e-9, digits) + 0.0).astype("<f4")


class Glb:
    def __init__(self) -> None:
        self.json: dict = {"asset": {"version": "2.0", "generator": "idavoll scene export"}, "scene": 0,
                           "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "materials": [],
                           "accessors": [], "bufferViews": [], "images": [], "textures": [], "samplers": []}
        self.data = bytearray()
        self.pictures: dict[bytes, int] = {}
        self.steps: list[float] = []  # per mesh: the length of one step of its grid, which every node of it is scaled by

    def _accessor(self, array: np.ndarray, target: int | None = None, bounds: bool = False) -> int:
        kind = array.dtype.str[1:] if array.dtype.kind != "f" else "f"
        small = array.dtype.itemsize == 1
        width = 1 if array.ndim == 1 else array.shape[1]
        padded = width == 3 and array.dtype.itemsize < 4
        if padded:  # vertex attributes must be aligned to four bytes
            array = np.pad(array, ((0, 0), (0, 1)))
        view = {"buffer": 0, "byteOffset": len(self.data), "byteLength": array.nbytes}
        if small or padded:
            view["byteStride"] = 4 * array.dtype.itemsize
        if target:
            view["target"] = target
        self.data += array.tobytes() + b"\0" * (-array.nbytes % 4)
        self.json["bufferViews"].append(view)
        accessor = {"bufferView": len(self.json["bufferViews"]) - 1, "componentType": COMPONENTS[kind],
                    "count": len(array), "type": SHAPES[width]}
        if small:
            accessor["normalized"] = True
        if bounds:
            accessor |= {"min": array.min(axis=0)[:width].tolist(), "max": array.max(axis=0)[:width].tolist()}
        self.json["accessors"].append(accessor)
        return len(self.json["accessors"]) - 1

    def material(self, definition: dict) -> int:
        for extension in definition.get("extensions", {}):
            self.json["extensionsUsed"] = sorted({*self.json.get("extensionsUsed", []), extension})
        if definition not in self.json["materials"]:
            self.json["materials"].append(definition)
        return self.json["materials"].index(definition)

    def texture(self, picture: bytes) -> int:
        """The same picture is stored once."""
        known = self.pictures.setdefault(picture, len(self.pictures))
        if known == len(self.json["images"]):
            self.json["bufferViews"].append({"buffer": 0, "byteOffset": len(self.data), "byteLength": len(picture)})
            self.data += picture + b"\0" * (-len(picture) % 4)
            self.json["images"].append({"mimeType": "image/webp", "bufferView": len(self.json["bufferViews"]) - 1})
            self.json["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
            self._use("EXT_texture_webp")
            self.json["textures"].append({"sampler": 0, "extensions": {"EXT_texture_webp": {"source": known}}})
        return known

    def _use(self, extension: str) -> None:
        for key in ("extensionsUsed", "extensionsRequired"):
            self.json[key] = sorted({*self.json.get(key, []), extension})

    def mesh(self, name: str, parts: list[dict], grid: bool = True) -> int:
        """parts: material index, points and normals (n, 3), indices (m,), and optionally linear colours (n, 3 or 4) and
        uvs (n, 2). smooth keeps full normals, because bytes show as bands on a glossy curve.
        grid=False keeps floats, for a mesh that the viewer takes away from its node and thus from its scale."""
        self._use("KHR_mesh_quantization")
        reach = max(float(np.abs(settle(part["points"])).max()) for part in parts)
        step = 2.0 ** np.ceil(np.log2(reach / 32767)) if reach else 1.0
        step = float(step) if grid and step <= FINEST else 1.0
        self.steps.append(step)
        primitives = []
        for part in parts:
            points = settle(part["points"])
            attributes = {"POSITION": self._accessor(points if step == 1.0 else np.round(points / step).astype("<i2"), 34962, bounds=True),
                          "NORMAL": self._accessor(settle(part["normals"]) if part.get("smooth")
                                                   else np.round(settle(part["normals"]) * 127).astype("i1"), 34962)}
            if "uvs" in part:
                attributes["TEXCOORD_0"] = self._accessor(settle(part["uvs"]), 34962)
            if "colors" in part:
                attributes["COLOR_0"] = self._accessor(np.round(settle(part["colors"]) * 255).astype("u1"), 34962)
            primitives.append({"attributes": attributes, "material": part["material"],
                               "indices": self._accessor(np.asarray(part["indices"], dtype="<u4" if len(part["points"]) > 65535 else "<u2"), 34963)})
        self.json["meshes"].append({"name": name, "primitives": primitives})
        return len(self.json["meshes"]) - 1

    def node(self, name: str, mesh: int, translation=None, rotation=None, scale=None, instances: dict | None = None,
             parent: int | None = None, extras: dict | None = None) -> None:
        node: dict = {"name": name, "mesh": mesh}
        step = self.steps[mesh]
        for key, value in (("translation", translation), ("rotation", rotation)):
            if value is not None:
                node[key] = settle(value, 6).tolist()
        if instances:
            instances = instances | {"SCALE": settle(instances["SCALE"], 6) * step}
        elif scale is not None or step != 1.0:
            node["scale"] = (settle([1, 1, 1] if scale is None else scale, 6) * step).tolist()
        if instances:
            self._use("EXT_mesh_gpu_instancing")
            node["extensions"] = {"EXT_mesh_gpu_instancing": {"attributes": {
                key: self._accessor(values if key == "SCALE" else settle(values, 6)) for key, values in instances.items()}}}
        if extras:
            node["extras"] = extras
        self._place(node, parent)

    def group(self, name: str, translation, rotation, scale, extras: dict) -> int:
        """A node without a mesh, so that its place is exactly what the scene says and no grid step is in it."""
        return self._place({"name": name, "extras": extras, "translation": settle(translation, 6).tolist(),
                            "rotation": settle(rotation, 6).tolist(), "scale": settle(scale, 6).tolist()}, None)

    def _place(self, node: dict, parent: int | None) -> int:
        self.json["nodes"].append(node)
        siblings = self.json["scenes"][0]["nodes"] if parent is None else self.json["nodes"][parent].setdefault("children", [])
        siblings.append(len(self.json["nodes"]) - 1)
        return siblings[-1]

    def to_bytes(self) -> bytes:
        document = {k: v for k, v in self.json.items() if v != []} | {"buffers": [{"byteLength": len(self.data)}]}
        text = json.dumps(document, separators=(",", ":"), sort_keys=True).encode()
        text += b" " * (-len(text) % 4)
        length = 12 + 8 + len(text) + 8 + len(self.data)
        return (struct.pack("<4sII", b"glTF", 2, length) + struct.pack("<I4s", len(text), b"JSON") + text
                + struct.pack("<I4s", len(self.data), b"BIN\0") + bytes(self.data))
