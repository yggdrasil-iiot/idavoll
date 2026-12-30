"""Bevelled solids for the hall. Sizes are in metres, y is up. A Shape is a list of (points, normals, triangles)."""
from __future__ import annotations

import math
from collections.abc import Iterable

import numpy as np


class Shape:
    def __init__(self, pieces: Iterable[tuple[np.ndarray, np.ndarray, np.ndarray]] = ()) -> None:
        self.pieces = list(pieces)

    def __add__(self, other: Shape) -> Shape:
        return Shape(self.pieces + other.pieces)

    def at(self, x: float = 0, y: float = 0, z: float = 0) -> Shape:
        return Shape((p + (x, y, z), n, t) for p, n, t in self.pieces)

    def turn(self, axis: str, degrees: float) -> Shape:
        c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
        m = {"x": [[1, 0, 0], [0, c, s], [0, -s, c]], "y": [[c, 0, -s], [0, 1, 0], [s, 0, c]],
             "z": [[c, s, 0], [-s, c, 0], [0, 0, 1]]}[axis]
        return Shape((p @ np.array(m), n @ np.array(m), t) for p, n, t in self.pieces)

    def merged(self) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        points, normals, triangles = zip(*self.pieces, strict=True)
        offsets = np.cumsum([0, *(len(p) for p in points[:-1])])
        return (np.concatenate(points), np.concatenate(normals),
                np.concatenate([t + o for t, o in zip(triangles, offsets, strict=True)]))


def union(shapes: Iterable[Shape]) -> Shape:
    return Shape(piece for shape in shapes for piece in shape.pieces)


def _faces(polygons: Iterable[np.ndarray]) -> Shape:
    """Flat convex polygons, counter-clockwise from outside."""
    points, normals, triangles = [], [], []
    for polygon in polygons:
        polygon = np.asarray(polygon, float)
        normal = np.cross(polygon[1] - polygon[0], polygon[2] - polygon[0])
        length = np.linalg.norm(normal)
        if length < 1e-12:
            continue
        start = len(points)
        points += list(polygon)
        normals += [normal / length] * len(polygon)
        triangles += [(start, start + i, start + i + 1) for i in range(1, len(polygon) - 1)]
    return Shape([(np.array(points), np.array(normals), np.array(triangles))])


def box(w: float, h: float, d: float, bevel: float = 0.01) -> Shape:
    """Centred in x and z, standing on y = 0. The bevel catches light on every edge."""
    half = np.array([w, h, d]) / 2
    b = min(bevel, *(half * 0.98))
    if b <= 0:
        b = 0.0
    polygons = []
    signs = (-1, 1)

    def corner(s, axis):
        """The corner s, on the face across `axis`."""
        return np.array([s[i] * (half[i] - (0 if i == axis else b)) for i in range(3)])

    def outward(polygon):
        polygon = np.array(polygon)
        normal = np.cross(polygon[1] - polygon[0], polygon[2] - polygon[0])
        return polygon if normal @ polygon.mean(axis=0) > 0 else polygon[::-1]

    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        for s in signs:
            ring = []
            for a, c in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                sign = [0, 0, 0]
                sign[axis], sign[u], sign[v] = s, a, c
                ring.append(corner(sign, axis))
            polygons.append(outward(ring))
        if b:
            for a in signs:
                for c in signs:  # the edge along `axis`
                    ends = []
                    for s in signs:
                        sign = [0, 0, 0]
                        sign[axis], sign[u], sign[v] = s, a, c
                        ends.append((corner(sign, u), corner(sign, v)))
                    polygons.append(outward([ends[0][0], ends[0][1], ends[1][1], ends[1][0]]))
    if b:
        polygons += [outward([corner((x, y, z), i) for i in range(3)]) for x in signs for y in signs for z in signs]
    return _faces(polygons).at(y=h / 2)


def lathe(profile: list[tuple[float, float]], segments: int = 20) -> Shape:
    """Turns (radius, y) points, listed from bottom to top on the outside, around the y axis."""
    pieces = []
    angles = np.linspace(0, 2 * math.pi, segments + 1)
    c, s = np.cos(angles), np.sin(angles)
    for (r0, y0), (r1, y1) in zip(profile, profile[1:], strict=False):
        slope = np.array([y1 - y0, r0 - r1])
        length = np.linalg.norm(slope)
        if length < 1e-9:
            continue
        nr, ny = slope / length
        points = np.concatenate([np.stack([r * c, np.full_like(c, y), -r * s], axis=1) for r, y in ((r0, y0), (r1, y1))])
        normals = np.tile(np.stack([nr * c, np.full_like(c, ny), -nr * s], axis=1), (2, 1))
        k = segments + 1
        quads = [t for i in range(segments) for t in ((i, i + 1, k + i + 1), (i, k + i + 1, k + i))]
        quads = [t for t in quads if len({tuple(np.round(points[j], 9)) for j in t}) == 3]
        pieces.append((points, normals, np.array(quads)))
    return Shape(pieces)


def cylinder(r: float, h: float, segments: int = 20, bevel: float = 0.006) -> Shape:
    b = min(bevel, r * 0.4, h * 0.4)
    return lathe([(0, 0), (r - b, 0), (r, b), (r, h - b), (r - b, h), (0, h)], segments)


def aim(shape: Shape, a, b) -> Shape:
    """Turns what stands on the origin along y so that it starts at point a and runs towards point b."""
    a, b = np.array(a, float), np.array(b, float)
    y = (b - a) / np.linalg.norm(b - a)
    x = np.cross(y, (0, 0, 1) if abs(y[2]) < 0.9 else (1, 0, 0))
    x /= np.linalg.norm(x)
    m = np.array([x, y, np.cross(x, y)])
    return Shape((p @ m + a, n @ m, t) for p, n, t in shape.pieces)


def rod(a, b, r: float, segments: int = 12) -> Shape:
    """A cylinder from point a to point b."""
    return aim(cylinder(r, float(np.linalg.norm(np.array(b, float) - np.array(a, float))), segments, 0), a, b)


def tube(path: list, r: float, segments: int = 10) -> Shape:
    """A smooth pipe or hose through the given points."""
    path = np.array(path, float)
    tangents = np.gradient(path, axis=0)
    tangents /= np.linalg.norm(tangents, axis=1, keepdims=True)
    side = np.cross(tangents[0], (0, 0, 1) if abs(tangents[0][2]) < 0.9 else (1, 0, 0))
    angles = np.linspace(0, 2 * math.pi, segments, endpoint=False)
    points, normals = [], []
    for p, t in zip(path, tangents, strict=True):
        side = side - t * (side @ t)
        side /= np.linalg.norm(side)
        other = np.cross(t, side)
        ring = np.outer(np.cos(angles), side) + np.outer(np.sin(angles), other)
        points.append(p + r * ring)
        normals.append(ring)
    k = segments
    triangles = [t for i in range(len(path) - 1) for j in range(k)
                 for t in ((i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k),
                           (i * k + j, (i + 1) * k + (j + 1) % k, (i + 1) * k + j))]
    return Shape([(np.concatenate(points), np.concatenate(normals), np.array(triangles))])


def beam(length: float, h: float = 0.3, w: float = 0.2, web: float = 0.012, flange: float = 0.02) -> Shape:
    """An H section along x, centred on it, with its lower flange on y = 0."""
    return (box(length, flange, w, 0.003) + box(length, flange, w, 0.003).at(y=h - flange)
            + box(length, h - 2 * flange, web, 0).at(y=flange))


def plate(w: float, d: float) -> Shape:
    """A flat rectangle facing up, centred."""
    x, z = w / 2, d / 2
    return _faces([[(-x, 0, z), (x, 0, z), (x, 0, -z), (-x, 0, -z)]])


# Stencil letters as strokes on a grid 4 wide and 6 high: enough for the marks on the floor.
_STROKES = {
    "L": "0600 0040", "I": "2026", "N": "0006 0640 4046", "E": "0006 0040 0333 0646", "S": "4606 0603 0343 4340 4000",
    "T": "0646 2620", "C": "4606 0600 0040", "P": "0006 0646 4643 4303", "B": "0006 0636 3633 0343 4340 4000", "1": "2026 1526 1030",
    "2": "0646 4643 4303 0300 0040", "3": "0646 4640 4000 1343", "4": "0603 0343 4640", "-": "1333", "D": "0006 0636 3645 4541 4130 3000",
    "O": "0006 0646 4640 4000", "U": "0600 0040 4046", "A": "0006 0646 4640 0343", "Y": "0623 4623 2320",
    "M": "0006 0623 2346 4640", "R": "0006 0646 4643 4303 2340",
}


def lettering(text: str, height: float) -> Shape:
    """Lies on the floor, read from +z, centred."""
    unit, strokes = height / 6, []
    width = 5.6
    start = -(len(text) * width - (width - 4)) / 2
    for i, letter in enumerate(text):
        for stroke in _STROKES.get(letter, "").split():
            ax, ay, bx, by = (int(c) for c in stroke)
            a = np.array([(start + i * width + ax) * unit, 0, (3 - ay) * unit])
            b = np.array([(start + i * width + bx) * unit, 0, (3 - by) * unit])
            along = (b - a) / np.linalg.norm(b - a) * unit * 0.45
            across = np.array([along[2], 0, -along[0]])
            strokes.append([a - along - across, b + along - across, b + along + across, a - along + across])
    polygons = [s if np.cross(np.subtract(s[1], s[0]), np.subtract(s[2], s[0]))[1] > 0 else s[::-1] for s in strokes]
    return _faces(polygons)
