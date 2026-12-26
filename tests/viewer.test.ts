// Real files throughout: the example scene and the reports check_binding wrote for it.

import { readFileSync } from "node:fs";
import { BoxGeometry, Group, type InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Texture, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { type Report, headline, parseReport, sha256, viewOf } from "../src/report";
import { Fleet, placeBodies } from "../src/cars";
import { type Label, fitting } from "../src/labels";
import { LEG, flightAt } from "../src/commands";
import { rowsOf } from "../src/incidents";
import { type Command, type Mode, Replay, STEP, type State, apply, emptyState, parseEvents } from "../src/replay";
import { STOPS, nameIn } from "../src/views";
import { type HallIndex, checkHall, findExported, openHall } from "../src/hall";
import { COLORS, findPrim, openScene, paint } from "../src/scene";

const file = (name: string) => new Uint8Array(readFileSync(new URL(`../public/examples/${name}`, import.meta.url)));
const text = (name: string) => new TextDecoder().decode(file(name));
const scene = file("line2.usda");
const hash = await sha256(scene);
const store = file("pbs.usda");
const layers = { "line2-cell": scene, "pbs-exit": store };
const TOOL2 = "/World/Line2/Tools/Nutrunner2";

const report = (change: (r: Report) => void = () => {}, name = "revised.json") => {
  const r = JSON.parse(text(name)) as Report;
  change(r);
  return parseReport(JSON.stringify(r));
};
const checkedAt = new Date(report().head!.checkedAt);
const view = (r: Report, now = checkedAt, sceneHash = hash) => viewOf(r, sceneHash, now);
const marks = (r: Report) => Object.fromEntries(view(r).rows.map((row) => [row.equipment.equipmentInstanceId, row.mark]));
const colors = (prim: Object3D) => {
  const out = new Set<number>();
  prim.traverse((o) => { if ((o as Mesh).isMesh) out.add(((o as Mesh).material as MeshStandardMaterial).color.getHex()); });
  return [...out];
};

describe("the two examples", () => {
  it("tints only nutrunner2 after the revision", () => {
    const [root, untouched] = [openScene(scene), openScene(scene)];
    const { placed, absent } = paint(root, view(report()).rows);
    expect(absent).toEqual([]);
    expect(placed.filter((p) => p.row.mark === "problem").map((p) => p.path)).toEqual([TOOL2]);
    expect(colors(findPrim(root, TOOL2)!)).toEqual([COLORS.problem]);
    for (const p of placed.filter((p) => p.path !== TOOL2)) expect(colors(p.prim)).toEqual(colors(findPrim(untouched, p.path)!));
    expect(placed).toHaveLength(5);
  });

  it("never shows equipment as fine when it is not on its approved prim", () => {
    for (const primStatus of ["elsewhere", "not-approved", "missing"]) {
      const r = report((r) => { r.equipment.find((e) => e.equipmentInstanceId === "station2")!.primStatus = primStatus; });
      expect(marks(r).station2).toBe("problem");
    }
    expect(marks(report((r) => { r.equipment.find((e) => e.equipmentInstanceId === "station2")!.primStatus = "unverifiable"; })).station2).toBe("unknown");
  });

  it("paints no problem when the release changed no definition", () => {
    const r = report(undefined, "republished.json");
    expect(view(r).withheld).toBeNull();
    expect(new Set(Object.values(marks(r)))).toEqual(new Set(["match"]));
  });

  it("leaves prims without an equipment id as they are", () => {
    const [root, untouched] = [openScene(scene), openScene(scene)];
    paint(root, view(report()).rows);
    expect(colors(findPrim(root, "/World/Building")!)).toEqual(colors(findPrim(untouched, "/World/Building")!));
  });
});

describe("materials", () => {
  const meshes = (o: Object3D) => { const out: Mesh[] = []; o.traverse((c) => { if ((c as Mesh).isMesh) out.push(c as Mesh); }); return out; };

  it("keep their texture and roughness when tinted, and the shared original stays as it was", () => {
    const root = openScene(scene);
    const mesh = meshes(findPrim(root, TOOL2)!)[0]!;
    const original = mesh.material as MeshStandardMaterial;
    original.map = new Texture();
    original.roughness = 0.123;
    const before = original.color.getHex();
    paint(root, view(report()).rows);
    const now = mesh.material as MeshStandardMaterial;
    expect([now.map, now.roughness, now.color.getHex()]).toEqual([original.map, 0.123, COLORS.problem]);
    expect(original.color.getHex()).toBe(before);
  });

  it("of matching equipment are the very objects the scene brought", () => {
    const root = openScene(scene);
    const before = meshes(root).map((m) => m.material);
    paint(root, view(report(undefined, "republished.json")).rows);
    expect(meshes(root).every((m, i) => m.material === before[i])).toBe(true);
  });
});

describe("the headline", () => {
  const good = () => report(undefined, "republished.json");

  it("claims a full match only when every judged prim was drawn", () => {
    expect(headline(good(), view(good()), 0)).toEqual(["match", "모든 설비가 승인된 내용과 일치합니다"]);
    const [mark, title] = headline(good(), view(good()), 1);
    expect(mark).toBe("unknown");
    expect(title).toContain("표시 미완료");
  });

  it("still reports a problem first when a prim is not drawn", () => {
    expect(headline(report(), view(report()), 1)).toEqual(["problem", "설비 1대가 승인된 내용과 다릅니다"]);
  });
});

describe("when a report may be shown", () => {
  it("withholds it from a scene that differs by one byte", async () => {
    const other = await sha256(new Uint8Array([...scene, 10]));
    expect(view(report(), checkedAt, other).withheld).toBe("other-scene");
    expect(view(report((r) => { r.sceneSha256 = null; })).withheld).toBe("other-scene");
  });

  it("withholds it from the moment the trusted head expires", () => {
    const expires = Date.parse(report().head!.expires);
    expect(view(report(), new Date(expires - 1)).withheld).toBeNull();
    expect(view(report(), new Date(expires)).withheld).toBe("expired");
  });

  it("withholds it when no head was trusted", () => {
    const r = report((r) => { r.head = null; r.current = null; r.equipment = []; r.exitCode = 2;
      r.findings = [{ code: "usd-binding.head-expired", equipmentInstanceId: null, primPaths: [], detail: "expired" }]; });
    expect(view(r).withheld).toBe("not-judged");
    expect(view(r).general).toHaveLength(1);
  });
});

describe("marks", () => {
  it("never calls an equipment with a finding a match", () => {
    const r = report((r) => { r.findings.push({ code: "usd-binding.equipment-duplicate", equipmentInstanceId: "station1",
      primPaths: ["/a", "/b"], detail: "2 prims carry this id" }); });
    expect(marks(r).station1).toBe("problem");
  });

  it.each([["match", "match"], ["definition-changed", "problem"], ["missing", "problem"], ["unresolved", "problem"],
    ["unverifiable", "unknown"], ["no-definition", "none"]])("%s is shown as %s", (status, mark) => {
    expect(marks(report((r) => { r.equipment[0]!.status = status; })).nutrunner1).toBe(mark);
  });
});

describe("prims", () => {
  it("are found by full path, not by name alone", () => {
    const root = openScene(scene);
    expect(findPrim(root, TOOL2)?.name).toBe("Nutrunner2");
    for (const path of ["/Nutrunner2", "/World/Nutrunner2", `${TOOL2}/None`, "/", ""]) expect(findPrim(root, path)).toBeNull();
  });

  it("without an object to draw are listed", () => {
    const r = report((r) => { r.equipment[0]!.primPaths = ["/World/Gone"]; });
    expect(paint(openScene(scene), view(r).rows).absent).toEqual(["/World/Gone"]);
  });

  it("keep their own colour below another bound prim", () => {
    const r = report((r) => { r.equipment.find((e) => e.equipmentInstanceId === "station1")!.primPaths = ["/World/Line2/Tools"]; });
    const root = openScene(scene);
    paint(root, view(r).rows); // station1 is painted after nutrunner2
    expect(colors(findPrim(root, TOOL2)!)).toEqual([COLORS.problem]);
  });
});

describe("the exported hall", () => {
  // Node has no pictures. The floor has one, and these tests look at places and colours only.
  vi.stubGlobal("self", globalThis);
  vi.stubGlobal("createImageBitmap", async () => ({ width: 1, height: 1, close() {} }));
  const hall = (name: string) => new Uint8Array(readFileSync(new URL(`../public/hall/${name}`, import.meta.url)));
  const [index, glb, car] = [new TextDecoder().decode(hall("hall.json")), hall("hall.glb"), hall("car.glb")];

  it("draws every judged machine of both examples", async () => {
    const listed = (await checkHall(index, layers, glb, car)).bindings[0]!.equipment;
    for (const name of ["revised.json", "republished.json"]) {
      const r = report(undefined, name);
      expect(listed.map((e) => [e.equipmentInstanceId, [e.primPath]]).sort())
        .toEqual(r.equipment.map((e) => [e.equipmentInstanceId, e.primPaths]).sort());
      const { placed, absent } = paint(await openHall(glb), view(r).rows, findExported);
      expect(absent).toEqual([]);
      expect(placed).toHaveLength(5);
    }
  });

  it("tints only nutrunner2 after the revision", async () => {
    const root = await openHall(glb);
    paint(root, view(report()).rows, findExported);
    expect(root.children.filter((c) => colors(c).includes(COLORS.problem!)).map((c) => c.userData.primPath)).toEqual([TOOL2]);
  });

  it("puts each machine where the judged layer has it", async () => {
    const [root, judged] = [await openHall(glb), openScene(scene)];
    judged.updateMatrixWorld(true);
    root.updateMatrixWorld(true);
    for (const e of report().equipment) {
      const [a, b] = [findExported(root, e.primPaths[0]!)!, findPrim(judged, e.primPaths[0]!)!];
      a.matrixWorld.elements.forEach((v, i) => expect(v).toBeCloseTo(b.matrixWorld.elements[i]!, 5));
    }
  });

  it("is refused when the layer, the GLB or the index is another one", async () => {
    const changed = (b: Uint8Array) => new Uint8Array([...b, 10]);
    for (const other of [{ ...layers, "line2-cell": changed(scene) }, { ...layers, "pbs-exit": changed(store) }, { "line2-cell": scene },
      { "line2-cell": store, "pbs-exit": scene }]) await expect(checkHall(index, other, glb, car)).rejects.toThrow("결속 레이어");
    await expect(checkHall(index, layers, changed(glb), car)).rejects.toThrow("형상 파일");
    await expect(checkHall(index, layers, glb, changed(car))).rejects.toThrow("형상 파일");
    await expect(checkHall(index.replace("idavoll-scene", "other"), layers, glb, car)).rejects.toThrow("색인");
  });
});

describe("the replay", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
  const scenario = JSON.parse(read("replay/sources/stage2.json")) as { T0: number; visits: { unit: string; station: string; enter: number; leave: number }[] };
  const T0 = scenario.T0;
  const events = parseEvents(read("public/replay/line2.jsonl"));
  const replay = new Replay(events);
  const affected = (state: State, id: string) => [...(state.verdicts.get(id) ?? [])].filter(([, v]) => v.status === "affected-candidate").map(([unit]) => unit.slice(-3)).sort();
  /** What a reader of the whole record gets who looks only at lines that had arrived. */
  const fresh = (time: number) => {
    const state = emptyState();
    for (const e of events.filter((e) => e.known <= time)) apply(state, e);
    return state;
  };

  it("gives the same at 1,000 random moments as playing up to them", () => {
    let seed = 1;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const jumping = new Replay(events);
    const moments = Array.from({ length: 1000 }, () => replay.from - 60_000 + random() * (replay.to - replay.from + 120_000));
    const jumped = new Map(moments.map((t) => [t, structuredClone(jumping.at(t, "observed"))]));
    const playing = new Replay(events);
    for (const t of [...moments].sort((a, b) => a - b)) {
      const played = playing.at(t, "observed");
      expect(jumped.get(t)).toEqual(played);
      expect(played.state).toEqual(fresh(t));
    }
  });

  it("shows only car 004 at 1,250,000, at station 2, in both modes", () => {
    for (const mode of ["observed", "hindsight"] as const) {
      expect(replay.at(T0 + 1_250_000, mode).cars).toEqual([{ unit: "UNIT0000000000004", station: "synthetic-site:line2:station2", next: null, fraction: 0 }]);
    }
  });

  it("puts a car in a station exactly when a visit says so", () => {
    for (let t = T0 + 595_000; t <= T0 + 1_925_000; t += 1000) {
      const recorded = scenario.visits.filter((v) => T0 + v.enter <= t && t < T0 + v.leave).map((v) => `${v.unit} ${v.station}`).sort();
      expect(replay.at(t, "hindsight").cars.filter((c) => !c.next).map((c) => `${c.unit} ${c.station}`).sort()).toEqual(recorded);
    }
  });

  it("estimates a place between two visits only with hindsight", () => {
    const one = (t: number, mode: Mode) => replay.at(T0 + t, mode).cars.find((c) => c.unit === "UNIT0000000000001");
    expect(one(675_000, "hindsight")).toMatchObject({ next: "synthetic-site:line2:station2", fraction: 0.5 });
    expect(one(675_000, "observed")).toBeUndefined();
    expect(one(840_000, "hindsight")).toBeUndefined();
  });

  it("tells the three incidents as Forseti recorded them", () => {
    const at = (t: number, id: string) => affected(replay.at(T0 + t, "observed").state, id);
    expect(replay.at(T0 + 1_249_999, "observed").state.incidents.size).toBe(0);
    expect(replay.at(T0 + 2_399_999, "observed").state.incidents.has("inc-1")).toBe(false);
    expect(at(2_401_000, "inc-1")).toEqual(["001", "003", "005"]);
    expect(at(2_499_000, "inc-2")).toEqual(["003", "005", "007"]);
    expect(at(2_521_000, "inc-2")).toEqual(["003", "005"]);
    expect(at(2_401_000, "inc-3")).toEqual(["002", "003", "006"]);
    expect(at(2_641_000, "inc-3")).toEqual([]);
    expect(affected(replay.at(replay.from, "hindsight").state, "inc-1")).toEqual(["001", "003", "005"]);
  });

  it("leads every marked car to its line in the record and to a visit", () => {
    for (const { id, cars } of rowsOf(replay.all)) {
      for (const car of cars.filter((c) => c.status === "affected-candidate")) {
        const line = JSON.parse(read(`replay/sources/${car.origin.file}`).split("\n")[car.origin.line - 1]!) as { key: object; value: { body: { status: string } } };
        expect(line.key).toMatchObject({ incidentId: id, unitId: car.unit });
        expect(line.value.body.status).toBe(car.status);
        expect(car.visit).toMatchObject({ unit: car.unit, station: "synthetic-site:line2:station1" });
      }
    }
  });

  it("ends on a slider step at which every event has arrived", () => {
    expect((replay.to - replay.from) % STEP).toBe(0);
    expect(replay.at(replay.to, "observed").state).toEqual(replay.all);
  });

  it("refuses lines that it cannot read or that are out of order", () => {
    const lines = read("public/replay/line2.jsonl").trim().split("\n");
    expect(() => parseEvents([...lines].reverse().join("\n"))).toThrow("순서");
    expect(() => parseEvents(lines[0]!.replace("visit.arrived", "visit.guessed"))).toThrow("읽을 수 없습니다");
    expect(() => parseEvents("")).toThrow("순서");
  });
});

describe("the two commands", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
  const events = parseEvents(read("public/replay/command.jsonl"));
  const replay = new Replay(events);
  const [blocked, ordered] = [...replay.all.commands.values()] as [Command, Command];
  const [refused, reserved, applied] = [blocked.answers[0]!, ordered.answers[0]!, ordered.answers[1]!];
  const flight = (t: number) => flightAt(replay.at(t, "observed").state, t);

  it("gives the same at any moment as playing up to it", () => {
    for (let t = replay.to; t >= replay.from; t -= 700) {
      const state = emptyState();
      for (const e of events.filter((e) => e.known <= t)) apply(state, e);
      expect(replay.at(t, "observed").state).toEqual(state);
    }
  });

  it("stops the command without a work order at the boundary, for the reason Heimdall wrote", () => {
    expect(flight(blocked.sent - 1)).toBeNull();
    expect(flight(blocked.sent + LEG / 2)).toMatchObject({ along: 0.25, mark: "sent" });
    // Before the answer it waits; what the answer will be is not shown.
    expect(flight(refused.at - 1)).toMatchObject({ along: 0.5, mark: "sent" });
    for (let t = refused.at; t < ordered.sent; t += 500) expect(flight(t)).toEqual({ along: 0.5, mark: "denied", text: "TP-17 막힘: 작업지시 없음" });
    const line = JSON.parse(read("replay/sources-command/commands.jsonl").split("\n")[refused.origin.line - 1]!) as { event: { cmdId: string; reason: string } };
    expect(line.event).toMatchObject({ cmdId: blocked.id, reason: refused.reason });
  });

  it("lets the ordered command through only after Heimdall reserved and applied it", () => {
    expect(flight(reserved.at)).toMatchObject({ along: 0.5, mark: "sent" });
    expect(flight(applied.at + LEG / 2)).toMatchObject({ along: 0.75, mark: "applied" });
    expect(flight(applied.at + LEG)).toMatchObject({ along: 1, text: "TP-17 적용됨" });
  });

  it("shows the tool running with its old program until the order is applied", () => {
    for (let t = refused.at; t < reserved.at; t += 500) expect(replay.at(t, "observed").state.tool).toMatchObject({ running: true, selected: "TP-10", selections: 0 });
    expect(replay.at(applied.at + 2000, "observed").state.tool).toMatchObject({ running: true, selected: "TP-17", selections: 1 });
  });

  it("shows a reason it has no words for as Heimdall wrote it", () => {
    const state = replay.at(refused.at, "observed").state;
    const commands = new Map([[blocked.id, { ...blocked, answers: [{ ...refused, reason: "command.new.code: detail" }] }]]);
    expect(flightAt({ ...state, commands }, refused.at)!.text).toBe("TP-17 막힘: command.new.code");
  });

  it("refuses an answer to a command that was never sent", () => {
    const answer = events.find((e) => e.kind === "command.recorded")!;
    expect(() => apply(emptyState(), answer)).toThrow("보낸 기록이 없는");
  });
});

describe("cars on the line", () => {
  const part = (name: string) => new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name }));
  const [car, body, skid] = [new Group(), new Group(), new Group()];
  body.userData.state = "doors-off";
  car.add(body.add(part("Paint"), part("Glass")));
  skid.add(part("Steel"));
  const fleet = new Fleet(car, skid, ["A", "B"], { skid: 0.4, body: 0.6 });
  const drawn = fleet.group.children as InstancedMesh[];
  const at = (mesh: InstancedMesh, i: number) => { const m = new Matrix4(); mesh.getMatrixAt(i, m); return new Vector3().setFromMatrixPosition(m).toArray().map((v) => +v.toFixed(3)); };
  const paintOf = (i: number) => [...drawn[0]!.instanceColor!.array.slice(3 * i, 3 * i + 3)];

  it("puts each body on its skid", () => {
    fleet.place([{ unit: "A", x: 1, z: 0 }, { unit: "B", x: 7, z: 0 }]);
    expect(drawn.map((m) => m.count)).toEqual([2, 2, 2]);
    expect(drawn.map((m) => at(m, 1))).toEqual([[7, 0.6, 0], [7, 0.6, 0], [7, 0.4, 0]]);
  });

  it("keeps the colour of a car when another one leaves", () => {
    fleet.place([{ unit: "A", x: 1, z: 0 }, { unit: "B", x: 7, z: 0 }]);
    const b = paintOf(1);
    fleet.place([{ unit: "B", x: 8, z: 0 }]);
    expect(drawn.map((m) => m.count)).toEqual([1, 1, 1]);
    expect(paintOf(0)).toEqual(b);
  });
});

describe("labels", () => {
  const label = (x: number, more: Partial<Label> = {}): Label => ({ mark: "match", selected: false, x, y: 100, width: 80, height: 24, depth: 10, ...more });
  const shown = (labels: Label[]) => [...fitting(labels, 4000, 200)].sort((a, b) => a - b);

  it("shows at most twelve, and what needs attention before what is near", () => {
    const many = Array.from({ length: 30 }, (_, i) => label(50 + 100 * i, { depth: i + 1 }));
    many[29] = label(2950, { mark: "problem", depth: 90 });
    many[28] = label(2850, { selected: true, depth: 80 });
    expect(shown(many)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 28, 29]);
  });

  it("never puts one on top of another", () => {
    expect(shown([label(100), label(150, { mark: "problem", depth: 20 }), label(240)])).toEqual([1, 2]);
  });

  it("leaves out what is behind the camera or outside the picture", () => {
    expect(shown([label(100, { depth: -3 }), label(-20), label(300, { y: 260 }), label(500)])).toEqual([3]);
  });
});

describe("camera stops", () => {
  it("has four stops, all of them known views", () => {
    expect(Object.keys(STOPS)).toHaveLength(4);
    for (const name of Object.keys(STOPS)) expect(nameIn(`#view=${name}`)).toBe(name);
  });

  it("falls back to the whole line", () => {
    for (const hash of ["", "#view=nowhere", "#view=constructor", "#other"]) expect(nameIn(hash)).toBe("line");
  });
});

describe("car bodies", () => {
  const model = new Group();
  for (const state of ["painted", "finished"]) {
    const part = new Group();
    part.userData.state = state;
    part.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: "Paint" })), new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: "Glass" })));
    model.add(part);
  }
  const at = (state: string, x: number) => ({ state, position: [x, 1, 2] as [number, number, number], color: [0.1, 0.2, 0.3] as [number, number, number] });

  it("draws every body of a state together, where and in the colour the list says", () => {
    const meshes = placeBodies(model, [at("painted", 3), at("painted", 7)]).children as InstancedMesh[];
    expect(meshes.map((m) => m.count)).toEqual([2, 2]);
    const matrix = new Matrix4();
    meshes[0]!.getMatrixAt(1, matrix);
    expect(new Vector3().setFromMatrixPosition(matrix).toArray()).toEqual([7, 1, 2]);
    expect([...meshes[0]!.instanceColor!.array.slice(3)].map((v) => +v.toFixed(2))).toEqual([0.1, 0.2, 0.3]);
    expect(meshes[1]!.instanceColor).toBeNull();
  });

  it("uses only states the model has", () => {
    const states = readFileSync(new URL("../scene/car.py", import.meta.url), "utf8");
    const bodies = (JSON.parse(readFileSync(new URL("../public/hall/hall.json", import.meta.url), "utf8")) as HallIndex).bodies;
    expect(bodies.length).toBeGreaterThan(0);
    for (const { state } of bodies) expect(states).toContain(`"${state}": (`);
  });
});

describe("files that are not what they should be", () => {
  it.each<[string, (r: any) => void]>([
    ["kind", (r) => { r.kind = "other"; }], ["rule version", (r) => { r.ruleVersion = "1.0.0"; }],
    ["exit code", (r) => { r.exitCode = 3; }], ["a match with findings", (r) => { r.exitCode = 0; }],
    ["unknown status", (r) => { r.equipment[0].status = "fine"; }], ["prim paths", (r) => { r.equipment[0].primPaths = "/World"; }],
    ["definitions", (r) => { r.equipment[0].currentDefinitions = [{}]; }], ["head time", (r) => { r.head.expires = "soon"; }],
    ["findings", (r) => { r.findings = null; }], ["current", (r) => { delete r.current; }],
  ])("refuses a report with a wrong %s", (_, change) => {
    expect(() => report(change)).toThrow("판정 파일");
  });

  it("refuses text that is not JSON and bytes that are not .usda", () => {
    expect(() => parseReport("{")).toThrow("판정 파일");
    expect(() => openScene(new TextEncoder().encode("PXR-USDC"))).toThrow(".usda");
    expect(() => openScene(new Uint8Array([0x23, 0xff]))).toThrow();
  });
});
