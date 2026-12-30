"""
The machines and the things around them, built from bevelled solids. Invented for this scene; nothing was copied.

Each function returns {material: Shape} with its foot on y = 0. Lamps, screens and signal towers are drawn
unlit or neutral: a lit colour would claim a state that no judgement gave.
"""
from __future__ import annotations

import math
from collections import defaultdict

from .shapes import Shape, beam, box, cylinder, lathe, plate, rod, tube, union

Look = dict[str, Shape]


def join(*looks: Look) -> Look:
    """Puts several parts together, material by material."""
    out: dict[str, list[Shape]] = defaultdict(list)
    for look in looks:
        for material, shape in look.items():
            out[material].append(shape)
    return {material: union(shapes) for material, shapes in out.items()}


def moved(look: Look, x: float = 0, y: float = 0, z: float = 0, turn: float = 0) -> Look:
    return {m: (s.turn("y", turn) if turn else s).at(x, y, z) for m, s in look.items()}


def _bolts(points, r: float = 0.012, h: float = 0.01) -> Shape:
    return union(cylinder(r, h, 6, 0.002).at(*p) for p in points)


def roller_bed(length: float = 3.25) -> Look:
    """Carries a skid. Two rails, rollers in pairs, a drive motor and its belt guard. Roller tops at 0.44."""
    rollers, n = [], 7
    for i in range(n):
        x = -length / 2 + length * (i + 0.5) / n
        rollers += [cylinder(0.07, 0.16, 18).turn("x", 90).at(x, 0.37, z - 0.08) for z in (-0.5, 0.5)]
        rollers.append(rod((x, 0.37, -0.62), (x, 0.37, 0.62), 0.018, 8))
    rails = union(beam(length - 0.03, 0.2, 0.1, 0.01, 0.012).at(0, 0.2, z) for z in (-0.68, 0.68))
    legs = union(box(0.1, 0.2, 0.1, 0.006).at(x, 0, z) + box(0.2, 0.015, 0.2, 0.004).at(x, 0, z)
                 for x in (-length / 2 + 0.35, 0, length / 2 - 0.35) for z in (-0.68, 0.68))
    ties = union(box(0.08, 0.08, 1.3, 0.006).at(x, 0.22, 0) for x in (-length / 2 + 0.35, length / 2 - 0.35))
    motor = (cylinder(0.085, 0.3, 20).turn("z", 90).at(0.45, 0.24, 0.92)
             + union(cylinder(0.094, 0.008, 20, 0.001).turn("z", 90).at(0.42 - 0.035 * i, 0.24, 0.92) for i in range(6)))
    return {"Frame": rails + legs + ties, "Steel": union(rollers),
            "Motor": motor + box(0.16, 0.2, 0.2, 0.012).at(0.06, 0.14, 0.92) + box(0.12, 0.07, 0.1, 0.01).at(0.32, 0.32, 0.92),
            "Guard": box(1.5, 0.12, 0.05, 0.012).at(-0.1, 0.3, 0.76),
            "Black": tube([(0.32, 0.37, 0.97), (0.36, 0.3, 1.05), (0.45, 0.06, 1.05), (0.7, 0.02, 1.0), (1.5, 0.02, 0.98)], 0.012)}


def skid() -> Look:
    """The carrier under a car body: two runners, cross members and four locating pins. Pin tops at 0.29."""
    runners = union(box(4.3, 0.11, 0.09, 0.012).at(0, 0, z) + box(0.3, 0.05, 0.12, 0.01).at(x, 0.06, z)
                    for z in (-0.5, 0.5) for x in (-2.0, 2.0))
    cross = union(box(0.09, 0.09, 1.24, 0.01).at(x, 0.09, 0) for x in (-1.6, -0.5, 0.6, 1.6))
    posts = union(box(0.09, 0.06, 0.09, 0.008).at(x, 0.17, z) + cylinder(0.022, 0.07, 14).at(x, 0.22, z)
                  for x in (-1.6, 1.6) for z in (-0.52, 0.52))
    return {"Skid": runners + cross, "Steel": posts, "Black": box(0.16, 0.08, 0.02, 0.004).at(1.95, 0.02, 0.556)}


def _knob(material: str, x: float, y: float, z: float) -> Look:
    return {"Black": cylinder(0.021, 0.006, 16).turn("x", 90).at(x, y, z), material: cylinder(0.015, 0.018, 16).turn("x", 90).at(x, y, z)}


def cabinet(w: float = 0.9, h: float = 1.75, d: float = 0.42) -> Look:
    """An electrical cabinet with a door, handle, vents, isolator and cable glands. Its door faces +z."""
    front = d / 2
    vents = union(box(w * 0.5, 0.008, 0.012, 0.002).at(0, y + 0.018 * i, front + 0.012) for y in (0.22, h - 0.32) for i in range(7))
    return join(
        {"Cabinet": box(w, h - 0.1, d, 0.012).at(y=0.1) + box(w - 0.05, h - 0.17, 0.018, 0.008).at(0, 0.135, front + 0.002),
         "Plinth": box(w - 0.02, 0.1, d - 0.03, 0.004),
         "Black": vents + box(0.028, 0.17, 0.03, 0.008).at(w / 2 - 0.09, h * 0.52, front + 0.022)
         + union(box(0.02, 0.09, 0.02, 0.004).at(-w / 2 + 0.03, y, front + 0.014) for y in (0.35, h - 0.35)),
         "Label": box(0.2, 0.05, 0.003, 0).at(-0.1, h - 0.17, front + 0.012),
         "Yellow": cylinder(0.045, 0.006, 24).turn("x", 90).at(w / 2 - 0.16, h * 0.76, front + 0.011),
         "Red": box(0.018, 0.075, 0.022, 0.004).at(w / 2 - 0.16, h * 0.76 - 0.037, front + 0.02)},
        _knob("White", -0.22, h * 0.76, front + 0.012), _knob("Green", -0.14, h * 0.76, front + 0.012))


def hmi() -> Look:
    """An operator panel on a post, facing +z. The screen is off: it would otherwise show values nobody recorded."""
    head = {"Cabinet": box(0.52, 0.38, 0.09, 0.014), "Screen": box(0.4, 0.25, 0.004, 0.001).at(0, 0.1, 0.046),
            "Black": box(0.42, 0.27, 0.006, 0.002).at(0, 0.09, 0.043)}
    head = join(head, _knob("Red", 0.17, 0.045, 0.046), _knob("White", 0.05, 0.045, 0.046), _knob("White", -0.03, 0.045, 0.046),
                _knob("Green", -0.11, 0.045, 0.046))
    return join({m: s.turn("x", -14).at(0, 1.12, 0.06) for m, s in head.items()},
                {"Frame": box(0.07, 1.16, 0.07, 0.008) + box(0.36, 0.018, 0.36, 0.004),
                 "Steel": _bolts([(x, 0.018, z) for x in (-0.14, 0.14) for z in (-0.14, 0.14)])})


def signal_tower() -> Look:
    """A stack light with every lens unlit."""
    lens = lambda y: cylinder(0.034, 0.055, 24, 0.004).at(y=y)  # noqa: E731
    return {"Black": cylinder(0.04, 0.03, 24) + union(cylinder(0.036, 0.008, 24, 0.001).at(y=y) for y in (0.235, 0.3, 0.365)),
            "Steel": cylinder(0.011, 0.24, 12), "LensRed": lens(0.375), "LensAmber": lens(0.31), "LensGreen": lens(0.245)}


def station() -> Look:
    """The frame of one station: posts and beam where the judged layer has them, plus what hangs from it."""
    height = 4.4
    posts = union(beam(height, 0.3, 0.26, 0.012, 0.02).turn("z", 90).at(x + 0.15, height / 2, -2) + box(0.5, 0.03, 0.46, 0.004).at(x, 0, -2)
                  for x in (-2.4, 2.4))
    beams = beam(5.15, 0.34, 0.24, 0.012, 0.022).at(0, height, -2)
    gussets = union(rod((s * 2.26, 3.7, -2), (s * 1.6, 4.42, -2), 0.04, 10) for s in (-1, 1))
    outriggers = union(beam(3.5, 0.18, 0.12, 0.01, 0.014).turn("y", 90).at(x, 4.74, -0.4) for x in (-2.4, 0, 2.4))
    rails = union(beam(5.1, 0.16, 0.1, 0.01, 0.012).at(0, 4.58, z) for z in (-1.0, 1.0))
    bolts = _bolts([(x + dx, 0.03, -2 + dz) for x in (-2.4, 2.4) for dx in (-0.2, 0.2) for dz in (-0.18, 0.18)], 0.018, 0.02)
    lamps = union(box(1.35, 0.03, 0.09, 0.006).at(x, 4.29, z) for x in (-1.3, 1.3) for z in (-1.7, 1.7))
    housings = union(box(1.42, 0.06, 0.15, 0.01).at(x, 4.31, z) + rod((x, 4.37, z), (x, 4.6, z), 0.008, 6)
                     for x in (-1.3, 1.3) for z in (-1.7, 1.7))
    tray = (box(5.1, 0.008, 0.22, 0.002).at(0, 4.96, -2) + union(box(5.1, 0.06, 0.006, 0.001).at(0, 4.96, -2 + s * 0.11) for s in (-1, 1)))
    cables = union(rod((-2.5, 4.985, -2.06 + 0.035 * i), (2.5, 4.985, -2.06 + 0.035 * i), 0.012, 8) for i in range(5))
    drop = tube([(2.4, 4.97, -1.86), (2.56, 4.8, -1.8), (2.6, 4.3, -1.8), (2.6, 1.2, -1.8), (2.6, 0.4, -1.8)], 0.016)
    air = rod((-2.4, 4.2, -1.8), (2.4, 4.2, -1.8), 0.021) + rod((-2.18, 1.35, -1.8), (-2.18, 4.2, -1.8), 0.021)
    unit = (box(0.1, 0.1, 0.09, 0.01).at(-2.18, 1.25, -1.8) + cylinder(0.034, 0.13, 18).at(-2.18, 1.12, -1.8)
            + box(0.1, 0.1, 0.09, 0.01).at(-2.06, 1.25, -1.8) + cylinder(0.034, 0.13, 18).at(-2.06, 1.12, -1.8))
    sign = box(1.5, 0.42, 0.06, 0.012).at(0, 3.72, -1.86)
    return join(
        {"Frame": posts + beams + gussets + outriggers + rails, "Steel": bolts + tray + air, "Lamp": lamps, "Housing": housings,
         "Black": cables + drop + sign, "Cabinet": unit, "Screen": box(1.42, 0.34, 0.004, 0).at(0, 3.76, -1.828),
         "MarkYellow": union(box(0.31, 0.9, 0.29, 0.012).at(x, 0.03, -2) for x in (-2.4, 2.4))},
        moved(cabinet(0.9, 1.4, 0.4), 2.4, 0, 2.6), moved(signal_tower(), 2.75, 1.4, 2.6), moved(hmi(), 1.45, 0, 2.62))


def nutrunner() -> Look:
    """A tightening tool on an overhead trolley: carriage, telescopic mast, balancer, a head with four spindles."""
    y = 2.35  # underside of the head, where the judged layer has it
    carriage = (box(0.46, 0.09, 2.2, 0.014).at(0, 4.46, 0) + box(0.4, 0.1, 0.4, 0.014).at(0, 4.36, 0)
                + union(cylinder(0.05, 0.04, 18).turn("x", 90).at(x, 4.565, z) for x in (-0.17, 0.17) for z in (-1.02, 0.98)))
    mast = box(0.2, 1.0, 0.2, 0.014).at(0, 3.36, 0)
    inner = box(0.14, 0.75, 0.14, 0.01).at(0, 2.85, 0)
    guide = union(box(0.022, 0.96, 0.03, 0.004).at(x, 3.38, 0.112) for x in (-0.06, 0.06))
    head = box(0.62, 0.05, 0.62, 0.016).at(0, y + 0.45, 0) + box(0.62, 0.035, 0.62, 0.012).at(0, y + 0.13, 0)
    columns = union(cylinder(0.014, 0.3, 12).at(x, y + 0.16, z) for x in (-0.28, 0.28) for z in (-0.28, 0.28))
    spots = [(x, z) for x in (-0.17, 0.17) for z in (-0.17, 0.17)]
    motors = union(cylinder(0.052, 0.27, 24, 0.01).at(x, y + 0.165, z) for x, z in spots)
    collars = union(cylinder(0.056, 0.016, 24, 0.003).at(x, y + h, z) for x, z in spots for h in (0.2, 0.39))
    spindles = union(lathe([(0, y - 0.09), (0.013, y - 0.09), (0.013, y - 0.02), (0.022, y), (0.022, y + 0.07), (0.034, y + 0.09), (0.034, y + 0.13)], 18).at(x, 0, z)
                     for x, z in spots)
    handles = union(tube([(s * 0.31, y + 0.42, 0.16), (s * 0.42, y + 0.41, 0.17), (s * 0.45, y + 0.36, 0.2), (s * 0.45, y + 0.2, 0.28), (s * 0.43, y + 0.12, 0.31)], 0.015)
                    for s in (-1, 1))
    grips = union(rod((s * 0.45, y + 0.33, 0.215), (s * 0.45, y + 0.21, 0.275), 0.022, 14) for s in (-1, 1))
    hoses = union(tube([(x, y + 0.43, z), (x * 1.1, y + 0.62, z * 1.1 - 0.02), (x * 0.9, y + 0.85, -0.17), (0.05 * i - 0.075, y + 1.2, -0.17),
                        (0.05 * i - 0.075, 4.2, -0.17), (0.05 * i - 0.075, 4.4, -0.3), (0.05 * i - 0.075, 4.55, -0.8)], 0.011, 8)
                  for i, (x, z) in enumerate(spots))
    spring = union(cylinder(0.075, 0.014, 22, 0.003).at(0.21, 3.5 + 0.03 * i, 0) for i in range(16))
    screen = box(0.2, 0.13, 0.03, 0.006).at(0, y + 0.52, 0.3)
    return {"Frame": carriage, "Tool": mast + head, "Steel": inner + guide + columns + spindles + collars, "Motor": motors + spring,
            "Black": handles + grips + hoses + screen, "Screen": box(0.17, 0.1, 0.003, 0).at(0, y + 0.535, 0.3165)}


def fence(width: float = 1.5, height: float = 2.0) -> Look:
    """A guard panel of welded mesh between two posts."""
    wires = union(box(0.004, height - 0.3, 0.004, 0).at(-width / 2 + 0.1 + i * (width - 0.2) / 24, 0.2, 0) for i in range(25))
    wires += union(box(width - 0.12, 0.004, 0.004, 0).at(0, 0.2 + i * (height - 0.3) / 9, 0.004) for i in range(10))
    rim = (union(box(width - 0.08, 0.025, 0.025, 0.003).at(0, y, 0) for y in (0.17, height - 0.1))
           + union(box(0.025, height - 0.25, 0.025, 0.003).at(x, 0.17, 0) for x in (-width / 2 + 0.05, width / 2 - 0.05)))
    return {"Black": wires + rim, "Yellow": box(0.06, height, 0.06, 0.006).at(-width / 2, 0, 0) + box(0.16, 0.012, 0.16, 0.003).at(-width / 2, 0, 0),
            "Steel": _bolts([(-width / 2 + a, 0.012, b) for a in (-0.055, 0.055) for b in (-0.055, 0.055)], 0.009, 0.012)}


def light_curtain() -> Look:
    return {"Yellow": box(0.07, 1.7, 0.07, 0.008).at(y=0.1), "Black": box(0.03, 1.55, 0.006, 0.001).at(0, 0.18, 0.036),
            "Steel": box(0.05, 0.1, 0.05, 0.004) + box(0.18, 0.012, 0.18, 0.003)}


def tote(w: float = 0.4, h: float = 0.22, d: float = 0.6, colour: str = "Tote") -> Look:
    """An open box with a rim and ribs."""
    t = 0.012
    walls = (box(w, h, t, 0.003).at(0, 0, d / 2 - t / 2) + box(w, h, t, 0.003).at(0, 0, -d / 2 + t / 2)
             + box(t, h, d, 0.003).at(w / 2 - t / 2, 0, 0) + box(t, h, d, 0.003).at(-w / 2 + t / 2, 0, 0))
    rim = union(box(w + 0.02, 0.022, 0.02, 0.004).at(0, h - 0.022, s * d / 2) + box(0.02, 0.022, d + 0.02, 0.004).at(s * w / 2, h - 0.022, 0) for s in (-1, 1))
    ribs = union(box(0.012, h - 0.03, 0.012, 0.002).at(x * w / 2 * 0.6, 0.01, s * (d / 2 + 0.004)) for x in (-1, 0, 1) for s in (-1, 1))
    return {colour: walls + rim + ribs + box(w - 0.01, 0.01, d - 0.01, 0), "Label": box(0.1, 0.05, 0.002, 0).at(0, h * 0.4, d / 2 + 0.006)}


def parts_in_tote() -> Look:
    """Bolts and brackets, so an open box is not empty."""
    spots = [(0.11 * i - 0.11 + 0.02 * (j % 2), 0.1 * j - 0.2) for i in range(3) for j in range(5)]
    return {"Steel": union((cylinder(0.022, 0.12, 8, 0.002) + cylinder(0.04, 0.025, 6, 0.003)).turn("z", 78).turn("y", 37 * i).at(x, 0.05 + 0.02 * (i % 3), z)
                           for i, (x, z) in enumerate(spots))}


def flow_rack() -> Look:
    """Sloped shelves that feed boxes to the operator, who stands on the +z side. The boxes come with it."""
    w, d = 1.8, 1.1
    posts = union(cylinder(0.016, 1.75, 10).at(x, 0, z) for x in (-w / 2, 0, w / 2) for z in (-d / 2, d / 2))
    feet = union(cylinder(0.03, 0.02, 12).at(x, 0, z) for x in (-w / 2, 0, w / 2) for z in (-d / 2, d / 2))
    bars, rollers, boxes = [], [], []
    for level, y in enumerate((0.45, 0.9, 1.35)):
        for z, dy in ((-d / 2, 0.09), (d / 2, 0)):
            bars.append(rod((-w / 2, y + dy, z), (w / 2, y + dy, z), 0.015, 8))
        for i in range(5):
            x = -w / 2 + 0.05 + i * (w - 0.1) / 4
            bars.append(rod((x, y + 0.095, -d / 2), (x, y + 0.012, d / 2), 0.011, 6))
        for i in range(4):
            x = -w / 2 + 0.245 + i * 0.437
            filled = join(tote(0.38, 0.2, 0.5, "Tote" if (i + level) % 3 else "ToteDark"), parts_in_tote() if (i + level) % 2 else {})
            for z in (0.24, -0.29):
                boxes.append({m: s.turn("x", 4.5).at(x, y + 0.03 - z * 0.079 + 0.02, z) for m, s in filled.items()})
    label = union(box(w - 0.1, 0.05, 0.006, 0.001).at(0, y - 0.05, d / 2 + 0.016) for y in (0.45, 0.9, 1.35))
    return join({"Steel": posts + union(bars) + union(rollers), "Black": feet, "Label": label}, *boxes)


def pallet() -> Look:
    boards = union(box(1.2, 0.022, 0.12, 0.003).at(0, 0.122, -0.34 + 0.17 * i) for i in range(5))
    blocks = union(box(0.12, 0.1, 0.12, 0.004).at(x, 0.022, z) for x in (-0.54, 0, 0.54) for z in (-0.34, 0, 0.34))
    return {"Wood": boards + blocks + union(box(1.2, 0.022, 0.12, 0.003).at(0, 0, z) for z in (-0.34, 0, 0.34))}


def loaded_pallet() -> Look:
    cartons = union(box(0.385, 0.3, 0.385, 0.006).at(-0.395 + 0.395 * i, 0.146 + 0.302 * k, -0.2 + 0.395 * j) for i in range(3) for j in range(2) for k in range(3)
                    if (i, j, k) != (2, 1, 2))
    tape = union(box(0.05, 0.002, 0.386, 0).at(-0.395 + 0.395 * i, 0.146 + 0.302 * 3 - 0.002, -0.2) for i in range(3))
    labels = union(box(0.11, 0.07, 0.002, 0).at(-0.45 + 0.395 * i, 0.22 + 0.302 * k, 0.389) for i in range(3) for k in range(2))
    return join(pallet(), {"Carton": cartons, "Wood": tape, "Label": labels})


def tote_pallet() -> Look:
    stack = [moved(tote(0.58, 0.29, 0.39, "ToteDark" if k == 1 else "Tote"), -0.3 + 0.6 * i, 0.146 + 0.292 * k, -0.2 + 0.4 * j) for i in range(2) for j in range(2) for k in range(3)]
    return join(pallet(), *stack)


def pallet_rack() -> Look:
    """One bay of warehouse racking, 2.8 m wide, with three beam levels."""
    w, d, h = 2.8, 1.0, 5.0
    uprights = union(box(0.09, h, 0.07, 0.006).at(x, 0, z) for x in (-w / 2, w / 2) for z in (-d / 2, d / 2))
    lattice = union(rod((x, 0.2 + 0.6 * i, -d / 2 if i % 2 else d / 2), (x, 0.8 + 0.6 * i, d / 2 if i % 2 else -d / 2), 0.014, 6)
                    for x in (-w / 2, w / 2) for i in range(7))
    beams = union(box(w - 0.09, 0.11, 0.05, 0.006).at(0, y, z) for y in (1.6, 3.2, 4.7) for z in (-d / 2, d / 2))
    decks = union(box(0.05, 0.02, d, 0.002).at(-w / 2 + 0.3 + 0.44 * i, y + 0.11, 0) for y in (1.6, 3.2, 4.7) for i in range(6))
    guard = union(box(0.13, 0.4, 0.13, 0.012).at(x, 0, d / 2 + 0.02) for x in (-w / 2, w / 2))
    return {"RackPost": uprights + lattice, "RackBeam": beams, "Steel": decks, "Yellow": guard,
            "Label": union(box(0.2, 0.06, 0.002, 0).at(x, y + 0.025, d / 2 + 0.026) for x in (-0.7, 0.7) for y in (1.6, 3.2, 4.7))}


def tool_cart() -> Look:
    drawers = union(box(0.6, 0.13, 0.012, 0.004).at(0, 0.24 + 0.14 * i, 0.236) for i in range(4))
    pulls = union(box(0.4, 0.014, 0.02, 0.003).at(0, 0.34 + 0.14 * i, 0.248) for i in range(4))
    wheels = union(cylinder(0.055, 0.03, 18).turn("z", 90).at(x + 0.015, 0.06, z) for x in (-0.28, 0.28) for z in (-0.18, 0.18))
    return {"Cabinet": box(0.68, 0.7, 0.46, 0.012).at(y=0.14) + drawers, "Black": wheels + box(0.7, 0.03, 0.48, 0.01).at(y=0.84),
            "Steel": pulls + tube([(-0.34, 0.8, -0.2), (-0.42, 0.88, -0.2), (-0.42, 0.9, 0), (-0.42, 0.88, 0.2), (-0.34, 0.8, 0.2)], 0.012)
            + cylinder(0.03, 0.17, 14).at(-0.18, 0.87, -0.1) + box(0.22, 0.05, 0.05, 0.008).at(0.12, 0.87, 0.05)}


def workbench() -> Look:
    legs = union(box(0.05, 0.86, 0.05, 0.004).at(x, 0, z) for x in (-0.85, 0.85) for z in (-0.33, 0.33))
    board = box(1.75, 0.75, 0.02, 0.004).at(0, 1.0, -0.34)
    tools = union(cylinder(0.014, 0.2 + 0.03 * (i % 3), 10).at(-0.7 + 0.14 * i, 1.25, -0.315) for i in range(10))
    vice = box(0.12, 0.1, 0.18, 0.012).at(0.62, 0.9, 0.16) + rod((0.62, 0.95, 0.25), (0.62, 0.95, 0.42), 0.012)
    return join({"Frame": legs + box(1.7, 0.04, 0.6, 0.006).at(y=0.25), "Wood": box(1.85, 0.04, 0.78, 0.008).at(y=0.86), "Cabinet": board,
                 "Steel": tools + vice}, moved(tote(0.3, 0.14, 0.4), -0.55, 0.9, 0.05), moved(tote(0.3, 0.14, 0.4, "ToteDark"), -0.2, 0.9, 0.05))


def tugger() -> Look:
    """An automated tow vehicle, parked. Its front is +x."""
    wheels = union(cylinder(0.11, 0.07, 24).turn("x", 90).at(x, 0.11, z) for x in (-0.55, 0.5) for z in (-0.36, 0.29))
    return {"Agv": box(1.5, 0.27, 0.76, 0.05).at(0, 0.09, 0) + box(0.42, 0.42, 0.7, 0.045).at(-0.5, 0.34, 0), "Black": wheels + box(1.54, 0.07, 0.8, 0.03).at(0, 0.1, 0)
            + cylinder(0.055, 0.08, 24).at(0.6, 0.36, 0) + box(0.06, 0.05, 0.3, 0.01).at(-0.8, 0.16, 0),
            "Screen": box(0.004, 0.13, 0.2, 0).at(-0.287, 0.54, 0), "Yellow": box(0.2, 0.012, 0.6, 0.003).at(0.3, 0.355, 0),
            "Lamp": box(0.02, 0.025, 0.5, 0.004).at(0.755, 0.28, 0)}


def dolly() -> Look:
    wheels = union(cylinder(0.07, 0.04, 18).turn("x", 90).at(x, 0.07, z) for x in (-0.5, 0.5) for z in (-0.33, 0.29))
    frame = box(1.3, 0.05, 0.8, 0.01).at(y=0.15) + rod((0.62, 0.17, 0), (0.98, 0.17, 0), 0.02)
    rail = tube([(-0.62, 0.2, -0.36), (-0.62, 0.95, -0.36), (-0.62, 1.0, -0.3), (-0.62, 1.0, 0.3), (-0.62, 0.95, 0.36), (-0.62, 0.2, 0.36)], 0.016)
    load = [moved(tote(0.55, 0.26, 0.36, "ToteDark" if (i + j + k) % 3 == 0 else "Tote"), -0.27 + 0.57 * i, 0.2 + 0.262 * k, -0.19 + 0.38 * j)
            for i in range(2) for j in range(2) for k in range(2)]
    return join({"Black": wheels, "Frame": frame, "Steel": rail}, *load)


def robot() -> Look:
    """A six-axis arm on a riser, reaching towards +z, with a suction frame for glass."""
    base = cylinder(0.3, 0.12, 32, 0.01).at(y=0.5) + lathe([(0.24, 0.62), (0.25, 0.7), (0.21, 0.9), (0.2, 0.95)], 32)
    shoulder = cylinder(0.2, 0.46, 28, 0.02).turn("z", 90).at(0.23, 1.05, 0.1)
    upper = (box(0.2, 1.05, 0.26, 0.05).turn("x", 14).at(0, 1.03, 0.1) + cylinder(0.17, 0.36, 28, 0.02).turn("z", 90).at(0.18, 2.08, 0.37))
    fore = lathe([(0, 0), (0.13, 0), (0.14, 0.1), (0.105, 0.5), (0.09, 1.0), (0.085, 1.05), (0, 1.05)], 28).turn("x", 98).at(0, 2.14, 0.4)
    wrist = cylinder(0.085, 0.2, 24, 0.012).turn("z", 90).at(0.1, 1.99, 1.52) + cylinder(0.07, 0.16, 24, 0.01).at(0, 1.8, 1.54)
    tool = (cylinder(0.08, 0.03, 24).at(0, 1.77, 1.54) + box(1.0, 0.04, 0.04, 0.006).at(0, 1.73, 1.54)
            + union(box(0.04, 0.04, 0.7, 0.006).at(x, 1.7, 1.54) for x in (-0.42, 0.42)))
    cups = union(lathe([(0.055, 1.61), (0.03, 1.645), (0.014, 1.65), (0.014, 1.71)], 18).at(x, 0, z) for x in (-0.42, 0.42) for z in (1.24, 1.84))
    hose = tube([(0.2, 0.62, -0.2), (0.32, 1.0, -0.12), (0.26, 1.6, 0.02), (0.2, 2.2, 0.14), (0.16, 2.38, 0.5), (0.14, 2.22, 1.0), (0.1, 2.06, 1.42)], 0.026, 12)
    return {"Robot": base + upper + fore, "RobotJoint": shoulder + wrist, "Frame": box(0.75, 0.5, 0.75, 0.014) + box(0.95, 0.03, 0.95, 0.005),
            "Steel": tool + _bolts([(0.24 * math.cos(a), 0.62, 0.24 * math.sin(a)) for a in [i * math.pi / 4 + 0.2 for i in range(8)]], 0.014, 0.014),
            "Black": cups + hose}


def deck(length: float = 3.25) -> Look:
    """The raised floor the operators stand on, with a yellow nosing on its +z side."""
    studs = union(box(0.05, 0.004, 0.012, 0).turn("y", 45 if (i + j) % 2 else -45).at(-length / 2 + 0.1 + i * 0.13, 0.16, -0.38 + j * 0.13) for i in range(int(length / 0.13) - 1) for j in range(6))
    return {"Deck": box(length - 0.012, 0.03, 0.9, 0.004).at(y=0.13) + studs, "Frame": union(box(0.05, 0.13, 0.8, 0).at(x, 0, 0) for x in (-length / 2 + 0.1, 0, length / 2 - 0.1)),
            "Yellow": box(length - 0.012, 0.032, 0.05, 0.005).at(0, 0.13, 0.43)}


def cable_tray(length: float = 6.5) -> Look:
    sides = union(box(length, 0.08, 0.006, 0.001).at(0, 0, z) for z in (-0.2, 0.2))
    rungs = union(box(0.02, 0.012, 0.4, 0.002).at(-length / 2 + 0.15 + 0.3 * i, 0.005, 0) for i in range(int(length / 0.3)))
    cables = union(rod((-length / 2, 0.03 + 0.012 * (i % 2), -0.15 + 0.04 * i), (length / 2, 0.03 + 0.012 * (i % 2), -0.15 + 0.04 * i), 0.012 + 0.004 * (i % 3), 7) for i in range(8))
    hangers = union(rod((x, 0, z), (x, 1.6, z), 0.006, 6) for x in (-length / 2 + 0.6, length / 2 - 0.6) for z in (-0.22, 0.22))
    return {"Steel": sides + rungs + hangers, "Black": cables}


def duct(length: float = 6.0) -> Look:
    pipe = rod((-length / 2, 0, 0), (length / 2, 0, 0), 0.3, 28)
    rings = union(rod((x - 0.02, 0, 0), (x + 0.02, 0, 0), 0.325, 28) for x in (-length / 2 + 0.02, -length / 6, length / 6))
    grille = box(0.7, 0.14, 0.2, 0.01).at(0, -0.4, 0)
    return {"Duct": pipe + rings + grille, "Black": box(0.62, 0.006, 0.14, 0).at(0, -0.404, 0),
            "Steel": union(rod((x, 0.3, 0), (x, 0.9, 0), 0.007, 6) for x in (-length / 3, length / 3))}


def bollard() -> Look:
    return {"Yellow": cylinder(0.075, 1.0, 24, 0.03), "Black": union(cylinder(0.0765, 0.1, 24, 0).at(y=y) for y in (0.35, 0.65)) + box(0.24, 0.014, 0.24, 0.003)}


def barrier() -> Look:
    rail = box(2.9, 0.16, 0.06, 0.02)
    return {"Yellow": rail.at(0, 0.32, 0) + rail.at(0, 0.62, 0) + union(box(0.12, 0.85, 0.12, 0.012).at(x, 0, -0.09) for x in (-1.3, 0, 1.3)),
            "Steel": union(box(0.24, 0.014, 0.24, 0.003).at(x, 0, -0.09) for x in (-1.3, 0, 1.3))}


def extinguisher() -> Look:
    return {"Red": lathe([(0, 0.12), (0.07, 0.12), (0.075, 0.14), (0.075, 0.5), (0.05, 0.57), (0.02, 0.6), (0, 0.6)], 24),
            "Black": cylinder(0.02, 0.05, 12).at(y=0.6) + box(0.03, 0.02, 0.12, 0.004).at(0, 0.65, 0.03)
            + tube([(0.02, 0.62, 0), (0.09, 0.6, 0), (0.1, 0.45, 0.01), (0.095, 0.25, 0.02)], 0.01), "Cabinet": box(0.3, 0.9, 0.03, 0.006).at(0, 0.05, -0.1)}


def aisle_mirror_sign() -> Look:
    """A hanging sign board, blank on both sides."""
    return {"Cabinet": box(2.6, 0.7, 0.07, 0.014), "MarkWhite": box(2.44, 0.03, 0.074, 0).at(y=0.08) + box(2.44, 0.03, 0.074, 0).at(y=0.59),
            "Black": union(rod((x, 0.7, 0), (x, 2.2, 0), 0.007, 6) for x in (-1.1, 1.1))}


def lift() -> Look:
    """The transfer lift between the storage lanes and the line: four masts, a carriage and a counterweight."""
    masts = union(box(0.22, 4.6, 0.22, 0.014).at(x, 0, z) for x in (-2.5, 2.5) for z in (-1.35, 1.35))
    top = union(beam(5.2, 0.26, 0.2).at(0, 4.6, z) for z in (-1.35, 1.35)) + union(beam(2.9, 0.26, 0.2).turn("y", 90).at(x, 4.6, 0) for x in (-2.5, 2.5))
    chains = union(rod((x + s * 0.17, 0.3, z), (x + s * 0.17, 4.6, z), 0.012, 6) for x in (-2.5, 2.5) for z in (-1.35, 1.35) for s in (-1, 1))
    drive = cylinder(0.16, 0.5, 26).turn("z", 90).at(0.25, 4.98, -1.35) + box(0.34, 0.36, 0.34, 0.02).at(-0.4, 4.82, -1.35)
    return {"Frame": masts + top, "Steel": chains, "Motor": drive, "Yellow": union(box(0.24, 1.1, 0.24, 0.014).at(x, 0, z) for x in (-2.5, 2.5) for z in (-1.35, 1.35)),
            "Black": plate(4.6, 2.3).at(y=0.012)}


SLOT = 4.55  # one body on its skid, and room to the next
SLOTS = tuple(round(SLOT * (i - 1.5), 4) for i in range(4))  # along a lane, from its middle; the last is the exit


def lane(slots: int = len(SLOTS)) -> Look:
    """What a storage lane has besides its slots: guides along both sides."""
    length = SLOT * slots
    guides = union(box(length, 0.09, 0.05, 0.008).at(0, 0.5, z) for z in (-0.98, 0.98))
    spots = [(-length / 2 + 0.2 + i * (length - 0.4) / (2 * slots), z) for i in range(2 * slots + 1) for z in (-0.98, 0.98)]
    return {"Frame": union(box(0.06, 0.52, 0.06, 0.006).at(x, 0, z) + box(0.16, 0.012, 0.16, 0.003).at(x, 0, z) for x, z in spots), "Guard": guides}


def lane_bed() -> Look:
    """One slot of a lane: a roller bed with a stop and a pair of sensors at its exit."""
    end = SLOT / 2 - 0.06
    return join(roller_bed(SLOT), {"Yellow": union(box(0.09, 0.3, 0.16, 0.01).at(end, 0.12, z) for z in (-0.25, 0.25)),
                                   "Black": union(box(0.05, 0.12, 0.07, 0.008).at(end - 0.12, 0.6, z) for z in (-1.0, 1.0))})


def transfer() -> Look:
    """The track across the lane ends: two rails, a cable channel between them and buffers at both ends."""
    length = 12.6
    rails = union(box(0.07, 0.06, length, 0.006).at(x, 0.012, 0) + box(0.2, 0.012, length, 0.002).at(x, 0, 0) for x in (-1.45, 1.45))
    buffers = union(box(0.26, 0.34, 0.2, 0.02).at(x, 0, z) for x in (-1.45, 1.45) for z in (-length / 2, length / 2))
    return {"Steel": rails, "Yellow": buffers, "Black": box(0.34, 0.014, length - 0.4, 0.003).at(0.4, 0, 0)
            + union(cylinder(0.05, 0.08, 16).turn("z", 90).at(x, 0.2, z) for x in (-1.41, 1.49) for z in (-length / 2 + 0.12, length / 2 - 0.12))}


def light_tunnel(length: float = 4.2) -> Look:
    """Arches of lamps over the end of the line, under which the paint and the gaps of a finished car are looked at."""
    arches = [(-2.2, 0.0), (-2.2, 2.35), (-1.65, 2.95), (1.65, 2.95), (2.2, 2.35), (2.2, 0.0)]  # z, y
    xs = [-length / 2 + 0.1 + i * (length - 0.2) / 4 for i in range(5)]
    frame = union(rod((x, ya, za), (x, yb, zb), 0.045, 10) for x in xs for (za, ya), (zb, yb) in zip(arches, arches[1:]))
    ties = union(rod((xs[0], y, z), (xs[-1], y, z), 0.03, 8) for z, y in arches if y)
    inner = [(-2.1, 0.7), (-2.1, 1.5), (-1.95, 2.5), (-0.8, 2.86), (0.8, 2.86), (1.95, 2.5), (2.1, 1.5), (2.1, 0.7)]
    lamps = union(rod((xs[0] + 0.12, y, z), (xs[-1] - 0.12, y, z), 0.028, 10) for z, y in inner)
    feet = union(box(0.2, 0.014, 0.2, 0.003).at(x, 0, s * 2.2) for x in xs for s in (-1, 1))
    return {"Frame": frame + ties + feet, "Lamp": lamps}


# The only parts placed under a bound prim, apart from the roller beds of the lanes and the lift.
MACHINES: dict[str, Look] = {"Station": station(), "Nutrunner": nutrunner(), "Lane": lane(), "Transfer": transfer(), "Lift": lift()}
PARTS: dict[str, Look] = MACHINES | {
    "RollerBed": roller_bed(), "LaneBed": lane_bed(), "Skid": skid(), "Cabinet": join(cabinet(), moved(signal_tower(), 0.3, 1.75, 0)), "OperatorPanel": hmi(),
    "FencePanel": fence(), "LightCurtain": light_curtain(), "FlowRack": flow_rack(), "PalletRack": pallet_rack(), "PalletCartons": loaded_pallet(),
    "PalletTotes": tote_pallet(), "ToolCart": tool_cart(), "Workbench": workbench(), "Tugger": tugger(), "Dolly": dolly(), "Robot": robot(),
    "Deck": deck(), "CableTray": cable_tray(), "Duct": duct(), "Bollard": bollard(), "Barrier": barrier(), "Extinguisher": extinguisher(),
    "Sign": aisle_mirror_sign(), "LightTunnel": light_tunnel(),
}
