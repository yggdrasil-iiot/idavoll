"""
The machines of the shops before assembly: a press, weld robots, a paint booth and an oven. Invented for this scene;
nothing was copied. As in equipment.py each function returns {material: Shape} with its foot on y = 0, and lamps on
machines are off.
"""
from __future__ import annotations

import math

import numpy as np

from .equipment import Look, _bolts, cabinet, hmi, join, moved, signal_tower
from .shapes import Shape, aim, beam, box, cylinder, lathe, plate, rod, tube, union


def _smooth(points: list, steps: int = 6) -> np.ndarray:
    """More points along the same way, for hoses that are seen from close by."""
    p = np.array([points[0], *points, points[-1]], float)
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:], strict=False):
        for t in np.linspace(0, 1, steps, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    return np.array([*out, p[-1]])


def _between(a, b, t: float) -> np.ndarray:
    return np.array(a, float) * (1 - t) + np.array(b, float) * t


def weld_robot(tip: tuple[float, float] = (1.42, 1.5), elbow: tuple[float, float] = (2.2, -0.14)) -> Look:
    """A six-axis arm on a riser that holds a spot-welding gun. It reaches towards +z.
    tip: height and distance of the point where the two electrodes meet. elbow: the same of the elbow."""
    ty, tz = tip
    shoulder, bend = (0, 1.06, 0.12), (0, elbow[0], elbow[1])
    wrist = (0, ty + 0.3, tz - 0.72)
    riser = box(0.72, 0.42, 0.72, 0.014).at(y=0.03) + box(0.96, 0.03, 0.96, 0.005)
    ribs = union(box(0.02, 0.36, 0.1, 0.004).at(x, 0.03, z) for x in (-0.3, 0, 0.3) for z in (-0.41, 0.41))
    foot = cylinder(0.31, 0.1, 40, 0.012).at(y=0.45) + lathe([(0.27, 0.55), (0.28, 0.62), (0.235, 0.7), (0.225, 0.84), (0, 0.84)], 40)
    turret = box(0.46, 0.34, 0.42, 0.07).at(0, 0.78, 0.02) + box(0.3, 0.26, 0.26, 0.05).at(0, 0.8, -0.24)
    motors = (cylinder(0.075, 0.2, 24, 0.01).at(0.1, 1.05, -0.26) + rod((-0.36, *shoulder[1:]), (-0.24, *shoulder[1:]), 0.085, 24)
              + rod((-0.33, *bend[1:]), (-0.2, *bend[1:]), 0.075, 24))
    pivots = rod((-0.24, *shoulder[1:]), (0.24, *shoulder[1:]), 0.2, 36) + rod((-0.2, *bend[1:]), (0.2, *bend[1:]), 0.165, 36)
    caps = union(rod((s * a, *at[1:]), (s * (a + 0.012), *at[1:]), r, 28) for s in (-1, 1) for at, a, r in ((shoulder, 0.24, 0.13), (bend, 0.2, 0.1)))
    length = float(np.linalg.norm(np.array(bend) - np.array(shoulder)))
    upper = aim(box(0.2, length, 0.25, 0.055), shoulder, bend) + aim(box(0.24, length * 0.42, 0.17, 0.05), _between(shoulder, bend, 0.28), bend)
    reach = float(np.linalg.norm(np.array(wrist) - np.array(bend)))
    back = np.array(bend) - (np.array(wrist) - np.array(bend)) / reach * 0.26
    fore = (aim(box(0.27, 0.42, 0.27, 0.06), back, bend)
            + aim(lathe([(0, 0.1), (0.125, 0.1), (0.13, 0.2), (0.1, 0.42), (0.082, reach - 0.12), (0.088, reach - 0.1), (0.088, reach - 0.02), (0, reach - 0.02)], 32), bend, wrist))
    hinge = rod((-0.095, *wrist[1:]), (0.095, *wrist[1:]), 0.078, 28)
    flange = rod(wrist, (0, ty + 0.2, tz - 0.56), 0.062, 24) + rod((0, ty + 0.2, tz - 0.56), (0, ty + 0.185, tz - 0.535), 0.085, 28)
    # The gun: a C-shaped frame whose lower arm goes under the flange of the body and whose upper electrode comes down on it.
    frame = (box(0.09, 0.42, 0.16, 0.014).at(0, ty - 0.22, tz - 0.5) + box(0.2, 0.24, 0.2, 0.02).at(0, ty + 0.0, tz - 0.62))
    lower = union([rod((0, ty - 0.18, tz - 0.47), (0, ty - 0.2, tz - 0.03), 0.026, 18), rod((0, ty - 0.2, tz - 0.03), (0, ty - 0.17, tz), 0.028, 18),
                   rod((0, ty - 0.19, tz), (0, ty - 0.06, tz), 0.02, 18)])
    upper_arm = rod((0, ty + 0.17, tz - 0.45), (0, ty + 0.17, tz + 0.02), 0.028, 18) + rod((0, ty + 0.12, tz), (0, ty + 0.055, tz), 0.018, 18)
    cylinder_ = cylinder(0.05, 0.3, 26, 0.006).at(0, ty + 0.12, tz) + box(0.12, 0.05, 0.12, 0.01).at(0, ty + 0.14, tz)
    electrodes = union(lathe([(0, y0), (0.006, y0), (0.011, y0 + s * 0.012), (0.011, y0 + s * 0.055), (0, y0 + s * 0.055)][::s], 16).at(0, 0, tz)
                       for y0, s in ((ty + 0.004, 1), (ty - 0.004, -1)))
    straps = tube(_smooth([(0.05, ty + 0.1, tz - 0.55), (0.09, ty + 0.2, tz - 0.4), (0.07, ty + 0.21, tz - 0.22), (0.02, ty + 0.18, tz - 0.08)]), 0.014, 10)
    top = _between(shoulder, bend, 0.5)
    pack = tube(_smooth([(0.26, 0.52, -0.28), (0.36, 0.86, -0.3), (0.3, 1.25, -0.16), (0.23, float(top[1]), float(top[2]) - 0.05), (0.25, bend[1] - 0.12, bend[2] - 0.12),
                         (0.22, bend[1] + 0.2, bend[2] - 0.02), (0.15, bend[1] + 0.22, bend[2] + 0.3), (0.15, wrist[1] + 0.24, wrist[2] - 0.12),
                         (0.13, ty + 0.36, tz - 0.62), (0.08, ty + 0.2, tz - 0.66)]), 0.036, 14)
    clips = union(aim(cylinder(0.05, 0.03, 18, 0.004), p, q) for p, q in (((0.23, float(top[1]) - 0.02, float(top[2]) - 0.05), (0.23, float(top[1]) + 0.1, float(top[2]) - 0.08)),
                                                                        ((0.16, bend[1] + 0.225, bend[2] + 0.24), (0.15, bend[1] + 0.21, bend[2] + 0.36))))
    water = tube(_smooth([(-0.05, ty - 0.02, tz - 0.55), (-0.1, ty - 0.2, tz - 0.42), (-0.05, ty - 0.225, tz - 0.2), (-0.02, ty - 0.2, tz - 0.06)]), 0.008, 8)
    bolts = _bolts([(x, 0.03, z) for x in (-0.42, 0.42) for z in (-0.42, 0, 0.42)], 0.018, 0.018)
    bolts += _bolts([(0.27 * math.cos(a), 0.55, 0.27 * math.sin(a)) for a in [i * math.pi / 5 for i in range(10)]], 0.013, 0.012)
    return {"Robot": foot + turret + upper + fore, "RobotJoint": pivots + motors + hinge, "Frame": riser + ribs, "Tool": frame + caps,
            "Steel": lower + upper_arm + cylinder_ + flange + bolts, "Copper": electrodes + straps, "Black": pack + clips + water}


def weld_fixture(length: float = 4.9) -> Look:
    """What holds a body while it is welded: a low frame around the skid and clamps along both sills."""
    rails = union(beam(length, 0.3, 0.16, 0.012, 0.016).at(0, 0.02, z) for z in (-1.0, 1.0))
    ties = union(beam(1.9, 0.2, 0.12).turn("y", 90).at(x, 0.02, 0) for x in (-2.2, 0, 2.2))
    posts, arms, pads, cylinders = [], [], [], []
    for s in (-1, 1):
        for x in (-1.75, -0.7, 0.45, 1.45):
            posts.append(box(0.1, 0.36, 0.1, 0.01).at(x, 0.32, s * 1.02) + box(0.18, 0.02, 0.18, 0.004).at(x, 0.32, s * 1.02))
            arms.append(aim(box(0.05, 0.24, 0.05, 0.01), (x, 0.66, s * 1.02), (x, 0.74, s * 0.8)))
            pads.append(cylinder(0.024, 0.05, 16).at(x, 0.7, s * 0.8))
            cylinders.append(rod((x + 0.075, 0.38, s * 1.06), (x + 0.075, 0.62, s * 1.03), 0.026, 16))
    hose = union(tube(_smooth([(-2.3, 0.36, s * 1.08), (-1.6, 0.35, s * 1.1), (0, 0.35, s * 1.1), (1.6, 0.35, s * 1.1), (2.3, 0.3, s * 1.1), (2.5, 0.04, s * 1.2)]), 0.014, 8) for s in (-1, 1))
    valves = union(box(0.34, 0.12, 0.1, 0.01).at(x, 0.32, s * 1.12) for x in (-1.2, 1.0) for s in (-1, 1))
    return {"Frame": rails + ties, "Tool": union(posts), "Steel": union(arms) + union(cylinders), "Copper": union(pads), "Black": hose, "Cabinet": valves}


def weld_controller() -> Look:
    """The cabinet that feeds one gun, with its transformer on top and a cable to the floor."""
    return join(cabinet(0.6, 1.5, 0.5), {"Housing": box(0.44, 0.3, 0.36, 0.02).at(0, 1.5, 0), "Steel": union(cylinder(0.02, 0.05, 12).at(x, 1.8, 0) for x in (-0.12, 0, 0.12)),
                                        "Black": tube(_smooth([(0.2, 1.7, -0.18), (0.24, 1.6, -0.3), (0.24, 0.9, -0.31), (0.24, 0.1, -0.31), (0.24, 0.02, -0.5)]), 0.025, 10)})


def press() -> Look:
    """A straight-side press seen from outside: bed, four uprights, slide with the upper die, crown and drive. It stands open.
    Panels go through it along x, so its sides are open between the uprights."""
    w, d, crown_y, rail_y = 6.4, 3.7, 6.35, 8.55
    post, deep = 0.95, 0.9
    corners = [(sx * (w - post) / 2, sz * (d - deep) / 2) for sx in (-1, 1) for sz in (-1, 1)]
    uprights = union(box(post, crown_y - 0.9, deep, 0.03).at(x, 0.9, z) for x, z in corners)
    bed = box(w + 0.2, 0.9, d + 0.1, 0.03)
    crown = box(w + 0.3, rail_y - crown_y, d + 0.2, 0.05).at(y=crown_y)
    slide = box(w - 2.1, 1.35, d - 0.7, 0.03).at(y=3.55) + box(w - 2.5, 0.12, d - 0.9, 0.012).at(y=3.44)
    guides = union(box(0.1, 1.9, 0.28, 0.01).at(s * (w / 2 - 1.0), 3.3, z) for s in (-1, 1) for z in (-d / 2 + 0.6, d / 2 - 0.6))
    rods = union(cylinder(0.2, crown_y - 4.85, 32, 0.01).at(x, 4.88, z) for x in (-1.25, 1.25) for z in (-0.7, 0.7))
    bolster = box(4.5, 0.3, 2.5, 0.012).at(y=0.9) + union(cylinder(0.12, 0.09, 20).turn("z", 90).at(s * 1.98, 1.0, z) for s in (-1, 1) for z in (-0.9, 0.9))
    lower = box(3.2, 0.5, 1.9, 0.02).at(y=1.2) + box(2.75, 0.12, 1.5, 0.04).at(y=1.7)
    upper = box(3.2, 0.5, 1.9, 0.02).at(y=2.94) + box(2.8, 0.08, 1.55, 0.03).at(y=2.86)
    posts = union(cylinder(0.06, 0.5, 20).at(x, 1.7, z) for x in (-1.45, 1.45) for z in (-0.82, 0.82))
    panel = Shape(box(2.4, 0.012, 1.3, 0.004).at(y=1.83).pieces)
    back = -d / 2
    wheel = rod((-1.1, 7.4, back - 0.12), (-1.1, 7.4, back - 0.55), 0.95, 48)
    drive = rod((1.4, 7.6, back - 0.15), (1.4, 7.6, back - 0.95), 0.32, 32) + box(0.6, 0.36, 0.46, 0.02).at(1.4, 7.0, back - 0.4)
    fins = union(rod((1.4, 7.6, back - 0.27 - 0.08 * i), (1.4, 7.6, back - 0.29 - 0.08 * i), 0.345, 32) for i in range(8))
    tanks = union(cylinder(0.2, 1.3, 28, 0.05).at(x, rail_y + 0.02, 0.6) for x in (-2.5, -1.95))
    front = d / 2
    pipes = union(tube(_smooth([(x, rail_y + 0.1, -0.8), (x, rail_y + 0.06, -1.3), (x, rail_y - 0.6, back - 0.16), (x, 5.2, back - 0.12), (x, 1.1, back - 0.1)]), 0.034, 10) for x in (2.8, 2.68))
    rails = union(rod((-w / 2, rail_y + h, z), (w / 2, rail_y + h, z), 0.018, 8) for h in (0.5, 1.0) for z in (front, back))
    rails += union(rod((x, rail_y + h, back), (x, rail_y + h, front), 0.018, 8) for h in (0.5, 1.0) for x in (-w / 2, w / 2))
    rails += union(rod((x, rail_y, z), (x, rail_y + 1.0, z), 0.018, 8) for x in np.linspace(-w / 2, w / 2, 6) for z in (back, front))
    # The ladder goes up at the back, out of the way of the panels.
    lx, lz = -w / 2 + 0.45, back - 0.22
    ladder = union(rod((lx + s * 0.2, 0.2, lz), (lx + s * 0.2, rail_y + 1.0, lz), 0.02, 8) for s in (-1, 1)) + union(rod((lx - 0.2, 0.4 + 0.3 * i, lz), (lx + 0.2, 0.4 + 0.3 * i, lz), 0.012, 6) for i in range(28))
    cage = union(tube(_smooth([(lx - 0.33, y, lz), (lx - 0.35, y, lz - 0.45), (lx, y, lz - 0.62), (lx + 0.35, y, lz - 0.45), (lx + 0.33, y, lz)], 4), 0.01, 6) for y in np.arange(2.4, 9.4, 0.7))
    stripes = union(box(post + 0.02, 0.9, deep + 0.02, 0.03).at(x, 0.9, z) for x, z in corners if z > 0)
    seams = union(box(w + 0.32, 0.02, d + 0.22, 0).at(y=y) for y in (6.95, 7.75)) + box(1.1, 0.6, 0.02, 0).at(2.1, 7.0, front + 0.105)
    bolts = _bolts([(x, rail_y, z) for x in (-2.7, 2.7) for z in (-1.4, 1.4)], 0.12, 0.14)
    curtain = union(box(0.09, 2.2, 0.09, 0.008).at(x, 0.9, front + 0.2) for x in (-2.15, 2.15))
    return join({"PressBody": bed + uprights + crown, "Tool": slide, "Steel": guides + rods + posts + bolts + rails + ladder + cage, "Skid": lower + upper,
                 "Plinth": bolster, "Motor": wheel + drive + fins, "Red": tanks, "Panel": panel, "Yellow": stripes + curtain, "Black": pipes + seams},
                moved(hmi(), 2.95, 0, 2.6), moved(signal_tower(), 2.8, rail_y, 1.5))


BOOTH = 8.4
CROSS = (4.6, 3.3)  # width and height of the booth and the oven, outside


def _doorway(x: float, w: float, h: float, open_w: float, open_h: float, t: float = 0.12) -> Shape:
    """An end wall across x with an opening for a body on its skid."""
    side = (w - open_w) / 2
    return (union(box(t, h, side, 0.008).at(x, 0, s * (w - side) / 2) for s in (-1, 1)) + box(t, h - open_h, open_w, 0.008).at(x, open_h, 0))


def booth() -> Look:
    """A paint booth: a lit tunnel with windows along both sides, a closed lock at each end, a grated floor, and on its roof the
    air supply over the whole length."""
    w, h = CROSS
    n = 6
    step = BOOTH / n
    mullions = union(box(0.12, h, 0.12, 0.01).at(-BOOTH / 2 + i * step, 0, s * w / 2) for i in range(n + 1) for s in (-1, 1))
    sills = union(box(BOOTH, 0.95, 0.09, 0.008).at(0, 0, s * w / 2) + box(BOOTH, h - 2.6, 0.09, 0.008).at(0, 2.6, s * w / 2) for s in (-1, 1))
    ends = _doorway(-BOOTH / 2, w, h, 2.5, 2.45) + _doorway(BOOTH / 2, w, h, 2.5, 2.45)
    glass = union(box(BOOTH - 0.1, 1.65, 0.012, 0).at(0, 0.95, s * w / 2) for s in (-1, 1))
    lamps = union(box(step - 0.4, 0.05, 0.14, 0.006).at(-BOOTH / 2 + (i + 0.5) * step, 2.85, s * (w / 2 - 0.35)) for i in range(n) for s in (-1, 1))
    ceiling = box(BOOTH, 0.05, w, 0).at(y=h - 0.05)
    filters = union(box(step - 0.1, 0.03, w - 1.5, 0.004).at(-BOOTH / 2 + (i + 0.5) * step, h - 0.09, 0) for i in range(n))
    grate = union(box(BOOTH - 0.2, 0.03, 0.035, 0).at(0, 0.02, s * (0.95 + 0.1 * i)) for i in range(12) for s in (-1, 1))
    lock, long = 1.8, BOOTH + 3.6
    locks = union(box(lock, h, 0.12, 0.012).at(e * (BOOTH + lock) / 2, 0, s * (w / 2 - 0.35)) for e in (-1, 1) for s in (-1, 1))
    locks += union(box(lock, 0.12, w - 0.58, 0.012).at(e * (BOOTH + lock) / 2, h - 0.12, 0) + _doorway(e * (BOOTH / 2 + lock), w - 0.58, h - 0.02, 2.5, 2.45) for e in (-1, 1))
    house = box(BOOTH, 0.95, w - 0.5, 0.03).at(0, h + 0.02, 0) + box(BOOTH * 0.66, 1.35, 2.5, 0.03).at(-0.5, h + 1.0, -0.4)
    ribs = union(box(0.05, 1.0, w - 0.44, 0.006).at(-BOOTH / 2 + 0.05 + i * (BOOTH - 0.1) / 7, h, 0) for i in range(8))
    ribs += union(box(0.05, 1.4, 2.56, 0.006).at(-0.5 - BOOTH * 0.33 + i * BOOTH * 0.66 / 5, h + 0.99, -0.4) for i in range(6))
    # What the booth breathes goes to the duct along the back wall.
    fan = rod((BOOTH * 0.27, h + 1.7, -0.4), (BOOTH * 0.36, h + 1.7, -0.4), 0.55, 36)
    fan += union(tube(_smooth([(x, h + 0.7, -1.5), (x, h + 1.7, -2.2), (x, h + 2.5, -3.2), (x, h + 2.8, -4.3)]), 0.27, 24) for x in (-3.6, 3.7))
    edge = w / 2 - 0.15
    skid = union(rod((-BOOTH / 2, h + 0.97 + y, edge), (BOOTH / 2, h + 0.97 + y, edge), 0.018, 8) for y in (0.5, 1.0))
    skid += union(rod((x, h + 0.9, edge), (x, h + 1.97, edge), 0.018, 8) for x in np.linspace(-BOOTH / 2, BOOTH / 2, 8))
    stair = -long / 2 + 0.5
    skid += union(rod((stair + s * 0.22, 0.1, 0.08 - w / 2), (stair + s * 0.22, h + 1.9, 0.08 - w / 2), 0.02, 8) for s in (-1, 1)) + union(rod((stair - 0.22, 0.35 + 0.3 * i, 0.08 - w / 2), (stair + 0.22, 0.35 + 0.3 * i, 0.08 - w / 2), 0.012, 6) for i in range(15))
    # Two painting arms on rails inside. They are part of the outside view of the booth, not equipment of their own.
    rail = union(box(BOOTH - 1.2, 0.12, 0.2, 0.01).at(0, 0.62, s * 1.75) + union(box(0.12, 0.62, 0.14, 0.01).at(x, 0, s * 1.75) for x in (-3.4, -1.1, 1.1, 3.4)) for s in (-1, 1))
    arms, joints = [], []
    for x, s in ((-1.7, 1), (1.7, -1)):
        a, b, c = (x, 0.85, s * 1.75), (x + 0.12 * s, 1.75, s * 1.95), (x + 0.3 * s, 1.95, s * 1.18)
        arms += [box(0.36, 0.26, 0.3, 0.05).at(x, 0.74, s * 1.75), aim(box(0.15, 0.93, 0.17, 0.04), a, b), aim(lathe([(0, 0), (0.085, 0), (0.06, 0.6), (0.05, 0.78), (0, 0.78)], 24), b, c)]
        joints += [rod((x - 0.12, *a[1:]), (x + 0.12, *a[1:]), 0.13, 26), rod((b[0] - 0.1, *b[1:]), (b[0] + 0.1, *b[1:]), 0.105, 26),
                   aim(lathe([(0, 0), (0.05, 0), (0.055, 0.12), (0.03, 0.2), (0, 0.2)], 20), c, (c[0], c[1] - 0.16, c[2] - s * 0.12))]
    return join({"Cabinet": sills + ends + locks, "Structure": mullions, "Glass": glass, "Lamp": lamps, "RoofSheet": ceiling, "White": filters + union(arms), "Steel": grate + rail,
                 "Duct": fan, "Guard": house, "Housing": ribs, "Yellow": skid, "RobotJoint": union(joints), "Black": plate(BOOTH - 0.2, w - 0.2).at(y=0.012)},
                moved(hmi(), 3.4, 0, w / 2 + 0.35), moved(signal_tower(), -3.9, h + 0.97, w / 2 - 0.35))


OVEN = (-5.2, 20.8)  # from and to along x, from its prim: the judged layer places its entrance; four cars stand in it


def oven() -> Look:
    """A curing oven from outside: an insulated tunnel of panels, a burner house over each of its zones, and stacks through the roof."""
    w, h = CROSS
    x0, x1 = OVEN
    length, middle = x1 - x0, (x0 + x1) / 2
    n = 20
    step = length / n
    walls = union(box(step - 0.03, h, 0.2, 0.02).at(x0 + (i + 0.5) * step, 0, s * w / 2) for i in range(n) for s in (-1, 1))
    roof = union(box(step - 0.03, 0.2, w + 0.2, 0.02).at(x0 + (i + 0.5) * step, h, 0) for i in range(n))
    ends = _doorway(x0, w, h, 2.5, 2.45, 0.2) + _doorway(x1, w, h, 2.5, 2.45, 0.2)
    ribs = union(box(0.07, h + 0.12, 0.1, 0.008).at(x0 + i * step, 0, s * (w / 2 + 0.12)) for i in range(n + 1) for s in (-1, 1))
    ribs += union(box(0.07, 0.1, w + 0.34, 0.008).at(x0 + i * step, h + 0.2, 0) for i in range(n + 1))
    hoods = union(box(0.9, 0.5, 3.0, 0.03).at(x + s * 0.42, 2.5, 0) for x, s in ((x0, -1), (x1, 1)))
    zones = [x0 + length * f for f in (0.13, 0.38, 0.63)]
    burners = union(box(2.1, 1.0, 1.5, 0.03).at(x, h + 0.32, -0.3) for x in zones)
    up = 5.9  # past the roof of the shop
    stacks = union(cylinder(0.26, up, 32, 0.01).at(x - 0.5, h + 1.2, -0.3) for x in zones)
    collars = union(cylinder(0.31, 0.06, 32, 0.01).at(x - 0.5, h + y, -0.3) for x in zones for y in (1.32, 2.6, 3.9))
    header = union(rod((x + 1.05, h + 0.85, -0.3), (x + 2.6, h + 0.85, -0.3), 0.24, 30) + tube(_smooth([(x + 2.55, h + 0.85, -0.3), (x + 2.9, h + 0.8, -0.3), (x + 3.05, h + 0.5, -0.3), (x + 3.05, h + 0.1, -0.3)]), 0.24, 26) for x in zones)
    cooler = box(3.2, 0.9, 2.6, 0.03).at(x1 - 2.6, h + 0.3, 0) + union(cylinder(0.5, 0.2, 36, 0.02).at(x1 - 2.6 + s * 0.75, h + 1.2, 0) for s in (-1, 1))
    front = w / 2
    gas = tube(_smooth([(x0 + 0.4, 0.05, front + 0.3), (x0 + 0.4, 1.5, front + 0.3), (x0 + 0.4, h + 0.4, front + 0.28), (x0 + 0.7, h + 0.55, front - 0.1), (x0 + 0.9, h + 0.55, 1.2)]), 0.045, 12)
    gas += rod((x0 + 0.9, h + 0.55, 1.2), (zones[-1] + 0.5, h + 0.55, 1.2), 0.045, 12) + union(rod((x + 0.5, h + 0.55, 1.2), (x + 0.5, h + 0.55, 0.42), 0.035, 12) for x in zones)
    places = [middle + d for d in (-9.75, -3.25, 3.25, 9.75)]
    doors = union(box(0.85, 1.95, 0.05, 0.012).at(x, 0.1, front + 0.11) for x in places)
    handles = union(box(0.03, 0.22, 0.05, 0.008).at(x + 0.32, 1.05, front + 0.16) for x in places)
    gauges = union(cylinder(0.09, 0.03, 20).turn("x", 90).at(x + 0.9, 1.7, front + 0.1) for x in places)
    return join({"Cabinet": walls + roof + ends, "Housing": ribs + hoods + cooler, "Duct": stacks + header, "Motor": burners, "MarkYellow": gas, "Guard": doors, "Steel": collars, "Black": handles + gauges
                 + plate(length - 0.3, w - 0.3).at(middle, 0.012, 0)}, moved(cabinet(), 0, 0, front + 0.5), moved(cabinet(), middle, 0, front + 0.5))


def blank_stack() -> Look:
    """Steel blanks on a pallet, waiting for the press."""
    return {"Wood": union(box(2.3, 0.03, 0.12, 0.003).at(0, 0.12, z) for z in (-0.55, -0.28, 0, 0.28, 0.55)) + union(box(0.12, 0.12, 1.3, 0.004).at(x, 0, 0) for x in (-1.0, 0, 1.0)),
            "Panel": union(box(2.15, 0.012, 1.2, 0.002).at(0.004 * ((i * 7) % 3 - 1), 0.15 + 0.014 * i, 0.004 * ((i * 5) % 3 - 1)) for i in range(26)),
            "Black": union(box(0.03, 0.375, 1.23, 0).at(x, 0.15, 0) for x in (-0.6, 0.6))}


def panel_rack() -> Look:
    """A steel rack on feet that holds pressed panels on edge."""
    posts = union(box(0.07, 1.6, 0.07, 0.006).at(x, 0.12, z) for x in (-1.15, 1.15) for z in (-0.72, 0.72))
    base = union(box(2.4, 0.08, 0.08, 0.006).at(0, 0.12, z) for z in (-0.72, 0, 0.72)) + union(box(0.08, 0.08, 1.52, 0.006).at(x, 0.12, 0) for x in (-1.15, 0, 1.15))
    top = union(box(2.4, 0.06, 0.06, 0.006).at(0, 1.66, z) for z in (-0.72, 0.72))
    # A door skin, bent a little, standing on its long edge.
    skins = union(box(1.05, 1.22, 0.01, 0.003).at(x, 0.24, -0.6 + 0.1 * i) + box(1.0, 0.08, 0.05, 0.012).at(x, 0.72, -0.585 + 0.1 * i) for i in range(13) for x in (-0.56, 0.56))
    return {"RackPost": posts + base + top + union(box(0.12, 0.12, 0.12, 0.008).at(x, 0, z) for x in (-1.15, 1.15) for z in (-0.72, 0.72)), "Panel": skins}


def coil() -> Look:
    """A coil of sheet steel lying on its saddle, its axis along z."""
    turns = union(rod((0, 0.82, s * 0.62), (0, 0.82, s * (0.624 + 0.004 * (i % 3))), 0.68 - 0.045 * i, 48) for i in range(4) for s in (-1, 1))
    straps = union(box(0.05, 0.006, 1.27, 0).turn("z", a).at(0.683 * math.sin(math.radians(-a)), 0.82 + 0.683 * math.cos(math.radians(a)), 0) for a in (-50, 0, 50))
    return {"Panel": rod((0, 0.82, -0.62), (0, 0.82, 0.62), 0.68, 56) + turns, "Black": rod((0, 0.82, -0.632), (0, 0.82, 0.632), 0.25, 32) + straps,
            "Frame": union(aim(box(0.1, 0.62, 1.1, 0.01), (s * 0.7, 0.1, 0), (s * 0.4, 0.55, 0)) for s in (-1, 1)) + box(1.6, 0.12, 1.2, 0.012),
            "Label": box(0.3, 0.2, 0.004, 0).at(0.36, 1.05, 0.63)}


def die_set() -> Look:
    """A closed die on the floor, waiting for its turn in the press."""
    return {"Skid": box(2.6, 0.45, 1.6, 0.02).at(y=0.12) + box(2.6, 0.45, 1.6, 0.02).at(y=0.72), "Steel": union(cylinder(0.05, 0.16, 18).at(x, 0.57, z) for x in (-1.15, 1.15) for z in (-0.65, 0.65)),
            "Yellow": union(box(0.12, 0.12, 0.3, 0.01).at(s * 1.36, 0.85, z) for s in (-1, 1) for z in (-0.5, 0.5)), "Label": box(0.4, 0.16, 0.004, 0).at(-0.8, 0.85, 0.802),
            "Wood": union(box(0.14, 0.12, 1.7, 0.004).at(x, 0, 0) for x in (-1.0, 0, 1.0))}


def crane(span: float) -> Look:
    """A travelling crane across z that lifts dies: two girders with a trolley between them and a walkway. Its girders stand on y = 0."""
    girders = union(box(0.6, 1.25, span, 0.02).at(x, 0, 0) for x in (-1.5, 1.5))
    ends = union(box(4.6, 0.6, 0.5, 0.02).at(0, 0.05, s * (span / 2 - 0.25)) for s in (-1, 1))
    at = 1.4
    trolley = box(3.9, 0.3, 2.4, 0.02).at(0, 1.3, at) + rod((-0.95, 1.95, at + 0.2), (0.95, 1.95, at + 0.2), 0.42, 32) + box(0.7, 0.6, 0.6, 0.03).at(1.45, 1.6, at - 0.5)
    ropes = union(rod((x, 1.9, at + 0.2 + z), (x, -1.9, at + 0.2 + z), 0.014, 6) for x in (-0.3, -0.1, 0.1, 0.3) for z in (-0.1, 0.1))
    hook = box(0.95, 0.62, 0.36, 0.04).at(0, -2.5, at + 0.2)
    shank = tube(_smooth([(0, -2.5, at + 0.2), (0, -2.75, at + 0.2), (0.2, -2.95, at + 0.2), (0.03, -3.2, at + 0.2), (-0.21, -3.06, at + 0.2)]), 0.055, 14)
    walk = union(rod((2.4, 1.25 + h, -span / 2 + 0.4), (2.4, 1.25 + h, span / 2 - 0.4), 0.018, 8) for h in (0.5, 1.0))
    walk += union(rod((2.4, 1.2, z), (2.4, 2.25, z), 0.018, 8) for z in np.linspace(-span / 2 + 0.4, span / 2 - 0.4, 13))
    return {"Yellow": girders + ends + hook, "Motor": trolley, "Steel": ropes + shank + walk + box(0.62, 0.04, span - 0.6, 0.004).at(2.1, 1.18, 0), "Black": box(0.05, 0.14, span - 1, 0).at(1.82, 0.5, 0)}


def crane_rail(length: float) -> Look:
    return {"Structure": beam(length, 0.45, 0.26, 0.016, 0.026), "Steel": box(length, 0.07, 0.06, 0.004).at(y=0.45)}


def drums() -> Look:
    """Four drums of paint on a pallet."""
    spots = [(x, z) for x in (-0.31, 0.31) for z in (-0.31, 0.31)]
    shell = union(lathe([(0, 0.15), (0.28, 0.15), (0.285, 0.2), (0.28, 0.42), (0.29, 0.44), (0.28, 0.46), (0.28, 0.72), (0.29, 0.74), (0.28, 0.76), (0.285, 1.02), (0.27, 1.03), (0, 1.02)], 32).at(x, 0, z) for x, z in spots)
    return {"Housing": shell, "Black": union(cylinder(0.035, 0.02, 14).at(x + 0.16, 1.02, z) for x, z in spots), "Label": union(box(0.2, 0.22, 0.004, 0).at(x, 0.5, 0.31 + 0.284) for x in (-0.31, 0.31)),
            "Wood": union(box(1.26, 0.025, 0.14, 0.003).at(0, 0.12, z) for z in (-0.54, -0.27, 0, 0.27, 0.54)) + union(box(0.12, 0.12, 1.2, 0.004).at(x, 0, 0) for x in (-0.55, 0, 0.55))}


def mixer() -> Look:
    """A tank that keeps paint moving, with its agitator and pump."""
    tank = lathe([(0, 0.45), (0.2, 0.45), (0.48, 0.62), (0.5, 0.66), (0.5, 1.55), (0.46, 1.62), (0.2, 1.68), (0, 1.68)], 40)
    legs = union(rod((0.42 * math.cos(a), 0, 0.42 * math.sin(a)), (0.42 * math.cos(a), 0.75, 0.42 * math.sin(a)), 0.03, 12) for a in (0.6, 2.2, 3.7, 5.3))
    lines = union(tube(_smooth([(0, 0.46, 0), (0, 0.28, 0.1), (0.1 + x, 0.25, 0.45), (0.5 + x, 0.25, 0.6), (0.62 + x, 0.8, 0.6), (0.62 + x, 2.6, 0.6)]), 0.022, 10) for x in (0, 0.1))
    return {"Steel": tank + legs + lines, "Motor": cylinder(0.12, 0.34, 24).at(y=1.7) + rod((0.05, 0.26, 0.45), (0.36, 0.26, 0.45), 0.1, 22), "Black": box(0.22, 0.14, 0.05, 0.008).at(0, 1.15, 0.5)}


def press_gate() -> Look:
    """The way into the guarded cell of the press: a portal over the light curtains, with its lamps and a control box."""
    return {"Yellow": union(box(0.14, 2.7, 0.14, 0.012).at(x, 0, 4.6) for x in (-2.25, 2.25)) + box(4.64, 0.2, 0.14, 0.012).at(0, 2.7, 4.6),
            "Black": union(box(0.34, 0.012, 0.004, 0).turn("z", 45).at(-1.9 + 0.38 * i, 2.8, 4.673) for i in range(11)) + box(0.24, 0.34, 0.12, 0.012).at(2.25, 1.2, 4.72),
            "Steel": union(box(0.34, 0.016, 0.34, 0.004).at(x, 0, 4.6) for x in (-2.25, 2.25)), "Lamp": box(0.5, 0.06, 0.05, 0.006).at(0, 2.92, 4.6)}


SHOP_MACHINES: dict[str, Look] = {"Press": press(), "PressGate": press_gate(), "WeldFixture": weld_fixture(), "WeldRobot": weld_robot(), "Booth": booth(), "Oven": oven()}
SHOP_PARTS: dict[str, Look] = SHOP_MACHINES | {
    "LineRobot": weld_robot((1.02, 1.5), (1.95, -0.3)), "LineRobotHigh": weld_robot((1.62, 1.35), (2.3, -0.2)), "LineFixture": weld_fixture(), "WeldController": weld_controller(),
    "BlankStack": blank_stack(), "PanelRack": panel_rack(), "Coil": coil(), "DieSet": die_set(), "Drums": drums(), "Mixer": mixer(),
}
