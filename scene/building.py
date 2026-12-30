"""
The buildings beside the assembly hall: press shop, body shop, paint shop, the press line with the whole body line, the whole paint
line, the longer assembly line with its door line, the end of the line where the cars are inspected, and the larger painted body store.
All of it is invented.

Each is a scene of its own, with its own judged layers in public/examples and its own GLB, so the viewer draws only the
building it shows. The shell and most things in them are those of the hall (kit.py).
"""
from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field

from .assembly import ASSEMBLY_PARTS, DOOR_LINE, STOPS
from .body_line import BODY_PARTS, CROSSINGS, PANELS, ROOFS, ROW
from .body_line import LANE as BACK_LANE
from .body_store import LANES, LIFT, SLOTS, STORE_PARTS
from .end_of_line import BACK, END_PARTS
from .equipment import Look
from .kit import KIT, SKID_HEIGHT, column, marks, purlin, truss, wall
from .paint_line import ACROSS, HOME, LANE, OUT, PAINT_PARTS, WEST
from .scenery import LINE_FLOOR, SHOP_SCENERY, slat_floor
from .shapes import lettering, plate, union
from .shops import SHOP_PARTS, crane, crane_rail

ROOM = "/World/Hall"
BAY = 6.0
Placement = tuple[str, str, tuple[float, float, float], float]  # part, parent prim, position, turn around y in degrees


@dataclass(frozen=True)
class Building:
    id: str
    layers: dict[str, str]  # its judged layers in public/examples, by the scene id of their approved prim tables
    half: float  # half its length along x
    depth: float
    eaves: float
    title: str
    bay: tuple[float, float, float]  # from x, to x and depth of the marked floor its machines stand on
    walk: float  # z of the walkways
    placeholders: tuple[str, ...]  # the plain boxes of the judged layer, which are not rendered
    inside: tuple[Placement, ...]
    own: dict[str, Look] = field(default_factory=dict)
    middle: float = 0  # x of its middle
    gates: tuple[float, ...] = (0,)  # z of the ways through its end walls

    def shell(self) -> dict[str, Look]:
        length, middle, (x0, x1, deep) = 2 * self.half, self.middle, self.bay
        walk = self.walk
        return {
            "Floor": {
                "Concrete": plate(length, self.depth).at(middle, 0, 0),
                "LineBay": plate(x1 - x0, deep).at((x0 + x1) / 2, 0.004, 0),
                "Walkway": plate(length, 1.8).at(middle, 0.004, walk) + plate(length, 1.8).at(middle, 0.004, -walk),
                "MarkYellow": union([marks(middle - self.half, middle + self.half, s * walk + e, 0.1) for s in (-1, 1) for e in (-0.95, 0.95)]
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
        return self.shell() | self.own | {part: looks[part] for part, *_ in self.inside for looks in (SHOP_PARTS, SHOP_SCENERY, ASSEMBLY_PARTS, END_PARTS, PAINT_PARTS, BODY_PARTS, STORE_PARTS) if part in looks}

    def placements(self) -> Iterator[Placement]:
        back, bays, left, right = -self.depth / 2, round(2 * self.half / BAY), self.middle - self.half, self.middle + self.half
        yield "Floor", ROOM, (0, 0, 0), 0
        yield "BackWall", ROOM, (self.middle, 0, back - 0.1), 0
        yield "EndWall", ROOM, (left - 0.1, 0, 0), 90
        yield "EndWall", ROOM, (right + 0.1, 0, 0), -90
        yield "Roof", ROOM, (self.middle, self.eaves + 1.38, 0), 0
        for i in range(bays + 1):
            yield "Column", ROOM, (left + BAY * i, 0, back + 0.3), 0
            yield "Truss", ROOM, (left + BAY * i, self.eaves, 0), 0
        rows = round(self.depth / 2.8)
        for i in range(rows + 1):
            yield "Purlin", ROOM, (self.middle, self.eaves + 1.22, back + 0.4 + i * (self.depth - 0.8) / rows), 0
        for i in range(bays * 3 // 2):
            for z in (-0.4, -0.2, 0, 0.2, 0.4):
                yield "Luminaire", ROOM, (left + 2 + 4 * i, self.eaves - 0.62, z * self.depth), 0
        for i in range(bays):
            yield "Extinguisher", ROOM, (left + BAY * i + 0.7, 0.35, back + 0.17), 0
        for x, yaw in ((left + 0.1, 90), (right - 0.1, -90)):
            for z in self.gates:
                yield "Portal", ROOM, (x, 0, z), yaw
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
    yield from _fences(guard, -8.25, -2.25, 4.6)
    yield from _fences(guard, 2.25, 8.25, 4.6)
    yield from _fences(guard, -8.25, 8.25, -4.4)
    yield from _side(guard, -4.4, 4.6, -8.25)
    yield from _side(guard, -4.4, 4.6, 8.25)
    for x in (-2.1, 2.1):
        yield "LightCurtain", guard, (x, 0, 4.6), 0
    # Along x: blanks and a robot before the press, a robot and racks for the panels after it. A die rolls out to the front.
    yield "Robot", ROOM, (-4.75, 0, -1.2), -90
    yield "Robot", ROOM, (4.75, 0, -1.2), 90
    for z in (-1.3, 1.6):
        yield "BlankStack", ROOM, (-6.9, 0, z), 90
    for z in (-1.3, 1.6):
        yield "PanelRack", ROOM, (7.0, 0, z), 90
    yield "BolsterRails", ROOM, (0, 0, 3.9), 0
    for i in range(4):
        yield "PanelRack", ROOM, (11.0 + 2.9 * (i % 2), 0, 0.6 + 2.0 * (i // 2)), 0
    yield "ControlRow", ROOM, (4.0, 0, -5.2), 180
    for i in range(6):
        yield "Coil", ROOM, (-15.6 + 2.0 * (i % 3), 0, 1.7 + 2.2 * (i // 3)), 0
    for i in range(5):
        yield "DieSet", ROOM, (-14.4 + 3.4 * i, 0, -10.6), 0
    yield "Workbench", ROOM, (12.6, 0, -11.8), 0
    yield "ToolCart", ROOM, (10.6, 0, -11.6), 0
    yield "OperatorPanel", ROOM, (-1.2, 0, 5.4), 0
    yield "Tugger", ROOM, (9.6, 0, 7.4), 0
    for i in range(3):
        yield "Dolly", ROOM, (7.8 - 1.65 * i, 0, 7.4), 0
    for x in (-9.0, 9.0):
        for z in (-4.9, 5.1):
            yield "Bollard", ROOM, (x, 0, z), 0
    for i in range(3):
        yield "Barrier", ROOM, (-14.9 + 3.3 * i, 0, 5.9), 0
    for z in (-11.9, 11.9):
        yield "CraneRail", ROOM, (0, 10.6, z), 0
    yield "Crane", ROOM, (-10.8, 11.12, 0), 0
    yield "PersonWorking", ROOM, (-1.2, 0, 6.05), 180
    yield "PersonStanding", ROOM, (12.4, 0, -10.4), 200
    yield "PersonWorking", ROOM, (12.6, 0, 3.75), 180


def _around(x: float) -> tuple[tuple[float, float, int], ...]:
    """Where four robots stand around a body, and which way they turn."""
    return (x - 1.25, 2.7, 180), (x + 1.25, 2.7, 180), (x - 1.25, -2.7, 0), (x + 1.25, -2.7, 0)


def _around_cell(parent: str, middle: float) -> Iterator[Placement]:
    """A robot cell is closed on all four sides: one door to the aisle, and light curtains where the line goes through."""
    yield from _fences(parent, middle - 3.75, middle + 3.75, -4.4)
    yield from _fences(parent, middle - 3.75, middle + 2.25, 4.4)
    yield "FenceGate", ROOM, (middle + 3.0, 0, 4.4), 0
    for x in (-3.75, 3.75):
        yield from _side(parent, -4.4, -1.4, middle + x)
        yield from _side(parent, 1.4, 4.4, middle + x)
        for z in (-1.32, 1.32):
            yield "LightCurtain", ROOM, (middle + x, 0, z), 90


def _body_shop() -> Iterator[Placement]:
    cell = "/BodyShop/Cell"
    yield "WeldFixture", cell, (0, 0, 0), 0
    yield from _around_cell(cell, 0.0)
    for n in (1, 2, 3, 4):
        yield "WeldRobot", f"/BodyShop/Robot{n}", (0, 0, 0), 0
    # Eight robots in the cells before and after it, and two that build sides along the back.
    for middle in (-10.0, 10.0):
        yield "LineFixture", ROOM, (middle, 0, 0), 0
        for i, (x, z, yaw) in enumerate(_around(middle)):
            yield ("LineRobot" if i % 3 else "LineRobotHigh"), ROOM, (x, 0, z), yaw
        yield from _around_cell(ROOM, middle)
    for x in (-5.0, 5.0):
        yield "LineRobotHigh", ROOM, (x, 0, -8.2), 0
        yield "PanelRack", ROOM, (x - 2.6, 0, -7.6), 0
        yield "PanelRack", ROOM, (x + 2.6, 0, -7.6), 0
    for middle in (-10.0, 0.0, 10.0):
        for x in (-2.1, -1.35, 1.35, 2.1):
            yield "WeldController", ROOM, (middle + x, 0, -5.0), 180
        yield "OperatorPanel", ROOM, (middle + 1.2, 0, 4.95), 0
    yield "PersonWorking", ROOM, (1.2, 0, 5.6), 180
    yield "PersonStanding", ROOM, (-8.1, 0, 5.3), 140
    yield "PersonWorking", ROOM, (13.7, 0, 8.05), 0
    for x in (-16.4, -13.15, -10.0, -5.0, 0.0, 5.0, 10.0, 13.15, 16.4):
        yield "RollerBed", ROOM, (x, 0, 0), 0
    for x in (-10.0, 10.0):
        yield "Skid", ROOM, (x, SKID_HEIGHT, 0), 0
    for i in range(6):
        yield "CableTray", ROOM, (-15 + 6 * i, 5.4, -4.9), 0
    for i in range(4):
        yield "Skid", ROOM, (16.0, round(SKID_HEIGHT + 0.29 * i, 4), 0), 0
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
    for i in range(15):
        if not 4 < (x := -16.25 + 3.25 * i) < 24:  # nothing is seen of those deep in the oven
            yield "RollerBed", ROOM, (x, 0, 0), 0
    for x in (-15.6, 28.4):
        yield "Skid", ROOM, (x, SKID_HEIGHT, 0), 0
    # The room where paint is mixed, along the back. It is closed: what is in it can burn.
    yield "MixRoom", ROOM, (-9.6, 0, -8.2), 0
    for i in range(5):
        yield "Mixer", ROOM, (-15.2 + 1.8 * i, 0, -8.6), 0
    for i in range(3):
        yield "Drums", ROOM, (-6.0 + 1.5 * i, 0, -8.7), 0
    yield "PersonStanding", ROOM, (-10.6, 0, -7.4), 20
    for i in range(4):
        yield "Cabinet", ROOM, (1.6 + 1.05 * i, 0, -9.2), 0
    yield "Workbench", ROOM, (10.0, 0, -8.8), 0
    yield "ToolCart", ROOM, (12.0, 0, -8.7), 0
    for i in range(8):
        yield "Duct", ROOM, (-15 + 6 * i, 6.1, -4.4), 0
    for i in range(3):
        yield "Cabinet", ROOM, (-2.6 + 1.05 * i, 0, -3.6), 0
    for x in (-15.0, -1.2, 9.2, 22.6):
        yield "Barrier", ROOM, (x, 0, 4.4), 0
    yield "PersonWorking", ROOM, (-4.0, 0, 3.3), 180
    for x in (-17.4, 29.4):
        for z in (-1.9, 1.9):
            yield "Bollard", ROOM, (x, 0, z), 0


def _assembly() -> Iterator[Placement]:
    """Nine stations in a row, and behind them the line on which the doors are built. The left doors are on its side."""
    line = "/World/Line2"
    for name, part in (("TrimDoorsOff", "DoorWork"), ("Station1", "Station"), ("Station2", "Station"), ("Station3", "Station"), ("GlassCell", "GlassCell"), ("Marriage", "Marriage"),
                       ("WheelStation", "WheelStation"), ("FluidFill", "FluidFill"), ("DoorsOn", "DoorWork")):
        yield part, f"{line}/{name}", (0, 0, 0), 0
    for n in (1, 2):
        yield "Nutrunner", f"{line}/Tools/Nutrunner{n}", (0, 0, 0), 0
    yield "DoorStation", "/DoorLine/Station1", (0, 0, 0), 0
    yield "LineFloor", ROOM, (0, 0, 0), 0
    yield "DoorTrack", ROOM, (0, 0, DOOR_LINE), 0
    for x in (-37.375, -34.125, 34.125, 37.375):
        yield "RollerBed", ROOM, (x, 0, 0), 0
    # The robots that set the glass are behind guards, open where the line goes through.
    glass = STOPS["GlassCell"]
    yield from _fences(ROOM, glass - 3.0, glass + 1.5, 4.9)
    yield "FenceGate", ROOM, (glass + 2.25, 0, 4.9), 0
    yield from _fences(ROOM, glass - 3.0, glass + 3.0, -4.9)
    for x in (-3.25, 3.25):
        yield from _side(ROOM, -4.9, -1.9, glass + x)
        yield from _side(ROOM, 1.9, 4.9, glass + x)
        for z in (-1.86, 2.1):
            yield "LightCurtain", ROOM, (glass + x, 0, z), 90
    yield "GlassRack", ROOM, (glass - 1.0, 0, 6.4), 0
    yield "GlassRack", ROOM, (glass + 1.2, 0, 6.4), 0
    # What is fitted, beside the station that fits it.
    tools, cockpit, seats = STOPS["Station1"], STOPS["Station2"], STOPS["Station3"]
    for x in (tools, cockpit, seats):
        yield "Step", ROOM, (x - 2.55, 0, 2.38), 0
        yield "ToolCart", ROOM, (x + 0.75, 0, -3.5), 0
        yield "Cabinet", ROOM, (x + 1.75, 0, -3.75), 0
    yield "FlowRack", ROOM, (tools - 1.35, 0, 3.75), 180
    yield "FlowRack", ROOM, (tools - 1.3, 0, -3.45), 0
    yield "CockpitArm", ROOM, (cockpit - 0.5, 0, 3.1), 180
    for i in range(3):
        yield "CockpitRack", ROOM, (cockpit - 1.7 + 1.5 * i, 0, 5.4), 0
    yield "SeatConveyor", ROOM, (seats - 0.4, 0, 4.4), 0
    yield "SeatConveyor", ROOM, (seats - 0.4, 0, 5.4), 0
    marriage, wheels, doors = STOPS["Marriage"], STOPS["WheelStation"], STOPS["DoorsOn"]
    for i in range(3):
        yield "PackRack", ROOM, (marriage - 1.4 + 1.5 * i, 0, 6.6), 0
    for z in (5.9, -5.0):
        yield "WheelRack", ROOM, (wheels - 0.4, 0, z), 0 if z < 0 else 180
    yield "FlowRack", ROOM, (-3.2, 0, DOOR_LINE - 2.4), 0
    yield "FlowRack", ROOM, (3.6, 0, DOOR_LINE - 2.4), 0
    yield "Workbench", ROOM, (6.4, 0, DOOR_LINE - 2.3), 0
    # Empty carriers and skids wait where the line ends.
    for i in range(3):
        yield "DoorCarrier", ROOM, (34.0 + 1.75 * i, 0, DOOR_LINE), 0
    for i in range(3):
        yield "Skid", ROOM, (37.0, round(SKID_HEIGHT + 0.29 * i, 4), 0), 0
    for i in range(10):
        yield "CableTray", ROOM, (-29.25 + 6.5 * i, 5.6, -3.2), 0
    for x, z in ((-12.0, 10.6), (22.0, 10.6)):
        yield "Tugger", ROOM, (x + 0.4, 0, z), 0
        for i in range(3):
            yield "Dolly", ROOM, (x - 1.4 - 1.65 * i, 0, z), 0
    for x in (-33.0, 33.0):
        for z in (-4.4, 4.4):
            yield "Bollard", ROOM, (x, 0, z), 0
    for i in range(6):
        yield ("PalletTotes" if i % 2 else "PalletCartons"), ROOM, (17.0 + 1.6 * i, 0, 7.6), 0
    for part, x, y, z, yaw in (
            ("PersonWorking", tools + 0.55, LINE_FLOOR, 1.62, 180), ("PersonReaching", cockpit + 1.35, LINE_FLOOR, -1.5, 0), ("PersonWorking", seats + 0.2, LINE_FLOOR, 1.62, 180),
            ("PersonWorking", marriage + 2.2, 0, 3.75, 180), ("PersonStanding", wheels - 2.0, 0, 4.0, 200), ("PersonWorking", STOPS["FluidFill"] - 1.1, 0, 3.75, 180),
            ("PersonReaching", STOPS["TrimDoorsOff"] + 0.9, LINE_FLOOR, 1.66, 180), ("PersonReaching", doors + 0.9, LINE_FLOOR, 1.66, 180), ("PersonWorking", 1.95, 0, DOOR_LINE + 1.35, 180),
            ("PersonStanding", -5.4, 0, -5.4, 150), ("PersonWorking", 6.4, 0, DOOR_LINE - 1.6, 180)):
        yield part, ROOM, (x, y, z), yaw


def _end_of_line() -> Iterator[Placement]:
    """Three stations on the way out, a rework bay on the way back, and the places where cars wait at the end."""
    for name, part in (("Align", "Aligner"), ("Roll", "RollTester"), ("Final", "FinalInspection"), ("Rework", "ReworkBay")):
        yield part, f"/EndOfLine/{name}", (0, 0, 0), 0
    yield "Road", ROOM, (0, 0, 0), 0
    # Beside the bay: what is needed to put a car right.
    for x, part in ((-3.4, "Workbench"), (-1.4, "ToolCart"), (0.4, "ToolCart"), (2.4, "Workbench")):
        yield part, ROOM, (x, 0, BACK - 3.3), 0
    for x in (5.2, 7.6):
        yield "FlowRack", ROOM, (x, 0, BACK - 3.3), 0
    for i in range(4):
        yield "PalletRack", ROOM, (11.4 + 2.9 * i, 0, BACK - 4.2), 0
    for i in range(5):
        yield "Cabinet", ROOM, (-28.4 + 1.05 * i, 0, BACK - 5.2), 0
    for x in (-9.4, 1.4):
        yield "Workbench", ROOM, (x, 0, -3.7), 0
        yield "ToolCart", ROOM, (x + 1.7, 0, -3.7), 0
    for x in (-11.0, 0.8):
        yield "Barrier", ROOM, (x + 0.6, 0, 2.9), 0
    for i in range(10):
        yield "CableTray", ROOM, (-29.25 + 6.5 * i, 5.6, -4.3), 0
    for x, z in ((-17.6, 2.1), (-17.6, -2.1), (13.0, 2.1), (21.0, 6.6), (21.0, -9.4)):
        yield "Bollard", ROOM, (x, 0, z), 0
    yield "Tugger", ROOM, (-3.6, 0, 9.4), 0
    for i in range(3):
        yield "Dolly", ROOM, (-5.4 - 1.65 * i, 0, 9.4), 0
    for part, x, z, yaw in (("PersonWorking", -13.4, 3.85, 180), ("PersonWorking", -5.2, 3.85, 180), ("PersonStanding", 11.4, 2.6, 215), ("PersonReaching", 10.4, -2.5, 0),
                            ("PersonWorking", 0.2, BACK - 2.75, 180), ("PersonStanding", 20.6, 2.6, 80)):
        yield part, ROOM, (x, 0, z), yaw


def _paint_line() -> Iterator[Placement]:
    """Eight stations on two rows: dip, bake and seal on the way out, then primer, base, clear, bake and check on the way back."""
    for name, part in (("Dip", "DipTank"), ("DipOven", "PaintOven"), ("Sealer", "SealerCell"), ("Primer", "SprayBooth"), ("Booth", "SprayBooth"), ("Clear", "SprayBooth"),
                       ("Oven", "PaintOven"), ("Inspect", "PaintCheck")):
        yield part, f"/PaintLine/{name}", (0, 0, 0), 0
    yield "TransferRails", ROOM, (ACROSS, 0, 0), 0
    for x in WEST:
        yield "LaneRails", ROOM, (x, 0, 0), 0
    yield "LaneMarks", ROOM, (0, 0, LANE), 0
    yield "Hanger", ROOM, (-10.8, 2.6, OUT), 0
    yield "Skid", ROOM, (33.4, SKID_HEIGHT, OUT), 0
    for x in (-34.2, -30.95):
        yield "RollerBed", ROOM, (x, 0, OUT), 0
    for i in range(12):
        yield "RollerBed", ROOM, (-7.9 + 3.25 * i, 0, OUT), 0
    for i in range(21):
        yield "RollerBed", ROOM, (-34.2 + 3.25 * i, 0, HOME), 0
    # Behind the booths: the closed room where paint is mixed, and the cabinets of the line.
    yield "MixRoom", ROOM, (8.0, 0, -14.2), 0
    for i in range(5):
        yield "Mixer", ROOM, (2.4 + 1.8 * i, 0, -14.6), 0
    for i in range(3):
        yield "Drums", ROOM, (11.6 + 1.5 * i, 0, -14.7), 0
    for i in range(6):
        yield "Cabinet", ROOM, (-14.0 + 1.05 * i, 0, -15.2), 0
    for x in (-27.6, -25.2):
        yield "Workbench", ROOM, (x, 0, -14.6), 0
    yield "ToolCart", ROOM, (-23.2, 0, -14.6), 0
    for i in range(6):
        yield "Barrier", ROOM, (-26.0 + 3.3 * i, 0, 8.1), 0
    yield "Tugger", ROOM, (19.4, 0, 11.6), 0
    for i in range(3):
        yield "Dolly", ROOM, (17.6 - 1.65 * i, 0, 11.6), 0
    for x, z in ((-28.2, 7.6), (-13.6, 7.6), (28.6, 7.2), (-29.4, 0.6), (32.8, 7.2)):
        yield "Bollard", ROOM, (x, 0, z), 0
    for part, x, z, yaw in (("PersonWorking", -14.8, 7.3, 180), ("PersonStanding", 21.0, 7.6, 215), ("PersonReaching", -26.2, HOME + 1.9, 180), ("PersonWorking", -29.0, HOME - 2.9, 0),
                            ("PersonStanding", 4.2, -13.2, 20)):
        yield part, ROOM, (x, 0, z), yaw


def _body_line() -> Iterator[Placement]:
    """In front the bodies: floor, framing, closures and check. Behind them the panels: blanks, the press, and the cells that weld sides of them."""
    for prim, part in (("/PressLine/Blanking", "BlankingLine"), ("/PressLine/Guard", "PressFeed"), ("/PressLine/Press1", "Press"), ("/BodyLine/Underbody", "FloorCell"), ("/BodyLine/SideLeft", "SideCell"),
                       ("/BodyLine/SideRight", "SideCell"), ("/BodyLine/Framing", "FramingRig"), ("/BodyLine/Closure", "ClosureCell"), ("/BodyLine/Inspect", "BodyCheck")):
        yield part, prim, (0, 0, 0), 0
    for n in (1, 2, 3, 4):
        yield "WeldRobot", f"/BodyLine/Framing/Robot{n}", (0, 0, 0), 0
    guard = "/PressLine/Guard"
    for z in (-3.0, 3.0):
        yield from _fences(guard, -6.0, 6.0, z)
    for x in (-6.0, 6.0):
        for z in (-2.25, 2.25):
            yield "FencePanel", guard, (x, 0, z), 90
    # Each cell of the line is closed on all sides, with light curtains where the bodies go through. What stands under a prim is placed from there.
    for prim, middle in (("/BodyLine/Underbody", -22.0), ("/BodyLine/Framing", -6.0), ("/BodyLine/Closure", 9.0)):
        for part, parent, (x, y, z), yaw in _around_cell(prim, 0.0):
            yield part, parent, (x, y, z) if parent == prim else (x + middle, y, z + ROW), yaw
    for i, (x, z, yaw) in enumerate(_around(0.0)):
        yield ("LineRobot" if i % 3 else "LineRobotHigh"), "/BodyLine/Underbody", (x, 0, z), yaw
    for side in ("SideLeft", "SideRight"):
        for x in (-1.1, 1.1):
            yield "LineRobotHigh", f"/BodyLine/{side}", (x, 0, -2.45), 0
    yield "LineRobotHigh", "/BodyLine/Closure", (2.4, 0, -4.0), 0
    yield "RoofRack", ROOM, (ROOFS, 0, PANELS), 0
    for x in CROSSINGS:
        yield "BodyCrossing", ROOM, (x, 0, 0), 0
    yield "BackLane", ROOM, (0, 0, BACK_LANE), 0
    yield "Skid", ROOM, (-29.5, SKID_HEIGHT, ROW), 0
    for x in (-32.5, -29.25, -26.0, -18.0, -14.75, -11.5, -2.5, 0.75, 4.0, 12.75, 16.0, 19.25, 23.0, 26.75, 30.0, 33.25):
        yield "RollerBed", ROOM, (x, 0, ROW), 0
    for x in (-22.0, -6.0, 9.0):
        yield "RollerBed", ROOM, (x, 0, ROW), 0
    for i in range(4):
        yield "Coil", ROOM, (-33.2 + 2.0 * (i % 2), 0, -13.6 + 1.9 * (i // 2)), 0
    for i in range(3):
        yield "DieSet", ROOM, (-20.0 + 3.4 * i, 0, -14.4), 0
    for x in (14.4, 17.4, 20.4):
        yield "PanelRack", ROOM, (x, 0, PANELS + 0.8), 0
        yield "PanelRack", ROOM, (x, 0, PANELS - 1.6), 0
    for i in range(6):
        yield "WeldController", ROOM, (-5.6 + 0.8 * i, 0, -15.0), 0
    for i in range(4):
        yield "Cabinet", ROOM, (4.0 + 1.05 * i, 0, -15.0), 0
    yield "Workbench", ROOM, (24.4, 0, -14.6), 0
    yield "ToolCart", ROOM, (26.6, 0, -14.6), 0
    yield "Tugger", ROOM, (25.6, 0, 12.6), 0
    for i in range(3):
        yield "Dolly", ROOM, (23.8 - 1.65 * i, 0, 12.6), 0
    for x, z in ((-27.6, 7.4), (-16.6, 9.0), (3.6, 9.0), (14.6, 9.0), (28.0, 7.4)):
        yield "Bollard", ROOM, (x, 0, z), 0
    for part, x, z, yaw in (("PersonWorking", -27.5, PANELS + 2.6, 180), ("PersonStanding", -15.6, 9.6, 200), ("PersonWorking", -3.0, 8.05, 180), ("PersonReaching", 24.4, ROW + 1.75, 180), ("PersonStanding", 19.4, 8.8, 170)):
        yield part, ROOM, (x, 0, z), yaw


def _body_store() -> Iterator[Placement]:
    """Bodies come through a door of their own into each lane. The track takes them to the lift, and rollers from there to the assembly line."""
    yield "Transfer", "/Pbs/Exit", (0, 0, 0), 0
    for n in range(1, len(LANES) + 1):
        yield "LongLane", f"/Pbs/Lane{n}", (0, 0, 0), 0
        for x in SLOTS:
            yield "LaneBed", f"/Pbs/Lane{n}", (x, 0, 0), 0
    yield "Lift", "/Pbs/Lift1", (0, 0, 0), 0
    yield "RollerBed", "/Pbs/Lift1", (0, 0, 0), 0
    yield "LaneNumbers", ROOM, (0, 0, 0), 0
    for z in LANES:
        yield "Portal", ROOM, (-35.9, 0, z), 90
    yield "Portal", ROOM, (35.9, 0, 0), -90
    for i in range(5):
        yield "RollerBed", ROOM, (LIFT + 3.25 * (i + 1), 0, 0), 0
    yield "Skid", ROOM, (30.4, 0, -7.0), 0
    # Empty skids go back over the lift.
    yield "SkidReturn", ROOM, (LIFT, 0, -1.5), 0
    yield "UpperPortal", ROOM, (LIFT, 0, -13.95), 0
    # Nobody walks where the carriage runs: guards from the last places to behind the lift, with light curtains at the way out.
    yield from _fences(ROOM, 8.4, 20.4, 7.4)
    yield from _fences(ROOM, 8.4, 14.4, -7.4)
    yield from _side(ROOM, 1.4, 7.4, 20.4)
    yield from _side(ROOM, -7.4, -1.4, 20.4)
    for z in (-1.3, 1.3):
        yield "LightCurtain", ROOM, (20.4, 0, z), 90
    yield "OperatorPanel", ROOM, (21.6, 0, 3.4), 90
    yield "ControlRow", ROOM, (25.6, 0, -11.6), 0
    for i in range(5):
        yield "Cabinet", ROOM, (-24.0 + 1.05 * i, 0, -12.6), 0
    yield "Workbench", ROOM, (24.6, 0, 6.6), 180
    yield "ToolCart", ROOM, (26.6, 0, 6.6), 0
    for i in range(10):
        yield "CableTray", ROOM, (-29.25 + 6.5 * i, 5.6, -6.8), 0
    yield "Tugger", ROOM, (-8.6, 0, 11.4), 0
    for i in range(3):
        yield "Dolly", ROOM, (-10.4 - 1.65 * i, 0, 11.4), 0
    for i in range(12):
        yield "Barrier", ROOM, (-32.6 + 3.3 * i, 0, 7.9), 0
    for x, z in ((7.6, 7.9), (7.6, -7.4), (22.0, 2.2), (22.0, -2.2), (34.4, 2.2), (34.4, -2.2)):
        yield "Bollard", ROOM, (x, 0, z), 0
    for part, x, z, yaw in (("PersonWorking", 22.4, 3.4, 270), ("PersonStanding", -20.4, 9.6, 200), ("PersonWorking", 24.6, 7.4, 180)):
        yield part, ROOM, (x, 0, z), yaw


ASSEMBLY = "assembly"
BODY_LINE = "body-line"
BODY_STORE = "body-store"
END_OF_LINE = "end-of-line"
PAINT_LINE = "paint-line"
BUILDINGS = [
    Building("press-shop", {"press-shop": "press.usda"}, 18, 26, 14.0, "PRESS", (-9.1, 9.1, 10.8), 7.4, ("/PressShop/Press1/Frame", "/PressShop/Guard/Fence"), tuple(_press_shop()),
             {"Crane": crane(23.8), "CraneRail": crane_rail(35.6)}),
    Building("body-shop", {"body-shop": "body.usda"}, 18, 20, 7.4, "BODY", (-16.4, 16.4, 9.2), 6.6, ("/BodyShop/Cell/Fixture", *(f"/BodyShop/Robot{n}/Arm" for n in (1, 2, 3, 4))), tuple(_body_shop())),
    Building(BODY_LINE, {"press-line": "press-line.usda", "body-line": "body-line.usda"}, 36, 34, 10.6, "BODY", (-34.0, 34.0, 24.0), 13.4,
             ("/PressLine/Blanking/Frame", "/PressLine/Guard/Frame", "/PressLine/Press1/Frame", *(f"/BodyLine/{name}/Frame" for name in ("Underbody", "SideLeft", "SideRight", "Framing", "Closure", "Inspect")),
              *(f"/BodyLine/Framing/Robot{n}/Arm" for n in (1, 2, 3, 4))), tuple(_body_line()), gates=(ROW,)),
    Building("paint-shop", {"paint-shop": "paint.usda"}, 24, 20, 7.4, "PAINT", (-17.0, 29.0, 6.0), 6.2, ("/PaintShop/Booth/Tunnel", "/PaintShop/Oven/Tunnel"), tuple(_paint_shop()), middle=6),
    Building(PAINT_LINE, {"paint-line": "paint-line.usda"}, 36, 32, 10.0, "PAINT", (-33.0, 33.0, 21.0), 11.6,
             tuple(f"/PaintLine/{name}/Frame" for name in ("Dip", "DipOven", "Sealer", "Primer", "Booth", "Clear", "Oven", "Inspect")), tuple(_paint_line()), gates=(OUT, HOME)),
    Building(ASSEMBLY, {"line2-cell": "assembly.usda", "door-line": "doors.usda"}, 39, 26, 7.4, "ASSEMBLY", (-32.5, 32.5, 9.0), 10.6,
             (*(f"/World/Line2/{name}/Frame" for name in STOPS), *(f"/World/Line2/Tools/Nutrunner{n}/Head" for n in (1, 2)), "/DoorLine/Station1/Frame"), tuple(_assembly()),
             {"LineFloor": slat_floor(65.0)}),
    Building(END_OF_LINE, {"eol-line": "end-of-line.usda"}, 36, 30, 7.4, "INSPECTION", (-17.4, 12.8, 6.6), 5.0, tuple(f"/EndOfLine/{name}/Frame" for name in ("Align", "Roll", "Final", "Rework")), tuple(_end_of_line())),
    Building(BODY_STORE, {"pbs-exit": "body-store.usda"}, 36, 28, 7.4, "BODY STORE", (-35.6, 20.4, 14.8), 10.0,
             ("/Pbs/Exit/Track", *(f"/Pbs/Lane{n}/Bed" for n in range(1, len(LANES) + 1)), "/Pbs/Lift1/Frame", "/Pbs/Lift1/Bed"), tuple(_body_store()), gates=()),
]


def missing_parts() -> set[str]:
    return {part for b in BUILDINGS for part, *_ in b.placements()} - {part for b in BUILDINGS for part in b.kit()} - set(KIT)
