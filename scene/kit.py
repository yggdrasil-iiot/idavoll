"""What the hall is made of and where it stands. All of it is invented; no real plant or product was copied."""
from __future__ import annotations

from collections.abc import Iterator

from .equipment import PARTS, SLOTS
from .scenery import LINE_FLOOR, SCENERY
from .shapes import Shape, beam, box, lettering, plate, rod, union

# Linear colours. Blue, orange and purple are left out: they are the colours of a judgement.
MATERIALS: dict[str, dict] = {
    "Concrete": {"diffuseColor": (0.255, 0.26, 0.258), "roughness": 0.42, "metallic": 0.0},
    "Walkway": {"diffuseColor": (0.075, 0.165, 0.125), "roughness": 0.4, "metallic": 0.0},
    "LineBay": {"diffuseColor": (0.135, 0.145, 0.15), "roughness": 0.36, "metallic": 0.0},
    "MarkYellow": {"diffuseColor": (0.68, 0.4, 0.02), "roughness": 0.5, "metallic": 0.0},
    "MarkWhite": {"diffuseColor": (0.66, 0.66, 0.64), "roughness": 0.5, "metallic": 0.0},
    "Cladding": {"diffuseColor": (0.42, 0.44, 0.445), "roughness": 0.6, "metallic": 0.0},
    "Plinth": {"diffuseColor": (0.11, 0.118, 0.122), "roughness": 0.7, "metallic": 0.0},
    "Daylight": {"diffuseColor": (0.75, 0.8, 0.82), "emissiveColor": (0.75, 0.86, 0.95), "roughness": 0.4, "metallic": 0.0},
    "RoofSheet": {"diffuseColor": (0.2, 0.205, 0.21), "roughness": 0.9, "metallic": 0.0},
    "Structure": {"diffuseColor": (0.26, 0.285, 0.3), "roughness": 0.5, "metallic": 0.1},
    "Lamp": {"diffuseColor": (0.9, 0.9, 0.88), "emissiveColor": (1.0, 0.97, 0.9), "roughness": 0.5, "metallic": 0.0},
    "Housing": {"diffuseColor": (0.4, 0.41, 0.42), "roughness": 0.4, "metallic": 0.5},
    "Frame": {"diffuseColor": (0.17, 0.2, 0.215), "roughness": 0.42, "metallic": 0.15},
    "Steel": {"diffuseColor": (0.56, 0.57, 0.58), "roughness": 0.3, "metallic": 0.9},
    "Skid": {"diffuseColor": (0.3, 0.29, 0.27), "roughness": 0.45, "metallic": 0.6},
    "Motor": {"diffuseColor": (0.1, 0.17, 0.165), "roughness": 0.4, "metallic": 0.3},
    "Guard": {"diffuseColor": (0.6, 0.6, 0.57), "roughness": 0.45, "metallic": 0.0},
    "Tool": {"diffuseColor": (0.5, 0.515, 0.52), "roughness": 0.32, "metallic": 0.25},
    "Cabinet": {"diffuseColor": (0.55, 0.56, 0.54), "roughness": 0.42, "metallic": 0.0},
    "Black": {"diffuseColor": (0.022, 0.023, 0.025), "roughness": 0.5, "metallic": 0.0},
    "Screen": {"diffuseColor": (0.012, 0.016, 0.018), "roughness": 0.12, "metallic": 0.0},
    "Label": {"diffuseColor": (0.75, 0.75, 0.72), "roughness": 0.6, "metallic": 0.0},
    "White": {"diffuseColor": (0.7, 0.7, 0.68), "roughness": 0.4, "metallic": 0.0},
    "Yellow": {"diffuseColor": (0.72, 0.42, 0.015), "roughness": 0.42, "metallic": 0.0},
    "Red": {"diffuseColor": (0.42, 0.022, 0.018), "roughness": 0.38, "metallic": 0.0},
    "Green": {"diffuseColor": (0.03, 0.2, 0.075), "roughness": 0.4, "metallic": 0.0},
    "LensRed": {"diffuseColor": (0.075, 0.012, 0.011), "roughness": 0.3, "metallic": 0.0},
    "LensAmber": {"diffuseColor": (0.095, 0.048, 0.01), "roughness": 0.3, "metallic": 0.0},
    "LensGreen": {"diffuseColor": (0.01, 0.045, 0.022), "roughness": 0.3, "metallic": 0.0},
    "Tote": {"diffuseColor": (0.33, 0.37, 0.36), "roughness": 0.5, "metallic": 0.0},
    "ToteDark": {"diffuseColor": (0.06, 0.13, 0.115), "roughness": 0.5, "metallic": 0.0},
    "Wood": {"diffuseColor": (0.4, 0.27, 0.145), "roughness": 0.8, "metallic": 0.0},
    "Carton": {"diffuseColor": (0.39, 0.255, 0.135), "roughness": 0.85, "metallic": 0.0},
    "RackPost": {"diffuseColor": (0.09, 0.14, 0.15), "roughness": 0.45, "metallic": 0.1},
    "RackBeam": {"diffuseColor": (0.46, 0.45, 0.42), "roughness": 0.45, "metallic": 0.0},
    "Agv": {"diffuseColor": (0.6, 0.61, 0.6), "roughness": 0.3, "metallic": 0.0},
    "Robot": {"diffuseColor": (0.62, 0.63, 0.62), "roughness": 0.3, "metallic": 0.0},
    "RobotJoint": {"diffuseColor": (0.13, 0.14, 0.145), "roughness": 0.38, "metallic": 0.2},
    "Deck": {"diffuseColor": (0.24, 0.25, 0.25), "roughness": 0.45, "metallic": 0.55},
    "Duct": {"diffuseColor": (0.5, 0.52, 0.53), "roughness": 0.38, "metallic": 0.75},
    "Copper": {"diffuseColor": (0.62, 0.25, 0.11), "roughness": 0.3, "metallic": 0.9},
    "Panel": {"diffuseColor": (0.5, 0.52, 0.53), "roughness": 0.3, "metallic": 0.8},
    "PressBody": {"diffuseColor": (0.09, 0.16, 0.15), "roughness": 0.45, "metallic": 0.1},
    "Trousers": {"diffuseColor": (0.075, 0.085, 0.082), "roughness": 0.85, "metallic": 0.0},
    "Vest": {"diffuseColor": (0.5, 0.42, 0.03), "roughness": 0.75, "metallic": 0.0},
    "Skin": {"diffuseColor": (0.42, 0.26, 0.18), "roughness": 0.6, "metallic": 0.0},
    "Ply": {"diffuseColor": (0.36, 0.27, 0.17), "roughness": 0.65, "metallic": 0.0},
    "Beyond": {"diffuseColor": (0.03, 0.034, 0.037), "roughness": 0.9, "metallic": 0.0},
    "Bath": {"diffuseColor": (0.2, 0.225, 0.2), "roughness": 0.12, "metallic": 0.0, "opacity": 0.42},
    "Glass": {"diffuseColor": (0.55, 0.65, 0.68), "roughness": 0.1, "metallic": 0.0, "opacity": 0.18},
}

LEFT, RIGHT, BACK, FRONT, EAVES = -42.0, 30.0, -14.0, 12.0, 7.4
MID, LENGTH, DEPTH = (LEFT + RIGHT) / 2, RIGHT - LEFT, FRONT - BACK
BAYS = [LEFT + 6 * i for i in range(13)]
LINE = (-13.0, 26.0)  # where the assembly line runs
LANES = (-9.0, -5.6, -2.2, 1.2)  # as pbs.usda places the lanes
LANE_CENTRE = -32.1
HALL = "/World/Hall"

# The judged layer draws its scene with plain boxes; they stay in the file and are not rendered.
PLACEHOLDERS = ["/World/Building/Floor", "/World/Building/Conveyor",
                *(f"/World/Building/{part}{n}" for n in (1, 2, 3) for part in ("Body", "Cabin")),
                *(f"/World/Line2/Station{n}/{part}" for n in (1, 2, 3) for part in ("PostLeft", "PostRight", "Beam", "Panel")),
                *(f"/World/Line2/Tools/Nutrunner{n}/{part}" for n in (1, 2) for part in ("Arm", "Column", "Head")),
                "/Pbs/Exit/Track", *(f"/Pbs/Lane{n}/Bed" for n in (1, 2, 3, 4)), "/Pbs/Lift1/Frame", "/Pbs/Lift1/Bed"]


def marks(x0: float, x1: float, z: float, width: float = 0.12) -> Shape:
    return plate(x1 - x0, width).at((x0 + x1) / 2, 0, z)


def _floor() -> dict[str, Shape]:
    middle, length = sum(LINE) / 2, LINE[1] - LINE[0]
    walk = 6.2
    return {
        "Concrete": plate(LENGTH, DEPTH).at(MID, 0, (BACK + FRONT) / 2),
        "LineBay": plate(length, 8.6).at(middle, 0.004, 0),
        "Walkway": plate(LENGTH, 1.8).at(MID, 0.004, walk) + plate(LENGTH, 1.8).at(MID, 0.004, -walk),
        "MarkYellow": union([marks(LEFT, RIGHT, s * walk + e, 0.1) for s in (-1, 1) for e in (-0.95, 0.95)]
                            + [marks(*LINE, z) for z in (-4.3, 4.3)]
                            + [plate(0.1, 8.6).at(x, 0, 0) for x in LINE]).at(y=0.008),
        "MarkWhite": (lettering("LINE 2", 1.5).at(-1.5, 0, 8.6) + lettering("PBS", 2.2).at(-27, 0, 9.2)
                      + union(lettering(str(i + 1), 0.9).at(x - 2.6, 0, 3.6) for i, x in enumerate((-6.5, 0, 6.5)))
                      + union(lettering(str(i + 1), 0.8).at(-21.35, 0, z) for i, z in enumerate(LANES))
                      + union(plate(0.06, 8.4).at(x, 0, 0) for x in (-9.75, -3.25, 3.25, 9.75))).at(y=0.009),
    }


def wall(length: float, height: float = 8.2) -> dict[str, Shape]:
    """Faces +z, standing on the floor: plinth, ribbed cladding, a band of windows, cladding again."""
    top = round(height - 6.3, 4)
    ribs = int(length / 0.75)
    step = length / ribs
    return {
        "Plinth": box(length, 1.0, 0.24, 0.01),
        "Cladding": (box(length, 3.4, 0.1, 0).at(y=1.0) + box(length, top, 0.1, 0).at(y=6.3)
                     + union(box(0.12, h, 0.05, 0.015).at(-length / 2 + step * (i + 0.5), y, 0.07)
                             for i in range(ribs) for y, h in ((1.0, 3.4), (6.3, top)))),
        "Daylight": box(length, 1.9, 0.02, 0).at(y=4.4),
        "Structure": (box(length, 0.09, 0.16, 0.01).at(y=4.36) + box(length, 0.09, 0.16, 0.01).at(y=6.25)
                      + union(box(0.06, 1.9, 0.1, 0.01).at(-length / 2 + step * 2 * i, 4.4, 0.03) for i in range(ribs // 2 + 1))),
    }


def truss(depth: float) -> Shape:
    """Spans a building along z, from the back columns to the open front."""
    panels, height = int(depth / 2), 1.05
    step = depth / panels
    zs = [-depth / 2 + step * i for i in range(panels + 1)]
    chords = beam(depth, 0.16, 0.16).turn("y", 90) + beam(depth, 0.16, 0.16).turn("y", 90).at(y=height)
    posts = union(box(0.07, height, 0.07, 0.006).at(0, 0.1, z) for z in zs)
    braces = union(rod((0, 0.14 if i % 2 else height, zs[i]), (0, height if i % 2 else 0.14, zs[i + 1]), 0.032, 8)
                   for i in range(panels))
    return chords + posts + braces


def column(eaves: float) -> dict[str, Shape]:
    return {"Structure": beam(eaves, 0.32, 0.3).turn("z", 90).at(0.16, eaves / 2) + box(0.55, 0.03, 0.5, 0.004),
            "MarkYellow": box(0.36, 1.1, 0.34, 0.02).at(y=0.03)}


def purlin(length: float) -> dict[str, Shape]:
    return {"Structure": beam(length, 0.14, 0.09, 0.01, 0.012)}


KIT: dict[str, dict[str, Shape]] = {
    "Floor": _floor(),
    "BackWall": wall(LENGTH),
    "EndWall": wall(DEPTH),
    "Roof": {"RoofSheet": plate(LENGTH, DEPTH).turn("x", 180)},
    "Column": column(EAVES),
    "Truss": {"Structure": truss(DEPTH)},
    "Purlin": purlin(LENGTH),
    "Luminaire": {"Housing": box(1.5, 0.07, 0.2, 0.012) + rod((-0.6, 0.07, 0), (-0.6, 0.62, 0), 0.006, 6)
                  + rod((0.6, 0.07, 0), (0.6, 0.62, 0), 0.006, 6),
                  "Lamp": box(1.44, 0.03, 0.15, 0.01).at(y=-0.022)},
} | PARTS | SCENERY


def placements() -> Iterator[tuple[str, str, tuple[float, float, float], float]]:
    """part, parent prim, position, turn around y in degrees."""
    centre = (BACK + FRONT) / 2
    yield "Floor", HALL, (0, 0, 0), 0
    yield "BackWall", HALL, (MID, 0, BACK - 0.1), 0
    yield "EndWall", HALL, (LEFT - 0.1, 0, centre), 90
    yield "EndWall", HALL, (RIGHT + 0.1, 0, centre), -90
    yield "Roof", HALL, (MID, EAVES + 1.38, centre), 0
    for x in BAYS:
        yield "Column", HALL, (x, 0, BACK + 0.3), 0
        yield "Truss", HALL, (x, EAVES, centre), 0
    for i in range(10):
        yield "Purlin", HALL, (MID, EAVES + 1.22, BACK + 0.4 + i * (DEPTH - 0.8) / 9), 0
    for z in (-10.5, -6.2, -2.1, 2.1, 6.2, 10.5):
        for i in range(18):
            yield "Luminaire", HALL, (LEFT + 2 + i * 4, EAVES - 0.62, z), 0
    yield from _machines()
    yield from _line()
    yield from _supplies()
    yield from _storage()
    yield from _doors()
    yield from _people()


STATIONS = (-6.5, 0.0, 6.5)
SKID_HEIGHT = 0.44  # tops of the rollers


def _machines() -> Iterator[tuple[str, str, tuple[float, float, float], float]]:
    """What is drawn for the judged machines stands under their own prims and moves with them."""
    for n in (1, 2, 3):
        yield "Station", f"/World/Line2/Station{n}", (0, 0, 0), 0
    for n in (1, 2):
        yield "Nutrunner", f"/World/Line2/Tools/Nutrunner{n}", (0, 0, 0), 0
    yield "Transfer", "/Pbs/Exit", (0, 0, 0), 0
    for n in (1, 2, 3, 4):
        yield "Lane", f"/Pbs/Lane{n}", (0, 0, 0), 0
        for x in SLOTS:
            yield "LaneBed", f"/Pbs/Lane{n}", (x, 0, 0), 0
    yield "Lift", "/Pbs/Lift1", (0, 0, 0), 0
    yield "RollerBed", "/Pbs/Lift1", (0, 0, 0), 0


def _line():
    for i in range(12):
        x = LINE[0] + 1.625 + 3.25 * i
        if -9.75 < x < 9.75:
            continue
        yield "RollerBed", HALL, (x, 0, 0), 0
        yield "Deck", HALL, (x, 0, 1.62), 0
        if x < 11:
            yield "Deck", HALL, (x, 0, -1.4), 180
    # Where people work, they stand on the floor of the line.
    for x in STATIONS:
        yield "SlatFloor", HALL, (x, 0, 0), 0
        yield "Step", HALL, (x - 2.55, 0, 2.38), 0
    for i in range(6):
        yield "CableTray", HALL, (LINE[0] + 3.25 + 6.5 * i, 5.6, -2.7), 0
    # A glazing cell after the last station: two robots behind guards.
    for x, z, yaw in ((14.6, -2.2, 0), (17.8, -2.2, 0), (14.6, 2.9, 180), (17.8, 2.9, 180)):
        yield "Robot", HALL, (x, 0, z), yaw
    for i in range(6):
        yield "FencePanel", HALL, (12.5 + 1.5 * i, 0, -3.9), 0
        yield "FencePanel", HALL, (12.5 + 1.5 * i, 0, 4.15), 0
    for x in (11.75, 20.75):
        for z in (-3.15, 3.4):
            yield "FencePanel", HALL, (x, 0, z), 90
        for z in (-2.3, 2.6):
            yield "LightCurtain", HALL, (x, 0, z), 90
    # Where finished cars are looked at. It is scenery: no record has a place here yet.
    yield "LightTunnel", HALL, (23.6, 0, 0), 0
    for x in (22.2, 23.3, 24.4):
        yield "Cabinet", HALL, (x, 0, -3.4), 0
    yield "OperatorPanel", HALL, (11.2, 0, 3.5), 0
    yield "OperatorPanel", HALL, (21.3, 0, 3.5), 0


def _supplies():
    for x in STATIONS:
        yield "FlowRack", HALL, (x - 1.35, 0, 3.55), 180
        yield "FlowRack", HALL, (x - 1.3, 0, -3.45), 0
        yield "ToolCart", HALL, (x + 0.75, 0, -3.5), 0
        yield "Cabinet", HALL, (x + 1.75, 0, -3.75), 0
    for x in (-11.0, 9.9):
        yield "Workbench", HALL, (x, 0, -3.6), 0
    yield "Workbench", HALL, (9.6, 0, 3.6), 180
    # Racking along the back wall.
    for i in range(12):
        x = -12.4 + 2.89 * i
        yield "PalletRack", HALL, (x, 0, -11.6), 0
        for level, y in enumerate((0, 1.73, 3.33, 4.83)):
            for side in (-0.68, 0.68):
                turn = (i * 7 + level * 3 + (side > 0)) % 8
                if turn != 5 and not (level == 3 and turn > 3):
                    yield ("PalletTotes" if turn % 3 == 0 else "PalletCartons"), HALL, (x + side, y, -11.6), 0
    for x, z in ((-9.2, -8.6), (-7.8, -8.6), (-2.4, -8.7), (3.6, -8.6), (5.1, -8.6), (12.5, -8.6)):
        yield "PalletCartons" if x < 0 else "PalletTotes", HALL, (x, 0, z), 0
    for train in ((-2.0, 6.2), (15.5, -6.2)):
        yield "Tugger", HALL, (train[0] + 0.4, 0, train[1]), 0
        for i in range(3):
            yield "Dolly", HALL, (train[0] - 1.4 - 1.65 * i, 0, train[1]), 0
    for i in range(5):
        yield "Barrier", HALL, (-12 + 3.3 * i, 0, 7.6), 0
    for x in (-13.6, 26.6):
        for z in (-4.6, -2.4, 2.4, 4.6):
            yield "Bollard", HALL, (x, 0, z), 0
    for x in BAYS[1:-1:2]:
        yield "Extinguisher", HALL, (x + 0.6, 0.35, BACK + 0.17), 0
    for z in (-8.4, 8.4):
        for i in range(12):
            yield "Duct", HALL, (LEFT + 3 + 6 * i, 6.45, z), 0
    yield "Sign", HALL, (24, 4.9, 6.2), 90


STAND = (-20.5, -11.4)  # a bare body kept as a reference
SEAT = 0.149  # from the foot of a skid to where the wheels of the body on it would touch the ground
SUV_SEAT = 0.0755  # the sills of the second car are higher above its wheels

# Linear paint colours. None is near a judgement colour.
PAINTS = [(0.62, 0.63, 0.62), (0.3, 0.32, 0.33), (0.022, 0.024, 0.027), (0.035, 0.1, 0.075), (0.21, 0.018, 0.022), (0.42, 0.38, 0.3)]


# Heights of a moving skid and of the wheels of the body on it.
LINE_HEIGHTS = {"skid": SKID_HEIGHT, "body": round(SKID_HEIGHT + SEAT, 4), "suv": round(SKID_HEIGHT + SUV_SEAT, 4)}


def bodies() -> Iterator[dict]:
    """Bodies that stand still. Cars on the line are not listed: the viewer shows only those that a record puts there."""
    def body(state: str, x: float, y: float, z: float, paint: int) -> dict:
        return {"state": state, "position": [round(x, 4), round(y, 4), z], "color": list(PAINTS[paint % len(PAINTS)])}

    for lane, i, x, z in _stored():
        yield body("painted", x, SKID_HEIGHT + SEAT, z, lane * 5 + i * 3)
    yield body("welded", STAND[0], SEAT, STAND[1], 0)


def _stored() -> Iterator[tuple[int, int, float, float]]:
    for lane, z in enumerate(LANES):
        for i, x in enumerate(SLOTS):
            if (lane, i) != (2, 3):
                yield lane, i, LANE_CENTRE + x, z


def _storage():
    """What stands around the painted body store. Its lanes, transfer and lift are machines that pbs.usda binds."""
    for _, _, x, z in _stored():
        yield "Skid", HALL, (x, SKID_HEIGHT, z), 0
    yield "Skid", HALL, (STAND[0], 0, STAND[1]), 0
    for i in range(12):
        yield "FencePanel", HALL, (-40.2 + 1.5 * i, 0, 3.0), 0
    for x in (-39.0, -37.9, -36.8):
        yield "Cabinet", HALL, (x, 0, -12.9), 0


LIFT = (-16.1, 0.0)  # as pbs.usda places it


def _doors():
    """Cars come into the hall and leave it through doors, and empty skids go back over the lift."""
    for z in LANES:
        yield "Portal", HALL, (LEFT + 0.1, 0, z), 90
    yield "Portal", HALL, (RIGHT - 0.1, 0, 0), -90
    yield "RollerBed", HALL, (LINE[1] + 1.625, 0, 0), 0
    yield "SkidReturn", HALL, (LIFT[0], 0, LIFT[1] - 1.5), 0
    yield "UpperPortal", HALL, (LIFT[0], 0, BACK + 0.05), 0


def _people():
    """They stand still. No record says who was there or what they did."""
    for part, x, y, z, yaw in (
            ("PersonWorking", 0.55, LINE_FLOOR, 1.62, 180), ("PersonReaching", 1.0, LINE_FLOOR, -1.5, 0), ("PersonWorking", 5.4, LINE_FLOOR, 1.62, 180),
            ("PersonWorking", 7.6, LINE_FLOOR, 1.62, 170), ("PersonReaching", 5.1, 0, 2.78, 0), ("PersonWorking", -11.0, 0, -2.95, 180),
            ("PersonWorking", 9.6, 0, 2.95, 0), ("PersonWorking", 11.2, 0, 4.15, 180), ("PersonStanding", 3.1, 0, -5.3, 70), ("PersonStanding", -3.4, 0, 5.2, 160)):
        yield part, HALL, (x, y, z), yaw
