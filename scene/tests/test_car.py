"""The states of the two cars, and the download that everything rests on."""

import io
import json

import numpy as np
import pytest
from PIL import Image

from scene.car import SOURCE, PARTS, STATES, SUV, SUV_PARTS, SUV_STATES, Model, convert, convert_body, convert_parts, convert_suv
from scene.fetch import fetch
from scene.kit import KIT, LINE_HEIGHTS, bodies, placements


@pytest.fixture(scope="module")
def car():
    return Model(convert(SOURCE.read_bytes()), walk=False)


def materials(car, state):
    mesh = next(m for m in car.json["meshes"] if m["name"] == state)
    return {car.json["materials"][p["material"]]["name"] for p in mesh["primitives"]}


def test_each_state_wears_what_it_should(car):
    assert [m["name"] for m in car.json["meshes"]] == list(STATES)
    assert materials(car, "welded") == {"Steel"}
    assert materials(car, "painted") == {"Paint"}
    assert "Paint" in materials(car, "doors-off")
    assert "RB3_StampedEuro_chrome" in materials(car, "finished") - materials(car, "doors-off")


def test_no_badge_or_number_plate_is_left(car):
    names = {m["name"] for m in car.json["materials"]}
    assert not {"GENERIC_BADGES", "Numberplates"} & names
    assert len(car.json["images"]) < 13


def test_the_finished_car_stands_on_its_wheels(car):
    mesh = next(m for m in car.json["meshes"] if m["name"] == "finished")
    points = np.concatenate([car.read(p["attributes"]["POSITION"]) for p in mesh["primitives"]])
    low, high = points.min(axis=0), points.max(axis=0)
    assert low[1] == pytest.approx(0, abs=0.01)
    assert 3.7 < high[0] - low[0] < 4.0
    assert 1.6 < high[2] - low[2] < 2.0


def test_a_download_with_another_hash_is_refused(tmp_path):
    source = tmp_path / "source.glb"
    source.write_bytes(b"other")
    record = tmp_path / "assets.json"
    record.write_text(json.dumps({"thirdParty": [{"file": "kept.glb", "download": source.as_uri(), "sha256": "0" * 64}]}))
    with pytest.raises(SystemExit, match="not the recorded one"):
        fetch(record, tmp_path)
    assert not (tmp_path / "kept.glb").exists()


def test_every_body_rests_on_the_pins_of_a_skid(car):
    skids = [position for part, _, position, _ in placements() if part == "Skid"]
    pins = KIT["Skid"]["Steel"].merged()[0][:, 1].max()
    mesh = next(m for m in car.json["meshes"] if m["name"] == "painted")
    sill = min(car.read(p["attributes"]["POSITION"])[:, 1].min() for p in mesh["primitives"])
    for body in bodies():
        x, y, z = body["position"]
        under = [s for s in skids if s[0] == pytest.approx(x) and s[2] == z]
        assert len(under) == 1, body
        assert y + sill == pytest.approx(under[0][1] + pins, abs=0.02)


@pytest.fixture(scope="module")
def suv():
    return Model(convert_suv(SUV.read_bytes(), baked=False), walk=False)


def extent(car, state):
    mesh = next(m for m in car.json["meshes"] if m["name"] == state)
    points = np.concatenate([car.read(p["attributes"]["POSITION"]) for p in mesh["primitives"]])
    return points.min(axis=0), points.max(axis=0)


def test_the_second_car_has_its_own_states(suv):
    assert [m["name"] for m in suv.json["meshes"]] == list(SUV_STATES)
    assert materials(suv, "painted") == {"Paint"}
    assert "Paint" in materials(suv, "doors-off")
    assert "tire-low" in materials(suv, "finished") - materials(suv, "doors-off")


def test_the_second_car_stands_on_its_wheels(suv):
    low, high = extent(suv, "finished")
    assert low[1] == pytest.approx(0, abs=0.01)
    assert 4.1 < high[0] - low[0] < 4.3
    assert 1.8 < high[2] - low[2] < 2.0


def test_the_second_car_rests_on_the_pins_of_a_skid(suv):
    pins = LINE_HEIGHTS["skid"] + KIT["Skid"]["Steel"].merged()[0][:, 1].max()
    for state in ("painted", "doors-off"):
        assert LINE_HEIGHTS["suv"] + extent(suv, state)[0][1] == pytest.approx(pins, abs=0.02)


def test_the_second_car_takes_any_colour(suv):
    """The viewer multiplies the paint by the colour of a car, so the picture has to be white there and dark on the trim."""
    paint = next(m for m in suv.json["materials"] if m["name"] == "Paint")
    picture = Image.open(io.BytesIO(suv.image(paint["pbrMetallicRoughness"]["baseColorTexture"]["index"]))).convert("RGB")
    pixels = np.asarray(picture).reshape(-1, 3)
    assert (pixels.min(axis=1) > 240).mean() > 0.5
    assert (pixels.max(axis=1) < 70).mean() > 0.2
    assert ((pixels.max(axis=1).astype(int) - pixels.min(axis=1)) < 25).mean() > 0.99


@pytest.mark.parametrize(("source", "suv"), [(SOURCE, False), (SUV, True)], ids=["sedan", "suv"])
def test_a_car_in_pieces_has_every_part_that_a_record_can_name(source, suv):
    pieces = Model(convert_parts(source.read_bytes(), suv, baked=False), walk=False)
    middle = {}
    for mesh in pieces.json["meshes"]:
        points = np.concatenate([pieces.read(p["attributes"]["POSITION"]) for p in mesh["primitives"]])
        middle[mesh["name"]] = (points.min(axis=0) + points.max(axis=0)) / 2
    assert set(middle) == {"base", "seat-1", "seat-2", *(SUV_PARTS if suv else PARTS)}
    for left, right in (("door-lh", "door-rh"), ("window-lift-lh", "window-lift-rh"), ("seat-1", "seat-2"), ("wheel-1", "wheel-2"), ("wheel-3", "wheel-4")):
        assert middle[left][2] < -0.2 and middle[right][2] > 0.2
    assert middle["wheel-1"][0] > 1 and middle["wheel-3"][0] < -1


@pytest.mark.parametrize(("source", "suv"), [(SOURCE, False), (SUV, True)], ids=["sedan", "suv"])
def test_a_bare_body_is_cut_into_the_parts_that_are_welded(source, suv):
    pieces = Model(convert_body(source.read_bytes(), suv, baked=False), walk=False)
    middle = {}
    for mesh in pieces.json["meshes"]:
        points = np.concatenate([pieces.read(p["attributes"]["POSITION"]) for p in mesh["primitives"]])
        middle[mesh["name"]] = (points.min(axis=0) + points.max(axis=0)) / 2
    assert set(middle) == {"floor", "side-lh", "side-rh", "roof", "door-lh", "door-rh", "hood"}
    for left, right in (("side-lh", "side-rh"), ("door-lh", "door-rh")):
        assert middle[left][2] < -0.2 and middle[right][2] > 0.2
    assert middle["roof"][1] > 1.2 and middle["hood"][0] > 0.8
    assert [m["name"] for m in pieces.json["materials"]] == ["Steel"]
