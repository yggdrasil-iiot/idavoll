"""The baked light: open where nothing is near, dark in corners, coloured by neighbours, and joined up."""

import io

import numpy as np
import pytest
from PIL import Image

from scene.bake import part_light, refine, webp
from scene.shapes import box


def piece(shape, color=(0.5, 0.5, 0.5)):
    points, normals, triangles = shape.merged()
    return points, normals, triangles.reshape(-1), color


def light_on(pieces, normal, chosen=0, where=lambda p: True):
    points, normals, *_ = pieces[chosen]
    mask = (normals @ np.array(normal) > 0.99) & np.array([where(p) for p in points])
    return part_light(pieces)[chosen][mask].mean(axis=0)


def test_an_open_top_is_fully_lit():
    assert light_on([piece(box(1, 1, 1))], (0, 1, 0)) == pytest.approx([1, 1, 1], abs=0.02)


def test_the_floor_shades_what_is_close_to_it():
    side = [piece(box(1, 2, 1))]
    assert light_on(side, (1, 0, 0), where=lambda p: p[1] < 0.1)[0] < light_on(side, (1, 0, 0), where=lambda p: p[1] > 1.9)[0] - 0.2


def test_a_red_neighbour_makes_the_light_red():
    red, _, blue = light_on([piece(box(1, 1, 1)), piece(box(1, 1, 1).at(1.1, 0, 0), (0.8, 0.05, 0.05))], (1, 0, 0))
    assert red > blue + 0.15


def test_refining_keeps_the_surface_and_leaves_no_long_edge():
    points, normals, indices, _ = piece(box(0.3, 4, 0.3))
    p, n, i = refine(points, normals, indices, 0.5)
    corners = p[i.reshape(-1, 3)]
    assert np.linalg.norm(np.roll(corners, -1, axis=1) - corners, axis=2).max() <= 0.5
    volume = lambda c: np.einsum("ij,ij->i", c[:, 0], np.cross(c[:, 1], c[:, 2])).sum() / 6  # noqa: E731
    assert volume(corners) == pytest.approx(volume(points[indices.reshape(-1, 3)]))
    assert np.allclose(np.linalg.norm(n, axis=1), 1)
    # Joined: every edge is walked once in each direction.
    keys = [tuple(np.round(c, 5)) for c in p]
    edges = [(keys[t[k]], keys[t[(k + 1) % 3]]) for t in i.reshape(-1, 3) for k in range(3)]
    assert len(set(edges)) == len(edges)
    assert {(b, a) for a, b in edges} == set(edges)


def test_a_post_is_dark_only_where_its_guard_covers_it():
    post = refine(*piece(box(0.2, 4, 0.2))[:3], 0.5)
    guard = piece(box(0.3, 1, 0.3))
    light = part_light([(*post, (0.5, 0.5, 0.5)), guard])[0][:, 0]
    height = post[0][:, 1]
    assert light[(height > 0.1) & (height < 0.8)].max() < 0.5
    assert light[(height > 2) & (height < 3.9)].min() > 0.9


def test_an_exact_picture_keeps_every_pixel():
    pixels = np.random.default_rng(1).integers(0, 256, (64, 96, 3), dtype=np.uint8)
    back = [np.asarray(Image.open(io.BytesIO(webp(Image.fromarray(pixels), exact))).convert("RGB")) for exact in (True, False)]
    assert (back[0] == pixels).all()
    assert (back[1] != pixels).any()


def test_a_plain_surface_does_not_shade_itself():
    """Whatever way it faces: rays must clear the voxels of the surface they leave."""
    for turn in (0, 17, 30, 45):
        shape = box(2, 0.1, 2).turn("z", turn).turn("y", 25).at(0, 5, 0)
        points, normals, indices, color = piece(shape)
        points, normals, indices = refine(points, normals, indices, 0.3)
        light = part_light([(points, normals, indices, color)])[0]
        flat = (normals @ box(1, 1, 1).turn("z", turn).turn("y", 25).merged()[1].T).max(axis=1) > 0.999
        assert light[flat].min() > 0.93, turn
