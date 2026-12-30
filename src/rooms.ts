// The five buildings of the run through the whole plant. Each draws its cars with the functions of the scene that it comes from,
// given the part of the record that happened in it.

import type { Object3D } from "three";
import * as assembly from "./assembly";
import * as ending from "./ending";
import type { HallIndex } from "./hall";
import * as making from "./making";
import * as painting from "./painting";
import { Fleet, Pieces, Whole } from "./cars";
import { type State, carsAt, lastPart, shortName } from "./replay";
import type { Stage } from "./stage";
import { Store, spotOf } from "./store";
import { placeOf } from "./tour";
import { type RoomId, type Stay, heldBy, within } from "./whole";

export type Model = "sedan" | "suv";
export const MODELS: Model[] = ["sedan", "suv"];
/** The height of the middle of a door on its carrier. */
const ON_CARRIER = 1.32;

export interface Building {
  /** Where the car models of the building are, and what draws them once they came. */
  files: Record<Model, string>;
  add: (model: Model, car: Object3D) => void;
  draw: (time: number, unit: string) => void;
}

/** heights: of the lines in this building. */
export function building(id: RoomId, root: Object3D, heights: HallIndex["lineHeights"], stage: Stage, all: State, stays: Map<string, Stay[]>): Building {
  const state = within(all, id);
  const units = [...all.bodies.keys()];
  const models = new Map(units.map((u) => [u, all.bodies.get(u)!.model!]));
  const colours = new Map(units.map((u) => [u, all.bodies.get(u)!.colour!]));
  const place = (station: string) => { const { x, z } = placeOf(root, station); return { x, z }; };
  const skid = root.getObjectByName("Skid")!;
  const named = (unit: string, time: number) => { const held = heldBy(all, unit, time).length > 0; return { name: shortName(unit), verdict: held ? "보류" : null, framed: held }; };
  const bodyHeight = (model: Model) => (model === "suv" ? heights.suv : heights.body);
  const files = (path: string) => ({ sedan: `shops/sedan-${path}.glb`, suv: `shops/suv-${path}.glb` });

  if (id === "body-line") {
    const fleet = new Pieces(skid, heights.skid, null, models, 4);
    root.add(fleet.group);
    return {
      files: files("body"), add: (model, car) => fleet.add(model, car, bodyHeight(model)),
      draw: (time, unit) => {
        const waiting = making.partsAt(state, time, place, (u, piece) => fleet.sizeOf(u, piece));
        fleet.loose = waiting.map((p) => ({ unit: p.unit, pieces: [p.piece], at: p.at, turn: 0, lie: (p.lie * Math.PI) / 2, carried: false }));
        fleet.worn = new Map(units.map((u) => [u, making.wornBy(state, u, time)]));
        stage.showFlags(waiting.filter((p) => p.onto === unit).map(({ part, at, estimated }) => ({ id: part, text: part, at: [at[0], at[1] + 0.75, at[2]], estimated })));
        stage.showCars(fleet, making.bodiesAt(state, time, place).map((s) => ({ ...s, ...named(s.unit, time) })), JSON.stringify([waiting.map((p) => [p.part, p.at, p.lie]), [...fleet.worn.values()].map((w) => w.length)]));
        stage.annotate(making.doingAt(state, time), unit);
      },
    };
  }
  if (id === "paint-line" || id === "hall") {
    const fleet = new Fleet(skid, units, heights.skid);
    const painted = { files: { sedan: "hall/car.glb", suv: "hall/suv.glb" }, add: (model: Model, car: Object3D) => fleet.add(model, car, bodyHeight(model)) };
    if (id === "paint-line") {
      fleet.hang(root.getObjectByName("Hanger")!, heights.skid);
      root.add(fleet.group);
      const stored = new Set(units.filter((u) => stays.get(u)!.some((s) => s.area === "storage")));
      return {
        ...painted,
        draw: (time, unit) => {
          stage.showCars(fleet, painting.bodiesAt(state, time, place, (u) => stored.has(u)).map((s) => ({ ...s, ...painting.wornBy(state, s.unit, time), model: models.get(s.unit), ...named(s.unit, time) })));
          stage.annotate(painting.doingAt(state, time), unit);
        },
      };
    }
    root.add(fleet.group);
    const store = new Store(root);
    const visits = [...state.visits.values()];
    return {
      ...painted,
      draw: (time, unit) => {
        const cars = carsAt(visits, time, "hindsight");
        const spots = cars.map((car) => spotOf(store.floor, visits, car, time)!);
        const moved = store.move(visits, spots, time);
        stage.showCars(fleet, cars.map((car, i) => ({
          unit: car.unit, ...named(car.unit, time), x: spots[i]!.x, z: spots[i]!.z, lift: spots[i]!.lift, state: "painted" as const, model: models.get(car.unit), colour: colours.get(car.unit),
          estimated: car.next !== null || store.floor.lanes.has(lastPart(car.station)),
        })), moved);
        stage.annotate(new Map(), unit);
      },
    };
  }
  if (id === "assembly") {
    const fleet = new Pieces(skid, heights.skid, root.getObjectByName("DoorCarrier")!, models);
    fleet.colours = colours;
    root.add(fleet.group);
    const xOf = (station: string) => placeOf(root, station).x;
    const doorLine = placeOf(root, "door-station1").z;
    const trips = assembly.tripsOf(state);
    const visits = [...state.visits.values()].filter((v) => v.station.split(":")[1] === "line2");
    return {
      files: files("parts"), add: (model, car) => fleet.add(model, car, bodyHeight(model)),
      draw: (time, unit) => {
        fleet.loose = assembly.doorsAt(trips, time, xOf).flatMap(({ trip, x, on }) => {
          const middle = fleet.middleOf(trip.from, trip.side, on > 0 ? xOf(time < (trip.works[0]?.from ?? Infinity) ? trip.off.station : trip.back!.station) : x, 0);
          // The inside of either door faces the slide that brings the window lift.
          return middle ? [{ unit: trip.from, pieces: [trip.side, ...assembly.piecesOf(state, assembly.onto(state, trip.door, time).keys())], at: assembly.between(middle, [x, ON_CARRIER, doorLine], on), turn: trip.side === "door-lh" ? Math.PI * (1 - on) : 0, carried: on === 0 }] : [];
        });
        fleet.worn = new Map(units.map((u) => [u, ["base", ...assembly.piecesOf(state, assembly.partsAt(state, u, time).keys())]]));
        const flags = assembly.doorsAt(trips, time, xOf).filter((d) => d.trip.from === unit && d.on === 0);
        stage.showFlags(flags.map(({ trip, x, estimated }) => ({ id: trip.door, text: `문 ${trip.door}`, at: [x, ON_CARRIER + 0.85, doorLine], estimated })));
        stage.showCars(fleet, carsAt(visits, time, "hindsight").map((c) => {
          const from = xOf(c.station);
          return { unit: c.unit, ...named(c.unit, time), estimated: c.next !== null, x: c.next ? from + (xOf(c.next) - from) * c.fraction : from, z: 0 };
        }), JSON.stringify([fleet.loose.map((l) => [l.at, l.pieces.length]), [...fleet.worn.values()].map((w) => w.length)]));
        stage.annotate(assembly.doingAt(state, time), unit);
      },
    };
  }
  const fleet = new Whole(models);
  fleet.colours = colours;
  root.add(fleet.group);
  const slots = ending.slotsOf(state);
  return {
    files: files("parts"), add: (model, car) => fleet.add(model, car),
    draw: (time, unit) => {
      const spots = ending.carsAt(state, time, place, slots);
      fleet.turned = new Map(spots.map((s) => [s.unit, s.turn]));
      stage.showCars(fleet, spots.map((s) => ({ unit: s.unit, ...named(s.unit, time), estimated: s.estimated, x: s.x, z: s.z, label: 2.1, grounded: true })), JSON.stringify(spots.map((s) => s.turn)));
      stage.annotate(ending.doingAt(state, time), unit);
    },
  };
}
