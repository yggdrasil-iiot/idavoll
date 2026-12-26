"""What the hall is made of and where it stands. All of it is invented; no real plant or product was copied."""
from __future__ import annotations

from collections.abc import Iterator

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
}

LEFT, RIGHT, BACK, FRONT, EAVES = -42.0, 30.0, -14.0, 12.0, 7.4
MID, LENGTH, DEPTH = (LEFT + RIGHT) / 2, RIGHT - LEFT, FRONT - BACK
BAYS = [LEFT + 6 * i for i in range(13)]
LINE = (-13.0, 26.0)  # where the assembly line runs
HALL = "/World/Hall"

# The judged layer draws its scene with plain boxes; they stay in the file and are not rendered.
PLACEHOLDERS = ["/World/Building/Floor"]


def _marks(x0: float, x1: float, z: float, width: float = 0.12) -> Shape:
    return plate(x1 - x0, width).at((x0 + x1) / 2, 0, z)


def _floor() -> dict[str, Shape]:
    middle, length = sum(LINE) / 2, LINE[1] - LINE[0]
    walk = 6.2
    return {
        "Concrete": plate(LENGTH, DEPTH).at(MID, 0, (BACK + FRONT) / 2),
        "LineBay": plate(length, 8.6).at(middle, 0.004, 0),
        "Walkway": plate(LENGTH, 1.8).at(MID, 0.004, walk) + plate(LENGTH, 1.8).at(MID, 0.004, -walk),
        "MarkYellow": union([_marks(LEFT, RIGHT, s * walk + e, 0.1) for s in (-1, 1) for e in (-0.95, 0.95)]
                            + [_marks(*LINE, z) for z in (-4.3, 4.3)]
                            + [plate(0.1, 8.6).at(x, 0, 0) for x in LINE]).at(y=0.008),
        "MarkWhite": (lettering("LINE 2", 1.5).at(-1.5, 0, 8.6) + lettering("PBS", 2.2).at(-27, 0, 9.2)
                      + union(lettering(str(i + 1), 0.9).at(x - 2.6, 0, 3.6) for i, x in enumerate((-6.5, 0, 6.5)))
                      + union(plate(0.06, 8.4).at(x, 0, 0) for x in (-9.75, -3.25, 3.25, 9.75))).at(y=0.009),
    }


def _wall(length: float) -> dict[str, Shape]:
    """Faces +z, standing on the floor: plinth, ribbed cladding, a band of windows, cladding again."""
    ribs = int(length / 0.75)
    step = length / ribs
    return {
        "Plinth": box(length, 1.0, 0.24, 0.01),
        "Cladding": (box(length, 3.4, 0.1, 0).at(y=1.0) + box(length, 1.9, 0.1, 0).at(y=6.3)
                     + union(box(0.12, h, 0.05, 0.015).at(-length / 2 + step * (i + 0.5), y, 0.07)
                             for i in range(ribs) for y, h in ((1.0, 3.4), (6.3, 1.9)))),
        "Daylight": box(length, 1.9, 0.02, 0).at(y=4.4),
        "Structure": (box(length, 0.09, 0.16, 0.01).at(y=4.36) + box(length, 0.09, 0.16, 0.01).at(y=6.25)
                      + union(box(0.06, 1.9, 0.1, 0.01).at(-length / 2 + step * 2 * i, 4.4, 0.03) for i in range(ribs // 2 + 1))),
    }


def _truss() -> Shape:
    """Spans the hall along z, from the back columns to the open front."""
    panels, height = 13, 1.05
    step = DEPTH / panels
    zs = [-DEPTH / 2 + step * i for i in range(panels + 1)]
    chords = beam(DEPTH, 0.16, 0.16).turn("y", 90) + beam(DEPTH, 0.16, 0.16).turn("y", 90).at(y=height)
    posts = union(box(0.07, height, 0.07, 0.006).at(0, 0.1, z) for z in zs)
    braces = union(rod((0, 0.14 if i % 2 else height, zs[i]), (0, height if i % 2 else 0.14, zs[i + 1]), 0.032, 8)
                   for i in range(panels))
    return chords + posts + braces


KIT: dict[str, dict[str, Shape]] = {
    "Floor": _floor(),
    "BackWall": _wall(LENGTH),
    "EndWall": _wall(DEPTH),
    "Roof": {"RoofSheet": plate(LENGTH, DEPTH).turn("x", 180)},
    "Column": {"Structure": beam(EAVES, 0.32, 0.3).turn("z", 90).at(0.16, EAVES / 2) + box(0.55, 0.03, 0.5, 0.004),
               "MarkYellow": box(0.36, 1.1, 0.34, 0.02).at(y=0.03)},
    "Truss": {"Structure": _truss()},
    "Purlin": {"Structure": beam(LENGTH, 0.14, 0.09, 0.01, 0.012)},
    "Luminaire": {"Housing": box(1.5, 0.07, 0.2, 0.012) + rod((-0.6, 0.07, 0), (-0.6, 0.62, 0), 0.006, 6)
                  + rod((0.6, 0.07, 0), (0.6, 0.62, 0), 0.006, 6),
                  "Lamp": box(1.44, 0.03, 0.15, 0.01).at(y=-0.022)},
}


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
