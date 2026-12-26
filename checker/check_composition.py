"""
check_composition.py — CLI: does the exported 3D scene still say what its judged binding layers say?

Usage::

    python -m checker.check_composition --stage scene/hall/root.usda --index public/hall/hall.json --glb public/hall/hall.glb \\
        --binding line2-cell public/examples/line2.usda line2-report.json \\
        --binding pbs-exit public/examples/pbs.usda pbs-report.json --out usd-composition-report.json

One --binding per judged layer: the scene id, the layer, and the report check_binding wrote about it. Exit codes: 0 match,
1 refused, 2 not verifiable. The report is written in every case. The judgement itself is in composition.py.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .composition import Judged, judge


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Check a composed USD scene and its GLB against the judged binding layers")
    parser.add_argument("--stage", type=Path, required=True, help="the root layer of the composed scene")
    parser.add_argument("--index", type=Path, required=True, help="hall.json written with the GLB")
    parser.add_argument("--glb", type=Path, required=True)
    parser.add_argument("--binding", nargs=3, action="append", required=True, metavar=("SCENE_ID", "LAYER", "REPORT"))
    parser.add_argument("--out", type=Path, default=Path("usd-composition-report.json"))
    args = parser.parse_args(argv)
    judged = [Judged(scene_id, Path(layer), Path(report)) for scene_id, layer, report in args.binding]
    report = judge(args.stage, judged, args.index, args.glb)
    args.out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
    for finding in report["findings"]:
        print(f'{finding["code"]} {finding["primPath"] or "-"}: {finding["detail"]}')
    print(f'{["match", "refused", "not verifiable"][report["exitCode"]]}: {len(report["equipment"])} equipment, report {args.out}')
    return report["exitCode"]


if __name__ == "__main__":
    sys.exit(main())
