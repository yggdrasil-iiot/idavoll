"""
slim.py — makes the reduced copy of the second car that this repository's release carries.

Usage::

    python -m scene.slim mmc_generic_small_suv_car.glb mmc-small-suv-slim.glb

Sketchfab gives the original only to people who are signed in, so CI cannot download it. The reduced copy is attached to a
release and scene/assets.json records it. The original is MMC Generic Small SUV Car by MMC Works, CC BY 4.0, in its 1K version.
Changes: parts that cannot be seen in the hall are left out, and so are tangents, spare texture coordinates and most relief
pictures; pictures are smaller and stored as WebP; the body paint is white so that the viewer can give each car its own
colour; the car faces +x with its wheels on y = 0.
"""
from __future__ import annotations

import hashlib
import io
import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from .bake import webp
from .car import Model
from .glb import Glb

ORIGINAL = "12b91d500f05670190e6c9b55da1c57a229f0c859e89fda87aabec21e07a9bf7"
HIDDEN = re.compile(r"engine|spring-damper|suspension|exhaust|brake-caliper|pedals|trunk-panel")
SIZE = {"body": 1024}  # the door handles are only in the pictures of the body
RELIEF = {"body", "tire-low"}  # the others take their relief through a second set of coordinates and are never seen close


def picture(model: Model, texture: int, size: int) -> Image.Image:
    image = Image.open(io.BytesIO(model.image(texture))).convert("RGB")
    image.thumbnail((size, size), Image.Resampling.LANCZOS)
    return image


def unpainted(image: Image.Image) -> Image.Image:
    """The paint is the only warm colour in the picture of the body; trim is grey or black."""
    pixels = np.asarray(image).astype(float)
    paint = np.clip((pixels[..., :1] - pixels[..., 2:]) / 20, 0, 1)
    return Image.fromarray(np.round(pixels * (1 - paint) + 255 * paint).astype(np.uint8))


def slim(data: bytes) -> bytes:
    model, glb = Model(data), Glb()
    turn = np.array([[0.0, 0.0, -1.0], [0.0, 1.0, 0.0], [1.0, 0.0, 0.0]])  # the model looks towards +z

    def reduced(index: int) -> dict:
        material = json.loads(json.dumps(model.json["materials"][index]))
        for unused in ("extensions", "occlusionTexture"):
            material.pop(unused, None)
        name, surface = material["name"], material["pbrMetallicRoughness"]
        size = SIZE.get(name, 512)
        if color := surface.get("baseColorTexture"):
            image = picture(model, color["index"], size)
            color["index"] = glb.texture(webp(unpainted(image) if name == "body" else image, False))
        if rough := surface.get("metallicRoughnessTexture"):
            rough["index"] = glb.texture(webp(picture(model, rough["index"], size), False))
        if name in RELIEF:
            material["normalTexture"]["index"] = glb.texture(webp(picture(model, material["normalTexture"]["index"], size), name == "body"))
        else:
            material.pop("normalTexture", None)
        return material

    placed = {name: (model.read(p["attributes"]["POSITION"]) @ matrix[:3, :3] + matrix[3, :3]) @ turn
              for name, (matrix, p) in model.parts.items() if not HIDDEN.match(name)}
    ground = min(points[:, 1].min() for points in placed.values())
    kept: dict[int, int] = {}
    for name in sorted(placed):
        matrix, primitive = model.parts[name]
        attributes, index = primitive["attributes"], primitive["material"]
        if index not in kept:
            kept[index] = glb.material(reduced(index))
        normals = model.read(attributes["NORMAL"]) @ np.linalg.inv(matrix[:3, :3] @ turn).T
        uvs = model.read(attributes["TEXCOORD_0"]) if "TEXCOORD_0" in attributes else np.zeros((len(normals), 2))
        glb.node(name, glb.mesh(name, [{"material": kept[index], "points": placed[name] - (0, ground, 0), "smooth": True, "uvs": uvs,
                                        "normals": normals / np.linalg.norm(normals, axis=1, keepdims=True),
                                        "indices": model.read(primitive["indices"])[:, 0]}], grid=False))
    glb.json["asset"]["copyright"] = "MMC Generic Small SUV Car by MMC Works, CC BY 4.0, modified"
    return glb.to_bytes()


def main(source: str, out: str) -> None:
    data = Path(source).read_bytes()
    if hashlib.sha256(data).hexdigest() != ORIGINAL:
        raise SystemExit(f"{source}: not the 1K version this script was written for")
    result = slim(data)
    Path(out).write_bytes(result)
    print(f"{len(result):,} bytes, sha256 {hashlib.sha256(result).hexdigest()}")


if __name__ == "__main__":
    main(*sys.argv[1:])
