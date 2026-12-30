// The painted body store: where bodies stand in the lanes, cross to the lift and are lifted. The record says when a body
// was in a lane and on the lift. Its place within the lane follows from the order; the way between is drawn, not recorded.

import type { InstancedMesh, Object3D } from "three";
import { Matrix4, Vector3 } from "three";
import { type Result, node, redraw } from "./panel";
import { type CarAt, type State, type Visit, lastPart, shortName } from "./replay";

export interface Floor {
  /** By equipment id. exit: x of the slot from which a body leaves. */
  lanes: Map<string, { exit: number; z: number }>;
  /** From one slot of a lane to the next. */
  pitch: number;
  /** x of the track that crosses the lane ends. */
  track: number;
  lift: { id: string; x: number; z: number };
}
export interface Spot { x: number; z: number; lift: number }

/** Bodies behind one that left follow after a moment, all at once. */
const [WAIT, ADVANCE] = [2000, 8000];
/** The empty carriage goes to the next lane shortly before it is needed. */
const FETCH = 10_000;
const RISE = 1.5;

const unit = (v: number) => Math.min(1, Math.max(0, v));
const eased = (v: number) => { const t = unit(v); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** How many bodies stand between this one and the exit. A fraction while they move up. */
export function rankOf(visits: Iterable<Visit>, visit: Visit, time: number): number {
  let rank = 0;
  for (const v of visits) {
    if (v.station !== visit.station || v.enter >= visit.enter) continue;
    rank += v.leave === null ? 1 : 1 - eased((time - v.leave - WAIT) / ADVANCE);
  }
  return rank;
}

/** From the exit of a lane onto the carriage, along the track, and off it onto the lift. */
export function crossing(floor: Floor, lane: { exit: number; z: number }, fraction: number): Spot {
  const [on, along, off] = [eased(fraction / 0.3), eased((fraction - 0.3) / 0.4), eased((fraction - 0.7) / 0.3)];
  return { x: mix(mix(lane.exit, floor.track, on), floor.lift.x, off), z: mix(lane.z, floor.lift.z, along), lift: 0 };
}

export const heightAt = (visit: Visit, time: number) => {
  if (visit.leave === null) return 0;
  const done = unit((time - visit.enter) / (visit.leave - visit.enter));
  return RISE * (eased(done / 0.35) - eased((done - 0.65) / 0.35));
};

/** Where a car is, or null when it is not in the store. */
export function spotOf(floor: Floor, visits: Iterable<Visit>, car: CarAt, time: number): Spot | null {
  const id = lastPart(car.station);
  const lane = floor.lanes.get(id);
  if (lane && car.next) return crossing(floor, lane, car.fraction);
  if (!lane && (id !== floor.lift.id || car.next)) return null;
  const all = [...visits];
  const visit = all.findLast((v) => v.unit === car.unit && v.station === car.station && v.enter <= time)!;
  if (lane) return { x: lane.exit - rankOf(all, visit, time) * floor.pitch, z: lane.z, lift: 0 };
  return { x: floor.lift.x, z: floor.lift.z, lift: heightAt(visit, time) };
}

/** z of the carriage on its track. */
export function carriageAt(floor: Floor, visits: Iterable<Visit>, time: number): number {
  const all = [...visits];
  const trips = all.filter((v) => floor.lanes.has(lastPart(v.station)) && v.leave !== null).sort((a, b) => a.leave! - b.leave!)
    .map((v) => ({ lane: floor.lanes.get(lastPart(v.station))!, from: v.leave!, to: all.find((l) => l.unit === v.unit && lastPart(l.station) === floor.lift.id)?.enter ?? Infinity }));
  const i = trips.findLastIndex((t) => t.from <= time);
  const [now, next] = [trips[i], trips[i + 1]];
  if (now && time < now.to) return now.to === Infinity ? now.lane.z : crossing(floor, now.lane, (time - now.from) / (now.to - now.from)).z;
  if (!now) return next?.lane.z ?? floor.lift.z;
  if (!next) return floor.lift.z;
  const begin = Math.max(now.to, next.from - FETCH);
  return mix(floor.lift.z, next.lane.z, eased((time - begin) / Math.max(1, next.from - begin)));
}

const named = (root: Object3D, name: string): InstancedMesh[] => {
  const found: InstancedMesh[] = [];
  root.traverse((o) => {
    if (!(o as InstancedMesh).isInstancedMesh) return;
    let part: Object3D | null = o;
    while (part && part !== root && !part.name.startsWith(name)) part = part.parent;
    if (part && part !== root) found.push(o as InstancedMesh);
  });
  return found;
};
const instances = (mesh: InstancedMesh) => Array.from({ length: mesh.count }, (_, i) => { const m = new Matrix4(); mesh.getMatrixAt(i, m); return m; });

/** The moving parts of the store in the exported hall, and the measures that the lanes themselves have there. */
export class Store {
  readonly floor: Floor;
  private carriage: Object3D;
  private bed: InstancedMesh[];

  constructor(root: Object3D) {
    root.updateMatrixWorld(true);
    const machines = root.children.filter((c) => c.userData.equipment);
    const at = (o: Object3D) => o.getWorldPosition(new Vector3());
    const lanes = machines.filter((m) => named(m, "LaneBed").length);
    const slots = lanes.map((m) => {
      const [bed] = named(m, "LaneBed");
      return instances(bed!).map((i) => new Vector3().setFromMatrixPosition(i).applyMatrix4(bed!.matrixWorld).x).sort((a, b) => b - a);
    });
    const lift = machines.find((m) => named(m, "RollerBed").length);
    const track = machines.find((m) => m.userData.primPath === "/Pbs/Exit");
    if (!lift || !track || !slots.length) throw new Error("장면에 도장 차체 보관 구역이 없습니다.");
    this.floor = {
      lanes: new Map(lanes.map((m, i) => [m.userData.equipment as string, { exit: slots[i]![0]!, z: at(m).z }])),
      pitch: slots[0]![0]! - slots[0]![1]!,
      track: at(track).x,
      lift: { id: lift.userData.equipment as string, x: at(lift).x, z: at(lift).z },
    };
    // The carriage on the track is another roller bed, like the one in the lift.
    this.bed = named(lift, "RollerBed");
    this.carriage = lift.clone(false);
    this.carriage.userData = {};
    this.carriage.name = "Carriage";
    this.carriage.add(...this.bed.map((m) => m.clone()));
    this.carriage.position.x = this.floor.track;
    root.add(this.carriage);
  }

  /** Puts the carriage and the lift where they are. Returns a text that changes when one of them moved. */
  move(visits: Iterable<Visit>, spots: Spot[], time: number): string {
    this.carriage.position.z = carriageAt(this.floor, visits, time);
    const lifted = Math.max(0, ...spots.map((s) => s.lift));
    for (const mesh of this.bed) mesh.position.y = lifted;
    return `${this.carriage.position.z} ${lifted}`;
  }
}

/** Takes the skids away that stand at the given places. */
export function clearSkids(root: Object3D, places: { position: number[] }[]): void {
  for (const mesh of named(root, "Skid")) {
    const kept = instances(mesh).filter((m) => {
      const { x, z } = new Vector3().setFromMatrixPosition(m);
      return !places.some(({ position }) => Math.hypot(position[0]! - x, position[2]! - z) < 0.1);
    });
    kept.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.count = kept.length;
    mesh.instanceMatrix.needsUpdate = true;
  }
}

const MODEL: Record<string, string> = { sedan: "세단", suv: "SUV" };
const COLOUR: Record<string, string> = { red: "빨강", white: "흰색", blue: "파랑" };

function whereText(floor: Floor, car: CarAt | undefined, entered: boolean): string {
  if (!car) return entered ? "조립 구간을 지남" : "들어오기 전";
  const [here, next] = [lastPart(car.station), car.next && lastPart(car.next)];
  const place = (id: string) => floor.lanes.has(id) ? `레인 ${id.at(-1)}` : id === floor.lift.id ? "리프트" : `스테이션 ${id.at(-1)}`;
  return next ? `${place(next)}${next === floor.lift.id ? "로" : "으로"} 이동` : place(here);
}

export interface StoreRow { unit: string; name: string; kind: string; entered: number; where: string }

/** In the order in which the bodies left the store, which is the order of assembly. */
export function storeRows(floor: Floor, state: State, cars: CarAt[], time: number): StoreRow[] {
  const stays = [...state.visits.values()].filter((v) => floor.lanes.has(lastPart(v.station))).sort((a, b) => a.enter - b.enter);
  const entered = new Map(stays.map((v, i) => [v.unit, i + 1]));
  return stays.sort((a, b) => (a.leave ?? Infinity) - (b.leave ?? Infinity)).map(({ unit: id, enter }) => {
    const body = state.bodies.get(id);
    return {
      unit: id, name: shortName(id), kind: [MODEL[body?.model ?? ""] ?? body?.model, COLOUR[body?.colour ?? ""] ?? body?.colour].filter(Boolean).join(" · "),
      entered: entered.get(id)!, where: whereText(floor, cars.find((c) => c.unit === id), enter <= time),
    };
  });
}

const number = (row: StoreRow) => row.unit.slice(-3);

export function storeResult(rows: StoreRow[]): Result {
  return {
    subject: "도장 차체 보관장", by: "resequence-twin-lab, Sindri 기록", tone: "plain", title: `차체 ${rows.length}대의 순서를 바꿔 조립으로 보냅니다`,
    facts: [
      { term: "들어온 순서", value: [...rows].sort((a, b) => a.entered - b.entered).map(number).join(" ") },
      { term: "조립 순서", value: rows.map(number).join(" ") },
    ],
  };
}

export function drawStore(host: HTMLElement, rows: StoreRow[]): void {
  const list = node("ol", "", "order");
  list.append(...rows.map((row) => {
    const item = node("li");
    item.append(node("b", row.name), node("span", row.where), node("small", `${row.kind} · ${row.entered}번째로 들어옴`));
    return item;
  }));
  redraw(host, node("h3", "조립 순서"), list);
}
