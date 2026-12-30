"""Writes the reports the viewer shows as examples: python -m checker.tests.make_examples

Run it after changing a layer in public/examples or the report format. The head of the test registries
expires on 2027-03-26, so the clock is the one already recorded in the example reports.
"""

import json
import tempfile
from datetime import datetime
from pathlib import Path
from typing import NamedTuple

from checker.check_binding import main
from checker.tests.test_usd_binding import ASSEMBLY, ENDING, KEYS, MAKING, PAINTING, PBS, PLANT, registry, write_trust

EXAMPLES = Path(__file__).parents[2] / "public" / "examples"


class Case(NamedTuple):
    layer: str
    registry: Path
    keys: Path
    scene_id: str
    scope_root: str
    exit_code: int


LINE = ("line2-cell", "line2")
STORE_KEYS = PBS / "registry/identity/authorized-keys.jsonl"
PLANT_KEYS = PLANT / "registry/identity/authorized-keys.jsonl"
ASSEMBLY_KEYS = ASSEMBLY / "registry/identity/authorized-keys.jsonl"
ENDING_KEYS = ENDING / "registry/identity/authorized-keys.jsonl"
PAINTING_KEYS = PAINTING / "registry/identity/authorized-keys.jsonl"
MAKING_KEYS = MAKING / "registry/identity/authorized-keys.jsonl"
CASES = {"revised": Case("line2.usda", registry("revised"), KEYS, *LINE, 1),
         "republished": Case("line2.usda", registry("republished"), KEYS, *LINE, 0),
         # The two judged layers of the hall, against the release that added the painted body store.
         "store-line2-cell": Case("line2.usda", PBS / "registry", STORE_KEYS, *LINE, 0),
         "store-pbs-exit": Case("pbs.usda", PBS / "registry", STORE_KEYS, "pbs-exit", "pbs", 0),
         # The larger store: the same approved machines, in a building of their own.
         "crowded-pbs-exit": Case("body-store.usda", PBS / "registry", STORE_KEYS, "pbs-exit", "pbs", 0),
         # All five layers against the release that added the shops before the hall.
         "plant-line2-cell": Case("line2.usda", PLANT / "registry", PLANT_KEYS, *LINE, 0),
         "plant-pbs-exit": Case("pbs.usda", PLANT / "registry", PLANT_KEYS, "pbs-exit", "pbs", 0),
         **{f"plant-{shop}-shop": Case(f"{shop}.usda", PLANT / "registry", PLANT_KEYS, f"{shop}-shop", f"{shop}-line", 0) for shop in ("press", "body", "paint")},
         # The nine stations and the door line, against the release that added them.
         "assembly-line2-cell": Case("assembly.usda", ASSEMBLY / "registry", ASSEMBLY_KEYS, *LINE, 0),
         "assembly-door-line": Case("doors.usda", ASSEMBLY / "registry", ASSEMBLY_KEYS, "door-line", "door-line", 0),
         # The stations at the end of the line, against the release that added them.
         "ending-eol-line": Case("end-of-line.usda", ENDING / "registry", ENDING_KEYS, "eol-line", "eol-line", 0),
         # The whole paint line, against the release that added it.
         "painting-paint-line": Case("paint-line.usda", PAINTING / "registry", PAINTING_KEYS, "paint-line", "paint-line", 0),
         # The press line and the whole body line, against the release that added them.
         **{f"making-{line}": Case(f"{line}.usda", MAKING / "registry", MAKING_KEYS, line, line, 0) for line in ("press-line", "body-line")}}
FIRST_CHECKED = "2026-12-29T06:30:00Z"


def write_example(name: str, folder: Path) -> Path:
    case, known, out = CASES[name], EXAMPLES / f"{name}.json", folder / f"{name}.json"
    recorded = json.loads(known.read_bytes())["head"]["checkedAt"] if known.is_file() else FIRST_CHECKED
    with tempfile.TemporaryDirectory() as operator:
        trust = write_trust(Path(operator), keys=case.keys)
        code = main([str(EXAMPLES / case.layer), "--registry", str(case.registry), "--stream", "line2",
                     "--scene-id", case.scene_id, "--scope-root", case.scope_root,
                     "--head-trust", str(trust.trust_file), "--trusted-heads", str(trust.state_file),
                     "--out", str(out)], now=datetime.fromisoformat(recorded))
    if code != case.exit_code:
        raise SystemExit(f"{name}: exit code {code}, expected {case.exit_code}")
    return out


if __name__ == "__main__":
    for name in CASES:
        write_example(name, EXAMPLES)
