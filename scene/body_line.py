"""
What the building of the press line and the body line has: a line that cuts blanks, the cell of the press, two cells that build
sides, one that builds floors, the framing cell, one that builds and fits doors and hoods, and the check. Invented for this scene;
nothing was copied. As in equipment.py each function returns {material: Shape} with its foot on y = 0, and a body goes along x.
The arms in a cell belong to the cell and are no equipment of their own, except the four of the framing cell.
"""
from __future__ import annotations

import numpy as np

from .equipment import Look, cabinet, hmi, join, light_tunnel, moved, signal_tower
from .shapes import Shape, beam, box, cylinder, plate, rod, tube, union
from .shops import _smooth, coil, weld_fixture

SIDES = (-1, 1)
#: The bodies go east along z = ROW. One that has to go back takes the lane at z = LANE. The panels are made along z = PANELS.
ROW, LANE, PANELS = 4.0, -3.0, -8.6
#: Between the line and the lane: before the framing cell, behind it, behind the closure cell, and behind the check. Then the place where a body waits.
CROSSINGS = (-14.0, 1.5, 16.5, 28.5)
WAITING = 33.2
#: Where parts wait, from the middle of their cell: sides on edge one behind the other, doors on both sides of the line, hoods before the cell.
SIDE_RACK, DOOR_RACK, HOOD_RACK = 1.75, 2.75, -2.5
#: Where the roofs lie one on another, along x.
ROOFS = -8.1


def _legs(length: float, depth: float, height: float, n: int = 2) -> Shape:
    return union(box(0.09, height, 0.09, 0.008).at(x, 0, z) for x in np.linspace(-length / 2 + 0.1, length / 2 - 0.1, n) for z in (-depth / 2 + 0.08, depth / 2 - 0.08))


def _belt(length: float, depth: float = 1.7, height: float = 0.95) -> Look:
    return {"Frame": _legs(length, depth, height - 0.12, 3) + union(box(length, 0.16, 0.08, 0.008).at(0, height - 0.16, s * depth / 2) for s in SIDES),
            "Black": box(length - 0.04, 0.05, depth - 0.14, 0.004).at(0, height - 0.06, 0), "Steel": union(rod((s * length / 2, height - 0.05, -depth / 2 + 0.1), (s * length / 2, height - 0.05, depth / 2 - 0.1), 0.06, 16) for s in SIDES)}


def blanking_line() -> Look:
    """Steel comes off a coil, is straightened, and is cut into blanks that are stacked."""
    stand = {"Frame": box(1.5, 0.3, 1.9, 0.015) + box(0.5, 1.55, 0.5, 0.02).at(0, 0.3, -0.95), "Motor": rod((0, 1.4, -1.25), (0, 1.4, -1.6), 0.24, 26), "Yellow": box(0.09, 1.3, 0.09, 0.008).at(0.95, 0, 1.05)}
    wound = {m: s for m, s in coil().items() if m in ("Panel", "Black")}
    strip = Shape(tube(_smooth([(-3.45, 0.62, 0), (-2.9, 0.72, 0), (-2.4, 0.98, 0), (-2.0, 1.06, 0)]), 0.012, 4).pieces) + box(4.0, 0.008, 1.1, 0).at(0.2, 1.06, 0)
    rolls = union(rod((x, y, -0.7), (x, y, 0.7), 0.09, 22) for i, x in enumerate(np.linspace(-1.95, -1.05, 5)) for y in ((0.95,) if i % 2 else (1.17,)))
    straightener = join({"Tool": union(box(1.4, 1.35, 0.16, 0.012).at(-1.5, 0.2, s * 0.8) for s in SIDES), "Frame": box(1.6, 0.22, 1.9, 0.012).at(-1.5, 0, 0), "Steel": rolls})
    shear = {"PressBody": union(box(1.3, 3.0, 0.4, 0.02).at(0.9, 0, s * 1.1) for s in SIDES) + box(1.5, 0.9, 2.7, 0.03).at(0.9, 2.5, 0) + box(1.3, 0.85, 1.8, 0.02).at(0.9, 0, 0),
             "Tool": box(0.9, 0.7, 1.7, 0.02).at(0.9, 1.75, 0), "Motor": cylinder(0.28, 0.5, 28).at(0.9, 3.4, 0.4), "Steel": union(cylinder(0.06, 1.0, 16).at(0.9 + x, 1.0, s * 0.72) for x in (-0.35, 0.35) for s in SIDES),
             "Yellow": union(box(1.32, 0.12, 0.42, 0.01).at(0.9, 0.9, s * 1.1) for s in SIDES)}
    stacks = join({"Wood": union(box(1.1, 0.14, 1.3, 0.006).at(3.9, 0, 0) for _ in (0,)), "Panel": union(box(1.0, 0.01, 1.15, 0).at(3.9, 0.16 + 0.013 * i, 0) for i in range(22)),
                   "Frame": union(box(0.08, 1.7, 0.08, 0.006).at(3.9 + x, 0, z) for x in (-0.65, 0.65) for z in (-0.8, 0.8)) + union(box(1.4, 0.08, 0.08, 0.006).at(3.9, 1.7, z) for z in (-0.8, 0.8))})
    return join(moved(stand, -3.5), moved(wound, -3.5, 0.58), {"Panel": strip}, straightener, shear, moved(_belt(1.6, 1.4, 1.02), 2.45), stacks,
                moved(cabinet(1.0, 1.8, 0.42), -1.5, 0, -2.0), moved(hmi(), 0.0, 0, 1.75), moved(signal_tower(), 0.9, 3.4, -0.8))


def press_feed() -> Look:
    """Belts that bring blanks to the press and take panels away from it. The guards around them stand under the same prim."""
    skins = union(box(1.15, 0.02, 0.9, 0.006).at(4.75, 0.95, z) for z in (0,)) + union(box(1.0, 0.012, 1.0, 0.002).at(-4.75, 0.95 + 0.012 * i, 0) for i in range(3))
    return join(moved(_belt(2.1), -4.75), moved(_belt(2.1), 4.75), {"Panel": skins}, moved(hmi(), 5.4, 0, 3.3))


def side_cell() -> Look:
    """A body side stands on edge in its fixture while it is welded. Finished ones wait in the rack in front."""
    z = -0.75
    frame = union(box(0.14, 2.3, 0.16, 0.012).at(x, 0, z - 0.32) for x in (-1.9, -0.65, 0.65, 1.9)) + union(box(3.95, 0.14, 0.12, 0.01).at(0, y, z - 0.32) for y in (0.3, 1.2, 2.16))
    foot = box(4.1, 0.16, 1.0, 0.012).at(0, 0, z - 0.2)
    spots = [(x, y) for x in (-1.6, -0.6, 0.5, 1.5) for y in (0.55, 1.3)]
    clamps = union(box(0.07, 0.07, 0.24, 0.008).at(x, y, z - 0.14) for x, y in spots)
    rack = union(box(0.07, 0.95, 0.07, 0.006).at(x, 0, SIDE_RACK + dz) for x in (-1.5, 1.5) for dz in (-0.62, -0.21, 0.21, 0.62)) + union(box(0.07, 0.07, 1.3, 0.006).at(x, 0.28, SIDE_RACK) for x in (-1.5, 1.5))
    return join({"Tool": frame, "Frame": foot, "Copper": union(cylinder(0.022, 0.04, 14).turn("x", 90).at(x, y, z - 0.02) for x, y in spots), "Steel": clamps, "RackPost": rack},
                moved(cabinet(0.9, 1.75, 0.42), 2.6, 0, -2.4), moved(hmi(), 2.55, 0, 1.9))


def floor_cell() -> Look:
    """Where the floor of a body is welded, and the body gets its number."""
    return join(weld_fixture(), moved(hmi(), 3.0, 0, 3.4))


def framing_rig() -> Look:
    """Holds both sides and the roof to the floor while the four robots weld: a portal with a gate on either side."""
    posts = union(box(0.24, 3.7, 0.24, 0.014).at(x, 0, s * 1.75) + box(0.5, 0.03, 0.5, 0.004).at(x, 0, s * 1.75) for x in (-2.45, 2.45) for s in SIDES)
    beams = union(beam(5.2, 0.26, 0.18).at(0, 3.7, s * 1.75) for s in SIDES) + union(beam(3.5, 0.26, 0.18).turn("y", 90).at(x, 3.7, 0) for x in (-2.45, 2.45))
    gates = union(box(4.5, 0.1, 0.1, 0.008).at(0, y, s * 1.5) for y in (2.35, 3.0) for s in SIDES) + union(box(0.1, 0.75, 0.1, 0.008).at(x, 2.3, s * 1.5) for x in (-2.2, 0, 2.2) for s in SIDES)
    pads = union(rod((x, 2.4, s * 1.5), (x, 2.1, s * 0.95), 0.03, 12) for x in (-1.5, -0.4, 0.6) for s in SIDES)
    lamps = union(box(4.4, 0.05, 0.1, 0.006).at(0, 3.64, s * 1.2) for s in SIDES)
    return join(weld_fixture(), {"Frame": posts + beams, "Tool": gates, "Steel": pads, "Lamp": lamps}, moved(signal_tower(), 2.45, 3.98, 1.75), moved(hmi(), 3.0, 0, 3.4))


def closure_cell() -> Look:
    """Doors and hoods are hemmed here and fitted to the body. The next ones wait in racks beside the line."""
    table = {"Tool": box(1.7, 0.2, 1.3, 0.02).at(0, 0.72, 0), "Frame": box(1.5, 0.72, 1.1, 0.02), "Steel": box(1.45, 0.05, 1.05, 0.02).at(0, 0.92, 0), "Yellow": box(1.72, 0.05, 1.32, 0.01).at(0, 0.7, 0)}
    racks = union(box(0.06, 1.05, 0.06, 0.006).at(x, 0, s * DOOR_RACK + dz) for x in (-1.75, 0, 1.75) for dz in (-0.18, 0.18) for s in SIDES) + union(box(3.6, 0.06, 0.42, 0.006).at(0, 0.3, s * DOOR_RACK) for s in SIDES)
    hoods = union(box(0.06, 1.15, 0.06, 0.006).at(HOOD_RACK - 0.5 + x, 0, z) for x in (-0.45, 0.45) for z in (-2.35, -1.45)) + box(1.0, 0.06, 1.0, 0.008).at(HOOD_RACK - 0.5, 0.62, -1.9)
    return join(moved(table, 2.4, 0, -2.6), {"RackPost": racks + hoods}, moved(hmi(), 3.0, 0, 3.4))


def body_check() -> Look:
    """Arches of light under which gaps are measured, and a bench for the look at the welds."""
    masts = union(box(0.14, 2.6, 0.14, 0.01).at(x, 0, s * 2.0) for x in (-1.2, 1.2) for s in SIDES)
    heads = union(box(0.26, 0.2, 0.32, 0.02).at(x, 1.1, s * 1.85) + rod((x, 1.2, s * 1.7), (x, 1.2, s * 1.55), 0.05, 16) for x in (-1.2, 1.2) for s in SIDES)
    return join(light_tunnel(5.2), {"Frame": masts, "Tool": heads}, moved(hmi(), 1.6, 0, 2.95), moved(signal_tower(), -2.4, 3.0, 2.2))


def roof_rack() -> Look:
    return {"RackPost": union(box(0.07, 1.5, 0.07, 0.006).at(x, 0, z) for x in (-1.0, 1.0) for z in (-0.75, 0.75)) + union(box(2.0, 0.07, 0.07, 0.006).at(0, 0.3, z) for z in (-0.75, 0, 0.75))}


def crossing(low: float, high: float) -> Look:
    """Two rails across, on which a table takes a body between the line and the lane."""
    length, mid = high - low, (high + low) / 2
    return {"Steel": union(box(0.09, 0.07, length, 0.006).at(x, 0, mid) for x in (-1.3, 1.3)),
            "Black": union(box(3.0, 0.03, 0.12, 0.004).at(0, 0, z) for z in np.linspace(low + 0.3, high - 0.3, round(length / 1.2))),
            "MarkYellow": union(plate(0.09, length).at(s * 2.4, 0.009, mid) for s in SIDES)}


def lane_marks(x0: float, x1: float) -> Look:
    arrows = union((plate(0.9, 0.12) + plate(0.5, 0.12).turn("y", 40).at(0.3, 0, 0.15) + plate(0.5, 0.12).turn("y", -40).at(0.3, 0, -0.15)).turn("y", 180).at(x, 0.009, 0) for x in np.linspace(x0 + 4, x1 - 5, 6))
    return {"MarkYellow": union(plate(x1 - x0, 0.09).at((x0 + x1) / 2, 0.008, s * 1.15) for s in SIDES), "MarkWhite": arrows}


BODY_MACHINES: dict[str, Look] = {"BlankingLine": blanking_line(), "PressFeed": press_feed(), "SideCell": side_cell(), "FloorCell": floor_cell(), "FramingRig": framing_rig(),
                                  "ClosureCell": closure_cell(), "BodyCheck": body_check()}
BODY_PARTS: dict[str, Look] = BODY_MACHINES | {"RoofRack": roof_rack(), "BodyCrossing": crossing(LANE - 1.2, ROW + 1.2), "BackLane": lane_marks(CROSSINGS[0] - 1.5, WAITING + 2.3)}
