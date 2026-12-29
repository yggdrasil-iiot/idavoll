"""
What the building of the whole paint line has: a dip tank for e-coat, two ovens, a sealer cell, three spray booths and the check.
Invented for this scene; nothing was copied. As in equipment.py each function returns {material: Shape} with its foot on y = 0. A
body goes along x on its skid. Tank and ovens have glass towards +z, so that the bodies in them are seen; real ones are closed.
"""
from __future__ import annotations

import numpy as np

from .equipment import Look, cabinet, hmi, join, light_tunnel, moved, signal_tower
from .shapes import Shape, aim, beam, box, cylinder, lathe, plate, rod, tube, union
from .shops import CROSS, _doorway, _smooth

SIDES = (-1, 1)
#: The bodies go east along z = OUT, across at x = ACROSS, and back west along z = HOME. A body that is painted again
#: leaves that way at one of WEST, goes back along z = LANE, and waits at one of PADS on z = ASIDE.
OUT, LANE, HOME, ACROSS, ASIDE = 4.0, -3.4, -8.0, 30.0, -0.6
WEST = (-32.6, -22.1)
PADS = (-16.0, -10.5, -5.0, 0.5, 6.0, 11.5)
#: The tank: half its length, its rim, the height of the bath, and that of the rail over it.
TANK, RIM, BATH, RAIL = 7.4, 2.8, 2.6, 6.2
BED = 3.25


def _glazed(length: float, z: float, low: float, high: float, top: float, n: int) -> Look:
    """A long wall with windows between posts."""
    step = length / n
    return {"Cabinet": box(length, low, 0.14, 0.01).at(0, 0, z) + box(length, top - high, 0.14, 0.01).at(0, high, z),
            "Structure": union(box(0.1, high - low + 0.02, 0.16, 0.01).at(-length / 2 + i * step, low - 0.01, z) for i in range(n + 1)),
            "Glass": box(length - 0.06, high - low, 0.012, 0).at(0, low, z)}


def dip_tank() -> Look:
    """A tank as long as three bodies. The bodies hang from a rail and go down into the bath and out of it."""
    w = 3.6
    n = 8
    tank = join(_glazed(2 * TANK, w / 2, 0.5, RIM - 0.18, RIM, n), {
        "Cabinet": box(2 * TANK, RIM, 0.14, 0.01).at(0, 0, -w / 2) + union(box(0.14, RIM, w, 0.01).at(s * TANK, 0, 0) for s in SIDES),
        "Black": plate(2 * TANK - 0.2, w - 0.1).at(0, 0.06, 0), "Bath": box(2 * TANK - 0.16, BATH - 0.08, w - 0.18, 0).at(0, 0.08, 0)})
    # Tubes along the back wall drive the paint onto the body, and pumps in front keep the bath moving.
    anodes = union(rod((x, 0.3, -w / 2 + 0.17), (x, RIM + 0.12, -w / 2 + 0.17), 0.055, 16) for x in np.linspace(-TANK + 0.8, TANK - 0.8, 12))
    bus = rod((-TANK + 0.4, RIM + 0.16, -w / 2 + 0.17), (TANK - 0.4, RIM + 0.16, -w / 2 + 0.17), 0.03, 10)
    pumps = union(rod((x, 0.34, w / 2 + 0.75), (x + 0.6, 0.34, w / 2 + 0.75), 0.17, 26) + box(1.15, 0.12, 0.5, 0.01).at(x + 0.3, 0, w / 2 + 0.75) for x in (-5.4, 0.9))
    pipes = union(tube(_smooth([(x + 0.62, 0.34, w / 2 + 0.75), (x + 1.0, 0.36, w / 2 + 0.75), (x + 1.2, 0.36, w / 2 + 0.5), (x + 1.2, 0.36, w / 2 - 0.02)]), 0.08, 16) for x in (-5.4, 0.9))
    # The rail over the tank and before and behind it, on portals.
    reach = TANK + 4.5
    frames = [-reach, -TANK - 0.35, -2.6, 2.6, TANK + 0.35, reach]
    posts = union(box(0.2, RAIL + 0.36, 0.2, 0.01).at(x, 0, z) + box(0.46, 0.025, 0.46, 0.004).at(x, 0, z) for x in frames for z in (-2.75, 2.75))
    cross = union(beam(5.7, 0.26, 0.16).turn("y", 90).at(x, RAIL + 0.36, 0) for x in frames)
    rails = union(beam(2 * reach + 0.3, 0.24, 0.14).at(0, RAIL, z) for z in (-1.35, 1.35))
    chain = box(2 * reach, 0.05, 0.05, 0).at(0, RAIL + 0.12, -1.18) + box(2 * reach, 0.05, 0.05, 0).at(0, RAIL + 0.12, 1.18)
    walk = box(2 * TANK, 0.05, 0.85, 0.004).at(0, RIM - 0.4, -w / 2 - 0.55)
    walk_rail = union(rod((-TANK, RIM - 0.35 + y, -w / 2 - 0.95), (TANK, RIM - 0.35 + y, -w / 2 - 0.95), 0.018, 8) for y in (0.5, 1.0))
    walk_rail += union(rod((x, 0, -w / 2 - 0.95), (x, RIM + 0.65, -w / 2 - 0.95), 0.02, 8) for x in np.linspace(-TANK, TANK, 9))
    fume = union(box(2.4, 0.3, 0.34, 0.02).at(x, RIM - 0.02, -w / 2 - 0.2) + tube(_smooth([(x, RIM + 0.2, -w / 2 - 0.3), (x, RIM + 1.0, -w / 2 - 0.36), (x, RIM + 4.6, -w / 2 - 0.36)]), 0.17, 20) for x in (-4.9, 0, 4.9))
    lamps = union(box(2.2, 0.04, 0.12, 0.006).at(x, RAIL - 0.08, 0) for x in (-5.2, -1.75, 1.75, 5.2))
    return join(tank, {"Steel": anodes + bus + pipes, "Motor": pumps, "Frame": posts + cross, "Yellow": rails + walk_rail, "Black": chain, "Structure": walk, "Duct": fume, "Lamp": lamps},
                moved(cabinet(1.6, 1.9, 0.5), 4.3, 0, w / 2 + 0.8), moved(hmi(), 6.2, 0, w / 2 + 0.8))


def hanger() -> Look:
    """Holds a body over the tank and in it: two masts on each side that slide through the rail, with hooks under the skid. Its foot is that of the skid."""
    masts = union(box(0.1, 6.1, 0.1, 0.008).at(x, 0.02, z) for x in (-1.75, 1.75) for z in (-1.35, 1.35))
    hooks = union(box(0.09, 0.08, 1.0, 0.008).at(x, 0.0, s * 0.92) for x in (-1.75, 1.75) for s in SIDES)
    ties = union(box(3.5, 0.09, 0.07, 0.008).at(0, y, z) for y in (3.1, 6.02) for z in (-1.35, 1.35))
    return {"Yellow": masts + hooks + ties}


def paint_oven(length: float = 18.0) -> Look:
    """A tunnel of insulated panels with burners on its roof. Its front has windows here."""
    w, h = CROSS
    n = 12
    step = length / n
    front = _glazed(length, w / 2, 0.45, 2.5, h, n)
    walls = union(box(step - 0.03, h, 0.2, 0.02).at(-length / 2 + (i + 0.5) * step, 0, -w / 2) for i in range(n)) + union(box(step - 0.03, 0.2, w + 0.2, 0.02).at(-length / 2 + (i + 0.5) * step, h, 0) for i in range(n))
    ends = union(_doorway(s * length / 2, w, h, 2.5, 2.45, 0.2) for s in SIDES)
    hoods = union(box(0.9, 0.5, 3.0, 0.03).at(s * (length / 2 + 0.42), 2.5, 0) for s in SIDES)
    zones = [length * f for f in (-0.32, -0.02, 0.28)]
    burners = union(box(2.1, 1.0, 1.5, 0.03).at(x, h + 0.24, -0.3) for x in zones)
    ducts = union(cylinder(0.26, 6.0, 30, 0.01).at(x - 0.5, h + 1.2, -0.3) + rod((x + 1.05, h + 0.8, -0.3), (x + 2.3, h + 0.8, -0.3), 0.24, 28)
                  + tube(_smooth([(x + 2.25, h + 0.8, -0.3), (x + 2.6, h + 0.74, -0.3), (x + 2.75, h + 0.45, -0.3), (x + 2.75, h + 0.1, -0.3)]), 0.24, 24) for x in zones)
    ribs = union(box(0.07, 0.1, w + 0.3, 0.008).at(-length / 2 + i * step, h + 0.2, 0) for i in range(n + 1))
    gas = rod((-length / 2 + 0.6, h + 0.5, 1.4), (zones[-1] + 0.5, h + 0.5, 1.4), 0.045, 12) + union(rod((x + 0.5, h + 0.5, 1.4), (x + 0.5, h + 0.5, 0.42), 0.035, 12) for x in zones)
    lamps = union(box(step - 0.3, 0.05, 0.1, 0.006).at(-length / 2 + (i + 0.5) * step, 2.72, w / 2 - 0.2) for i in range(n))
    nozzles = union(box(0.3, 2.1, 0.12, 0.01).at(-length / 2 + (i + 0.5) * step, 0.35, -w / 2 + 0.2) for i in range(n))
    return join(front, {"Cabinet": walls + ends, "Housing": ribs + hoods + nozzles, "Duct": ducts, "Motor": burners, "MarkYellow": gas, "Lamp": lamps, "Black": plate(length - 0.3, w - 0.3).at(0, 0.012, 0)},
                moved(cabinet(1.2, 1.75, 0.42), -length / 2 + 1.4, 0, w / 2 + 0.6))


def _arms(places: tuple[tuple[float, int], ...]) -> tuple[Shape, Shape]:
    """Arms on rails that reach over a body. They belong to the station and are no equipment of their own."""
    arms, joints = [], []
    for x, s in places:
        a, b, c = (x, 0.85, s * 1.75), (x + 0.12 * s, 1.75, s * 1.95), (x + 0.3 * s, 1.95, s * 1.18)
        arms += [box(0.36, 0.26, 0.3, 0.05).at(x, 0.74, s * 1.75), aim(box(0.15, 0.93, 0.17, 0.04), a, b), aim(lathe([(0, 0), (0.085, 0), (0.06, 0.6), (0.05, 0.78), (0, 0.78)], 24), b, c)]
        joints += [rod((x - 0.12, *a[1:]), (x + 0.12, *a[1:]), 0.13, 26), rod((b[0] - 0.1, *b[1:]), (b[0] + 0.1, *b[1:]), 0.105, 26),
                   aim(lathe([(0, 0), (0.05, 0), (0.055, 0.12), (0.03, 0.2), (0, 0.2)], 20), c, (c[0], c[1] - 0.16, c[2] - s * 0.12))]
    return union(arms), union(joints)


def _rails(length: float) -> Shape:
    return union(box(length, 0.12, 0.2, 0.01).at(0, 0.62, s * 1.75) + union(box(0.12, 0.62, 0.14, 0.01).at(x, 0, s * 1.75) for x in np.linspace(-length / 2 + 0.3, length / 2 - 0.3, 4)) for s in SIDES)


def spray_booth(length: float = 8.0) -> Look:
    """A lit tunnel with windows on both sides, arms inside, and the air supply on its roof."""
    w, h = CROSS
    n = 5
    step = length / n
    sides = join(_glazed(length, w / 2, 0.8, 2.6, h, n), _glazed(length, -w / 2, 0.8, 2.6, h, n))
    ends = union(_doorway(s * length / 2, w, h, 2.5, 2.45) for s in SIDES)
    roof = box(length, 0.06, w, 0).at(y=h - 0.06)
    lamps = union(box(step - 0.4, 0.05, 0.14, 0.006).at(-length / 2 + (i + 0.5) * step, 2.85, s * (w / 2 - 0.35)) for i in range(n) for s in SIDES)
    grate = union(box(length - 0.2, 0.03, 0.035, 0).at(0, 0.02, s * (0.95 + 0.1 * i)) for i in range(12) for s in SIDES)
    house = box(length - 0.2, 0.95, w - 0.5, 0.03).at(0, h + 0.02, 0) + box(length * 0.6, 1.3, 2.5, 0.03).at(-0.4, h + 1.0, -0.4)
    ribs = union(box(0.05, 1.0, w - 0.44, 0.006).at(-length / 2 + 0.15 + i * (length - 0.3) / 6, h, 0) for i in range(7))
    air = rod((length * 0.27, h + 1.6, -0.4), (length * 0.36, h + 1.6, -0.4), 0.52, 34) + cylinder(0.42, 5.2, 34, 0.01).at(-0.8, h + 2.2, -0.5)
    arms, joints = _arms(((-1.6, 1), (1.6, -1)))
    return join(sides, {"Cabinet": ends + roof, "Lamp": lamps, "Steel": grate + _rails(length - 1.2), "Guard": house, "Housing": ribs, "Duct": air, "White": arms, "RobotJoint": joints, "Black": plate(length - 0.2, w - 0.2).at(y=0.012)})


def sealer_cell(length: float = 7.0) -> Look:
    """An open cell in which seams are sealed: arms on both sides under a frame with lamps, and drums with the sealer."""
    w, h = CROSS
    posts = union(box(0.14, h - 0.3, 0.14, 0.01).at(x, 0, z) for x in (-length / 2, 0, length / 2) for z in (-w / 2, w / 2))
    beams = union(beam(length + 0.14, 0.2, 0.14).at(0, h - 0.3, z) for z in (-w / 2, w / 2)) + union(beam(w, 0.2, 0.14).turn("y", 90).at(x, h - 0.3, 0) for x in (-length / 2, 0, length / 2))
    lamps = union(box(length / 2 - 0.5, 0.05, 0.12, 0.006).at(x, h - 0.4, z) for x in (-length / 4, length / 4) for z in (-1.5, 0, 1.5))
    arms, joints = _arms(((-1.7, 1), (1.7, 1), (-1.7, -1), (1.7, -1)))
    drums = union(lathe([(0, 0.05), (0.29, 0.05), (0.29, 0.86), (0, 0.86)], 30).at(x, 0, -w / 2 - 0.7) for x in (-0.5, 0.35))
    presses = union(rod((x, 0.86, -w / 2 - 0.7), (x, 1.75, -w / 2 - 0.7), 0.05, 14) + box(0.7, 0.1, 0.16, 0.01).at(x, 1.72, -w / 2 - 0.7) for x in (-0.5, 0.35))
    hoses = union(tube(_smooth([(x, 0.95, -w / 2 - 0.6), (x, 1.6, -w / 2 - 0.3), (x, h - 0.5, -w / 2 + 0.1), (x * 2.4, h - 0.45, -1.6), (x * 3.2, 2.1, -1.9)]), 0.025, 10) for x in (-0.5, 0.35))
    guard = union(box(length, 1.1, 0.012, 0).at(0, 0.2, s * w / 2) for s in SIDES)
    return join({"Frame": posts + beams, "Lamp": lamps, "White": arms, "RobotJoint": joints, "Steel": _rails(length - 0.8) + presses, "Guard": drums, "Black": hoses, "Glass": guard}, moved(hmi(), length / 2 - 0.6, 0, w / 2 + 0.6))


def paint_check() -> Look:
    """Arches of light under which the film is measured and the paint is looked over."""
    benches = union(box(1.2, 0.04, 0.55, 0.008).at(x, 0.92, 3.0) + union(box(0.05, 0.92, 0.05, 0.004).at(x + dx, 0, 3.0 + dz) for dx in (-0.55, 0.55) for dz in (-0.22, 0.22)) for x in (-1.4,))
    return join(light_tunnel(5.6), {"Steel": benches}, moved(hmi(), 1.4, 0, 2.95), moved(signal_tower(), -2.6, 3.0, 2.2))


def transfer(low: float, high: float) -> Look:
    """Two rails across, on which a table takes a body from one way to another."""
    length, mid = high - low, (high + low) / 2
    rails = union(box(0.09, 0.07, length, 0.006).at(x, 0, mid) for x in (-1.3, 1.3))
    sleepers = union(box(3.0, 0.03, 0.12, 0.004).at(0, 0, z) for z in np.linspace(low + 0.3, high - 0.3, round(length / 1.2)))
    chain = box(0.12, 0.04, length, 0).at(0, 0.0, mid)
    edges = union(plate(0.09, length).at(s * 2.5, 0.009, mid) for s in SIDES)
    return {"Steel": rails, "Black": sleepers + chain, "MarkYellow": edges}


def lane_marks(x0: float, x1: float) -> Look:
    """The way of a body that is painted again, marked on the floor."""
    pads = union(plate(4.8, 0.08).at(x, 0.008, ASIDE - LANE + 1.0) + plate(0.08, 1.9).at(x - 2.4, 0.008, ASIDE - LANE) + plate(0.08, 1.9).at(x + 2.4, 0.008, ASIDE - LANE) for x in PADS)
    arrows = union((plate(0.9, 0.12) + plate(0.5, 0.12).turn("y", 40).at(0.3, 0, 0.15) + plate(0.5, 0.12).turn("y", -40).at(0.3, 0, -0.15)).at(x, 0.009, 0) for x in np.linspace(x0 + 4, x1 - 4, 6))
    return {"MarkYellow": union(plate(x1 - x0, 0.09).at((x0 + x1) / 2, 0.008, s * 1.1) for s in SIDES), "MarkWhite": arrows + pads}


PAINT_MACHINES: dict[str, Look] = {"DipTank": dip_tank(), "PaintOven": paint_oven(), "SealerCell": sealer_cell(), "SprayBooth": spray_booth(), "PaintCheck": paint_check()}
PAINT_PARTS: dict[str, Look] = PAINT_MACHINES | {"Hanger": hanger(), "TransferRails": transfer(HOME - 1.4, OUT + 1.4), "LaneRails": transfer(HOME - 1.4, LANE + 1.2), "LaneMarks": lane_marks(WEST[0], ACROSS)}
