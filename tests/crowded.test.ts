// The run of E35 with two swapped skids as the viewer plays it: 24 bodies in four lanes with ten places.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as crowded from "../src/crowded";
import { checkHall } from "../src/hall";
import { Replay, lastPart, parseEvents } from "../src/replay";
import type { Floor } from "../src/store";

const bytes = (path: string) => new Uint8Array(readFileSync(new URL(`../${path}`, import.meta.url)));
const read = (path: string) => new TextDecoder().decode(bytes(path));
const { all, from, to } = new Replay(parseEvents(read("public/replay/crowded.jsonl")));
const ways = crowded.waysOf(all);
const answers = JSON.parse(read("replay/sources-crowded/answers.json"));
const unit = (n: number) => `UNIT${String(n).padStart(13, "0")}`;
const numbers = (units: string[]) => units.map((u) => Number(u.slice(4)));
const at = (seconds: number) => Date.parse("2026-11-09T00:00:00.000Z") + seconds * 1000;
const places = Object.fromEntries([...read("public/examples/body-store.usda").matchAll(/equipmentInstanceId = "([^"]+)"[\s\S]*?xformOp:translate = \(([^)]+)\)/g)]
  .map(([, id, p]) => { const [x, , z] = p!.split(",").map(Number); return [id!, { x: x!, z: z! }]; }));
const PITCH = 4.55;
const floor: Floor = {
  lanes: new Map([1, 2, 3, 4].map((n) => [`pbs-lane${n}`, { exit: places[`pbs-lane${n}`]!.x + 4.5 * PITCH, z: places[`pbs-lane${n}`]!.z }])), pitch: PITCH, track: places.pbs!.x, lift: { id: "pbs-lift1", ...places["pbs-lift1"]! },
};
const held = (seconds: number) => crowded.heldAt(all, ways, at(seconds)).map((l) => numbers(l.units));

describe("the crowded body store", () => {
  it("lets no body jump and no two bodies stand in each other", () => {
    const wrong: string[] = [];
    let before = new Map<string, crowded.Spot>();
    for (let time = from; time <= to; time += 500) {
      const now = crowded.bodiesAt(floor, ways, time);
      for (const s of now) {
        const b = before.get(s.unit);
        if (b && Math.hypot(s.x - b.x, s.z - b.z, s.lift - b.lift) > 2.6) wrong.push(`${s.unit.slice(-3)} jumps at ${new Date(time).toISOString()}`);
      }
      now.forEach((a, i) => now.slice(i + 1).forEach((b) => { if (Math.abs(a.x - b.x) < 4.2 && Math.abs(a.z - b.z) < 1.9) wrong.push(`${a.unit.slice(-3)} and ${b.unit.slice(-3)} at ${new Date(time).toISOString()}`); }));
      before = new Map(now.map((s) => [s.unit, s]));
    }
    expect([...new Set(wrong.map((w) => w.split(" at ")[0]))]).toEqual([]);
  });

  it("stands every body in its place once it stopped", () => {
    const spots = crowded.bodiesAt(floor, ways, crowded.fullest(ways) + 60_000);
    const one = spots.filter((s) => s.z === floor.lanes.get("pbs-lane1")!.z).sort((a, b) => b.x - a.x);
    expect(numbers(one.map((s) => s.unit))).toEqual([1, 2, 3, 6, 7, 10, 12, 11, 15, 16]);
    one.forEach((s, i) => expect(s.x).toBeCloseTo(floor.lanes.get("pbs-lane1")!.exit - i * PITCH));
    expect(spots).toHaveLength(24);
  });

  it("holds the bodies that the gate counted while the lanes filled and emptied", () => {
    expect(held(3510)).toEqual([[1, 2, 3, 6, 7, 10, 12, 11], [4, 5], [8, 9], []]);
    expect(held(4230)).toEqual([[1, 2, 3, 6, 7, 10, 12, 11, 15, 16], [4, 5, 13, 14, 18, 21, 24], [8, 9, 17, 22, 23], [19, 20]]);
    expect(held(5220)).toEqual([[10, 12, 11, 15, 16], [18, 21, 24], [17, 22, 23], [19, 20]]);
    expect(numbers(crowded.leftBy(ways, to))).toEqual([1, 4, 8, 2, 5, 9, 3, 13, 14, 6, 7, 10, 12, 18, 21, 24, 11, 15, 16, 19, 20, 17, 22, 23]);
  });

  it("names the bodies of the wet lane as the gate did, which the colour alone does not", () => {
    const [wet] = all.skids.asked;
    expect(numbers(wet!.units)).toEqual(answers.wet.cars);
    const row = crowded.crowdedRows(all, ways, to).find((r) => r.key.startsWith("asked"))!;
    expect(row).toMatchObject({ state: "10대 확인", tone: "affected" });
    expect(row.text).toContain("빨강 차량은 모두 12대지만 2대는 다른 레인에 있었습니다.");
  });

  it("finds the two swapped bodies when the second one of them comes in, and has them right after the correction", () => {
    const [first] = all.skids.misread;
    expect([...crowded.mistaken(all, first!.at - 1)]).toEqual([]);
    expect(numbers([...crowded.mistaken(all, at(4230))]).sort()).toEqual([11, 12]);
    expect([...crowded.mistaken(all, to)]).toEqual([]);
    expect(all.skids.corrected.map((c) => [c.carrier, ...numbers([c.unit])])).toEqual([["SK11", 12], ["SK12", 11]]);
  });

  it("says of the paint only what Sindri answered", () => {
    const text = (state: "before" | "after") => crowded.crowdedRows(all, ways, to).find((r) => r.at === Date.parse(answers.swapped[state].askedAt) && r.key.startsWith("paint"))!;
    expect(text("before")).toMatchObject({ tone: "unknown", text: "차량 011: R1 또는 R2, 확정할 수 없음 / 차량 012: R1 또는 R2, 확정할 수 없음" });
    expect(text("after")).toMatchObject({ tone: "pass", text: "차량 011: R2 확정 / 차량 012: R1 확정" });
    for (const n of Array.from({ length: 24 }, (_, i) => i + 1)) expect(all.making.origins.findLast((a) => a.unit === unit(n))).toMatchObject(answers.swapped.after.paint[n]);
  });

  it("leads with what is known by then", () => {
    const told = (seconds: number) => crowded.crowdedResult(all, ways, at(seconds));
    expect(told(3000)).toMatchObject({ tone: "plain", title: "도장을 마친 차체를 보관하고 있습니다" });
    expect(told(4230)).toMatchObject({ tone: "stop", title: "차량 2대의 스키드가 기록과 다릅니다" });
    expect(told(4230).facts).toEqual([{ term: "보관 중", value: "24대 / 40칸" }, { term: "가득 찬 레인", value: "레인 1" }, { term: "조립으로 보냄", value: "0대" }]);
    expect(crowded.crowdedResult(all, ways, Date.parse(answers.swapped.before.askedAt)).tone).toBe("unknown");
    expect(crowded.crowdedResult(all, ways, to).tone).toBe("pass");
  });

  it("tells of the car that found its lane full, in the order in which things happened", () => {
    const keys = crowded.crowdedRows(all, ways, at(4230)).map((r) => r.key.split(" ")[0]);
    expect(keys).toEqual(["other", "full", "read", "read"]);
    expect(crowded.crowdedRows(all, ways, to)[0]!.key).toMatch(/^paint/);
  });

  it("opens the building that its index names", async () => {
    const index = await checkHall(read("public/shops/body-store.json"), { "pbs-exit": bytes("public/examples/body-store.usda") }, bytes("public/shops/body-store.glb"));
    expect(index.bindings.flatMap((b) => b.equipment.map((e) => lastPart(e.equipmentInstanceId))).sort()).toEqual(["pbs", "pbs-lane1", "pbs-lane2", "pbs-lane3", "pbs-lane4", "pbs-lift1"]);
  });
});
