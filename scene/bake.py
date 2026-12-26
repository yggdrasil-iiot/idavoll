"""
Baked soft light: how much of the hall's even light reaches a point, and what one bounce off its surroundings adds.

Rays march through a grid of voxels that holds the colour of what is there. Every step is plain element-wise
arithmetic on rounded inputs, so that all machines produce the same bytes and hall.json can pin them.
"""
from __future__ import annotations

import math
import zlib

import numpy as np

BOUNCE = 0.75   # part of the light that a surface gives back, on top of its own colour
FLOOR = 1       # colour index of the hall floor, which fills everything below y = 0
FLOOR_COLOR = (0.25, 0.25, 0.25)


def _directions(count: int) -> np.ndarray:
    """Evenly spread over the sphere."""
    i = np.arange(count) + 0.5
    up, turn = 1 - 2 * i / count, math.pi * (1 + 5 ** 0.5) * i
    flat = np.sqrt(1 - up * up)
    return np.round(np.stack([flat * np.cos(turn), up, flat * np.sin(turn)], axis=1), 6)


def _steps(last: float) -> list[float]:
    """Half voxels at first, so that no thin wall close by is stepped over, then wider strides."""
    steps, step = [], 0.0
    while step <= last:
        steps.append(round(step, 2))
        step += 0.5 if step < 3 else max(1.0, step * 0.12)
    return steps


class Voxels:
    def __init__(self, low: np.ndarray, high: np.ndarray, size: float, floor: bool) -> None:
        self.size = size
        self.low = np.floor(np.round(np.asarray(low), 4) / size) * size - 2 * size  # two, because rounding can move a surface by one
        self.shape = tuple(int(n) for n in np.ceil((np.round(np.asarray(high), 4) - self.low) / size) + 3)
        self.grid = np.zeros(self.shape, dtype=np.uint8)  # 0 is empty
        self.colors = [(0.0, 0.0, 0.0), FLOOR_COLOR]
        self.floor = floor

    def _index(self, points: np.ndarray) -> tuple[np.ndarray, ...]:
        return tuple(np.floor((points[:, i] - self.low[i]) / self.size).astype(np.int32) for i in range(3))

    def fill(self, samples: np.ndarray, color: tuple) -> None:
        color = tuple(color)
        if color not in self.colors:
            self.colors.append(color)
        x, y, z = self._index(samples)
        inside = (x >= 0) & (y >= 0) & (z >= 0) & (x < self.shape[0]) & (y < self.shape[1]) & (z < self.shape[2])
        self.grid[x[inside], y[inside], z[inside]] = self.colors.index(color)

    def light(self, points: np.ndarray, normals: np.ndarray, reach: float, rays: int = 64) -> np.ndarray:
        """Linear RGB per point; 1 where nothing is in the way."""
        points = np.round(points, 4) + np.round(normals, 4) * self.size * 1.7
        normals = np.round(normals, 4)
        colors = np.array(self.colors)
        total, weight = np.zeros((len(points), 3)), np.zeros(len(points))
        steps = _steps(reach / self.size)
        grid, (_, height, depth) = self.grid.ravel(), self.shape
        low, shape = self.low, np.array(self.shape)
        for d in _directions(rays):
            facing = normals[:, 0] * d[0] + normals[:, 1] * d[1] + normals[:, 2] * d[2]
            who = np.flatnonzero(facing > 0.05)
            if not len(who):
                continue
            hit = np.zeros(len(who), dtype=np.uint8)
            alive = np.arange(len(who))
            start = points[who]
            for step in steps:
                at = start[alive] + d * (self.size * step)
                x, y, z = (((at[:, i] - low[i]) / self.size).astype(np.int32) for i in range(3))
                # Outside is empty. Truncation puts -0.5 into cell 0, which is empty as well: the grid has a margin.
                inside = (x >= 0) & (y >= 0) & (z >= 0) & (x < shape[0]) & (y < shape[1]) & (z < shape[2])
                found = np.where(inside, grid.take((x * height + y) * depth + z, mode="clip"), 0).astype(np.uint8)
                if self.floor:
                    found[(found == 0) & (at[:, 1] < 0)] = FLOOR
                hit[alive] = found
                alive = alive[found == 0]
                if not len(alive):
                    break
            arrived = np.where((hit == 0)[:, None], 1.0, colors[hit] * BOUNCE)
            total[who] += arrived * facing[who][:, None]
            weight[who] += facing[who]
        return total / np.maximum(weight, 1e-6)[:, None]


def samples(points: np.ndarray, triangles: np.ndarray, spacing: float) -> np.ndarray:
    """Points on the triangles, close enough together to leave no hole in the grid."""
    corners = np.round(points[triangles], 4)

    def length(i: int, j: int) -> np.ndarray:
        e = corners[:, j] - corners[:, i]
        return np.sqrt(e[:, 0] * e[:, 0] + e[:, 1] * e[:, 1] + e[:, 2] * e[:, 2])

    # Start from the corner across the longest side, so that a long thin triangle gets few points across it.
    across = np.argmax(np.stack([length(1, 2), length(2, 0), length(0, 1)], axis=1), axis=1)
    rows = np.arange(len(corners))
    a, b, c = (corners[rows, (across + k) % 3] for k in range(3))
    corners = np.stack([a, b, c], axis=1)
    pairs = np.maximum(1, np.ceil(np.stack([length(0, 1), length(0, 2)], axis=1) / spacing)).astype(int)
    out = []
    for (n, m), who in _groups(pairs):
        i, j = (g.ravel() for g in np.meshgrid(np.arange(n + 1), np.arange(m + 1), indexing="ij"))
        keep = i * m + j * n <= n * m
        u, v = i[keep][None, :, None] / n, j[keep][None, :, None] / m
        out.append((a[who][:, None] + (b - a)[who][:, None] * u + (c - a)[who][:, None] * v).reshape(-1, 3))
    out = np.concatenate(out)
    # One point per small cell is enough, and a part is placed many times.
    cells = np.floor(out / (spacing / 2)).astype(np.int64)
    cells -= cells.min(axis=0)
    size = cells.max(axis=0) + 1
    return out[np.unique((cells[:, 0] * size[1] + cells[:, 1]) * size[2] + cells[:, 2], return_index=True)[1]]


def _groups(pairs: np.ndarray):
    unique, back = np.unique(pairs, axis=0, return_inverse=True)
    order = np.argsort(back.reshape(-1), kind="stable")
    ends = np.cumsum(np.bincount(back.reshape(-1)))
    for pair, start, end in zip(unique, [0, *ends[:-1]], ends, strict=True):
        yield (int(pair[0]), int(pair[1])), order[start:end]


def refine(points: np.ndarray, normals: np.ndarray, indices: np.ndarray, longest: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Halves every edge above `longest`, so that a dark spot at one end of a post does not darken all of it.
    Whether an edge is halved depends only on that edge, so neighbours stay joined."""
    triangles = indices.reshape(-1, 3)
    while True:
        corners = points[triangles]
        edges = np.roll(corners, -1, axis=1) - corners
        lengths = np.sqrt(edges[..., 0] * edges[..., 0] + edges[..., 1] * edges[..., 1] + edges[..., 2] * edges[..., 2])
        worst = np.argmax(np.round(lengths, 4), axis=1)
        split = np.flatnonzero(lengths[np.arange(len(triangles)), worst] > longest)
        if not len(split):
            # Two neighbours made the same middle point; keep one of them.
            _, first, back = np.unique(np.round(np.concatenate([points, normals], axis=1), 4), axis=0, return_index=True, return_inverse=True)
            return points[first], normals[first], back.reshape(-1)[triangles.reshape(-1)]
        a, b, c = (triangles[split, (worst[split] + k) % 3] for k in range(3))
        middle = len(points) + np.arange(len(split))
        between = normals[a] + normals[b]
        between /= np.sqrt(between[:, 0] ** 2 + between[:, 1] ** 2 + between[:, 2] ** 2)[:, None]
        points = np.concatenate([points, (points[a] + points[b]) / 2])
        normals = np.concatenate([normals, between])
        triangles = np.concatenate([np.delete(triangles, split, axis=0), np.stack([a, middle, c], axis=1), np.stack([middle, b, c], axis=1)])


def part_light(pieces: list[tuple], reach: float = 0.7) -> list[np.ndarray]:
    """pieces: (points, normals, indices, colour). Light on each piece's points from the part itself and the floor."""
    low = np.min([p.min(axis=0) for p, *_ in pieces], axis=0)
    high = np.max([p.max(axis=0) for p, *_ in pieces], axis=0)
    size = round(min(0.08, max(0.02, float((high - low).max()) / 160)), 3)
    voxels = Voxels(low, high, size, floor=low[1] > -0.01)
    for points, _, indices, color in pieces:
        voxels.fill(samples(points, indices.reshape(-1, 3), size * 0.7), color)
    out = []
    for points, normals, _, _ in pieces:
        both = np.round(np.concatenate([points, normals], axis=1), 3)
        unique, back = np.unique(both, axis=0, return_inverse=True)
        out.append(voxels.light(unique[:, :3], unique[:, 3:], reach)[back.reshape(-1)])
    return out


def png(pixels: np.ndarray) -> bytes:
    """An RGB picture without compression, because zlib versions compress differently."""
    height, width, _ = pixels.shape
    raw = b"".join(b"\0" + row.tobytes() for row in pixels)
    blocks = b"".join(bytes([i + 65535 >= len(raw)]) + len(part := raw[i:i + 65535]).to_bytes(2, "little")
                      + (len(part) ^ 0xFFFF).to_bytes(2, "little") + part for i in range(0, len(raw), 65535))
    stream = b"\x78\x01" + blocks + zlib.adler32(raw).to_bytes(4, "big")

    def chunk(kind: bytes, data: bytes) -> bytes:
        return len(data).to_bytes(4, "big") + kind + data + zlib.crc32(kind + data).to_bytes(4, "big")

    header = width.to_bytes(4, "big") + height.to_bytes(4, "big") + bytes([8, 2, 0, 0, 0])
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", stream) + chunk(b"IEND", b"")


def srgb(linear: np.ndarray) -> np.ndarray:
    """Through a table, because powers may differ in the last bit between machines."""
    table = np.array([round(255 * (12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055)) for v in (i / 4095 for i in range(4096))], dtype=np.uint8)
    return table[np.floor(np.clip(linear, 0, 1) * 4095 + 0.5).astype(int)]
