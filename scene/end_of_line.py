"""
What the building at the end of the line has: a wheel aligner, a roll and brake tester, the final inspection with its spray
tunnel and light arches, and a rework bay on the way back to the start. Invented for this scene; nothing was copied. As in
equipment.py each function returns {material: Shape} with its foot on y = 0, and a car stands along x with its middle at the
origin and its wheels on the floor.
"""
from __future__ import annotations

import math

from .equipment import Look, cabinet, hmi, join, moved, signal_tower
from .shapes import Shape, beam, box, cylinder, lathe, plate, rod, tube, union

SIDES = (-1, 1)
AXLES = (-1.33, 1.3)  # about where the wheels of both cars stand
TRACK = 0.78
#: The cars go round: along z = 0, back along z = BACK, with half a circle at either end.
BACK, WEST, EAST = -8.6, -24.0, 14.6
#: Beside the way back: where cars wait that are inspected again later.
ASIDE, PADS = -11.8, (-8.0, -13.8, -19.6)
#: Where the cars wait that may not leave yet: x of all of them, and z of each.
YARD, SLOTS = 24.6, (-7.4, -4.4, -1.4, 1.6, 4.6)


def _guide(length: float = 5.6) -> Shape:
    return union(box(length, 0.06, 0.09, 0.012).at(0, 0, s * 1.2) for s in SIDES)


def aligner() -> Look:
    """Measures how the wheels stand: a turntable under each of them, a head with cameras beside each, and a bar that levels the steering wheel."""
    plates = union(box(0.74, 0.02, 0.62, 0.004).at(x, 0, s * TRACK) for x in AXLES for s in SIDES)
    tables = union(cylinder(0.25, 0.012, 30).at(x, 0.02, s * TRACK) for x in AXLES for s in SIDES)
    rails = union(box(4.5, 0.07, 0.16, 0.008).at(0, 0, s * 1.72) for s in SIDES)
    foots = union(box(0.46, 0.14, 0.42, 0.014).at(x, 0.07, s * 1.74) + box(0.18, 0.62, 0.2, 0.014).at(x, 0.2, s * 1.82) for x in AXLES for s in SIDES)
    heads = union(box(0.74, 0.32, 0.12, 0.024).at(x, 0.42, s * 1.6) for x in AXLES for s in SIDES)
    eyes = union(rod((x + dx, 0.56 + dy, s * 1.54), (x + dx, 0.56 + dy, s * 1.515), 0.045, 20) for x in AXLES for s in SIDES for dx, dy in ((-0.27, 0.05), (0.27, 0.05), (0, -0.05)))
    chains = union(tube([(x, 0.5, s * 1.9), (x + 0.1, 0.34, s * 2.02), (x + 0.4, 0.09, s * 2.02), (x + 0.9, 0.05, s * 1.98)], 0.024) for x in AXLES for s in SIDES)
    posts = union(box(0.18, 3.1, 0.18, 0.01).at(x, 0, z) + box(0.42, 0.025, 0.42, 0.004).at(x, 0, z) for x in (-2.6, 2.6) for z in (-2.35, 2.35))
    beams = union(beam(5.4, 0.22, 0.14).at(0, 3.12, z) for z in (-2.35, 2.35)) + union(beam(4.7, 0.18, 0.12).turn("y", 90).at(x, 3.12, 0) for x in (-2.6, 0.2, 2.6))
    lamps = [(x, z) for x in (-1.3, 1.5) for z in (-1.3, 1.3)]
    level = rod((0.2, 3.05, 0.4), (0.2, 2.1, 0.4), 0.022, 12) + box(0.5, 0.05, 0.09, 0.01).at(0.2, 2.06, 0.4)
    screen = box(1.5, 0.86, 0.08, 0.016).at(3.0, 2.0, -2.9).turn("y", 0)
    return join({"Black": plates + eyes + chains, "Steel": tables + rails + level, "Agv": foots, "Tool": heads, "Frame": posts + beams + rod((3.0, 0, -2.95), (3.0, 2.0, -2.95), 0.05, 14),
                 "Lamp": union(box(1.5, 0.03, 0.09, 0.006).at(x, 3.04, z) for x, z in lamps), "Housing": union(box(1.58, 0.07, 0.16, 0.01).at(x, 3.06, z) for x, z in lamps) + screen,
                 "Screen": box(1.4, 0.76, 0.006, 0.002).at(3.0, 2.05, -2.858), "MarkYellow": _guide() + union(box(0.2, 0.9, 0.2, 0.012).at(x, 0.026, z) for x in (-2.6, 2.6) for z in (-2.35, 2.35))},
                moved(cabinet(1.2, 1.75, 0.42), -1.3, 0, 3.2), moved(signal_tower(), -0.85, 1.75, 3.2), moved(hmi(), 0.6, 0, 3.2))


def _fan() -> Look:
    """Blows against the front of a car that drives without moving."""
    ring = lathe([(0.52, 0), (0.6, 0), (0.62, 0.05), (0.62, 0.4), (0.6, 0.44), (0.52, 0.44), (0.52, 0)], 36).turn("z", 90).at(0.22, 1.0, 0)
    grille = union(rod((-0.2, 1.0 + 0.53 * math.sin(a), 0.53 * math.cos(a)), (-0.2, 1.0 - 0.53 * math.sin(a), -0.53 * math.cos(a)), 0.008, 6) for a in [math.pi * i / 8 for i in range(8)])
    hub = rod((-0.18, 1.0, 0), (0.12, 1.0, 0), 0.13, 24)
    blades = union(box(0.05, 0.42, 0.17, 0.012).turn("y", 28).at(0, 0.09, 0).turn("x", 60 * i).at(0, 1.0, 0) for i in range(6))
    foot = box(0.7, 0.06, 1.1, 0.012) + union(box(0.09, 0.95, 0.07, 0.01).at(0, 0.04, s * 0.66) for s in SIDES)
    return {"Cabinet": ring, "Steel": grille, "Motor": hub, "Black": blades, "Frame": foot}


def roll_tester() -> Look:
    """A car drives and brakes here without going anywhere: two rolls under each wheel, most of them below the floor."""
    pits = union(box(1.0, 0.012, 1.0, 0.002).at(x, 0, s * 0.86) for x in AXLES for s in SIDES)
    rolls = union(rod((x + dx, -0.155, s * 0.42), (x + dx, -0.155, s * 1.3), 0.2, 36) for x in AXLES for dx in (-0.21, 0.21) for s in SIDES)
    ribs = union(rod((x + dx, -0.155, s * (0.42 + 0.176 * i) - 0.006), (x + dx, -0.155, s * (0.42 + 0.176 * i) + 0.006), 0.2025, 36) for x in AXLES for dx in (-0.21, 0.21) for s in SIDES for i in range(1, 5))
    frames = union(box(1.12, 0.03, 0.07, 0.004).at(x, 0, s * z) for x in AXLES for s in SIDES for z in (0.36, 1.38)) + union(box(0.07, 0.03, 1.08, 0.004).at(x + dx, 0, s * 0.87) for x in AXLES for dx in (-0.53, 0.53) for s in SIDES)
    motors = union(rod((x, 0.3, s * 1.56), (x, 0.3, s * 2.1), 0.17, 28) + box(0.44, 0.13, 0.62, 0.012).at(x, 0, s * 1.83) + box(0.18, 0.12, 0.2, 0.012).at(x, 0.44, s * 1.83) for x in AXLES for s in SIDES)
    fins = union(rod((x, 0.3, s * (1.62 + 0.08 * i)), (x, 0.3, s * (1.62 + 0.08 * i) + 0.012), 0.185, 28) for x in AXLES for s in SIDES for i in range(6))
    guards = union(rod((x0, y, s * 2.32), (x1, y, s * 2.32), 0.024, 12) for x0, x1 in ((-2.6, 2.6),) for y in (0.5, 1.0) for s in SIDES) + union(rod((x, 0, s * 2.32), (x, 1.0, s * 2.32), 0.028, 12) for x in (-2.6, -0.9, 0.9, 2.6) for s in SIDES)
    pillar = box(0.16, 2.7, 0.16, 0.01).at(3.0, 0, -2.0) + beam(1.7, 0.14, 0.1).turn("y", 90).at(3.0, 2.72, -1.2)
    board = box(0.09, 0.62, 1.1, 0.014).at(3.0, 2.02, -0.95)
    hood = tube([(-2.4, 0.3, -0.45), (-2.7, 0.22, -0.55), (-2.95, 0.12, -1.0), (-3.05, 0.12, -1.8), (-3.1, 0.4, -2.45), (-3.1, 1.4, -2.6), (-3.1, 4.4, -2.6)], 0.05, 16)
    return join({"Black": pits + hood + board, "Steel": rolls, "Skid": ribs, "Frame": frames + pillar, "Motor": motors + fins, "Yellow": guards, "Screen": box(0.004, 0.52, 1.0, 0).at(2.952, 2.07, -0.95), "MarkYellow": _guide(7.0)},
                moved(_fan(), 3.15, 0, 0.75), moved(cabinet(1.6, 1.9, 0.5), 0.4, 0, 3.2), moved(signal_tower(), 1.0, 1.9, 3.2), moved(hmi(), -1.2, 0, 3.2))


def final_inspection() -> Look:
    """First a spray tunnel with glass sides, then arches of light in which people look a car over."""
    x0, x1 = -4.0, 0.5
    posts = union(box(0.12, 2.9, 0.12, 0.01).at(x, 0, z) for x in (x0, -1.75, x1) for z in (-1.75, 1.75))
    rims = union(beam(x1 - x0 + 0.12, 0.14, 0.12).at((x0 + x1) / 2, y, z) for y in (0.14, 2.92) for z in (-1.75, 1.75)) + union(beam(3.5, 0.14, 0.12).turn("y", 90).at(x, 2.92, 0) for x in (x0, -1.75, x1))
    glass = union(box(2.1, 2.55, 0.016, 0.002).at(x, 0.24, z) for x in (-2.875, -0.625) for z in (-1.75, 1.75))
    roof = box(x1 - x0, 0.03, 3.4, 0.004).at((x0 + x1) / 2, 3.0, 0)
    rings, nozzles = [], []
    for x in (-3.4, -2.6, -1.0, -0.2):
        rings.append(tube([(x, 0.3, 1.6), (x, 2.2, 1.6), (x, 2.68, 1.2), (x, 2.7, 0), (x, 2.68, -1.2), (x, 2.2, -1.6), (x, 0.3, -1.6)], 0.022))
        for s in SIDES:
            nozzles += [rod((x, y, s * 1.6), (x, y, s * 1.52), 0.02, 10) for y in (0.5, 0.95, 1.4, 1.85)]
        nozzles += [rod((x, 2.69, z), (x, 2.6, z), 0.02, 10) for z in (-0.9, -0.3, 0.3, 0.9)]
    feed = rod((x0, 3.12, 1.2), (x1, 3.12, 1.2), 0.06, 18) + tube([(x1, 3.12, 1.2), (0.7, 3.1, 1.5), (0.78, 2.6, 2.3), (0.78, 0.7, 2.5)], 0.05)
    drain = box(x1 - x0 - 0.1, 0.008, 3.2, 0).at((x0 + x1) / 2, 0, 0)
    bars = union(box(0.02, 0.016, 3.1, 0.002).at(x0 + 0.15 + 0.15 * i, 0.004, 0) for i in range(int((x1 - x0) / 0.15) - 1))
    tank = cylinder(0.42, 1.3, 32, 0.03).at(0.9, 0.1, 2.75) + box(0.5, 0.36, 0.4, 0.02).at(-0.1, 0.08, 2.75)
    pump = rod((-0.4, 0.3, 2.75), (-0.75, 0.3, 2.75), 0.13, 24) + box(1.0, 0.08, 0.5, 0.01).at(-0.4, 0, 2.75)
    arches, holders = [], []
    for x in (1.7, 2.7, 3.7):
        path = [(x, 0.12, 1.95), (x, 1.9, 1.95), (x, 2.5, 1.5), (x, 2.75, 0.8), (x, 2.75, -0.8), (x, 2.5, -1.5), (x, 1.9, -1.95), (x, 0.12, -1.95)]
        arches.append(tube(path, 0.03, 10))
        holders.append(tube([(x + 0.07, y * 1.02, z * 1.03) for _, y, z in path], 0.055, 10))
        holders.append(union(box(0.36, 0.05, 0.36, 0.006).at(x + 0.05, 0, s * 1.98) for s in SIDES))
    ties = union(rod((1.7, 2.84, z), (3.8, 2.84, z), 0.025, 10) for z in (-0.8, 0.8))
    return join({"Frame": posts + rims + union(holders) + ties, "Glass": glass, "Housing": roof, "Steel": union(rings) + union(nozzles) + feed + bars, "Black": drain, "Duct": tank, "Motor": pump, "Lamp": union(arches),
                 "MarkYellow": _guide(8.6)}, moved(cabinet(0.9, 1.75, 0.42), 2.2, 0, 3.0), moved(signal_tower(), 2.5, 1.75, 3.0), moved(hmi(), 3.3, 0, 2.9))


def rework_bay() -> Look:
    """A lift with two posts, whose arms are folded back, with the tools beside it."""
    posts = union(box(0.42, 3.4, 0.3, 0.016).at(-0.1, 0, s * 1.75) + box(0.95, 0.03, 0.7, 0.006).at(-0.1, 0, s * 1.75) for s in SIDES)
    bridge = beam(3.6, 0.2, 0.16).turn("y", 90).at(-0.1, 3.42, 0)
    slides = union(box(0.3, 0.62, 0.12, 0.014).at(-0.1, 0.12, s * 1.56) for s in SIDES)
    arms = union(rod((-0.1 + d * 0.14, 0.17, s * 1.5), (-0.1 + d * 1.15, 0.17, s * 1.38), 0.045, 14) + cylinder(0.075, 0.07, 22).at(-0.1 + d * 1.15, 0.15, s * 1.38) for s in SIDES for d in SIDES)
    motor = box(0.24, 0.42, 0.26, 0.014).at(0.12, 1.75, -1.98) + cylinder(0.1, 0.3, 24).at(0.12, 2.17, -1.98)
    screws = union(rod((0.13, 0.4, s * 1.7), (0.13, 3.35, s * 1.7), 0.02, 12) for s in SIDES)
    hose = tube([(0.12, 1.75, -1.98), (0.28, 1.0, -2.05), (0.2, 0.1, -2.05)], 0.018) + union(tube([(x, 3.3, 1.9), (x, 2.4, 1.95), (x + 0.12, 1.6, 1.98), (x + 0.02, 1.2, 1.96)], 0.012) for x in (-1.9, 1.7))
    reels = union(rod((x - 0.07, 3.3, 1.9), (x + 0.07, 3.3, 1.9), 0.16, 26) for x in (-1.9, 1.7))
    gantry = union(box(0.12, 3.5, 0.12, 0.01).at(x, 0, 2.2) for x in (-2.6, 2.6)) + beam(5.4, 0.16, 0.1).at(0, 3.52, 2.2)
    area = union(plate(5.6, 0.08).at(0, 0.009, z) for z in (-2.5, 2.5)) + union(plate(0.08, 5.0).at(x, 0.009, 0) for x in (-2.8, 2.8))
    return join({"Yellow": posts, "Frame": bridge + gantry, "Tool": slides + reels, "Steel": arms + screws, "Motor": motor, "Black": hose, "MarkYellow": area,
                 "Lamp": union(box(2.0, 0.03, 0.09, 0.006).at(x, 3.4, 2.2) for x in (-1.3, 1.3)), "Housing": union(box(2.08, 0.07, 0.16, 0.01).at(x, 3.42, 2.2) for x in (-1.3, 1.3))},
                moved(hmi(), 2.2, 0, -2.2, 180))


def _arc(middle_x: float, radius: float, start: float, width: float) -> Shape:
    """Half a circle on the floor around the middle between the two ways, from short pieces."""
    n = 30
    step = math.pi / n
    return union(plate((radius + width / 2) * step * 1.05, width).turn("y", math.degrees(-(start + step * (i + 0.5))) + 90).at(middle_x + radius * math.cos(start + step * (i + 0.5)), 0, BACK / 2 + radius * math.sin(start + step * (i + 0.5))) for i in range(n))


def road() -> Look:
    """The way of the cars: once round, and on to the places where they wait."""
    r, length, mid = -BACK / 2, EAST - WEST, (EAST + WEST) / 2
    grey = union(plate(length, 2.7).at(mid, 0, z) for z in (0, BACK)) + _arc(EAST, r, -math.pi / 2, 2.7) + _arc(WEST, r, math.pi / 2, 2.7)
    edges = union(plate(length, 0.08).at(mid, 0.004, z + s * 1.35) for z in (0, BACK) for s in SIDES if (z, s) != (0, 1))
    edges += plate(YARD - 3 - WEST, 0.08).at((YARD - 3 + WEST) / 2, 0.004, 1.35) + union(_arc(x, r + s * 1.35, start, 0.08).at(0, 0.004, 0) for x, start in ((EAST, -math.pi / 2), (WEST, math.pi / 2)) for s in SIDES)
    def arrow(x: float, z: float, way: int) -> Shape:
        return (plate(0.9, 0.12).at(0, 0, 0) + plate(0.5, 0.12).turn("y", 40).at(way * 0.3, 0, 0.15) + plate(0.5, 0.12).turn("y", -40).at(way * 0.3, 0, -0.15)).at(x, 0.006, z)
    ways = union(arrow(x, 0, 1) for x in (-20.5, -9.0, 1.6, 14.2)) + union(arrow(x, BACK, -1) for x in (11.0, 5.0, -8.0, -21.0))
    slots = union(plate(5.4, 0.08).at(YARD, 0.004, z) for z in (*(s - 1.5 for s in SLOTS), SLOTS[-1] + 1.5)) + plate(0.08, 3.0 * len(SLOTS)).at(YARD + 2.7, 0.004, sum(SLOTS) / len(SLOTS))
    pads = union(plate(5.2, 0.08).at(x, 0.004, ASIDE - 1.4) + plate(0.08, 1.5).at(x - 2.6, 0.004, ASIDE - 0.65) + plate(0.08, 1.5).at(x + 2.6, 0.004, ASIDE - 0.65) for x in PADS)
    return {"LineBay": (grey + plate(PADS[0] - PADS[-1] + 5.2, 1.85).at((PADS[0] + PADS[-1]) / 2, 0, ASIDE - 0.475) + plate(5.4, 3.0 * len(SLOTS)).at(YARD, 0, sum(SLOTS) / len(SLOTS))).at(y=0.006), "MarkYellow": edges.at(y=0.008), "MarkWhite": (ways + slots + pads).at(y=0.008)}


END_MACHINES: dict[str, Look] = {"Aligner": aligner(), "RollTester": roll_tester(), "FinalInspection": final_inspection(), "ReworkBay": rework_bay()}
END_PARTS: dict[str, Look] = END_MACHINES | {"Road": road()}
