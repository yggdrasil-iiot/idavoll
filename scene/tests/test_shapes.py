"""Every solid must be closed enough to light: unit normals that agree with the way its triangles wind."""

import numpy as np
import pytest

from scene.shapes import beam, box, cylinder, lettering, plate, rod, tube

SOLIDS = {
    "box": box(1, 2, 3, 0.05), "thin box": box(1, 0.01, 1, 0.05), "sharp box": box(1, 1, 1, 0), "cylinder": cylinder(0.5, 1),
    "rod": rod((0, 0, 0), (1, 2, 3), 0.1), "beam": beam(4), "tube": tube([(0, 0, 0), (0, 1, 0), (1, 2, 0), (2, 2, 1)], 0.1),
    "turned": box(1, 2, 3).turn("x", 30).turn("y", 40).turn("z", 50).at(1, 2, 3),
}


@pytest.mark.parametrize("name", [*SOLIDS, "plate", "lettering"])
def test_normals_agree_with_winding(name):
    shape = SOLIDS.get(name) or {"plate": plate(1, 2), "lettering": lettering("LINE 2", 1)}[name]
    points, normals, triangles = shape.merged()
    assert np.allclose(np.linalg.norm(normals, axis=1), 1)
    a, b, c = (points[triangles[:, i]] for i in range(3))
    facing = np.cross(b - a, c - a)
    assert (np.linalg.norm(facing, axis=1) > 1e-10).all()
    assert (np.einsum("ij,ij->i", facing, normals[triangles].mean(axis=1)) > 0).all()


@pytest.mark.parametrize(("name", "volume"), [("box", 6), ("sharp box", 1), ("cylinder", np.pi / 4), ("turned", 6)])
def test_solids_enclose_their_volume(name, volume):
    points, _, triangles = SOLIDS[name].merged()
    a, b, c = (points[triangles[:, i]] for i in range(3))
    assert np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6 == pytest.approx(volume, rel=0.03)


def test_a_box_stands_on_the_floor():
    points, _, _ = box(1, 2, 3).merged()
    assert points.min(axis=0) == pytest.approx([-0.5, 0, -1.5])
    assert points.max(axis=0) == pytest.approx([0.5, 2, 1.5])


def test_an_l_is_not_mirrored():
    """Seen from above with +z towards the reader, the foot of an L points right and is near the reader."""
    points, _, _ = lettering("L", 6).merged()
    assert points[points[:, 0] > 0][:, 2].min() > 0
