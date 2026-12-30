"""
The larger painted body store: four lanes with ten places each, the track across their ends and the lift. It has the approved
machines of the small store in the hall (pbs.usda); body-store.usda places them here. The looks are those of equipment.py.
"""
from __future__ import annotations

from .equipment import SLOT, Look, lane
from .shapes import lettering, union

PLACES = 10
#: As body-store.usda places them. The first lane is in front.
LANES, MIDDLE, TRACK, LIFT = (5.1, 1.7, -1.7, -5.1), -12.9, 12.05, 16.75
#: Along a lane, from its middle; the last one is the exit.
SLOTS = tuple(round(SLOT * (i - (PLACES - 1) / 2), 4) for i in range(PLACES))


def lane_numbers() -> Look:
    return {"MarkWhite": union(lettering(str(i + 1), 0.8).at(x, 0.009, z + 1.7) for i, z in enumerate(LANES) for x in (MIDDLE - SLOT * PLACES / 2 + 1.2, MIDDLE + SLOT * PLACES / 2 - 1.2))}


STORE_MACHINES: dict[str, Look] = {"LongLane": lane(PLACES)}
STORE_PARTS: dict[str, Look] = STORE_MACHINES | {"LaneNumbers": lane_numbers()}
