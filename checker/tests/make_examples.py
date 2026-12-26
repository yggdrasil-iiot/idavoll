"""Writes the reports the viewer shows as examples: python -m checker.tests.make_examples

Run it after changing public/examples/line2.usda or the report format. The head of the test registries
expires on 2027-03-26, so the clock is the one already recorded in the example reports.
"""

import json
import tempfile
from datetime import datetime
from pathlib import Path

from checker.check_binding import main
from checker.tests.test_usd_binding import registry, write_trust

EXAMPLES = Path(__file__).parents[2] / "public" / "examples"
CASES = {"revised": 1, "republished": 0}


def write_example(case: str, folder: Path) -> Path:
    recorded = json.loads((EXAMPLES / f"{case}.json").read_bytes())["head"]["checkedAt"]
    out = folder / f"{case}.json"
    with tempfile.TemporaryDirectory() as operator:
        trust = write_trust(Path(operator))
        code = main([str(EXAMPLES / "line2.usda"), "--registry", str(registry(case)), "--stream", "line2",
                     "--scene-id", "line2-cell", "--scope-root", "line2",
                     "--head-trust", str(trust.trust_file), "--trusted-heads", str(trust.state_file),
                     "--out", str(out)], now=datetime.fromisoformat(recorded))
    if code != CASES[case]:
        raise SystemExit(f"{case}: exit code {code}, expected {CASES[case]}")
    return out


if __name__ == "__main__":
    for name in CASES:
        write_example(name, EXAMPLES)
