// The run of E34 as the viewer plays it: twelve cars through five buildings.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as ending from "../src/ending";
import * as making from "../src/making";
import * as painting from "../src/painting";
import * as whole from "../src/whole";
import { doorsAt, partsAt, piecesOf, tripsOf } from "../src/assembly";
import { checkHall } from "../src/hall";
import { nameOf } from "../src/names";
import { Replay, carsAt, lastPart, parseEvents } from "../src/replay";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
const { all, from, to } = new Replay(parseEvents(read("public/replay/whole-plant.jsonl")));
const unit = (n: number) => `UNIT${String(n).padStart(13, "0")}`;
const cars = Array.from({ length: 12 }, (_, i) => i + 1);
const stays = new Map([...all.bodies.keys()].map((u) => [u, whole.staysOf(all, u)]));
const [paint, line, end] = [...new Set(all.ending.answers.map((a) => a.at))] as [number, number, number];
const answers = JSON.parse(read("replay/sources-whole-plant/answers.json"));
const iso = (time: number) => new Date(time).toISOString().slice(11, 23);

/** The machines of a building, where its judged layers have them. */
const placesIn = (...layers: string[]): ((station: string) => { x: number; z: number }) => {
  const places = Object.fromEntries([...layers.map((l) => read(`public/examples/${l}.usda`)).join("").matchAll(/equipmentInstanceId = "([^"]+)"[\s\S]*?xformOp:translate = \(([^)]+)\)/g)]
    .map(([, id, at]) => { const [x, , z] = at!.split(",").map(Number); return [id!, { x: x!, z: z! }]; }));
  return (station) => places[lastPart(station)]!;
};
const body = placesIn("press-line", "body-line");
const paintLine = placesIn("paint-line");
const eol = placesIn("end-of-line");
const states = Object.fromEntries((["body-line", "paint-line", "hall", "assembly", "end-of-line"] as const).map((r) => [r, whole.within(all, r)])) as Record<whole.RoomId, typeof all>;

interface At { unit: string; x: number; z: number; turn?: number }
/** A car is three circles in a row. Says when one jumps or two stand in each other. */
function faults(spots: (time: number) => At[], step: number, jump: number, wide = 1.8): string[] {
  const circles = ({ x, z, turn = 0 }: At) => [-1.35, 0, 1.35].map((d) => [x + d * Math.cos(turn), z - d * Math.sin(turn)] as const);
  const found: string[] = [];
  let before = new Map<string, At>();
  for (let time = from; time <= to; time += step) {
    const now = spots(time);
    for (const s of now) {
      const b = before.get(s.unit);
      if (b && Math.hypot(s.x - b.x, s.z - b.z) > jump) found.push(`${s.unit.slice(-3)} jumps at ${iso(time)}`);
    }
    now.forEach((a, i) => now.slice(i + 1).forEach((b) => {
      if (Math.abs(a.x - b.x) > 5 || Math.abs(a.z - b.z) > 5) return;
      const apart = Math.min(...circles(a).flatMap(([x, z]) => circles(b).map(([u, v]) => Math.hypot(x - u, z - v))));
      if (apart < wide) found.push(`${a.unit.slice(-3)} and ${b.unit.slice(-3)} at ${iso(time)}: ${apart.toFixed(2)}`);
    }));
    before = new Map(now.map((s) => [s.unit, s]));
  }
  // One line for each pair, with when it began, how close it came and for how long.
  const pairs = new Map<string, { at: string; least: number; times: number }>();
  for (const f of found) {
    const [who, rest] = f.split(" at ") as [string, string];
    const [at, apart] = rest.split(": ");
    const p = pairs.get(who) ?? { at: at!, least: Infinity, times: 0 };
    pairs.set(who, { at: p.at, least: Math.min(p.least, Number(apart ?? 0)), times: p.times + 1 });
  }
  return [...pairs].map(([who, p]) => `${who} from ${p.at}, ${p.times} times, ${p.least}`);
}

describe("twelve cars through the whole plant", () => {
  it("lets no two bodies stand in each other on the body line", () => expect(faults((t) => making.bodiesAt(states["body-line"], t, body), 500, 2.4)).toEqual([]));
  it("lets no two bodies stand in each other on the paint line", () =>
    expect(faults((t) => painting.bodiesAt(states["paint-line"], t, paintLine, (u) => stays.get(u)!.some((s) => s.area === "storage")), 500, 3)).toEqual([]));
  it("lets no two cars stand in each other at the end of the line", () => expect(faults((t) => ending.carsAt(states["end-of-line"], t, eol), 500, 5.2)).toEqual([]));

  it("lets no two cars and no two doors stand in each other in the assembly building", () => {
    const place = placesIn("assembly", "doors");
    const { visits } = states.assembly;
    const x = (station: string) => place(station).x;
    expect(faults((t) => carsAt(visits.values(), t, "hindsight").map((c) => ({ unit: c.unit, x: c.next ? x(c.station) + (x(c.next) - x(c.station)) * c.fraction : x(c.station), z: 0 })), 1000, 4)).toEqual([]);
    const trips = tripsOf(states.assembly);
    expect(trips).toHaveLength(24);
    expect(trips.filter((t) => t.back?.parent === t.from)).toHaveLength(24);
    const close: string[] = [];
    for (let time = trips[0]!.off.at; time <= to; time += 1000) {
      const doors = doorsAt(trips, time, x).filter((d) => d.on === 0);
      doors.forEach((a, i) => doors.slice(i + 1).forEach((b) => { if (Math.abs(a.x - b.x) < 0.85) close.push(`${a.trip.door} ${b.trip.door} ${iso(time)} ${Math.abs(a.x - b.x).toFixed(2)}`); }));
    }
    expect(close).toEqual([]);
  });

  it("tells where each car was, as Sindri did", () => {
    for (const [moment, at] of [["paint", paint], ["line", line], ["end", end]] as const) {
      for (const [n, [station, there]] of Object.entries(answers[moment].where as Record<string, [string, boolean]>)) {
        const last = stays.get(unit(Number(n)))!.findLast((s) => s.from <= at)!;
        expect([lastPart(last.station), at < last.to], `${moment} ${n}`).toEqual([station, there]);
      }
    }
  });

  it("tells Sindri's reason for every car at the end", () => {
    const told = cars.map((n) => whole.reasonOf(all, ending.releaseAt(all, unit(n), end)!));
    expect(told.map((t, i) => [i + 1, t]).filter(([, t]) => t !== "출하됨")).toEqual([
      [3, "왼쪽 사이드 셀 점검 불합격으로 보류"], [10, "제동력 불합격, 수리 전"], [11, "전착 건조로 점검 불합격으로 보류"], [12, "누수 수리 뒤 재검사 전"]]);
    expect(whole.reasonOf(all, ending.releaseAt(all, unit(6), paint)!)).toBe("클리어 건조 시간 부족");
  });

  it("does not say that a car may not leave once it has left", () => {
    const result = (n: number, time: number) => whole.wholeResult(all, unit(n), stays.get(unit(n))!, time);
    const gone = all.ending.shipped.get(unit(9))!.at;
    expect(result(9, from).tone).toBe("plain");
    expect(result(9, gone - 1)).toMatchObject({ tone: "stop" });
    expect(result(9, gone)).toMatchObject({ tone: "pass", title: "출하됐습니다" });
    expect(result(3, to).tone).toBe("stop");
  });

  it("follows the side of the third car back to the gun that was in doubt", () => {
    const rows = whole.carRows(all, whole.STORY, to).filter((r) => r.notable);
    expect(rows.map((r) => [r.title, r.state, r.area])).toEqual([["왼쪽 사이드 셀 점검 불합격", "관련", "making"]]);
    expect(rows[0]!.text).toMatch(/^이 차량의 왼쪽 사이드 \S+: \d\d:\d\d:\d\d에 이 설비에서 작업했습니다\.$/);
  });

  it("names the one robot that ran another program than it was permitted, and only on that car", () => {
    const wrong = cars.map((n) => whole.carRows(all, unit(n), to).filter((r) => r.key.startsWith("robot")).map((r) => [r.title, r.text]));
    expect(wrong.flatMap((r, i) => (r.length ? [[i + 1, ...r]] : []))).toEqual([[2, [nameOf("weld-robot1"), "허가 BW-20, 실제 BW-10"]]]);
  });

  it("tells of the one body that was baked again without a new coat", () => {
    const again = cars.filter((n) => whole.carRows(all, unit(n), to).some((r) => r.state === "다시 굽기"));
    expect(again).toEqual([6]);
  });

  it("keeps a car under an incident until it was cleared, and says why the robot was", () => {
    expect(whole.heldBy(all, unit(8), line)).toEqual(["robot-tip"]);
    expect(whole.heldBy(all, unit(8), end)).toEqual([]);
    expect(whole.heldBy(all, unit(3), paint)).toEqual([]);
    expect(whole.carRows(all, unit(7), to).find((r) => r.key === "freed robot-tip")!.text).toContain("Forseti");
    expect(whole.carRows(all, unit(8), to).find((r) => r.key === "freed robot-tip")!.text).not.toContain("Forseti");
  });

  it("tells nothing before it was recorded, and the latest first", () => {
    for (const n of cars) for (const time of [from, paint, line, end]) {
      const rows = whole.carRows(all, unit(n), time);
      expect(rows.every((r) => r.at <= time)).toBe(true);
      expect(rows.map((r) => r.at)).toEqual(rows.map((r) => r.at).toSorted((a, b) => b - a));
      expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
    }
  });

  it("puts every body in a building at every time between its first and its last station there", () => {
    const drawn: Record<string, (time: number) => string[]> = {
      making: (t) => making.bodiesAt(states["body-line"], t, body).map((b) => b.unit), coating: (t) => painting.bodiesAt(states["paint-line"], t, paintLine, () => true).map((b) => b.unit),
      storage: (t) => carsAt(states.hall.visits.values(), t, "hindsight").map((c) => c.unit), ending: (t) => ending.carsAt(states["end-of-line"], t, eol).map((c) => c.unit),
    };
    for (const own of stays.values()) for (const s of own) if (drawn[s.area] && !(s.area === "making" && s.station.endsWith("underbody-cell"))) expect(drawn[s.area]!((s.from + s.to) / 2).length, `${s.station} ${iso(s.from)}`).toBeGreaterThan(0);
  });

  it("gives every finished car all of its parts, with the doors that it came with", () => {
    for (const u of all.bodies.keys()) {
      const parts = partsAt(states.assembly, u, to);
      const pieces = piecesOf(all, parts.keys());
      // The eighth car left the line without one of its seats, and got it in rework.
      if (u === unit(8)) pieces.push("seat-2");
      expect(pieces.toSorted()).toEqual(["cockpit", "door-lh", "door-rh", "drive", "seat-1", "seat-2", "wheel-1", "wheel-2", "wheel-3", "wheel-4", "window-lift-lh", "window-lift-rh", "windshield"].toSorted());
      const n = Number(u.slice(-3));
      expect([...parts.keys()]).toEqual(expect.arrayContaining([`A${n}`, `B${n}`]));
    }
  });

  it("counts every car in one area at most, and says of each area whether the car was there", () => {
    for (let time = from; time <= to; time += 60_000) expect([...whole.countsAt(stays, time).values()].reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(12);
    const cells = (n: number, time: number) => whole.cellsOf(stays.get(unit(n))!, whole.carRows(all, unit(n), time), time).map((c) => `${c.when}${c.marked ? "!" : ""}`);
    expect(cells(1, from)).toEqual(Array(5).fill("before"));
    expect(cells(3, end)).toEqual(["done!", "done", "done", "done", "done"]);
    expect(cells(4, end)).toEqual(["done", "done!", "done", "done", "done"]);
  });

  it("binds every machine of the record in its building", async () => {
    const file = (name: string) => new Uint8Array(readFileSync(new URL(`../public/examples/${name}.usda`, import.meta.url)));
    const shops: [whole.RoomId, string, Record<string, string>][] = [["body-line", "shops/body-line", { "press-line": "press-line", "body-line": "body-line" }], ["paint-line", "shops/paint-line", { "paint-line": "paint-line" }],
      ["hall", "hall/hall", { "line2-cell": "line2", "pbs-exit": "pbs" }], ["assembly", "shops/assembly", { "line2-cell": "assembly", "door-line": "doors" }], ["end-of-line", "shops/end-of-line", { "eol-line": "end-of-line" }]];
    const used = [...all.visits.values(), ...all.works, ...all.painting.coats, ...all.fitting.changes].map((v) => v.station);
    for (const [room, shop, layers] of shops) {
      const index = await checkHall(read(`public/${shop}.json`), Object.fromEntries(Object.entries(layers).map(([id, l]) => [id, file(l)])), new Uint8Array(readFileSync(new URL(`../public/${shop}.glb`, import.meta.url))));
      const machines = index.bindings.flatMap((b) => b.equipment.map((e) => e.equipmentInstanceId));
      for (const station of new Set(used)) if (whole.areaOf(station) && whole.roomOf(whole.areaOf(station).id) === room) expect(machines).toContain(lastPart(station));
    }
  });
});
