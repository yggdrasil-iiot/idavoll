"""
The buildings before the assembly hall: press shop, body shop and paint shop. All of it is invented.

Each is a scene of its own, with its own judged layer in public/examples and its own GLB, so the viewer draws only the
building it shows. The shell and most things in them are those of the hall (kit.py).
"""
from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field

from .equipment import Look
from .kit import KIT, PAINTS, SEAT, SKID_HEIGHT, column, marks, purlin, truss, wall
from .shapes import lettering, plate, union
from .shops import SHOP_PARTS, crane, crane_rail

ROOM = "/World/Hall"
BAY = 6.0
Placement = tuple[str, str, tuple[float, float, float], float]  # part, parent prim, position, turn around y in degrees


@dataclass(frozen=True)
class Building:
    id: str  # also the scene id of its approved prim table
    layer: str  # its judged layer in public/examples
    half: float  # half its length along x
    depth: float
    eaves: float
    title: str
    bay: tuple[float, float, float]  # from x, to x and depth of the marked floor its machines stand on
    walk: float  # z of the walkways
    placeholders: tuple[str, ...]  # the plain boxes of the judged layer, which are not rendered
    inside: tuple[Placement, ...]
    own: dict[str, Look] = field(default_factory=dict)
    bodies: tuple[dict, ...] = ()  # bodies that only furnish the building; the viewer draws them

    def shell(self) -> dict[str, Look]:
        length, (x0, x1, deep) = 2 * self.half, self.bay
        walk = self.walk
        return {
            "Floor": {
                "Concrete": plate(length, self.depth),
                "LineBay": plate(x1 - x0, deep).at((x0 + x1) / 2, 0.004, 0),
                "Walkway": plate(length, 1.8).at(0, 0.004, walk) + plate(length, 1.8).at(0, 0.004, -walk),
                "MarkYellow": union([marks(-self.half, self.half, s * walk + e, 0.1) for s in (-1, 1) for e in (-0.95, 0.95)]
                                    + [marks(x0, x1, s * deep / 2) for s in (-1, 1)] + [plate(0.1, deep).at(x, 0, 0) for x in (x0, x1)]).at(y=0.008),
                "MarkWhite": lettering(self.title, 1.3).at(0, 0.009, walk + 2.1),
            },
            "BackWall": wall(length, self.eaves + 0.8),
            "EndWall": wall(self.depth, self.eaves + 0.8),
            "Roof": {"RoofSheet": plate(length, self.depth).turn("x", 180)},
            "Column": column(self.eaves),
            "Truss": {"Structure": truss(self.depth)},
            "Purlin": purlin(length),
        }

    def kit(self) -> dict[str, Look]:
        """The parts that are written for this building. The rest come from the kit of the hall."""
        return self.shell() | self.own | {part: SHOP_PARTS[part] for part, *_ in self.inside if part in SHOP_PARTS}

    def placements(self) -> Iterator[Placement]:
        back, bays = -self.depth / 2, round(2 * self.half / BAY)
        yield "Floor", ROOM, (0, 0, 0), 0
        yield "BackWall", ROOM, (0, 0, back - 0.1), 0
        yield "EndWall", ROOM, (-self.half - 0.1, 0, 0), 90
        yield "EndWall", ROOM, (self.half + 0.1, 0, 0), -90
        yield "Roof", ROOM, (0, self.eaves + 1.38, 0), 0
        for i in range(bays + 1):
            yield "Column", ROOM, (-self.half + BAY * i, 0, back + 0.3), 0
            yield "Truss", ROOM, (-self.half + BAY * i, self.eaves, 0), 0
        rows = round(self.depth / 2.8)
        for i in range(rows + 1):
            yield "Purlin", ROOM, (0, self.eaves + 1.22, back + 0.4 + i * (self.depth - 0.8) / rows), 0
        for i in range(bays * 3 // 2):
            for z in (-0.4, -0.2, 0, 0.2, 0.4):
                yield "Luminaire", ROOM, (-self.half + 2 + 4 * i, self.eaves - 0.62, z * self.depth), 0
        for i in range(bays):
            yield "Extinguisher", ROOM, (-self.half + BAY * i + 0.7, 0.35, back + 0.17), 0
        yield from self.inside


def _fences(parent: str, x0: float, x1: float, z: float) -> Iterator[Placement]:
    for i in range(round((x1 - x0) / 1.5)):
        yield "FencePanel", parent, (x0 + 0.75 + 1.5 * i, 0, z), 0


def _side(parent: str, z0: float, z1: float, x: float) -> Iterator[Placement]:
    for i in range(round((z1 - z0) / 1.5)):
        yield "FencePanel", parent, (x, 0, z0 + 0.75 + 1.5 * i), 90


def _press_shop() -> Iterator[Placement]:
    guard = "/PressShop/Guard"
    yield "Press", "/PressShop/Press1", (0, 0, 0), 0
    yield "PressGate", guard, (0, 0, 0), 0
    # The guards stand under the prim of the cell, which is what the approved cell looks like here.
    yield from _fences(guard, -6.75, -2.25, 4.6)
    yield from _fences(guard, 2.25, 6.75, 4.6)
    yield from _side(guard, -1.4, 4.6, -6.75)
    yield from _side(guard, -1.4, 4.6, 6.75)
    for x in (-2.1, 2.1):
        yield "LightCurtain", guard, (x, 0, 4.6), 0
    # In front of the press: blanks and a robot on the left, a robot and racks for the panels on the right.
    yield "Robot", ROOM, (-3.9, 0, 2.7), 115
    yield "Robot", ROOM, (3.9, 0, 2.7), -115
    for z in (0.4, 2.2):
        yield "BlankStack", ROOM, (-5.6, 0, z + 0.4), 90
    yield "PanelRack", ROOM, (5.55, 0, 0.9), 90
    for i in range(4):
        yield "PanelRack", ROOM, (9.6 + 2.9 * (i % 2), 0, 0.2 + 2.0 * (i // 2)), 0
    for i in range(3):
        yield "Cabinet", ROOM, (7.9 + 1.05 * i, 0, -3.6), 0
    for i in range(6):
        yield "Coil", ROOM, (-15.4 + 2.0 * (i % 3), 0, -0.4 + 2.2 * (i // 2 % 2) + 0.0), 0
    for i in range(5):
        yield "DieSet", ROOM, (-14.4 + 3.4 * i, 0, -8.7), 0
    for i in range(2):
        yield "BlankStack", ROOM, (-9.9, 0, -0.5 + 1.8 * i), 0
    yield "Workbench", ROOM, (12.6, 0, -8.9), 0
    yield "ToolCart", ROOM, (10.6, 0, -8.7), 0
    yield "OperatorPanel", ROOM, (-1.2, 0, 5.1), 0
    yield "Tugger", ROOM, (7.6, 0, 7.2), 0
    for i in range(3):
        yield "Dolly", ROOM, (5.8 - 1.65 * i, 0, 7.2), 0
    for x in (-8.6, 8.6):
        for z in (-3.9, 4.9):
            yield "Bollard", ROOM, (x, 0, z), 0
    for i in range(4):
        yield "Barrier", ROOM, (-12.9 + 3.3 * i, 0, 5.9), 0
    for z in (-10.2, 10.2):
        yield "CraneRail", ROOM, (0, 7.9, z), 0
    yield "Crane", ROOM, (-7.4, 8.42, 0), 0


def _around(x: float) -> tuple[tuple[float, float, int], ...]:
    """Where four robots stand around a body, and which way they turn."""
    return (x - 1.25, 2.7, 180), (x + 1.25, 2.7, 180), (x - 1.25, -2.7, 0), (x + 1.25, -2.7, 0)


def _body_shop() -> Iterator[Placement]:
    cell = "/BodyShop/Cell"
    yield "WeldFixture", cell, (0, 0, 0), 0
    yield from _fences(cell, -3.75, 3.75, -4.4)
    for n in (1, 2, 3, 4):
        yield "WeldRobot", f"/BodyShop/Robot{n}", (0, 0, 0), 0
    # Eight robots in the cells before and after it, and two that build sides along the back.
    for middle in (-10.0, 10.0):
        yield "LineFixture", ROOM, (middle, 0, 0), 0
        for i, (x, z, yaw) in enumerate(_around(middle)):
            yield ("LineRobot" if i % 3 else "LineRobotHigh"), ROOM, (x, 0, z), yaw
        yield from _fences(ROOM, middle - 3.75, middle + 3.75, -4.4)
    for x in (-5.0, 5.0):
        yield "LineRobotHigh", ROOM, (x, 0, -8.2), 0
        yield "PanelRack", ROOM, (x - 2.6, 0, -7.6), 0
        yield "PanelRack", ROOM, (x + 2.6, 0, -7.6), 0
    for middle in (-10.0, 0.0, 10.0):
        for x in (-2.1, -1.35, 1.35, 2.1):
            yield "WeldController", ROOM, (middle + x, 0, -5.0), 180
        yield "OperatorPanel", ROOM, (middle + 3.3, 0, 3.6), 0
        for x in (-4.05, 4.05):
            for z in (-3.6, 3.6):
                yield "LightCurtain", ROOM, (middle + x, 0, z), 90
    for x in (-14.9, -10.0, -5.0, 0.0, 5.0, 10.0, 14.9):
        yield "RollerBed", ROOM, (x, 0, 0), 0
    for x in (-10.0, 10.0):
        yield "Skid", ROOM, (x, SKID_HEIGHT, 0), 0
    for i in range(6):
        yield "CableTray", ROOM, (-15 + 6 * i, 5.4, -4.9), 0
    for i in range(4):
        yield "Skid", ROOM, (14.9, round(SKID_HEIGHT + 0.29 * i, 4), 0), 0
    for i in range(5):
        yield "FlowRack", ROOM, (-15.5 + 2.1 * i, 0, 8.9), 180
    for i, x in enumerate((3.0, 5.7, 8.4)):
        yield "PanelRack", ROOM, (x, 0, 8.8), 0
    yield "ToolCart", ROOM, (11.4, 0, 8.7), 0
    yield "Workbench", ROOM, (13.7, 0, 8.7), 180
    yield "Tugger", ROOM, (-6.6, 0, 6.6), 0
    for i in range(2):
        yield "Dolly", ROOM, (-8.4 - 1.65 * i, 0, 6.6), 0
    for x in (-17.2, 17.2):
        for z in (-4.6, 4.6):
            yield "Bollard", ROOM, (x, 0, z), 0


def _paint_shop() -> Iterator[Placement]:
    yield "Booth", "/PaintShop/Booth", (0, 0, 0), 0
    yield "Oven", "/PaintShop/Oven", (0, 0, 0), 0
    for i in range(11):
        yield "RollerBed", ROOM, (-16.25 + 3.25 * i, 0, 0), 0
    for x in (-15.0, 15.0):
        yield "Skid", ROOM, (x, SKID_HEIGHT, 0), 0
    # The room where paint is mixed, along the back.
    for i in range(5):
        yield "Mixer", ROOM, (-14.2 + 1.8 * i, 0, -8.2), 0
    for i in range(3):
        yield "Drums", ROOM, (-4.4 + 1.5 * i, 0, -8.4), 0
    yield from _fences(ROOM, -15.75, 0.75, -6.6)
    for i in range(4):
        yield "Cabinet", ROOM, (3.0 + 1.05 * i, 0, -8.9), 0
    yield "Workbench", ROOM, (10.0, 0, -8.8), 0
    yield "ToolCart", ROOM, (12.0, 0, -8.7), 0
    for i in range(6):
        yield "Duct", ROOM, (-15 + 6 * i, 6.1, -4.4), 0
    for i in range(3):
        yield "Cabinet", ROOM, (-2.6 + 1.05 * i, 0, -3.6), 0
    for x in (-13.3, -2.0, 0.2, 13.0):
        yield "Barrier", ROOM, (x, 0, 4.4), 0
    yield "Tugger", ROOM, (9.0, 0, 6.2), 0
    for i in range(2):
        yield "Dolly", ROOM, (7.2 - 1.65 * i, 0, 6.2), 0
    for x in (-17.4, 17.4):
        for z in (-1.9, 1.9):
            yield "Bollard", ROOM, (x, 0, z), 0


def _standing(state: str, x: float, paint: int = 0) -> dict:
    return {"state": state, "position": [x, round(SKID_HEIGHT + SEAT, 4), 0], "color": list(PAINTS[paint])}


BUILDINGS = [
    Building("press-shop", "press.usda", 18, 22, 10.4, "PRESS", (-7.6, 7.6, 10.4), 7.2, ("/PressShop/Press1/Frame", "/PressShop/Guard/Fence"), tuple(_press_shop()),
             {"Crane": crane(20.4), "CraneRail": crane_rail(35.6)}),
    Building("body-shop", "body.usda", 18, 20, 7.4, "BODY", (-16.4, 16.4, 9.2), 6.6, ("/BodyShop/Cell/Fixture", *(f"/BodyShop/Robot{n}/Arm" for n in (1, 2, 3, 4))), tuple(_body_shop()),
             bodies=(_standing("welded", -10.0), _standing("welded", 10.0))),
    Building("paint-shop", "paint.usda", 18, 20, 7.4, "PAINT", (-17.0, 17.0, 6.0), 6.2, ("/PaintShop/Booth/Tunnel", "/PaintShop/Oven/Tunnel"), tuple(_paint_shop()),
             bodies=(_standing("welded", -15.0), _standing("painted", 15.0, 1))),
]


def missing_parts() -> set[str]:
    return {part for b in BUILDINGS for part, *_ in b.placements()} - {part for b in BUILDINGS for part in b.kit()} - set(KIT)
