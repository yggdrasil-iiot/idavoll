"""Downloads the third-party files listed in scene/assets.json and keeps only bytes with the recorded hash."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).parents[1]
RECORD = ROOT / "scene" / "assets.json"


def fetch(record: Path = RECORD, root: Path = ROOT) -> None:
    for entry in json.loads(record.read_text(encoding="utf-8"))["thirdParty"]:
        file = root / entry["file"]
        if file.is_file() and hashlib.sha256(file.read_bytes()).hexdigest() == entry["sha256"]:
            continue
        with urlopen(entry["download"], timeout=60) as response:  # noqa: S310 - https only, checked by the asset test
            data = response.read()
        if hashlib.sha256(data).hexdigest() != entry["sha256"]:
            raise SystemExit(f"{entry['download']}: the file is not the recorded one")
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(data)


if __name__ == "__main__":
    fetch()
