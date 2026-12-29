"""
What stands around the machines: people, the doors that conveyors go through, a paint kitchen, the floor of the assembly line.
Invented for this scene; nothing was copied. Nothing here is equipment of a record, so nothing here is named or coloured by one.
"""
from __future__ import annotations

import math

import numpy as np

from .equipment import Look, cabinet, join, moved, skid
from .shapes import Shape, aim, beam, box, cylinder, lathe, plate, rod, union

Point = tuple[float, float, float]


def _limb(a: Point, b: Point, r0: float, r1: float, segments: int = 14) -> Shape:
    """A rounded limb from a to b, r0 thick at a and r1 at b."""
    length = float(np.linalg.norm(np.array(b) - np.array(a)))
    round_ = [(r0 * math.sin(t), -r0 * math.cos(t) * 0.8) for t in np.linspace(0, math.pi / 2, 4)]
    end = [(r1 * math.cos(t), length + r1 * math.sin(t) * 0.8) for t in np.linspace(0, math.pi / 2, 4)]
    return aim(lathe([*round_, *end[:-1], (0, end[-1][1])], segments), a, b)


def _oval(shape: Shape, depth: float) -> Shape:
    """Flattens a turned shape along z. The normals follow."""
    pieces = []
    for p, n, t in shape.pieces:
        n = n / (1, 1, depth)
        pieces.append((p * (1, 1, depth), n / np.linalg.norm(n, axis=1, keepdims=True), t))
    return Shape(pieces)


def person(hands: tuple[Point, Point], elbows: tuple[Point, Point], stride: float = 0.05, coat: str = "Vest") -> Look:
    """Somebody at work, 1.76 m tall, facing +z. hands and elbows: left (+x) and right. There is no face."""
    hips, shoulders = [(s * 0.095, 0.9, 0) for s in (1, -1)], [(s * 0.185, 1.42, -0.01) for s in (1, -1)]
    feet = [(s * 0.12, 0.09, s * stride) for s in (1, -1)]
    knees = [(s * 0.115, 0.49, s * stride * 0.5 + 0.025) for s in (1, -1)]
    legs = union(_limb(h, k, 0.092, 0.062) + _limb(k, f, 0.062, 0.05) for h, k, f in zip(hips, knees, feet, strict=True))
    shoes = union(box(0.095, 0.085, 0.27, 0.03).at(x, 0, z + 0.045) for x, _, z in feet)
    trunk = _oval(lathe([(0, 0.84), (0.15, 0.85), (0.165, 0.93), (0.152, 1.08), (0.178, 1.28), (0.172, 1.4), (0.09, 1.475), (0.055, 1.5), (0, 1.5)], 24), 0.66)
    vest = _oval(lathe([(0, 0.96), (0.17, 0.96), (0.166, 1.08), (0.19, 1.28), (0.184, 1.41), (0.1, 1.482), (0, 1.482)], 24), 0.7)
    bands = union(_oval(lathe([(r, y), (r + 0.003, y + 0.004), (r + 0.003, y + 0.046), (r, y + 0.05)], 24), 0.7) for r, y in ((0.17, 1.03), (0.186, 1.17)))
    sleeves = union(_limb(s, e, 0.062, 0.05) + _limb(e, h, 0.05, 0.036) for s, e, h in zip(shoulders, elbows, hands, strict=True))
    gloves = union(_limb(h, tuple(np.array(h) + (np.array(h) - np.array(e)) / np.linalg.norm(np.array(h) - np.array(e)) * 0.09), 0.042, 0.034, 10)
                   for h, e in zip(hands, elbows, strict=True))
    head = _oval(lathe([(0, 1.5), (0.052, 1.5), (0.055, 1.55), (0.076, 1.59), (0.084, 1.65), (0.08, 1.71), (0.05, 1.76), (0, 1.775)], 20), 1.12).at(0, 0, 0.012)
    cap = _oval(lathe([(0.096, 1.665), (0.098, 1.69), (0.088, 1.745), (0.055, 1.785), (0, 1.8)], 24), 1.14).at(0, 0, 0.006) + box(0.15, 0.012, 0.1, 0.005).at(0, 1.664, 0.13)
    cap += _oval(lathe([(0, 1.665), (0.096, 1.665)][::-1], 24), 1.14).at(0, 0, 0.006)
    return {"Trousers": legs + trunk + sleeves, coat: vest, "Label": bands, "Black": shoes + gloves, "Skin": head, "White": cap}


def portal(width: float, height: float, y: float = 0) -> Look:
    """A door in a wall behind it: a frame, the dark beyond it, and a shutter that is rolled up. It faces +z; its sill is at y."""
    posts = union(box(0.22, height + 0.2, 0.3, 0.012).at(s * (width / 2 + 0.11), y, 0.1) for s in (-1, 1))
    slats = union(box(width, 0.085, 0.03, 0.006).at(0, y + height - 0.5 + 0.09 * i, 0.02) for i in range(6))
    marks = union(box(0.23, 0.9, 0.31, 0.012).at(s * (width / 2 + 0.11), y, 0.1) for s in (-1, 1))
    return {"Frame": posts + box(width + 0.44, 0.24, 0.3, 0.012).at(0, y + height, 0.1), "Beyond": box(width, height, 0.02, 0).at(0, y, -0.035),
            "Housing": slats + rod((-width / 2 - 0.2, y + height + 0.42, 0.18), (width / 2 + 0.2, y + height + 0.42, 0.18), 0.23, 28),
            "MarkYellow": marks} if y == 0 else {"Frame": posts + box(width + 0.44, 0.24, 0.3, 0.012).at(0, y + height, 0.1),
                                                 "Beyond": box(width, height, 0.02, 0).at(0, y, -0.035), "Housing": slats}


def fence_gate() -> Look:
    """The one door of a guarded cell, as wide as a fence panel, with the switch that stops the cell when it is opened."""
    bars = union(box(0.012, 1.7, 0.012, 0).at(-0.6 + 0.1 * i, 0.15, 0) for i in range(13)) + union(box(1.26, 0.012, 0.012, 0).at(0, 0.3 + 0.28 * i, 0) for i in range(6))
    leaf = union(box(0.05, 1.8, 0.05, 0.005).at(s * 0.655, 0.12, 0) for s in (-1, 1)) + union(box(1.31, 0.05, 0.05, 0.005).at(0, y, 0) for y in (0.12, 1.02, 1.87))
    posts = union(box(0.09, 2.1, 0.09, 0.008).at(s * 0.74, 0, 0) for s in (-1, 1)) + box(1.57, 0.09, 0.09, 0.008).at(0, 2.1, 0)
    return {"Yellow": posts, "Black": bars + leaf + box(0.09, 0.3, 0.1, 0.01).at(0.7, 0.98, 0.075), "Steel": rod((0.52, 0.95, 0.07), (0.52, 1.2, 0.07), 0.013, 10),
            "Label": box(0.3, 0.22, 0.006, 0).at(-0.2, 1.42, 0.028)}


LINE_FLOOR = 0.43  # just under a skid on the line


def slat_floor(length: float) -> Look:
    """The floor of the assembly line: a belt of steel slats that carries the cars, with wooden decks beside it for the people."""
    pitch = 0.325
    n = round(length / pitch)
    slats = union(box(pitch - 0.012, 0.04, 2.56, 0.004).at(-length / 2 + pitch * (i + 0.5), LINE_FLOOR - 0.04, 0) for i in range(n))
    decks = box(length, 0.05, 0.74, 0.006).at(0, LINE_FLOOR - 0.05, 1.68) + box(length, 0.05, 0.5, 0.006).at(0, LINE_FLOOR - 0.05, -1.56)
    skirts = union(box(length, LINE_FLOOR - 0.05, 0.04, 0).at(0, 0, z) for z in (2.02, -1.78))
    edges = box(length, 0.055, 0.05, 0.006).at(0, LINE_FLOOR - 0.05, 2.045) + box(length, 0.055, 0.05, 0.006).at(0, LINE_FLOOR - 0.05, -1.795)
    seams = union(box(length, 0.052, 0.03, 0).at(0, LINE_FLOOR - 0.05, z) for z in (1.295, -1.295)) + plate(length, 2.56).at(y=LINE_FLOOR - 0.045)
    ends = union(box(0.05, LINE_FLOOR - 0.045, 3.84, 0).at(s * (length / 2 - 0.025), 0, 0.12) for s in (-1, 1))
    return {"Deck": slats, "Ply": decks, "Frame": skirts + ends, "Yellow": edges, "Black": seams}


def step() -> Look:
    """Two steps up to the floor of the line, from +z."""
    return {"Frame": box(1.1, 0.13, 0.62, 0.006) + box(1.1, 0.15, 0.32, 0.006).at(0, 0.13, -0.15), "Yellow": box(1.1, 0.02, 0.05, 0.004).at(0, 0.115, 0.29) + box(1.1, 0.02, 0.05, 0.004).at(0, 0.265, -0.01)}


def skid_return(depth: float, height: float = 3.55) -> Look:
    """Empty skids go back to the paint shop on an upper level: two chains along z, from the lift at z = 0 to a wall at -depth."""
    long = union(beam(depth, 0.24, 0.14).turn("y", 90).at(x, height, -depth / 2) for x in (-1.5, 1.5))
    chains = union(box(0.09, 0.08, depth - 0.1, 0.006).at(x, height + 0.24, -depth / 2) for x in (-1.5, 1.5))
    spots = [-1.0 - (depth - 2.0) * i / 3 for i in range(4)]
    ties = union(beam(3.1, 0.18, 0.12).at(0, height + 0.02, z) for z in spots)
    posts = union(box(0.18, height, 0.18, 0.01).at(x, 0, z) + box(0.4, 0.02, 0.4, 0.004).at(x, 0, z) for x in (-2.7, 2.7) for z in spots[1::2])
    cross = union(beam(5.6, 0.22, 0.14).at(0, height - 0.22, z) for z in spots[1::2])
    walk = box(0.8, 0.03, depth - 0.4, 0.004).at(2.25, height + 0.2, -depth / 2)
    rails = union(rod((2.62, height + 0.23 + h, -0.3), (2.62, height + 0.23 + h, -depth + 0.2), 0.018, 8) for h in (0.5, 1.0))
    rails += union(rod((2.62, height + 0.23, z), (2.62, height + 1.23, z), 0.018, 8) for z in np.linspace(-0.3, -depth + 0.2, 6))
    marks = union(box(0.2, 1.0, 0.2, 0.012).at(x, 0.02, z) for x in (-2.7, 2.7) for z in spots[1::2])
    empties = [moved(skid(), 0, height + 0.32, -3.2 - 2.4 * i) for i in range(int((depth - 4) / 2.4) + 1)]
    return join({"Frame": long + ties + posts + cross, "Steel": chains, "Deck": walk, "Yellow": rails + marks}, *empties)


def mix_room(length: float, depth: float = 3.3, height: float = 3.1) -> Look:
    """The paint kitchen: a closed room with a glazed front towards +z, a door, and its own exhaust. Its back is the wall of the shop."""
    front, n = depth / 2, round(length / 1.8)
    bay = length / n
    sills = box(length, 0.95, 0.12, 0.006).at(0, 0, front) + box(length, height - 2.35, 0.12, 0.006).at(0, 2.35, front)
    sides = union(box(0.12, height, depth, 0.006).at(s * (length / 2 - 0.06), 0, 0) for s in (-1, 1))
    mullions = union(box(0.09, 1.42, 0.14, 0.006).at(-length / 2 + bay * i, 0.94, front) for i in range(n + 1))
    glass = box(length - 0.1, 1.4, 0.012, 0).at(0, 0.95, front)
    roof = box(length + 0.1, 0.12, depth + 0.1, 0.01).at(y=height)
    door = -length / 2 + bay * (n - 0.5)
    leaf = box(1.05, 2.15, 0.17, 0.01).at(door, 0.02, front)
    lamps = union(box(1.2, 0.04, 0.14, 0.006).at(-length / 2 + bay * (i + 0.5), height - 0.06, 0.4) for i in range(0, n, 2))
    unit = box(2.2, 0.8, 1.5, 0.03).at(length / 4, height + 0.2, -0.3) + box(0.5, 0.5, 0.5, 0.02).at(length / 4 - 1.5, height + 0.3, -0.3)
    pipes = union(rod((-length / 2 + 1, height + 0.3 + 0.09 * i, front - 0.4), (length / 2 - 0.6, height + 0.3 + 0.09 * i, front - 0.4), 0.032, 12) for i in range(4))
    holders = union(box(0.05, 0.62, 0.05, 0.004).at(-length / 2 + 1.2 + (length - 2.2) * i / 5, height + 0.1, front - 0.34) for i in range(6))
    return {"Cabinet": sills + sides + roof, "Structure": mullions + holders, "Glass": glass, "Guard": leaf, "Lamp": lamps, "Duct": unit, "Steel": pipes,
            "Black": box(0.04, 0.2, 0.05, 0.008).at(door + 0.4, 1.02, front + 0.1) + plate(length - 0.3, depth - 0.1).at(y=0.012), "MarkYellow": box(0.34, 0.26, 0.004, 0).at(door - 0.1, 1.6, front + 0.09)}


def bolster_rails(length: float) -> Look:
    """Rails in the floor along z on which a die rolls out of the press, and the plate it rolls on."""
    rails = union(box(0.09, 0.03, length, 0.004).at(x, 0, 0) for x in (-1.05, 1.05))
    return {"Steel": rails, "Black": union(plate(0.24, length).at(x, 0.01, 0) for x in (-1.05, 1.05))}


PEOPLE: dict[str, Look] = {
    # Hands in front of the chest: at a screen or a rack. One arm raised: at something above. Both arms down: standing.
    "PersonWorking": person(((0.13, 1.16, 0.42), (-0.12, 1.2, 0.44)), ((0.27, 1.17, 0.12), (-0.27, 1.17, 0.13))),
    "PersonReaching": person(((0.12, 1.62, 0.42), (-0.2, 1.05, 0.36)), ((0.25, 1.38, 0.2), (-0.28, 1.14, 0.07)), 0.12),
    "PersonStanding": person(((0.27, 0.87, 0.07), (-0.27, 0.87, 0.07)), ((0.265, 1.13, -0.05), (-0.265, 1.13, -0.05)), 0.02),
}
SCENERY: dict[str, Look] = PEOPLE | {
    "Portal": portal(2.7, 2.7), "UpperPortal": portal(5.0, 1.9, 3.45), "SlatFloor": slat_floor(6.5), "Step": step(),
    "SkidReturn": skid_return(12.4),
}
SHOP_SCENERY: dict[str, Look] = {"FenceGate": fence_gate(), "MixRoom": mix_room(14.4), "BolsterRails": bolster_rails(6.4), "ControlRow": join(*(moved(cabinet(1.0, 1.9, 0.5), 1.02 * (i - 1.5)) for i in range(4)))}
