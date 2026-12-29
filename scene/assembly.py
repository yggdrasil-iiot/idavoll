"""
What the assembly building has and the hall does not: stations that take doors off and put them back, a glazing cell, the
marriage of body and drive, wheels, fluids, and the line on which a door is built while its car goes on. Invented for this
scene; nothing was copied. As in equipment.py each function returns {material: Shape} with its foot on y = 0, lamps are off,
and a car stands along x with its middle at the origin.
"""
from __future__ import annotations

import math

from .equipment import Look, _bolts, cabinet, hmi, join, moved, pallet, robot, signal_tower
from .shapes import Shape, beam, box, cylinder, lathe, plate, rod, tube, union

DOOR_LINE = -7.6  # z of the line of the doors
PITCH = 7.0
#: x of every station of line 2 in this building, in the order in which a car comes to them.
STOPS = {"TrimDoorsOff": -28.0, "Station1": -21.0, "Station2": -14.0, "Station3": -7.0, "GlassCell": 0.0, "Marriage": 7.0, "WheelStation": 14.0, "FluidFill": 21.0, "DoorsOn": 28.0}
SIDES = (-1, 1)


def _portal(height: float = 4.2, half: float = 2.7, deep: float = 2.55) -> Shape:
    """Four posts and the beams on them, over a car."""
    posts = union(box(0.18, height, 0.18, 0.01).at(x, 0, z) + box(0.42, 0.025, 0.42, 0.004).at(x, 0, z) for x in (-half, half) for z in (-deep, deep))
    along = union(beam(2 * half + 0.3, 0.24, 0.16).at(0, height, z) for z in (-deep, deep))
    across = union(beam(2 * deep, 0.2, 0.14).turn("y", 90).at(x, height + 0.24, 0) for x in (-half, 0, half))
    return posts + along + across


def _foot_marks(half: float = 2.7, deep: float = 2.55) -> Shape:
    return union(box(0.2, 0.9, 0.2, 0.012).at(x, 0.026, z) for x in (-half, half) for z in (-deep, deep))


def _lamps(y: float = 4.12) -> Look:
    spots = [(x, z) for x in (-1.25, 1.25) for z in (-1.95, 1.95)]
    return {"Lamp": union(box(1.5, 0.03, 0.09, 0.006).at(x, y, z) for x, z in spots), "Housing": union(box(1.58, 0.07, 0.16, 0.01).at(x, y + 0.02, z) for x, z in spots)}


def _door_arm(side: int) -> Look:
    """Carries a door beside the car: a trolley, a mast that slides, a jointed arm, and a frame with pads that holds the door."""
    z = side * 1.95
    trolley = box(0.5, 0.12, 0.42, 0.014).at(0, 4.02, z) + union(cylinder(0.05, 0.04, 16).turn("x", 90).at(x, 4.17, z + s * 0.12 - 0.02) for x in (-0.17, 0.17) for s in SIDES)
    mast = box(0.17, 1.15, 0.17, 0.012).at(0, 2.9, z)
    slide = box(0.11, 0.9, 0.11, 0.008).at(0, 2.12, z)
    joint = cylinder(0.09, 0.16, 24).at(0, 2.06, z) + cylinder(0.08, 0.14, 24).at(0.55, 2.05, z - side * 0.12)
    arm = rod((0, 2.12, z), (0.55, 2.12, z - side * 0.12), 0.05, 16) + rod((0.55, 2.1, z - side * 0.12), (0.12, 1.98, z - side * 0.36), 0.04, 16)
    near = z - side * 0.4
    frame = (union(box(0.95, 0.045, 0.045, 0.006).at(0.12, y, near) for y in (1.28, 1.92)) + union(box(0.045, 0.66, 0.045, 0.006).at(x, 1.28, near) for x in (-0.33, 0.57)))
    pads = union(rod((x, y, near), (x, y, near - side * 0.1), 0.018, 10) + rod((x, y, near - side * 0.1), (x, y, near - side * 0.13), 0.06, 18) for x in (-0.25, 0.5) for y in (1.34, 1.9))
    grip = tube([(-0.05, 1.3, near), (-0.05, 1.16, near + side * 0.12), (0.3, 1.16, near + side * 0.12), (0.3, 1.3, near)], 0.016)
    hose = tube([(0.1, 4.0, z), (0.2, 3.4, z + side * 0.16), (0.16, 2.6, z + side * 0.18), (0.3, 2.25, z), (0.35, 1.95, near + side * 0.06)], 0.014)
    return {"Frame": trolley, "Tool": mast + arm + frame, "Steel": slide + joint, "Black": pads + grip + hose, "Yellow": box(0.19, 0.16, 0.19, 0.01).at(0, 2.86, z)}


def door_work() -> Look:
    """Where the doors of a car are taken off or put back: an arm on either side, and a rail that carries doors to and from their own line."""
    way = DOOR_LINE - 1.95
    rail = beam(abs(way), 0.2, 0.12).turn("y", 90).at(-2.05, 4.5, 1.95 + way / 2)
    hangers = union(rod((-2.05, 4.7, z), (-2.05, 5.5, z), 0.02, 8) for z in (-4.2, -6.6))
    post = box(0.2, 4.5, 0.2, 0.01).at(-2.05, 0, DOOR_LINE - 0.9) + box(0.45, 0.025, 0.45, 0.004).at(-2.05, 0, DOOR_LINE - 0.9) + beam(0.95, 0.16, 0.1).turn("y", 90).at(-2.05, 4.34, DOOR_LINE - 0.45)
    hoist = box(0.3, 0.26, 0.34, 0.02).at(-2.05, 4.22, -4.9) + cylinder(0.09, 0.3, 22).turn("x", 90).at(-2.05, 4.3, -4.72)
    hook = rod((-2.05, 4.22, -4.9), (-2.05, 3.3, -4.9), 0.01, 6) + box(0.8, 0.05, 0.05, 0.006).at(-2.05, 3.25, -4.9)
    return join({"Frame": _portal() + rail + post, "Steel": hangers + hook, "Motor": hoist, "MarkYellow": _foot_marks()}, _lamps(), _door_arm(1), _door_arm(-1),
                moved(cabinet(0.8, 1.5, 0.4), 2.35, 0, 3.3), moved(signal_tower(), 2.6, 1.5, 3.3), moved(hmi(), 1.3, 0, 3.3))


def glass_cell() -> Look:
    """Two robots that set the windshield, one of them with the bead of glue, and the table on which the glass is centred."""
    legs = union(box(0.07, 0.85, 0.07, 0.006).at(x, 0, z) for x in (0.55, 2.05) for z in (-4.2, -3.2))
    table = legs + box(1.64, 0.06, 1.14, 0.008).at(1.3, 0.85, -3.7)
    pins = union(cylinder(0.022, 0.16, 12).at(x, 0.91, z) for x in (0.7, 1.3, 1.9) for z in (-4.05, -3.35))
    drum = cylinder(0.29, 0.86, 30, 0.012).at(-2.4, 0.02, -3.7) + box(0.75, 0.03, 0.75, 0.004).at(-2.4, 0, -3.7)
    pump = rod((-2.4, 0.88, -3.7), (-2.4, 1.75, -3.7), 0.05, 18) + box(0.5, 0.1, 0.2, 0.012).at(-2.4, 1.72, -3.7)
    hose = tube([(-2.4, 1.7, -3.6), (-2.2, 2.3, -3.4), (-1.7, 2.7, -3.2), (-1.4, 2.5, -2.9), (-1.2, 2.2, -2.3)], 0.022)
    return join(moved(robot(), -1.1, 0, -3.0), moved(robot(), 1.35, 0, 3.05, 180), {"Frame": table, "Steel": pins + pump, "Motor": drum, "Black": hose},
                moved(cabinet(0.9, 1.75, 0.42), 2.7, 0, 3.75), moved(signal_tower(), 2.95, 1.75, 3.75))


def marriage() -> Look:
    """Holds the body by its sills while the drive is brought up from below: four masts with arms, and a carrier with a lifting table on rails."""
    masts = union(box(0.3, 3.3, 0.34, 0.016).at(x, 0, z) + box(0.6, 0.04, 0.62, 0.006).at(x, 0, z) for x in (-1.45, 1.45) for z in (-1.95, 1.95))
    ties = union(beam(3.9, 0.22, 0.16).turn("y", 90).at(x, 3.3, 0) for x in (-1.45, 1.45)) + union(beam(2.9, 0.18, 0.14).at(0, 3.34, z) for z in (-1.95, 1.95))
    screws = union(rod((x, 0.5, s * 1.76), (x, 3.2, s * 1.76), 0.028, 14) for x in (-1.45, 1.45) for s in SIDES)
    arms = union(box(0.26, 0.22, 0.2, 0.012).at(x, 0.62, s * 1.7) + box(0.12, 0.09, 0.66, 0.01).at(x * 0.92, 0.68, s * 1.32) + cylinder(0.05, 0.045, 18).at(x * 0.92, 0.77, s * 1.04)
                 for x in (-1.45, 1.45) for s in SIDES)
    drives = union(cylinder(0.1, 0.26, 22).at(x, 3.5, z) + box(0.22, 0.14, 0.22, 0.012).at(x, 3.42, z) for x in (-1.45, 1.45) for z in (-1.95, 1.95))
    # The carrier waits beside the line; no record says when it moved.
    z = 4.1
    rails = union(box(0.07, 0.03, 3.2, 0.004).at(x, 0, z - 0.4) for x in (-0.8, 0.8))
    truck = box(2.5, 0.16, 1.05, 0.02).at(0, 0.12, z) + union(cylinder(0.08, 0.06, 18).turn("x", 90).at(x, 0.1, z + dz) for x in (-0.8, 0.8) for dz in (-0.4, 0.34))
    legs = union(rod((-s * 0.8, 0.3, z + dz), (s * 0.8, 0.72, z + dz), 0.03, 10) for s in SIDES for dz in (-0.4, 0.4))
    table = box(2.3, 0.06, 0.95, 0.008).at(0, 0.73, z)
    pins = union(cylinder(0.03, 0.1, 14).at(x, 0.79, z + dz) for x in (-0.95, 0.95) for dz in (-0.33, 0.33))
    spindles = union(cylinder(0.04, 0.2, 16).at(x, 0.79, z + dz) for x in (-0.55, 0.0, 0.55) for dz in (-0.38, 0.38))
    return join({"Frame": masts + ties, "Steel": screws + rails + legs + pins, "Tool": arms + table, "Motor": drives + spindles, "Agv": truck,
                 "Yellow": union(box(0.32, 0.8, 0.36, 0.014).at(x, 0.04, zz) for x in (-1.45, 1.45) for zz in (-1.95, 1.95)) + box(2.52, 0.05, 1.07, 0.01).at(0, 0.18, z)},
                moved(cabinet(0.9, 1.75, 0.42), -2.75, 0, 2.95), moved(signal_tower(), -2.5, 1.75, 2.95), moved(hmi(), 2.2, 0, 3.2))


def wheel(radius: float = 0.3, width: float = 0.2) -> Look:
    """A wheel that lies flat, for racks."""
    r, w = radius, width
    tyre = lathe([(r * 0.62, 0), (r * 0.94, 0), (r, w * 0.14), (r, w * 0.86), (r * 0.94, w), (r * 0.62, w)], 28)
    rim = lathe([(0, w * 0.3), (r * 0.5, w * 0.3), (r * 0.62, w * 0.12), (r * 0.62, w * 0.9), (r * 0.56, w * 0.9), (r * 0.46, w * 0.62), (0.05, w * 0.7), (0, w * 0.74)], 28)
    return {"Black": tyre, "Steel": rim}


def wheel_station() -> Look:
    """Tightens all bolts of a wheel at once: on either side a carriage on rails, with a head of five spindles for each axle."""
    parts = []
    for s in SIDES:
        z = s * 2.35
        rails = union(box(3.7, 0.05, 0.06, 0.004).at(0, 0.03, z + dz) for dz in (-0.28, 0.28))
        base = box(3.8, 0.03, 0.9, 0.004).at(0, 0, z)
        heads = []
        for x in (-1.33, 1.2):
            body = box(0.5, 0.95, 0.5, 0.02).at(x, 0.09, z + s * 0.05) + box(0.36, 0.36, 0.42, 0.03).at(x, 0.68, z - s * 0.12)
            spots = [(x + 0.085 * math.cos(a), 0.86 + 0.085 * math.sin(a)) for a in [2 * math.pi * i / 5 + 0.3 for i in range(5)]]
            spindles = union(rod((a, b, z - s * 0.3), (a, b, z - s * 0.62), 0.022, 12) + rod((a, b, z - s * 0.62), (a, b, z - s * 0.7), 0.03, 14) for a, b in spots)
            motors = union(rod((a + (a - x) * 0.25, b + (b - 0.86) * 0.25, z + s * 0.08), (a + (a - x) * 0.25, b + (b - 0.86) * 0.25, z + s * 0.42), 0.034, 14) for a, b in spots)
            grip = tube([(x - 0.26, 0.98, z + s * 0.2), (x - 0.34, 1.12, z + s * 0.36), (x + 0.34, 1.12, z + s * 0.36), (x + 0.26, 0.98, z + s * 0.2)], 0.018)
            hose = tube([(x, 1.04, z + s * 0.1), (x + 0.12, 1.7, z + s * 0.2), (x + 0.05, 2.6, z + s * 0.2), (x, 4.18, z + s * 0.1)], 0.018)
            heads.append({"Tool": body, "Steel": spindles, "Motor": motors, "Black": grip + hose})
        parts.append(join({"Steel": rails, "Frame": base}, *heads))
    return join({"Frame": _portal(4.2, 2.7, 3.0), "MarkYellow": _foot_marks(2.7, 3.0)}, _lamps(), *parts, moved(cabinet(0.8, 1.5, 0.4), 2.4, 0, 3.75), moved(signal_tower(), 2.65, 1.5, 3.75), moved(hmi(), 1.3, 0, 3.8))


def fluid_fill() -> Look:
    """Fills brakes, coolant and washers: tanks behind the line, a boom over it, and hoses with the couplings that go on the car."""
    tanks, pipes = [], []
    for i in range(4):
        x = -1.65 + 1.1 * i
        tanks.append(lathe([(0, 0.35), (0.3, 0.4), (0.4, 0.52), (0.4, 1.75), (0.34, 1.9), (0.1, 1.98), (0, 1.98)], 30).at(x, 0, -3.7))
        tanks.append(union(rod((x + 0.28 * a, 0, -3.7 + 0.28 * b), (x + 0.28 * a, 0.5, -3.7 + 0.28 * b), 0.025, 8) for a in SIDES for b in SIDES))
        pipes.append(tube([(x, 1.95, -3.7), (x, 2.3, -3.7), (x, 2.45, -3.55), (x + (0.75 - x) * 0.4, 2.52, -3.2), (0.75 + 0.07 * i, 2.7, -2.6), (0.75 + 0.07 * i, 3.4, -2.5)], 0.024))
    mast = box(0.26, 3.6, 0.26, 0.014).at(0.9, 0, -2.55) + box(0.6, 0.04, 0.6, 0.006).at(0.9, 0, -2.55)
    boom = beam(3.6, 0.22, 0.14).turn("y", 90).at(0.9, 3.6, -1.0) + rod((0.9, 2.9, -2.5), (0.9, 3.62, -1.6), 0.035, 12)
    reels = union(rod((0.9 + dx, 3.42, z), (0.9 + dx + 0.12, 3.42, z), 0.17, 26) for dx in (-0.2, 0.1) for z in (-0.35, 0.35))
    drops = union(tube([(0.9 + dx, 3.3, z), (1.0 + dx, 2.8, z * 1.3), (1.1 + dx, 2.45, z * 1.5), (1.12 + dx, 2.18, z * 1.5)], 0.016) for dx in (-0.14, 0.16) for z in (-0.35, 0.35))
    heads = union(rod((1.12 + dx, 2.2, z * 1.5), (1.12 + dx, 1.98, z * 1.5), 0.032, 16) + rod((1.12 + dx, 2.1, z * 1.5), (1.26 + dx, 2.14, z * 1.5), 0.014, 8) for dx in (-0.14, 0.16) for z in (-0.35, 0.35))
    tray = box(5.0, 0.12, 1.2, 0.01).at(0, 0, -3.7)
    gauges = union(rod((-1.65 + 1.1 * i, 1.4, -3.31), (-1.65 + 1.1 * i, 1.4, -3.27), 0.07, 20) for i in range(4))
    return join({"Duct": union(tanks), "Steel": union(pipes), "Frame": mast + boom, "Tool": reels, "Black": drops + tray, "Motor": heads, "White": gauges, "Yellow": box(0.28, 0.9, 0.28, 0.014).at(0.9, 0.04, -2.55)},
                moved(cabinet(0.9, 1.75, 0.42), -2.3, 0, 3.2), moved(signal_tower(), -2.05, 1.75, 3.2), moved(hmi(), -1.1, 0, 3.2))


def door_station() -> Look:
    """The one station of the door line: a frame that holds a door on its carrier, and a slide that puts the window lift in from behind."""
    posts = union(box(0.14, 2.9, 0.14, 0.01).at(x, 0, z) + box(0.34, 0.025, 0.34, 0.004).at(x, 0, z) for x in (-1.35, 1.35) for z in (-1.15, 0.85))
    beams = union(beam(2.9, 0.18, 0.12).at(0, 2.9, z) for z in (-1.15, 0.85)) + union(beam(2.0, 0.16, 0.1).turn("y", 90).at(x, 2.92, -0.15) for x in (-1.35, 1.35))
    stops = union(box(0.12, 0.12, 0.3, 0.01).at(x, 1.15, 0.62) + rod((x, 1.21, 0.62), (x * 0.82, 1.21, 0.34), 0.022, 12) for x in (-1.2, 1.2))
    slide = box(1.5, 0.08, 0.5, 0.01).at(0, 0.98, -0.98) + union(box(0.05, 0.05, 0.75, 0.006).at(x, 1.07, -0.85) for x in (-0.5, 0.5))
    head = box(0.62, 0.5, 0.1, 0.014).at(0, 1.12, -0.66) + union(rod((x, y, -0.6), (x, y, -0.42), 0.02, 12) for x in (-0.22, 0.0, 0.22) for y in (1.24, 1.5))
    legs = union(box(0.07, 0.98, 0.07, 0.006).at(x, 0, z) for x in (-0.65, 0.65) for z in (-1.15, -0.8))
    return join({"Frame": posts + beams + legs, "Tool": slide + head, "Steel": stops, "Lamp": union(box(2.3, 0.03, 0.09, 0.006).at(0, 2.83, z) for z in (-0.85, 0.6)),
                 "Housing": union(box(2.4, 0.07, 0.16, 0.01).at(0, 2.85, z) for z in (-0.85, 0.6)), "MarkYellow": union(box(0.16, 0.9, 0.16, 0.012).at(x, 0.026, z) for x in (-1.35, 1.35) for z in (-1.15, 0.85))},
                moved(cabinet(0.8, 1.5, 0.4), 2.1, 0, -1.1), moved(signal_tower(), 2.35, 1.5, -1.1), moved(hmi(), 1.95, 0, 0.75))


# ---- what moves, and what stands around -----------------------------------------------------------------

#: Where the middle of a door is on its carrier: height, and how far before the upright.
DOOR_ON_CARRIER = (1.32, 0.0)


def door_carrier() -> Look:
    """Holds one door upright beside its own frame. It stands on the rails of the door line."""
    base = box(1.5, 0.07, 0.62, 0.012).at(0, 0.12, 0) + union(cylinder(0.055, 0.05, 16).turn("x", 90).at(x, 0.085, z) for x in (-0.6, 0.6) for z in (-0.27, 0.22))
    back = union(rod((x, 0.18, -0.24), (x, 1.95, -0.24), 0.024, 12) for x in (-0.62, 0.62)) + rod((-0.62, 1.95, -0.24), (0.62, 1.95, -0.24), 0.024, 12)
    shelf = union(box(0.09, 0.05, 0.42, 0.008).at(x, 0.66, -0.04) + box(0.09, 0.14, 0.03, 0.006).at(x, 0.68, 0.16) for x in (-0.4, 0.45)) + rod((-0.62, 0.66, -0.24), (0.62, 0.66, -0.24), 0.02, 10)
    return {"Agv": base, "Steel": back + shelf, "Black": box(0.3, 0.05, 0.02, 0.004).at(0, 0.14, 0.32)}


def door_track(length: float) -> Look:
    """The rails of the door line, with the deck beside them."""
    rails = union(box(length, 0.03, 0.07, 0.004).at(0, 0, z) for z in (-0.245, 0.245))
    edges = union(plate(length, 0.08).at(0, 0.009, z) for z in (-0.75, 0.75)) + union(plate(0.08, 1.58).at(s * length / 2, 0.009, 0) for s in SIDES)
    return {"Steel": rails, "MarkYellow": edges, "LineBay": plate(length, 1.5).at(y=0.006), "Black": plate(length, 0.12).at(y=0.012)}


def _seat() -> Look:
    cushion = box(0.5, 0.17, 0.52, 0.06).at(0, 0.18, 0)
    back = box(0.14, 0.66, 0.48, 0.055).turn("z", 14).at(-0.26, 0.28, 0) + box(0.1, 0.18, 0.26, 0.045).turn("z", 14).at(-0.44, 0.94, 0)
    return {"Trousers": cushion + back, "Steel": union(box(0.46, 0.05, 0.04, 0.006).at(0, 0.08, z) for z in (-0.2, 0.2)) + union(box(0.05, 0.1, 0.42, 0.006).at(x, 0.1, 0) for x in (-0.18, 0.18))}


def seat_conveyor(length: float = 4.4) -> Look:
    """Brings seats in the order of the cars."""
    frame = union(box(length, 0.12, 0.07, 0.008).at(0, 0.5, z) for z in (-0.34, 0.34)) + union(box(0.07, 0.5, 0.07, 0.006).at(x, 0, z) for x in (-length / 2 + 0.15, 0, length / 2 - 0.15) for z in (-0.34, 0.34))
    n = round(length / 0.22)
    rollers = union(rod((-length / 2 + 0.11 + 0.22 * i, 0.6, -0.31), (-length / 2 + 0.11 + 0.22 * i, 0.6, 0.31), 0.03, 10) for i in range(n))
    return join({"Frame": frame, "Steel": rollers}, *(moved(_seat(), -length / 2 + 0.7 + 1.0 * i, 0.6, 0) for i in range(4)))


def cockpit_rack() -> Look:
    """Dashboards on a trolley."""
    frame = union(rod((x, 0.14, z), (x, 1.75, z), 0.022, 10) for x in (-0.55, 0.55) for z in (-0.8, 0.8)) + union(rod((x, y, -0.8), (x, y, 0.8), 0.02, 10) for x in (-0.55, 0.55) for y in (0.45, 1.15))
    base = box(1.25, 0.06, 1.75, 0.01).at(y=0.12) + union(cylinder(0.06, 0.05, 16).turn("x", 90).at(x, 0.06, z) for x in (-0.5, 0.5) for z in (-0.75, 0.7))
    boards = [{"Trousers": box(0.34, 0.24, 1.36, 0.09).at(0, y, 0) + box(0.26, 0.1, 0.5, 0.04).at(-0.1, y + 0.2, 0.34), "Screen": box(0.012, 0.13, 0.32, 0.004).at(-0.18, y + 0.1, -0.02),
               "Black": rod((-0.16, y + 0.12, 0.34), (-0.32, y + 0.18, 0.34), 0.022, 12), "Steel": rod((0, y + 0.06, -0.78), (0, y + 0.06, 0.78), 0.026, 12)} for y in (0.5, 1.2)]
    return join({"Steel": frame, "Agv": base}, *boards)


def cockpit_arm() -> Look:
    """Swings a dashboard into the car through the door opening: a post, a jointed boom and a gripper bar."""
    post = box(0.3, 3.0, 0.3, 0.016) + box(0.75, 0.04, 0.75, 0.006)
    boom = box(0.17, 0.2, 1.35, 0.02).at(0, 2.75, 0.75) + cylinder(0.14, 0.3, 26).at(0, 2.7, 0) + cylinder(0.1, 0.26, 24).at(0, 2.72, 1.4)
    drop = box(0.11, 1.05, 0.11, 0.01).at(0, 1.72, 1.4) + rod((0, 1.78, 1.4), (0, 1.78, 1.85), 0.04, 16)
    bar = rod((-0.02, 1.62, 1.82), (0.42, 1.62, 1.95), 0.03, 14) + union(box(0.05, 0.16, 0.05, 0.006).at(x, 1.5, z) for x, z in ((0.0, 1.83), (0.4, 1.94)))
    return {"Frame": post, "Tool": boom + drop, "Steel": bar, "Yellow": box(0.32, 0.9, 0.32, 0.014).at(y=0.04), "Black": tube([(0.12, 2.9, 0), (0.16, 3.1, 0.5), (0.12, 2.95, 1.2), (0.1, 2.3, 1.45), (0.06, 1.8, 1.5)], 0.016)}


def glass_rack() -> Look:
    """Windshields on edge."""
    frame = box(1.75, 0.08, 1.5, 0.01).at(y=0.1) + union(rod((x, 0.18, -0.62), (x, 1.25, -0.72), 0.026, 10) for x in (-0.7, 0.7)) + rod((-0.7, 1.25, -0.72), (0.7, 1.25, -0.72), 0.026, 10)
    panes = union(box(1.42, 0.86, 0.012, 0.004).turn("x", -8).at(0, 0.2, -0.5 + 0.16 * i) for i in range(7))
    slots = union(box(0.05, 0.06, 1.2, 0.006).at(x, 0.18, 0) for x in (-0.5, 0.5))
    return {"Frame": frame, "Glass": panes, "Black": slots}


def wheel_rack() -> Look:
    """A sloped chute in which wheels roll to the operator, on their treads."""
    rails = union(rod((x, 1.2, -1.3), (x, 0.55, 1.3), 0.024, 10) for x in (-0.95, -0.7, -0.12, 0.12, 0.7, 0.95))
    posts = union(box(0.06, h, 0.06, 0.006).at(x, 0, z) for x in (-1.0, 0, 1.0) for z, h in ((-1.25, 1.2), (1.25, 0.6)))
    wheels = []
    for x in (-0.83, 0.0, 0.83):
        for i in range(4):
            z = 1.0 - 0.62 * i
            wheels.append({m: s.turn("z", 90).at(x + 0.1, 0.55 + (1.3 - z) * 0.25 + 0.31, z) for m, s in wheel().items()})
    return join({"Steel": rails, "Frame": posts}, *wheels)


def pack_rack() -> Look:
    """Batteries and engines that wait on pallets are scenery: which of them went into a car, the record says."""
    pack = {"Panel": box(1.15, 0.13, 0.86, 0.025).at(0, 0.15, 0), "Black": union(box(0.02, 0.012, 0.8, 0.002).at(-0.45 + 0.15 * i, 0.28, 0) for i in range(7)), "Copper": box(0.1, 0.05, 0.16, 0.008).at(0.5, 0.28, 0.2)}
    return join(pallet(), *(moved(pack, 0, 0.21 * k, 0) for k in range(3)))


ASSEMBLY_MACHINES: dict[str, Look] = {"DoorWork": door_work(), "GlassCell": glass_cell(), "Marriage": marriage(), "WheelStation": wheel_station(), "FluidFill": fluid_fill(), "DoorStation": door_station()}
ASSEMBLY_PARTS: dict[str, Look] = ASSEMBLY_MACHINES | {
    "DoorCarrier": door_carrier(), "DoorTrack": door_track(61.0), "SeatConveyor": seat_conveyor(), "CockpitRack": cockpit_rack(), "CockpitArm": cockpit_arm(), "GlassRack": glass_rack(),
    "WheelRack": wheel_rack(), "PackRack": pack_rack(),
}
