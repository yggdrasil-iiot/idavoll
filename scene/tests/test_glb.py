"""Positions on the grid must come back to where they were, wherever a reader looks for the scale."""

import json

import numpy as np
import pytest

from scene.glb import FINEST, Glb

NORMALS, INDICES = np.tile([0.0, 1.0, 0.0], (3, 1)), np.array([0, 1, 2])


def read(glb):
    data = glb.to_bytes()
    length = int.from_bytes(data[12:16], "little")
    return json.loads(data[20:20 + length]), data[28 + length:]


def positions(document, binary, mesh=0):
    accessor = document["accessors"][document["meshes"][mesh]["primitives"][0]["attributes"]["POSITION"]]
    view = document["bufferViews"][accessor["bufferView"]]
    kind = {5122: "<i2", 5126: "<f4"}[accessor["componentType"]]
    size = np.dtype(kind).itemsize
    return accessor, np.ndarray((accessor["count"], 3), kind, binary, view["byteOffset"], (view.get("byteStride", 3 * size), size))


@pytest.mark.parametrize("size", [0.02, 1.0, 3.7, 15.9])
def test_a_point_on_the_grid_is_off_by_half_a_step_at_most(size):
    points = np.random.default_rng(2).uniform(-size, size, (3, 3))
    glb = Glb()
    glb.node("a", glb.mesh("a", [{"material": 0, "points": points, "normals": NORMALS, "indices": INDICES}]), scale=[1, 2, 1])
    document, binary = read(glb)
    accessor, stored = positions(document, binary)
    assert accessor["componentType"] == 5122
    assert accessor["max"] == stored.max(axis=0).tolist() and len(accessor["min"]) == 3
    scale = np.array(document["nodes"][0]["scale"])
    assert scale[1] == 2 * scale[0] <= 2 * FINEST
    assert np.abs(stored * scale - points * (1, 2, 1)).max() <= scale[1] / 2 + 1e-4


def test_an_instance_carries_the_step_in_its_scale():
    glb = Glb()
    points = np.array([[0, 0, 0], [1, 0, 0], [0, 1, 0]], dtype=float)
    mesh = glb.mesh("a", [{"material": 0, "points": points, "normals": NORMALS, "indices": INDICES}])
    glb.node("a", mesh, instances={"TRANSLATION": [[1, 2, 3]], "ROTATION": [[0, 0, 0, 1]], "SCALE": [[3, 3, 3]]})
    document, binary = read(glb)
    node = document["nodes"][0]
    view = document["bufferViews"][document["accessors"][node["extensions"]["EXT_mesh_gpu_instancing"]["attributes"]["SCALE"]]["bufferView"]]
    assert "scale" not in node
    assert np.allclose(positions(document, binary)[1] * np.frombuffer(binary, "<f4", 3, view["byteOffset"]), points * 3, atol=1e-3)


@pytest.mark.parametrize(("size", "grid"), [(40.0, True), (1.0, False)], ids=["too large", "asked for floats"])
def test_a_mesh_that_keeps_its_floats_keeps_its_node(size, grid):
    glb = Glb()
    points = np.eye(3) * size
    glb.node("a", glb.mesh("a", [{"material": 0, "points": points, "normals": NORMALS, "indices": INDICES}], grid=grid))
    document, binary = read(glb)
    accessor, stored = positions(document, binary)
    assert accessor["componentType"] == 5126 and "scale" not in document["nodes"][0]
    assert (stored == points).all()
