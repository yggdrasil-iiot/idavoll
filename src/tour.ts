// Shows the whole plant one building at a time. There is one clock; a building that is not shown is not drawn.

import { type Object3D, Vector3 } from "three";
import type { Fleet } from "./cars";
import { PROCESSES, type Journey, type ProcessId, type RoomId, bodiesIn, carsInHall, doing, drawStrip, journeys, nextStay, nextWork, roomOf, stayAt } from "./plant";
import { nameOf } from "./names";
import type { Moment, Player } from "./player";
import { type Mode, type State, lastPart, shortName } from "./replay";
import type { Stage } from "./stage";
import { type Store, spotOf } from "./store";

/** A building that is loaded. show: puts it on the stage. store: only the assembly hall has one. */
export interface Room { root: Object3D; store: Store | null; show: (process: ProcessId) => void }

export interface TourParts {
  stage: Stage; fleet: Fleet; host: HTMLElement;
  /** Loads a building once; later calls give the same one. */
  room: (id: RoomId) => Promise<Room>;
  /** Called when another process is looked at, before its building is there. */
  looking: (process: ProcessId, ready: boolean) => void;
  failed: (error: unknown) => void;
  /** Called when something about the cars changed. */
  told: (all: Journey[], moment: Moment, followed: string | null) => void;
  inspect: (unit: string) => void;
}

export function placeOf(root: Object3D, station: string): Vector3 {
  const machine = root.children.find((c) => typeof c.userData.primPath === "string" && c.userData.equipment === lastPart(station));
  if (!machine) throw new Error(`장면에 ${lastPart(station)}이(가) 없습니다.`);
  return machine.getWorldPosition(new Vector3());
}

export class Tour {
  player: Player | null = null;
  private all: Journey[];
  /** With hindsight. */
  private whole: Journey[];
  private followed: string | null = null;
  private shown: { id: RoomId; room: Room } | null = null;
  private drawn = "";
  private version = "";
  private turn = 0;

  constructor(private parts: TourParts, private state: State, public process: ProcessId, private incident: string | null = null) {
    this.all = this.whole = journeys(state);
  }

  /** Looks at a process. The clock is left alone. */
  async look(process: ProcessId): Promise<void> {
    const id = roomOf(process);
    const turn = ++this.turn;
    this.process = process;
    this.drawn = "";
    this.parts.looking(process, this.shown?.id === id);
    if (this.shown?.id !== id) {
      try {
        const room = await this.parts.room(id);
        // Another building was asked for while this one was loading.
        if (turn !== this.turn) return;
        this.shown = { id, room };
        room.root.add(this.parts.fleet.group);
      } catch (e) {
        if (turn === this.turn) this.parts.failed(e);
        return;
      }
      this.parts.looking(process, true);
    }
    this.shown.room.show(process);
    this.player?.refresh();
  }

  /** Looks at a process at the given time. mode: what to know there; as before without it. */
  async at(process: ProcessId, time: number, mode?: Mode): Promise<void> {
    this.followed = null;
    this.player!.show(time, mode);
    await this.look(process);
  }

  /** Looks at a process at a time when it was running: now, if it is, or from its first work. Without hindsight the clock is left alone: work is known only once it is done. */
  go(process: ProcessId): void {
    this.followed = null;
    if (this.player!.mode === "observed") return void this.look(process);
    const own = this.all.flatMap((j) => j.stays.filter((s) => s.process === process));
    const [from, to] = [Math.min(...own.map((s) => s.from)), Math.max(...own.map((s) => s.to))];
    const now = this.player!.now;
    const moved = now < from || now >= to;
    if (moved) this.player!.show(from);
    void this.look(process).then(() => { if (moved) this.player!.tell(`${PROCESSES.find((p) => p.id === process)!.name} 작업이 시작되는 시각으로 옮겼습니다.`); });
  }

  private verdictOf = (unit: string) => (this.incident && this.state.verdicts.get(this.incident)?.get(unit)?.status) || null;

  private see(unit: string, process: ProcessId): void {
    const stay = this.all.find((j) => j.unit === unit)!.stays.find((s) => s.process === process)!;
    this.followed = unit;
    const looked = this.player!.mode === "observed";
    this.player!.show(stay.from, "hindsight");
    if (looked) this.player!.tell(`${shortName(unit)}의 작업 시각으로 옮기고 사후 분석으로 바꿨습니다.`);
    if (process !== this.process) void this.look(process);
  }

  hasNext = (time: number): boolean => nextWork(this.whole, time, this.followed) !== null;

  /** Goes to where the next work begins, of the followed car if there is one. When a work began is known only once it is done, so this is hindsight. */
  next(): void {
    const found = nextWork(this.whole, this.player!.now, this.followed);
    if (!found) return;
    const { stay, units } = found;
    const looked = this.player!.mode === "observed";
    this.player!.show(stay.from, "hindsight");
    const [first, ...others] = units.map(shortName);
    const place = nameOf(lastPart(stay.station));
    const text = `${place}, ${[first, ...others.map((u) => u.slice(-3))].join(", ")}의 기록이 시작되는 시각입니다.${looked ? " 사후 분석으로 바꿨습니다." : ""}`;
    if (stay.process === this.process) this.player!.tell(text);
    else void this.look(stay.process).then(() => { if (this.player!.now === stay.from) this.player!.tell(text); });
  }

  private follow(unit: string | null): void {
    this.followed = unit;
    const journey = this.all.find((j) => j.unit === unit);
    if (!journey) return this.player!.refresh();
    const now = this.player!.now;
    if (this.player!.mode === "observed") {
      const last = journey.stays.findLast((s) => s.from <= now)!;
      return last.process === this.process ? this.player!.refresh() : void this.look(last.process);
    }
    const stay = stayAt(journey, now) ?? nextStay(journey, now) ?? journey.stays[0]!;
    if (now < stay.from || now >= stay.to) this.player!.show(stay.from);
    else this.player!.refresh();
  }

  /** Goes where the followed car is. True when the clock was moved, and this moment is over. */
  private keepUp(time: number): boolean {
    const journey = this.all.find((j) => j.unit === this.followed);
    if (!journey) return false;
    const [here, next] = [stayAt(journey, time), nextStay(journey, time)];
    if (here) {
      if (here.process !== this.process) void this.look(here.process);
      return false;
    }
    const before = journey.stays.findLast((s) => s.to <= time);
    if (!next || (before && roomOf(before.process) === roomOf(next.process))) return false;
    this.player!.show(next.from);
    return true;
  }

  draw = (moment: Moment): void => {
    const { time, mode, state, version } = moment;
    if (version !== this.version) [this.state, this.all, this.version] = [state, journeys(state), version];
    // A car that is not known at this time any more cannot be followed.
    if (this.followed && !this.all.some((j) => j.unit === this.followed)) this.followed = null;
    if (this.player && this.keepUp(time)) return;
    const { stage, fleet, host } = this.parts;
    if (this.shown) {
      const { id, room } = this.shown;
      const visits = [...this.state.visits.values()];
      if (id !== "hall") {
        stage.showCars(fleet, bodiesIn(id, this.state, time).map((b) => {
          const { x, z } = placeOf(room.root, b.station);
          return { ...b, name: shortName(b.unit), verdict: this.verdictOf(b.unit), estimated: false, x, z, label: 1.75 }; // the arms above it have names of their own
        }));
      } else {
        const store = room.store!;
        const cars = carsInHall(this.state, time).map((car) => {
          const spot = spotOf(store.floor, visits, car, time);
          const at = spot ?? placeOf(room.root, car.station);
          if (!spot && car.next) (at as Vector3).lerp(placeOf(room.root, car.next), car.fraction);
          const stored = lastPart(car.station).startsWith("pbs-");
          return { unit: car.unit, name: shortName(car.unit), verdict: this.verdictOf(car.unit), estimated: car.next !== null || lastPart(car.station).startsWith("pbs-lane"), x: at.x, z: at.z, lift: spot?.lift,
            state: stored ? "painted" as const : "doors-off" as const, ...this.state.bodies.get(car.unit) };
        });
        stage.showCars(fleet, cars, store.move(visits.filter((v) => lastPart(v.station).startsWith("pbs-")), cars.flatMap((c) => c.lift === undefined ? [] : [{ x: c.x, z: c.z, lift: c.lift }]), time));
      }
      stage.annotate(doing(this.state, time), this.followed);
    }
    const key = JSON.stringify([mode, this.process, this.followed, this.all.map((j) => j.stays.map((s) => Number(time >= s.from) + Number(time >= s.to)))]);
    if (key === this.drawn) return;
    this.drawn = key;
    this.parts.told(this.all, moment, this.followed);
    drawStrip(host, this.all, time, { process: this.process, followed: this.followed }, {
      go: (process) => this.go(process), see: (unit, process) => this.see(unit, process), follow: (unit) => this.follow(unit), inspect: this.parts.inspect,
    });
  };
}

export const isProcess = (name: string): name is ProcessId => PROCESSES.some((p) => p.id === name);
