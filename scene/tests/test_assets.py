"""Everything drawn is either made by this repository's code or listed with its source, author, license and hash."""

import copy
import hashlib
import json
from pathlib import Path

import pytest

from scene.equipment import MACHINES
from scene.kit import KIT, MATERIALS, placements

ROOT = Path(__file__).parents[2]
FOLDER = ROOT / "scene" / "third-party"
LICENSES = {"CC0-1.0", "CC-BY-4.0", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "MIT"}
FIELDS = {"file", "title", "author", "source", "license", "retrieved", "download", "sha256", "changes"}
MODELS = {".glb", ".gltf", ".fbx", ".obj", ".usdc", ".usdz", ".hdr", ".exr", ".ktx2"}


def problems(record: dict, root: Path = ROOT) -> list[str]:
    folder = root / FOLDER.relative_to(ROOT)
    found = []
    listed = {entry.get("file") for entry in record["thirdParty"]}
    for path in sorted(folder.rglob("*")) if folder.exists() else []:
        if path.is_file() and path.relative_to(root).as_posix() not in listed:
            found.append(f"not recorded: {path.relative_to(root).as_posix()}")
    for entry in record["thirdParty"]:
        name = entry.get("file")
        if missing := sorted(FIELDS - {key for key, value in entry.items() if value}):
            found.append(f"{name}: missing {missing}")
        elif entry["license"] not in LICENSES:
            found.append(f"{name}: license {entry['license']} is not allowed")
        elif not entry["download"].startswith("https://"):
            found.append(f"{name}: downloads only over https")
        elif not (root / name).is_file():
            found.append(f"{name}: no such file")
        elif hashlib.sha256((root / name).read_bytes()).hexdigest() != entry["sha256"]:
            found.append(f"{name}: hash differs")
    return found


def test_every_third_party_file_is_recorded():
    assert problems(json.loads((ROOT / "scene" / "assets.json").read_text(encoding="utf-8"))) == []


def test_models_live_only_in_the_third_party_folder():
    ignored = {"node_modules", "dist", ".venv", ".git"}
    stray = [p for p in ROOT.rglob("*") if p.suffix.lower() in MODELS and not ignored & set(p.relative_to(ROOT).parts)
             and FOLDER not in p.parents and p.parent not in (ROOT / "public" / "hall", ROOT / "public" / "shops")]
    assert stray == []


ENTRY = {"file": "scene/third-party/x/a.glb", "title": "A", "author": "B", "source": "https://example.com", "license": "CC-BY-4.0",
         "retrieved": "2026-12-26", "download": "https://example.com/a.glb", "sha256": hashlib.sha256(b"model").hexdigest(), "changes": "none"}


@pytest.fixture
def repository(tmp_path):
    file = tmp_path / ENTRY["file"]
    file.parent.mkdir(parents=True)
    file.write_bytes(b"model")
    return tmp_path


def test_a_complete_record_passes(repository):
    assert problems({"thirdParty": [ENTRY]}, repository) == []


@pytest.mark.parametrize(("change", "message"), [
    ({"file": None}, "not recorded"), ({"author": ""}, "missing ['author']"), ({"license": "CC-BY-NC-4.0"}, "not allowed"),
    ({"sha256": "1" * 64}, "hash differs"), ({"download": "http://example.com/a.glb"}, "only over https"), ({"file": "scene/third-party/x/b.glb"}, "no such file"),
])
def test_an_incomplete_record_is_reported(repository, change, message):
    assert message in "\n".join(problems({"thirdParty": [copy.copy(ENTRY) | change]}, repository))


def test_the_hall_is_furnished_as_planned():
    placed = [part for part, *_ in placements()]
    assert len(placed) >= 300
    assert len(set(placed)) >= 15
    assert set(placed) == set(KIT)
    assert {material for looks in KIT.values() for material in looks} <= set(MATERIALS)


def test_only_machine_parts_stand_under_judged_prims():
    for part, parent, *_ in placements():
        assert parent == "/World/Hall" or parent.startswith(("/World/Line2/", "/Pbs/"))
        assert part not in MACHINES or parent != "/World/Hall"
    beds = {(part, parent) for part, parent, *_ in placements() if part not in MACHINES and parent != "/World/Hall"}
    assert beds == {("RollerBed", "/Pbs/Lift1"), *(("LaneBed", f"/Pbs/Lane{n}") for n in (1, 2, 3, 4))}
