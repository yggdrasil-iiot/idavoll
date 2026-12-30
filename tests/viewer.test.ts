// Real files throughout: the example scene and the reports check_binding wrote for it.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { BoxGeometry, Group, type InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Texture, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { type Report, headline, parseReport, sha256, together, viewOf } from "../src/report";
import * as ending from "../src/ending";
import * as making from "../src/making";
import * as painting from "../src/painting";
import { STORY, answerAt, assemblyResult, between, doingAt, doorRows, doorsAt, partsAt, piecesOf, recordOf, standingOf as standingIn, tripsOf, workAt as workAtStop } from "../src/assembly";
import { Fleet, Pieces, placeBodies } from "../src/cars";
import { type Label, fitting } from "../src/labels";
import ways from "../src/services.json";
import { READERS, SERVICES, type ServiceId, WAYS, WAY_IDS, gateLink, litBy, waysOf } from "../src/services";
import { type Flow, STAY as LIT, flowAt } from "../src/flow";
import { LEAD, STAY, stopsIn } from "../src/guide";
import { LEG, commandHappenings, commandResult, flightAt, reasonText, wholeRecord } from "../src/commands";
import { definitionResult, releaseResult } from "../src/definition";
import { type Beat, LATE, standingOf, wordsOf } from "../src/live";
import { eventsOf, phaseOf, spans, storyRows } from "../src/story";
import { entriesOf, eventAt, tagResult, tagsOf, valueText } from "../src/tags";
import { incidentResult, rowsOf } from "../src/incidents";
import { blockedNow, driftResult, laneNotes, lanesOf } from "../src/drift";
import { type Attempt, dotsOf, holdHappenings, holdResult, isBack, openAttempt, sentSince, spansOf } from "../src/hold";
import { peersOf, requestAt, trafficResult, undeclared } from "../src/traffic";
import { GROUPS, SCENES, SCENE_IDS, addressOf, isScene, sceneIn } from "../src/scenes";
import { type Command, type Mode, Replay, STEP, type State, apply, emptyState, parseEvents, rulingKey } from "../src/replay";
import { Store, carriageAt, clearSkids, spotOf, storeRows } from "../src/store";
import { nameOf } from "../src/names";
import { PROCESSES, bodiesIn, carsInHall, cellsOf, doing, journeys, plantResult, processAt, stayAt, whereAt, nextWork, stepsOf } from "../src/plant";
import { jointRows, jointsOf, noteAt, summaryOf } from "../src/joints";
import { SILENT, holesOf, runsOf, signalHappenings, signalNote, signalResult } from "../src/signal";
import { partsOf, stopsOf, workAt } from "../src/object";
import { ASSEMBLY_STOPS, BODY_STOPS, ENDING_STOPS, PAINT_STOPS, SHOP_STOPS, SHOP_VIEWS, STOPS, VIEWS, nameIn } from "../src/views";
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
    expect(headline(good(), view(good()), 0)).toEqual(["match", "비교한 설비가 모두 승인된 내용과 일치합니다"]);
    const [mark, title] = headline(good(), view(good()), 1);
    expect(mark).toBe("unknown");
    expect(title).toContain("표시 미완료");
  });

  it("still reports a problem first when a prim is not drawn", () => {
    expect(headline(report(), view(report()), 1)).toEqual(["problem", "설비 1대가 승인된 내용과 다릅니다"]);
  });
});

describe("the headline of several layers", () => {
  it("is the worst of them, and hides no other problem", () => {
    expect(together([["match", "a"], ["match", "a"]])).toEqual(["match", ["a"]]);
    expect(together([["match", "a"], ["unknown", "b"]])).toEqual(["unknown", ["b"]]);
    expect(together([["unknown", "b"], ["match", "a"], ["problem", "c"], ["problem", "d"]])).toEqual(["problem", ["c", "d", "b"]]);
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

  it("gives a tinted machine its light without its own colours, and leaves the machine that shares its shape", async () => {
    const [root, untouched] = [await openHall(glb), await openHall(glb)];
    paint(root, view(report()).rows, findExported);
    const vertexColors = (from: Object3D, path: string) => {
      const out: number[][] = [];
      findExported(from, path)!.traverse((o) => {
        const color = (o as Mesh).geometry?.getAttribute("color");
        if (color) out.push(Array.from({ length: color.count * 4 }, (_, i) => (i % 4 < color.itemSize ? color.getComponent(Math.floor(i / 4), i % 4) : 1)));
      });
      return out;
    };
    const [now, before] = [vertexColors(root, TOOL2), vertexColors(untouched, TOOL2)];
    expect(before.length).toBeGreaterThan(0);
    now.forEach((colors, i) => colors.forEach((c, j) => { if (j % 4 < 3) expect(c).toBeCloseTo(before[i]![j - (j % 4) + 3]!, 5); }));
    expect(now).not.toEqual(before);
    const other = TOOL2.replace(/2$/, "1");
    expect(vertexColors(root, other)).toEqual(vertexColors(untouched, other));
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
        const line = JSON.parse(read(`replay/sources/${car.rulings.at(-1)!.origin.file}`).split("\n")[car.rulings.at(-1)!.origin.line - 1]!) as { key: object; value: { body: { status: string } } };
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

describe("what a verdict rests on", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
  const source = (path: string) => read(`replay/sources-cell/${path}`);
  const digest = (text: string) => createHash("sha256").update(text).digest("hex");
  const replay = new Replay(parseEvents(read("public/replay/cell.jsonl")));
  const rulings = [...replay.all.rulings.values()].flat();
  const basis = new Map(source("basis.jsonl").trim().split("\n").map((l) => JSON.parse(l) as { line: number; row: { value: { body: { visitRef: { arrivalEventId: string } }; bodyDigest: string } } }).map((b) => [b.line, b.row.value]));

  it("has no link that is not in the products' files", () => {
    const journal = source("judged/journals/forseti.affected/0.jsonl").split("\n");
    expect(rulings).not.toHaveLength(0);
    for (const r of rulings) {
      const written = (JSON.parse(journal[r.origin.line - 1]!) as { value: { body: { basis: { bodyDigest: string; visitRef: { arrivalEventId: string } }[] }; envelope: { pins: { job: { runId: string } } } } }).value;
      expect(r.works!.map((w) => [w.visit, w.sha256])).toEqual(written.body.basis.map((b) => [b.visitRef.arrivalEventId, b.bodyDigest]));
      expect(r.runId).toBe(written.envelope.pins.job.runId);
      for (const w of r.works!) expect(basis.get(w.line)!.bodyDigest).toBe(w.sha256);
      for (const w of r.works!) expect(replay.all.visits.has(w.visit)).toBe(true);
    }
    const [run] = [...replay.all.judgings.values()];
    for (const named of [...run!.definitions, ...run!.rules, run!.release]) expect(digest(source(named.file))).toBe(named.sha256);
    expect(digest(source(run!.captured.file))).toBe(run!.captured.sha256);
  });

  it("knows the run only once it has ended, and always with hindsight", () => {
    expect(replay.at(replay.to, "observed").state.judgings.size).toBe(1);
    expect(replay.at(Math.max(...rulings.map((r) => r.known)), "observed").state.judgings.size).toBe(0);
    expect(replay.at(replay.from, "hindsight").state.judgings.size).toBe(1);
  });

  it("leaves a basis that is empty empty", () => {
    const last = replay.all.rulings.get(rulingKey("inc-tool-check", "UNIT0000000000001"))!;
    expect(last.map((r) => [r.status, r.works!.length])).toEqual([["affected-candidate", 1], ["not-affected-within-scope", 0]]);
  });
});

describe("the three commands", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
  const events = parseEvents(read("public/replay/cell.jsonl"));
  const replay = new Replay(events);
  const [blocked, mismatched, ordered] = [...replay.all.commands.values()] as [Command, Command, Command];
  const [refused, other, reserved, applied] = [blocked.answers[0]!, mismatched.answers[0]!, ordered.answers[0]!, ordered.answers[1]!];
  const flight = (t: number) => flightAt(replay.at(t, "observed").state, t);

  it("gives the same at any moment as playing up to it", () => {
    for (let t = replay.to; t >= replay.from; t -= 5_000) {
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
    for (let t = refused.at; t < mismatched.sent; t += 500) expect(flight(t)).toEqual({ along: 0.5, mark: "denied", text: "TP-17 막힘: 작업지시 없음" });
    const line = JSON.parse(read(`replay/sources-cell/${refused.origin.file}`).split("\n")[refused.origin.line - 1]!) as { event: { cmdId: string; reason: string } };
    expect(line.event).toMatchObject({ cmdId: blocked.id, reason: refused.reason });
  });

  it("stops the program of another car model, although the permit is real", () => {
    expect([mismatched.value, mismatched.orderId]).toEqual(["TP-10", ordered.orderId]);
    for (let t = other.at; t < ordered.sent; t += 500) expect(flight(t)).toEqual({ along: 0.5, mark: "denied", text: "TP-10 막힘: 작업지시와 다른 프로그램" });
  });

  it("knows the car models before the first car arrives, and starts with that arrival", () => {
    expect(replay.at(replay.from, "observed").state.bodies.get("UNIT0000000000001")).toEqual({ model: "suv" });
    expect(replay.from).toBeGreaterThan(events[0]!.at);
  });

  it("lets the ordered command through only after Heimdall reserved and applied it", () => {
    expect(flight(reserved.at)!.mark).toBe("sent");
    expect(flight(reserved.at)!.along).toBeCloseTo(0.5, 2);
    expect(flight(applied.at + LEG / 2)).toMatchObject({ along: 0.75, mark: "applied" });
    expect(flight(applied.at + LEG)).toMatchObject({ along: 1, text: "TP-17 적용됨" });
  });

  it("shows the tool with its old program until the order is applied", () => {
    const read = (t: number) => commandResult(replay.at(t, "observed").state).facts!.find((f) => f.term === "설비에서 읽은 것");
    for (let t = refused.at; t < reserved.at; t += 500) expect(read(t)).toMatchObject({ value: "TP-10", note: "선택이 바뀐 횟수 0" });
    expect(read(applied.at + 2000)).toMatchObject({ value: "TP-17", note: "선택이 바뀐 횟수 1" });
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

describe("the panel", () => {
  const read = (name: string) => new Replay(parseEvents(readFileSync(new URL(`../public/replay/${name}.jsonl`, import.meta.url), "utf-8")));

  it("tells two refused commands and an applied one, each with the line it is written in", () => {
    const { all } = read("cell");
    const rows = commandHappenings(all);
    expect(wholeRecord(all)).toBe("기록 전체: 막힘 2건, 적용 1건");
    expect(rows.filter((r) => r.key.length > 20).map((r) => [r.title, r.state, r.tone, r.text])).toEqual([
      ["TP-17 선택 요청", "적용됨", "pass", ""], ["TP-10 선택 요청", "막힘", "stop", "작업지시와 다른 프로그램"], ["TP-17 선택 요청", "막힘", "stop", "작업지시 없음"]]);
    for (const row of rows) expect(Object.fromEntries(row.proof)["원본"]).toMatch(/^(ledger\/\S+|sindri\/permits)\.jsonl \d+번째 줄$/);
  });

  it("puts what was asked, permitted and read side by side at the second refusal", () => {
    const replay = read("cell");
    const second = [...replay.all.commands.values()][1]!;
    const { subject, title, text, tone, facts } = commandResult(replay.at(second.answers[0]!.at, "observed").state);
    expect([subject, title, text, tone]).toEqual(["체결기 nutrunner1 · 차량 001", "TP-10 선택이 막혔습니다", "이 차의 작업지시는 TP-17입니다.", "stop"]);
    expect(facts!.map((f) => [f.term, f.value])).toEqual([["요청한 것", "TP-10"], ["허가받은 것", "TP-17"], ["설비에서 읽은 것", "TP-10"]]);
  });

  it("counts the cars that may be affected, and keeps every verdict on the way there", () => {
    const { all } = read("line2");
    const rows = rowsOf(all);
    const two = rows.find((r) => r.id === "inc-2")!;
    expect(incidentResult(two).title).toBe("차량 2대가 영향 후보입니다");
    expect(two.cars.find((c) => c.unit.endsWith("007"))!.rulings.map((r) => r.status)).toEqual(
      ["insufficient-evidence", "insufficient-evidence", "affected-candidate", "not-affected-within-scope"]);
    expect(incidentResult(rowsOf(read("plant").all).find((r) => r.id === "robot1")!).title).toBe("차량 3대가 영향 후보입니다");
  });

  it("tells the undeclared requests and the lane that differs", () => {
    expect(trafficResult(read("traffic").all).title).toBe("선언에 없는 요청 3건을 찾았습니다");
    const drift = read("drift");
    const found = drift.all.twin.answers.find((a) => a.findings.length)!;
    expect(driftResult(drift.at(found.at, "observed").state)).toMatchObject({ tone: "stop", title: "pbs-lane3의 상태가 트윈과 다릅니다" });
    expect(driftResult(drift.all)).toMatchObject({ tone: "pass", title: "보관 레인 4개가 트윈이 아는 상태와 같습니다" });
  });

  it("names the changed limit and the equipment made for the old one", () => {
    expect(definitionResult(JSON.parse(text("revised-change.json"))).title).toBe("토크 상한이 바뀌어 설비 1대가 옛 정의에 맞춰져 있습니다");
  });
});

describe("the history of a tag", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
  const events = parseEvents(read("public/replay/cell.jsonl"));
  const replay = new Replay(events);
  const at = (t: number) => replay.at(t, "observed").state;
  const tag = (metric: string, t = replay.to) => tagsOf(at(t), "nutrunner1").find((x) => x.metric === metric)!;
  const program = tag("SelectedJoiningProcessId");
  const [refused, mismatched, applied] = [program.commands[0]!, program.commands[1]!, program.commands[2]!];
  const [ordered, alone] = [program.changes[0]!, program.changes[1]!];

  it("has the value and the definition from before the first car", () => {
    expect(tag("SelectedJoiningProcessId", replay.from)).toMatchObject({ release: "line2-joining 1.0.0", judged: true, changes: [], commands: [] });
  });

  it("says what Bifrost's history says of each entry", () => {
    const own = read("replay/sources-cell/history/history.jsonl").trim().split("\n").map((l) => JSON.parse(l) as { type: string; subject: string; data: { verdict: string } })
      .filter((e) => e.type.endsWith(".change") && e.subject.endsWith("SelectedJoiningProcessId"));
    expect(program.changes.map((c) => c.verdict)).toEqual(own.map((e) => e.data.verdict));
    expect(entriesOf(program).map((e) => [e.mark, e.title])).toEqual([
      ["unrecorded", "TP-17 → TP-10"], ["explained", "TP-10 → TP-17"], ["explained", "쓰기 명령 TP-17"], ["denied", "쓰기 명령 TP-10"], ["denied", "쓰기 명령 TP-17"], ["plain", "처음 읽은 값 TP-10"],
    ]);
    expect(ordered.cmdId).toBe(applied.cmdId);
    expect(alone.cmdId).toBeUndefined();
  });

  it("tells the values before and after the command, and why the other was refused", () => {
    const [, , write, other, denied] = entriesOf(program);
    expect(write!.facts[0]).toBe("쓰기 직전 값 TP-10, 쓴 뒤 확인한 값 TP-17");
    expect(other!.facts[0]).toBe("이유: 작업지시와 다른 프로그램");
    expect(denied!.facts[0]).toBe("이유: 작업지시 없음");
  });

  it("knows nothing that had not arrived by then", () => {
    expect(entriesOf(tag("SelectedJoiningProcessId", refused.at - 1)).map((e) => e.mark)).toEqual(["plain"]);
    expect(mismatched.outcome).toBe("denied");
    expect(tag("SelectedJoiningProcessId", alone.at - 1).changes).toHaveLength(1);
    expect(tag("SelectedJoiningProcessId", alone.at).readings.at(-1)!.value).toBe("TP-10");
  });

  it("does not judge the torque, which changes by itself", () => {
    const torque = tag("Torque");
    expect(torque.judged).toBe(false);
    expect(torque.changes.length).toBeGreaterThan(5);
    expect(entriesOf(torque).every((e) => e.mark === "plain" && !e.facts.length)).toBe(true);
    expect(valueText(torque, "45.0")).toBe(valueText(torque, "45"));
  });

  it("draws the change at the tool, without a way through the boundary, and goes back to the command before it", () => {
    expect(eventAt(at(alone.at), alone.at)).toEqual({ along: 1, mark: "sent", text: "TP-17 → TP-10" });
    expect(eventAt(replay.at(alone.at, "hindsight").state, alone.at)).toEqual({ along: 1, mark: "unrecorded", text: "TP-17 → TP-10: 원장에 없음" });
    expect(eventAt(at(alone.at - 1), alone.at - 1)).toMatchObject({ along: 1, mark: "applied" });
    expect(eventAt(at(refused.at), refused.at)!.mark).toBe("denied");
  });

  it("shows the change when it was read, and what Bifrost made of it only with hindsight", () => {
    const state = (t: number) => (entriesOf(tag("SelectedJoiningProcessId", t))[0]!);
    expect(events.filter((e) => e.kind === "tag.judged").every((e) => e.known > alone.at)).toBe(true);
    expect(state(alone.at)).toMatchObject({ title: "TP-17 → TP-10", state: "판정 전" });
    expect(tagResult(at(alone.at))).toMatchObject({ by: "당시 관측", tone: "unknown", title: "값이 바뀌었습니다: TP-17 → TP-10" });
    expect(tagResult(replay.at(alone.at, "hindsight").state)).toMatchObject({ tone: "affected", title: "원장에 없는 변경: TP-17 → TP-10" });
    expect(tagResult(replay.at(alone.at - 1, "hindsight").state).title).toBe("TP-17 선택이 적용됐습니다");
  });

  it("says why a change is not decided", () => {
    const [first] = entriesOf({ ...program, changes: [{ ...alone, verdict: "undecided", reason: "ledger-incomplete" }] });
    expect(first).toMatchObject({ mark: "undecided", state: "판정 불가" });
    expect(first!.facts[1]).toBe("원장에 결과가 없음");
  });

  it("refuses an entry of a tag that the release does not define", () => {
    expect(() => apply(emptyState(), events.find((e) => e.kind === "tag.read")!)).toThrow("정의가 없는 태그");
  });
});

describe("one run as one list", () => {
  const replay = new Replay(parseEvents(readFileSync(new URL("../public/replay/cell.jsonl", import.meta.url), "utf-8")));
  const rows = (t: number, mode: Mode = "observed") => storyRows(replay.at(t, mode).state, t);
  const all = storyRows(replay.all, replay.to);
  const main = [...all].reverse().filter((r) => r.mark !== undefined);

  it("goes from the refused commands to the last verdict", () => {
    expect(main.map((r) => [r.title, r.state])).toEqual([
      ["TP-17 선택 요청", "막힘"], ["TP-10 선택 요청", "막힘"], ["TP-17 선택 요청", "적용됨"], ["설비 값 TP-17 → TP-10", "원장에 없는 변경"],
      ["nutrunner1 점검 불합격 접수", "개정 1"], ["차량 판정", "영향 후보 001"], ["의심 구간 변경", "개정 2"], ["차량 판정", "영향 후보 003"]]);
    expect(main.at(-1)!.text).toBe("조사 범위 내 영향 없음 001, 002");
    expect(all.filter((r) => /도착|출발/.test(r.title))).toHaveLength(6);
  });

  it("shows first what happened last", () => {
    for (const [i, phase] of (["command", "command", "command", "change", "incident", "incident", "incident", "incident"] as const).entries()) {
      for (const mode of ["observed", "hindsight"] as const) expect(phaseOf(rows(main[i]!.mark!, mode))).toBe(phase);
    }
  });

  it("tells nothing that comes later, in both modes", () => {
    for (let t = replay.from; t <= replay.to; t += 1000) for (const mode of ["observed", "hindsight"] as const) expect(rows(t, mode).every((r) => r.at <= t)).toBe(true);
  });

  it("does not say before the end of the run that the change is not in the ledger", () => {
    const change = main[3]!.at;
    expect(rows(change)[0]).toMatchObject({ state: "판정 전", tone: "unknown" });
    expect(rows(change, "hindsight")[0]).toMatchObject({ state: "원장에 없는 변경", tone: "affected" });
    expect(rows(replay.to).find((r) => r.phase === "change")!.state).toBe("원장에 없는 변경");
  });

  it("steps through the events in order, each of them once", () => {
    const events = eventsOf(all);
    expect(events).toHaveLength(8);
    expect(events).toEqual([...new Set(events)].sort((a, b) => a - b));
  });

  it("leads every line to the file and the line it is written in", () => {
    for (const row of all) {
      const [, file, lines] = /^(\S+) ([\d, ~]+)번째 줄$/.exec(Object.fromEntries(row.proof)["원본"]!)!;
      const written = readFileSync(new URL(`../replay/sources-cell/${file}`, import.meta.url), "utf-8").split("\n");
      for (const n of lines!.split(", ").flatMap((span) => { const [a, b = a] = span.split("~").map(Number); return Array.from({ length: b! - a! + 1 }, (_, i) => a! + i); })) expect(written[+n - 1]).toBeTruthy();
    }
  });
});

describe("cars on the line", () => {
  const part = (name: string) => new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name }));
  const [car, body, skid] = [new Group(), new Group(), new Group()];
  body.userData.state = "doors-off";
  car.add(body.add(part("Paint"), part("Glass")));
  skid.add(part("Steel"));
  const painted = new Group();
  painted.userData.state = "painted";
  car.add(painted.add(part("Paint")));
  const fleet = new Fleet(skid, ["A", "B"], 0.4);
  fleet.add("sedan", car, 0.6);
  const all = fleet.group.children as InstancedMesh[];
  // First the skid, then the painted shell, then the two parts of the body without doors.
  const drawn = [all[2]!, all[3]!, all[0]!];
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

describe("cars of two models", () => {
  const model = () => {
    const car = new Group();
    for (const state of ["painted", "doors-off"]) {
      const part = new Group();
      part.userData.state = state;
      car.add(part.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: "Paint" }))));
    }
    return car;
  };
  const skid = new Group().add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: "Steel" })));
  const fleet = new Fleet(skid, ["A", "B"], 0.4);
  const counts = () => (fleet.group.children as InstancedMesh[]).map((m) => (m.visible ? m.count : 0));
  const cars = [{ unit: "A", x: 1, z: 0, model: "sedan", state: "painted" as const }, { unit: "B", x: 7, z: 0, lift: 1, model: "suv", colour: "blue" }];

  it("shows a car whose model has not come yet as an empty skid", () => {
    fleet.add("sedan", model(), 0.6);
    fleet.place(cars);
    expect(counts()).toEqual([2, 1, 0]);
  });

  it("draws each model at its own height, lifted with its skid", () => {
    fleet.add("suv", model(), 0.5);
    fleet.place(cars);
    expect(counts()).toEqual([2, 1, 0, 0, 1]);
    const height = (mesh: number, i: number) => { const m = new Matrix4(); (fleet.group.children[mesh] as InstancedMesh).getMatrixAt(i, m); return new Vector3().setFromMatrixPosition(m).y; };
    expect([height(0, 0), height(0, 1), height(1, 0), height(4, 0)].map((v) => +v.toFixed(3))).toEqual([0.4, 1.4, 0.6, 1.5]);
  });
});

describe("the painted body store", async () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
  const events = parseEvents(read("public/replay/store.jsonl"));
  const replay = new Replay(events);
  const index = JSON.parse(read("public/hall/hall.json")) as HallIndex;
  const root = await openHall(new Uint8Array(readFileSync(new URL("../public/hall/hall.glb", import.meta.url))));
  for (const { equipmentInstanceId, primPath } of index.bindings.flatMap((b) => b.equipment)) findExported(root, primPath)!.userData.equipment = equipmentInstanceId;
  const store = new Store(root);
  const { floor } = store;
  const visits = [...replay.all.visits.values()];
  const lanes = visits.filter((v) => v.station.includes("lane"));
  const [CAR, HALF] = [4.3, 500]; // no body is longer than 4.3 m; two moments a second
  const moments = Array.from({ length: (replay.to - replay.from) / HALF }, (_, i) => replay.from + 1000 + i * HALF);
  const spotsAt = (t: number) => replay.at(t, "hindsight").cars.flatMap((car) => { const s = spotOf(floor, visits, car, t); return s ? [{ unit: car.unit, ...s }] : []; });

  it("was recorded with the release that both layers were judged against", () => {
    const { origin } = JSON.parse(read("public/replay/store.manifest.json")) as { origin: { release: object } };
    for (const name of ["store-line2-cell.json", "store-pbs-exit.json"]) expect(report(undefined, name).current).toEqual(origin.release);
  });

  it("takes its measures from the lanes of the hall", () => {
    expect([...floor.lanes.keys()].sort()).toEqual(["pbs-lane1", "pbs-lane2", "pbs-lane3", "pbs-lane4"]);
    expect([floor.pitch, floor.track, floor.lift.x, floor.lift.z].map((v) => +v.toFixed(2))).toEqual([4.55, -20.8, -16.1, 0]);
    for (const { exit } of floor.lanes.values()) expect(exit).toBeCloseTo(-25.275, 2);
  });

  it("lets a body leave only from the exit of its lane", () => {
    for (const v of lanes.filter((v) => v.leave! > replay.from + 1000)) {
      const spot = spotsAt(v.leave! - 1).find((s) => s.unit === v.unit)!;
      expect(spot.x).toBeCloseTo(floor.lanes.get(v.station.split(":").at(-1)!)!.exit, 3);
    }
  });

  it("never puts two bodies into one another", () => {
    for (const t of moments) {
      const spots = spotsAt(t);
      spots.forEach((a, i) => { for (const b of spots.slice(i + 1)) if (Math.abs(a.z - b.z) < 2) expect(Math.abs(a.x - b.x)).toBeGreaterThan(CAR); });
    }
  });

  it("moves no body by a jump from its lane to the lift", () => {
    const last = new Map<string, { x: number; z: number; lift: number }>();
    for (const t of moments) {
      for (const { unit, ...s } of spotsAt(t)) {
        const before = last.get(unit);
        if (before) expect(Math.hypot(s.x - before.x, s.z - before.z, s.lift - before.lift)).toBeLessThan(1.5);
        last.set(unit, s);
      }
    }
    expect(last.size).toBe(8);
  });

  it("has the carriage under every body that crosses, and brings it to the lane in time", () => {
    for (const lane of lanes) {
      const lift = visits.find((v) => v.unit === lane.unit && v.station.includes("lift"))!;
      const { z } = floor.lanes.get(lane.station.split(":").at(-1)!)!;
      expect(carriageAt(floor, visits, lane.leave! - 1)).toBeCloseTo(z, 1);
      for (let t = lane.leave!; t < lift.enter; t += 250) expect(carriageAt(floor, visits, t)).toBeCloseTo(spotsAt(t).find((s) => s.unit === lane.unit)!.z, 5);
    }
  });

  it("raises the lift only while a body stands on it", () => {
    const lift = visits.find((v) => v.station.includes("lift"))!;
    const height = (t: number) => spotsAt(t).find((s) => s.unit === lift.unit)!.lift;
    expect([height(lift.enter), height((lift.enter + lift.leave!) / 2)]).toEqual([0, 1.5]);
    expect(height(lift.leave! - 1)).toBeCloseTo(0, 3);
  });

  it("lists the cars in the order of assembly, with where they are", () => {
    const t = replay.from + 107_000;
    const { state, cars } = replay.at(t, "hindsight");
    const rows = storeRows(floor, state, cars, t);
    expect(rows.map((r) => +r.unit.slice(-3))).toEqual([2, 1, 4, 3, 6, 5, 8, 7]);
    expect(rows.map((r) => r.entered)).toEqual([2, 1, 4, 3, 6, 5, 8, 7]);
    expect(rows.slice(0, 3).map((r) => `${r.kind}, ${r.where}`)).toEqual(["SUV · 흰색, 스테이션 1", "세단 · 빨강, 리프트", "SUV · 파랑, 레인 3"]);
  });

  it("clears the skids below the standing bodies and leaves the others", () => {
    const skids = () => { let n = 0; root.traverse((o) => { if (o.name.startsWith("Skid") && (o as InstancedMesh).isInstancedMesh) n = Math.max(n, (o as InstancedMesh).count); }); return n; };
    const stored = index.bodies.filter((b) => b.state === "painted");
    expect(skids()).toBe(stored.length + 1);
    clearSkids(root, stored);
    expect(skids()).toBe(1);
  });
});

describe("the whole plant", async () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
  const replay = new Replay(parseEvents(read("public/replay/plant.jsonl")));
  const state = replay.all;
  const all = journeys(state);
  const at = (clock: string) => Date.parse(`2026-11-09T${clock}Z`);
  const SHOPS = { "press-shop": "press", "body-shop": "body", "paint-shop": "paint" } as const;

  it("begins with the first stroke of the press", () => {
    expect(replay.from).toBe(at("00:01:00"));
  });

  it("leads all eight cars through every process, never through two at once", () => {
    expect(all.map((j) => +j.unit.slice(-3))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (const { stays } of all) {
      expect([...new Set(stays.map((s) => s.process))]).toEqual(PROCESSES.map((p) => p.id));
      // A car may be built of panels from two coils; from the weld cell on there is one body.
      const body = stays.filter((s) => s.process !== "press");
      body.forEach((s, i) => { if (i) expect(s.from).toBeGreaterThanOrEqual(body[i - 1]!.to); });
    }
  });

  it("names the panels, the robots, the paint and the lane of a car", () => {
    expect(cellsOf(all[1]!, at("00:12:30")).map((c) => `${c.process} ${c.text} ${c.when}`)).toEqual(
      ["press A2·B1 done", "weld 1·3 now", "paint W1 before", "storage 2 before", "line 1·2·3 before"]);
  });

  it("counts the cars in each process, also one between two stations", () => {
    for (let t = replay.from; t < replay.to; t += 5000) {
      const steps = stepsOf(all, t, all[1]!.unit);
      const count = (id: string) => steps.find((s) => s.process.id === id)!.count;
      expect(count("weld")).toBe(bodiesIn("body-shop", state, t).length);
      expect(count("paint")).toBe(bodiesIn("paint-shop", state, t).length);
      // One on its way from the lift to the first station is in neither.
      const hall = carsInHall(state, t).filter((c) => !c.next || processAt(c.next) === processAt(c.station));
      expect(count("storage") + count("line")).toBe(hall.length);
      expect(steps.filter((s) => s.followed && s.process.id !== "press").length).toBeLessThanOrEqual(1);
    }
  });

  it("steps through the recorded work, of all cars or of one", () => {
    const walk = (followed: string | null) => {
      const found = [];
      for (let next = nextWork(all, 0, followed); next; next = nextWork(all, next.stay.from, followed)) found.push(next);
      return found;
    };
    const starts = (cars: typeof all) => new Set(cars.flatMap((j) => j.stays.filter((s) => !s.station.endsWith("pbs-lift1")).map((s) => s.from))).size;
    expect(walk(null)).toHaveLength(starts(all));
    expect(walk(null)[0]!.units.map((u) => +u.slice(-3))).toEqual([1, 2, 5, 7]);
    const second = walk(all[1]!.unit);
    expect(second).toHaveLength(starts([all[1]!]));
    expect(second.every((n) => n.units.join() === all[1]!.unit)).toBe(true);
  });

  it("has a name for every machine that is judged", () => {
    for (const id of ["line2-cell", "pbs-exit", ...Object.keys(SHOPS)]) for (const e of report(undefined, `plant-${id}.json`).equipment) expect(nameOf(e.equipmentInstanceId)).toMatch(/^[가-힣]/);
    expect(nameOf("weld-robot1")).toBe("용접 로봇 1");
    expect(nameOf("agv-7")).toBe("agv-7");
  });

  it("shows a body in a shop only while work on it is recorded", () => {
    expect(bodiesIn("body-shop", state, at("00:12:30")).map((b) => [+b.unit.slice(-3), b.state, b.model])).toEqual([[2, "welded", "suv"]]);
    for (const room of ["press-shop", "body-shop", "paint-shop"] as const) expect(bodiesIn(room, state, at("00:28:00"))).toEqual([]);
    for (let t = replay.from; t < replay.to; t += 1000) {
      const cars = [...bodiesIn("body-shop", state, t), ...bodiesIn("paint-shop", state, t), ...carsInHall(state, t)].map((c) => c.unit);
      expect(new Set(cars).size).toBe(cars.length);
    }
  });

  it("gives a body its colour when the coat has ended", () => {
    const seven = (clock: string) => bodiesIn("paint-shop", state, at(clock)).map((b) => [+b.unit.slice(-3), b.state, b.colour]);
    expect(seven("00:43:30")).toEqual([[7, "welded", undefined]]);
    expect(seven("00:47:30")).toEqual([[7, "painted", "red"]]);
  });

  it("draws no car on its way between two buildings", () => {
    const first = all[0]!.stays;
    const [paint, lane] = [first.findLast((s) => s.process === "paint")!, first.find((s) => s.process === "storage")!];
    expect(lane.from).toBeGreaterThan(paint.to);
    expect(carsInHall(state, (paint.to + lane.from) / 2).map((c) => c.unit)).not.toContain(all[0]!.unit);
    expect(stayAt(all[0]!, (paint.to + lane.from) / 2)).toBeNull();
  });

  it("calls a robot running exactly while it reported it", () => {
    const running = (clock: string) => [...doing(state, at(clock))].filter(([, note]) => note === "가동 중").map(([id]) => id).sort();
    expect(running("00:20:30")).toEqual(["weld-robot1", "weld-robot3", "weld-robot4"]);
    expect(running("00:20:02")).toEqual([]);
    expect(doing(state, at("00:01:30")).get("press-cell")).toBe("코일 C1 → 패널 A1·A2·A3·A4");
    expect(doing(state, at("00:39:30")).get("paint-booth")).toBe("빨강 도장 중 · 도료 R1·R2");
  });

  it("finds every recorded place in the building that shows it", async () => {
    const places = new Set([...state.works.map((w) => w.station), ...state.runs.map((r) => r.device), ...[...state.visits.values()].map((v) => v.station)].map((s) => s.split(":").at(-1)!));
    const drawn = new Set((JSON.parse(read("public/hall/hall.json")) as HallIndex).bindings.flatMap((b) => b.equipment.map((e) => e.equipmentInstanceId)));
    for (const [shop, layer] of Object.entries(SHOPS)) {
      const glb = new Uint8Array(readFileSync(new URL(`../public/shops/${shop}.glb`, import.meta.url)));
      const index = await checkHall(read(`public/shops/${shop}.json`), { [shop]: file(`${layer}.usda`) }, glb);
      const root = await openHall(glb);
      const rows = viewOf(report(undefined, `plant-${shop}.json`), await sha256(file(`${layer}.usda`)), new Date(report(undefined, `plant-${shop}.json`).head!.checkedAt)).rows;
      expect(paint(root, rows, findExported).absent).toEqual([]);
      for (const { equipmentInstanceId } of index.bindings.flatMap((b) => b.equipment)) drawn.add(equipmentInstanceId);
    }
    for (const place of places) expect(drawn).toContain(place);
    for (const { station } of state.works) expect(processAt(station)).not.toBeNull();
  });

  it("refuses the building of another layer", async () => {
    const glb = new Uint8Array(readFileSync(new URL("../public/shops/press-shop.glb", import.meta.url)));
    await expect(checkHall(read("public/shops/press-shop.json"), { "press-shop": file("paint.usda") }, glb)).rejects.toThrow("결속 레이어");
  });

  it("judges all five layers against one release", () => {
    const current = ["line2-cell", "pbs-exit", ...Object.keys(SHOPS)].map((id) => report(undefined, `plant-${id}.json`)).map((r) => [r.exitCode, r.current!.version]);
    expect(current).toEqual(Array(5).fill([0, "1.4.0"]));
  });
});

describe("the quality incident in the whole plant", () => {
  const replay = new Replay(parseEvents(readFileSync(new URL("../public/replay/plant.jsonl", import.meta.url), "utf-8")));
  const incident = replay.all.incidents.get("robot1")!.at(-1)!;
  const [row] = rowsOf(replay.all);

  it("lists the three cars that the robot worked on before the three that were only in the cell", () => {
    expect(row!.cars.map((c) => [+c.unit.slice(-3), c.status])).toEqual([
      [2, "affected-candidate"], [4, "affected-candidate"], [6, "affected-candidate"],
      [3, "not-affected-within-scope"], [5, "not-affected-within-scope"], [7, "not-affected-within-scope"]]);
  });

  it("goes back to a time at which the robot was running on that car", () => {
    for (const { unit, visit, status } of row!.cars) {
      const at = visit!.enter + 5000;
      expect(bodiesIn("body-shop", replay.all, at).map((b) => b.unit)).toEqual([unit]);
      // The robot worked on car 7 too, but after the time under suspicion.
      expect(doing(replay.all, at).has("weld-robot1") && at <= incident.suspectTo!).toBe(status === "affected-candidate");
    }
  });

  it("says where each car was when the incident was reported", () => {
    const all = journeys(replay.all);
    expect(all.map((j) => whereAt(j, incident.known))).toEqual(
      ["조립을 마침", "조립을 마침", "스테이션 2", "스테이션 3", "레인 1", "스테이션 1", "레인 1", "레인 2"]);
  });

  it("knows nothing of it before it was reported", () => {
    expect(replay.at(incident.known - 1, "observed").state.incidents.size).toBe(0);
    expect(replay.at(incident.known - 1, "observed").state.verdicts.size).toBe(0);
  });
});

describe("requests that nobody declared", () => {
  const replay = new Replay(parseEvents(readFileSync(new URL("../public/replay/traffic.jsonl", import.meta.url), "utf-8")));
  const at = (seconds: number) => replay.at(replay.from + 1000 * seconds, "observed").state;

  it("counts what each peer did", () => {
    expect(peersOf(replay.all).map((p) => [p.address, p.reads, p.writes, p.declared])).toEqual(
      [["10.20.2.30", 6, 0, true], ["10.20.2.5", 2, 1, true], ["10.20.9.77", 1, 2, false]]);
    expect(peersOf(at(13.9)).every((p) => p.declared)).toBe(true);
  });

  it("lets the requests grow with the clock, also with hindsight, and draws the undeclared one of two at once", () => {
    const seen = replay.all.traffic.seen;
    const last = seen.findLast((s) => !s.declared)!;
    const { state } = replay.at(last.at, "hindsight");
    expect(state.traffic.seen.length).toBeLessThan(seen.length);
    expect(undeclared(state)).toHaveLength(3);
    expect(requestAt(state, last.at)!.mark).toBe("unrecorded");
  });

  it("leads only the edge through the write boundary", () => {
    const flight = (seconds: number) => requestAt(at(seconds), replay.from + 1000 * seconds)!;
    expect(requestAt(at(0.5), replay.from + 500)).toBeNull();
    expect([flight(8.4).direct, flight(8.4).mark, flight(8.8).along]).toEqual([false, "sent", 0.5]);
    expect([flight(18.4).direct, flight(18.4).mark, flight(19).along]).toEqual([true, "unrecorded", 1]);
    expect(flight(18.4).text).toBe("10.20.9.77 쓰기 · 선언에 없음");
  });
});

describe("a command without an answer", () => {
  const replay = new Replay(parseEvents(readFileSync(new URL("../public/replay/hold.jsonl", import.meta.url), "utf-8")));
  const { attempts, did, restored, reads } = replay.all.hold;
  const [rpm, temp] = attempts as [Attempt, Attempt];
  const at = (time: number) => replay.at(time, "observed").state;
  const title = (time: number) => holdResult(at(time)).title;
  const when = (what: string) => did.find((d) => d.what === what)!.at;

  it("is held although the mixer already runs at the new value, and nothing is sent again", () => {
    const held = at(rpm.closed!.at);
    expect(holdResult(held)).toMatchObject({ tone: "unknown", title: "명령의 결과를 확인하지 못해 보류합니다" });
    expect(held.hold.reads.at(-1)!.rpm).toBe(rpm.value);
    expect(sentSince(at(rpm.resolved!.at - 1), rpm)).toBe(0);
  });

  it("stays held after the restart and after the late answer, until somebody says what became of it", () => {
    expect([title(when("workerStarted")), title(rpm.late!.at), title(rpm.resolved!.at)]).toEqual(
      ["워커를 다시 켜도 보류 중입니다", "늦은 답이 왔지만 보류는 그대로입니다", "명령이 적용된 것으로 확정했습니다"]);
    expect(openAttempt(at(rpm.resolved!.at - 1))).toBeDefined();
    expect(openAttempt(at(rpm.resolved!.at))).toBeUndefined();
    expect(temp.at).toBeGreaterThan(rpm.resolved!.at);
  });

  it("calls the values put back only once the mixer reads them", () => {
    expect(title(when("rejected"))).toBe("활성화 승인이 거부됐습니다");
    expect(isBack(at(restored.at(-1)!.at))).toBe(false);
    expect(holdResult(replay.all)).toMatchObject({ tone: "pass", title: "설정값이 쓰기 전으로 돌아왔습니다" });
    const failed = { ...replay.all, hold: { ...replay.all.hold, restored: restored.map((r) => ({ ...r, outcome: "FAILED" })) } };
    expect(isBack(failed)).toBe(false);
    const other = { ...replay.all, hold: { ...replay.all.hold, reads: [...reads.slice(0, -1), { ...reads.at(-1)!, rpm: 1500 }] } };
    expect(isBack(other)).toBe(false);
  });

  it("does not join a value that was put back to a command, for Hermod names none", () => {
    for (const row of holdHappenings(replay.all).filter((r) => r.key.startsWith("restored"))) expect(row.proof.map(([term]) => term)).toEqual(["기록", "원본"]);
  });

  it("draws nothing that is still to come", () => {
    const state = at(rpm.closed!.at);
    expect(dotsOf(state).sent.map((d) => d.text)).toEqual(["회전수 1500 보냄", "답 없음"]);
    expect(spansOf(state, "activateRecipe", rpm.closed!.at).map((s) => s.state)).toEqual(["PENDING"]);
  });
});

describe("a lane that the twin did not expect to be blocked", () => {
  const events = parseEvents(readFileSync(new URL("../public/replay/drift.jsonl", import.meta.url), "utf-8"));
  const replay = new Replay(events);
  const answers = events.filter((e) => e.kind === "store.compared").map((e) => e.known);
  const changes = events.filter((e) => e.kind === "store.changed").map((e) => e.known);
  const at = (time: number) => replay.at(time, "observed").state;
  const differing = (state: State) => lanesOf(state).filter((l) => l.difference).map((l) => l.id.split(":").at(-1));

  it("is blocked before the twin has read it, and is a difference from then on until it is free", () => {
    expect([blockedNow(at(changes[0]!)), differing(at(changes[0]!))]).toEqual([["pbs-lane3"], []]);
    expect(laneNotes(at(changes[0]!)).get("pbs-lane3")).toBe("막힘");
    expect([blockedNow(at(answers[1]!)), differing(at(answers[1]!))]).toEqual([["pbs-lane3"], ["pbs-lane3"]]);
    expect(laneNotes(at(answers[1]!))).toEqual(new Map([["pbs-lane3", "막힘 · 트윈과 다름"]]));
    expect([blockedNow(at(answers[2]!)), differing(at(answers[2]!))]).toEqual([[], []]);
  });

  it("does not call a store that cannot be read the same", () => {
    const state = { ...emptyState(), twin: { ...at(replay.from).twin, answers: [{ available: false, blocked: [], findings: [], at: 0, origin: { file: "", line: 0 } }] } };
    expect(lanesOf(state).map((l) => l.read)).toEqual(Array(4).fill("읽지 못함"));
  });
});

describe("the change of a definition", () => {
  it("is told of the equipment and the scene that the report names", () => {
    const change = JSON.parse(readFileSync(new URL("../public/examples/revised-change.json", import.meta.url), "utf-8"));
    const judged = report(undefined, "revised.json");
    expect(change.changed.map((c: { equipment: string }) => c.equipment)).toEqual(judged.equipment.filter((e) => e.status === "definition-changed").map((e) => e.equipmentInstanceId));
    expect(change.sceneSha256).toBe(judged.sceneSha256);
    expect(change.changed[0].changes).toEqual([{ member: "torque", field: "range.high", before: "100", after: "80", unit: "N.m" }]);
  });
});

describe("the addresses of the scenes", () => {
  it("names a scene, or says that there is none", () => {
    expect([sceneIn(""), sceneIn("?scene=drift"), sceneIn("?scene=nothing"), sceneIn("?scene=toString")]).toEqual(["write", "drift", null, null]);
    expect(addressOf("quality")).toBe("?scene=quality#view=line");
  });

  it("looks from a place that there is, in the scene and in its video", () => {
    const views = { ...VIEWS, ...SHOP_VIEWS };
    for (const { view, next, video } of Object.values(SCENES)) {
      expect(views).toHaveProperty(view);
      if (next) expect(isScene(next)).toBe(true);
      for (const step of (video as { steps: { view?: string }[] } | undefined)?.steps ?? []) if (step.view) expect(views).toHaveProperty(step.view);
    }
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

  it("shows a busy machine before one that is nearer", () => {
    expect(shown([label(100), label(120, { depth: 40, busy: 1 })])).toEqual([1]);
    expect(shown([label(100, { mark: "problem", depth: 80 }), label(120, { busy: 2 })])).toEqual([0]);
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

  it("has a stop for every process of the plant, and keeps them out of the other examples", () => {
    expect(Object.keys(SHOP_STOPS)).toEqual(PROCESSES.map((p) => p.id));
    for (const name of Object.keys(SHOP_STOPS)) expect(nameIn(`#view=${name}`, { ...VIEWS, ...SHOP_VIEWS })).toBe(name);
    expect(nameIn("#view=weld")).toBe("line");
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

describe("the menu", () => {
  it("has every scene once, in groups that stay together", () => {
    const groups = SCENE_IDS.map((id) => SCENES[id].group);
    expect(groups.filter((g, i) => g !== groups[i - 1])).toEqual(Object.keys(GROUPS));
    expect(new Set(SCENE_IDS.map((id) => SCENES[id].title)).size).toBe(SCENE_IDS.length);
    expect(SCENE_IDS).toHaveLength(16);
  });
});

describe("a release that changed no definition", () => {
  it("is told only when every machine matches a later release", () => {
    const result = releaseResult(report(undefined, "republished.json"))!;
    expect([result.tone, result.subject]).toEqual(["pass", "line2-release 1.0.0 → 1.0.1"]);
    expect(releaseResult(report())).toBeNull();
    expect(releaseResult(report((r) => { r.current = r.authoredAgainst; }, "republished.json"))).toBeNull();
  });
});

describe("the plant as it was known at the time", () => {
  const replay = new Replay(parseEvents(readFileSync(new URL("../public/replay/plant.jsonl", import.meta.url), "utf-8")));
  const done = (time: number, mode: Mode) => plantResult(journeys(replay.at(time, mode).state), time, mode).facts!.at(-1)!.value;
  const eight = journeys(replay.all).at(-1)!;

  it("tells nothing that ended later", () => {
    for (let t = replay.from; t <= replay.to; t += 5000) {
      const { state } = replay.at(t, "observed");
      for (const { stays } of journeys(state)) for (const s of stays) expect(s.to === Infinity ? s.from : s.to).toBeLessThanOrEqual(t);
      for (const unit of state.bodies.keys()) for (const p of partsOf(state, unit)) expect(p.at).toBeLessThanOrEqual(t);
    }
  });

  it("calls a car assembled only after the last station", () => {
    const welded = Date.parse("2026-11-09T00:20:18Z");
    expect(journeys(replay.at(welded, "observed").state)).toHaveLength(5);
    expect(done(welded, "observed")).toBe("0대");
    for (let t = replay.from; t <= replay.to; t += 5000) expect(done(t, "observed")).toBe(done(t, "hindsight"));
    expect(done(replay.to, "observed")).toBe("8대");
  });

  it("says how far a car came when nothing later is known", () => {
    const welded = Date.parse("2026-11-09T00:20:18Z");
    expect(journeys(replay.at(welded, "observed").state).map((j) => whereAt(j, welded))).toEqual(Array(5).fill("차체까지 마침"));
    expect(whereAt(eight, replay.to)).toBe("조립을 마침");
  });
});

describe("what a record says of one thing", () => {
  const replay = new Replay(parseEvents(readFileSync(new URL("../public/replay/plant.jsonl", import.meta.url), "utf-8")));
  const unit = [...replay.all.bodies.keys()].find((u) => u.endsWith("002"))!;
  const short = (units: string[]) => units.map((u) => +u.slice(-3));

  it("leads from the coils and the paint to a car, and to the other cars that have some of them", () => {
    expect(partsOf(replay.all, unit).map((p) => [p.from, p.to, short(p.shared.units)])).toEqual([
      ["코일 C1", "패널 A2", [1, 5, 7]], ["코일 C2", "패널 B1", [3, 4, 6, 8]], ["도료 W1", "흰색 도장", [6, 8]]]);
  });

  it("agrees both ways on which cars share a material", () => {
    const shared = (u: string) => partsOf(replay.all, u).flatMap((p) => p.shared.units.map((other) => `${p.shared.name} ${other}`));
    for (const one of replay.all.bodies.keys()) {
      for (const p of partsOf(replay.all, one)) for (const other of p.shared.units) expect(shared(other)).toContain(`${p.shared.name} ${one}`);
    }
  });

  it("lists each place of a car once, in order, and the work of a machine", () => {
    const stops = stopsOf(replay.all, unit);
    expect(stops.map((s) => s.place)).toEqual(["weld-cell", "paint-booth", "pbs-lane2", "pbs-lift1", "station1", "station2", "station3"]);
    expect(stops.map((s) => s.from)).toEqual(stops.map((s) => s.from).toSorted((a, b) => a - b));
    expect(workAt(replay.all, "press-cell").map((w) => w.text)).toEqual(["쓴 것 C1", "쓴 것 C2", "쓴 것 C2·C3"]);
    expect(workAt(replay.all, "nothing")).toEqual([]);
  });

  it("says nothing of a car before its record arrives", () => {
    const { state } = replay.at(replay.from, "observed");
    expect([partsOf(state, unit), stopsOf(state, unit)]).toEqual([[], []]);
  });
});

describe("the live line", () => {
  const whole = parseEvents(new TextDecoder().decode(new Uint8Array(readFileSync(new URL("../public/replay/cell.jsonl", import.meta.url)))));
  const beat = (heard: number | null, phase: Beat["phase"] = "running"): Beat => ({ now: 100_000, heard, phase });

  it("is called live only while it is connected and the plant was heard a moment ago", () => {
    expect(standingOf(beat(99_000), 500, true)).toBe("live");
    expect(standingOf(beat(99_000), 500, false)).toBe("lost");
    expect(standingOf(beat(99_000), LATE + 1, true)).toBe("lost");
    expect(standingOf(null, 0, false)).toBe("lost");
    expect(standingOf(beat(90_000), 500, true)).toBe("silent");
    expect(standingOf(beat(null), 500, true)).toBe("silent");
    expect(standingOf(beat(99_000, "closing"), 500, true)).toBe("closing");
    expect(standingOf(beat(99_000, "waiting"), 500, true)).toBe("waiting");
    // Once it is over the connection is of no matter.
    expect(standingOf(beat(1_000, "closed"), 60_000, false)).toBe("closed");
  });

  it("says so in words, and only the live one says that it is live", () => {
    const all = (["live", "silent", "closing", "waiting", "closed", "lost"] as const).map((s) => wordsOf(s, beat(90_000)).title);
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((t) => t.includes("실시간"))).toEqual(["실시간"]);
    expect(wordsOf("lost", null).note).toBe("실시간 서버에 연결하는 중입니다.");
  });

  it("knows at every event what the replay of the whole record knows then", () => {
    const from = whole.find((e) => e.kind === "visit.arrived")!.at;
    const grown = new Replay([], from);
    const replay = new Replay([...whole]);
    whole.forEach((e, i) => {
      grown.add(e);
      if (whole[i + 1]?.known === e.known) return;
      expect(grown.at(grown.to, "observed")).toEqual({ ...replay.at(e.known, "observed"), cars: grown.at(e.known, "observed").cars });
      expect(grown.at(e.known, "observed").state).toEqual(replay.at(e.known, "observed").state);
    });
    // Going back tells what was known then, and the end stays where it is.
    const early = whole.find((e) => e.kind === "command.recorded")!.known;
    expect(grown.at(early, "observed").state).toEqual(replay.at(early, "observed").state);
    expect(grown.events).toHaveLength(whole.length);
  });

  it("shows no verdict and waits for one, as long as none has come", () => {
    const grown = new Replay([], whole[0]!.at);
    for (const e of whole) if (!["verdict.recorded", "run.completed", "tag.judged"].includes(e.kind)) grown.add(e);
    const { state } = grown.at(grown.to, "observed");
    const [incident] = rowsOf(state);
    expect(incidentResult(incident!)).toMatchObject({ by: "Forseti 판정 전", title: "품질 판정을 기다립니다", tone: "plain" });
    const rows = storyRows(state, grown.to);
    expect(rows.find((r) => r.phase === "change")).toMatchObject({ state: "판정 전", tone: "unknown" });
    expect(rows.some((r) => r.key.startsWith("verdict"))).toBe(false);
  });

  it("goes on without events, and takes none that is older than the last", () => {
    const grown = new Replay([], 1000);
    expect([grown.from, grown.to, grown.at(1000, "observed").cars]).toEqual([1000, 1000, []]);
    grown.extend(5000);
    grown.extend(4000);
    expect(grown.to).toBe(5000);
    grown.add(whole[1]!);
    expect(() => grown.add({ ...whole[0]!, known: whole[1]!.known - 1 })).toThrow("순서");
  });
});

describe("the tightenings of the recorded run", () => {
  const cell = new Replay(parseEvents(new TextDecoder().decode(new Uint8Array(readFileSync(new URL("../public/replay/cell.jsonl", import.meta.url))))));
  const all = cell.all.tightenings;
  const end = cell.to;

  it("are told one by one, by the tool, with the car that it named", () => {
    expect(all.length).toBeGreaterThanOrEqual(7);
    expect(jointsOf(cell.all, "nutrunner1", end)).toHaveLength(all.length);
    expect(jointsOf(cell.all, "nutrunner2", end)).toEqual([]);
    expect(new Set(all.map((t) => t.unit.slice(-3)))).toEqual(new Set(["001", "003"]));
    const [last] = jointRows(all, cell.all.visits);
    const t = all.at(-1)!;
    expect(last).toMatchObject({ title: `차량 003 · ${t.joint} · ${t.torque.toFixed(1)} N·m`, state: t.evaluation === "ok" ? "합격" : "불합격", text: "프로그램 TP-10 · 허용 10.0~45.0" });
    expect(summaryOf(all)).toBe(`${all.length}건 가운데 합격 ${all.filter((x) => x.evaluation === "ok").length}건`);
  });

  it("name the program that the tag had at that time", () => {
    const tag = [...cell.all.tags.values()].find((t) => t.metric === "SelectedJoiningProcessId")!;
    for (const t of all) {
      const between = tag.changes.some((c) => t.at > Date.parse(c.after) && t.at < c.at);
      if (!between) expect(tag.readings.findLast((r) => r.at <= t.at)!.value).toBe(t.program);
    }
    expect(all.findLast((t) => t.unit.endsWith("001"))!.program).toBe("TP-17");
  });

  it("belong to a visit only once Forseti has said so", () => {
    const first = all[0]!;
    const then = cell.at(first.at + 2000, "observed").state;
    expect(then.tightenings).toHaveLength(1);
    expect(then.tightenings[0]!.given).toBeUndefined();
    expect(jointRows(then.tightenings, then.visits)[0]!.proof.find(([k]) => k === "귀속")![1]).toContain("아직");
    for (const t of all) {
      expect(t.given).toMatchObject({ state: "attributed", reason: null });
      const visit = cell.all.visits.get(t.given!.visit!)!;
      expect([visit.unit, visit.enter <= t.at && t.at < visit.leave!]).toEqual([t.unit, true]);
    }
  });

  it("stand at the tool for a moment", () => {
    const t = all[0]!;
    expect(noteAt(cell.all, "nutrunner1", t.at - 1)).toBeNull();
    expect(noteAt(cell.all, "nutrunner1", t.at + 1000)).toBe(`${t.joint} ${t.torque.toFixed(1)} N·m ${t.evaluation === "ok" ? "합격" : "불합격"}`);
    expect(noteAt(cell.all, "nutrunner1", t.at + 3000)).toBeNull();
  });

  it("says why a tightening was given to no visit", () => {
    const state = emptyState();
    const base = { subject: "r1", at: 1000, known: 1000, origin: { file: "f", line: 1 } };
    apply(state, { ...base, kind: "tightening.recorded", data: { number: 1, unit: "UNIT0000000000001", joint: "J1", program: "TP-10", tool: "Nutrunner1", torque: 50, low: 10, high: 45, evaluation: "not-ok" } });
    apply(state, { ...base, kind: "tightening.attributed", data: { state: "unattributed", reason: "vehicle-mismatch", visit: null } });
    const [row] = jointRows(state.tightenings, state.visits);
    expect(row).toMatchObject({ state: "불합격", tone: "stop" });
    expect(row!.proof.find(([k]) => k === "귀속")![1]).toBe("방문에 넣지 못함: 그 시각에 다른 차량이 있었음");
    expect(() => apply(emptyState(), { ...base, kind: "tightening.attributed", data: { state: "attributed", reason: null, visit: "v" } })).toThrow("기록에 없는 체결");
  });
});

describe("the readings of the tool in the run with a cut", () => {
  const run = new Replay(parseEvents(new TextDecoder().decode(new Uint8Array(readFileSync(new URL("../public/replay/outage.jsonl", import.meta.url))))));
  const [cut, stopped] = holesOf(run.all, run.to);
  const seen = (time: number, mode: "observed" | "hindsight" = "observed") => run.at(time, mode).state;
  const came = Math.max(...cut!.late.map((r) => r.known));
  const result = (time: number) => signalResult(seen(time), "nutrunner1", time);

  it("are missing twice: once they come later, once nobody read them", () => {
    expect(holesOf(run.all, run.to)).toHaveLength(2);
    expect(cut!.missing).toBeGreaterThan(100);
    expect(cut!.late).toHaveLength(cut!.missing!);
    expect([stopped!.missing, stopped!.late, stopped!.to!.reader, stopped!.to!.number]).toEqual([null, [], 2, 0]);
  });

  it("tell nothing of the tool while none comes", () => {
    const time = cut!.from.at + 20000;
    expect(result(time)).toMatchObject({ title: "20초째 값이 오지 않습니다", tone: "unknown" });
    expect(signalNote(seen(time), time)).toBe("값 없음 20초");
    expect(signalNote(seen(cut!.from.known), cut!.from.at + SILENT - 1)).toBeNull();
    expect(signalHappenings(seen(time), time)).toMatchObject([{ title: "체결기 값 끊김", state: "값이 오지 않음" }]);
  });

  it("fill the time when they come, and only then", () => {
    expect(result(came)).toMatchObject({ title: `끊긴 동안의 값 ${cut!.missing}건이 도착했습니다`, text: "순번이 이어져 빠진 값이 없습니다.", tone: "pass" });
    const before = cut!.late.map((r) => r.known).sort((a, b) => a - b)[10]!;
    const part = holesOf(seen(before), before)[0]!;
    expect(part.late.length).toBeLessThan(cut!.missing!);
    // With hindsight the tool ran behind the cut; at that time nobody could say so.
    const ran = cut!.late.find((r) => r.running)!;
    expect(signalNote(seen(ran.at, "hindsight"), ran.at)).toBe("가동 중 (재전송)");
    expect(signalNote(seen(ran.at + SILENT), ran.at + SILENT)).toContain("값 없음");
  });

  it("say how many are still to come when the next one is not the next number", () => {
    const state = seen(came);
    const readings = state.signal.readings.filter((r) => r.number !== cut!.from.number + 5);
    const less = { ...state, signal: { ...state.signal, readings } };
    expect(signalResult(less, "nutrunner1", came).text).toBe("아직 1건이 빠져 있습니다.");
    expect(signalHappenings(less, came).find((h) => h.title === "체결기 값 끊김")!.state).toBe("1건 빠짐");
  });

  it("never come for the time in which the reader was stopped", () => {
    const time = stopped!.to!.known;
    expect(result(time)).toMatchObject({ tone: "unknown", text: "수집기가 멈춰 있던 시간이라 나중에 올 값도 없습니다." });
    expect(signalHappenings(run.all, run.to).filter((h) => h.at >= stopped!.from.at).map((h) => h.title)).toEqual(["체결기 값 끊김", "수집기 다시 시작"]);
  });

  it("name what the gate did only after the run", () => {
    const cause = (state: State) => signalHappenings(state, run.to)[0]!.proof.find(([term]) => term === "원인")?.[1];
    expect(cause(run.at(run.to, "observed").state)).toContain("게이트가 통신을 끊음");
    expect(cause(seen(came))).toBeUndefined();
  });

  it("are drawn as runs that meet, without a gap that was none", () => {
    const runs = runsOf(run.all.signal.readings);
    runs.forEach((r, i) => i && expect(r.from - runs[i - 1]!.to < SILENT ? r.from === runs[i - 1]!.to : r.from >= stopped!.until).toBe(true));
    expect(runs.filter((r) => r.running).every((r) => r.late)).toBe(true);
  });

  it("decide what Forseti can say of the cars", () => {
    const rows = rowsOf(run.all);
    const cars = (id: string) => rows.find((r) => r.id === id)!.cars.map((c) => [c.unit.slice(-3), c.status]);
    expect(cars("inc-during")).toEqual([["001", "affected-candidate"]]);
    expect(cars("inc-after")).toEqual([["001", "affected-candidate"], ["003", "insufficient-evidence"], ["002", "not-affected-within-scope"]]);
    const rulings = rows.find((r) => r.id === "inc-during")!.cars[0]!.rulings;
    // Which of the two reasons comes first depends on how far the work record was when the incident arrived.
    expect(rulings[0]!.status).toBe("insufficient-evidence");
    expect(["작업 기록 확정 전", "작업 기록의 근거 부족"]).toContain(rulings[0]!.reason);
    expect(rulings.at(-1)!.status).toBe("affected-candidate");
    expect(rulings[0]!.known).toBeLessThan(rulings.at(-1)!.known);
    // Forseti can write a verdict again for every late reading. One line stands for those that came at one time.
    const [key, written] = ["inc-during UNIT0000000000001", run.all.rulings.get("inc-during UNIT0000000000001")!];
    const again = { ...run.all, rulings: new Map(run.all.rulings).set(key, written.flatMap((r) => [r, r, r])) };
    expect(rowsOf(again).find((r) => r.id === "inc-during")!.cars[0]!.rulings).toEqual(rulings);
    const later = { ...run.all, rulings: new Map(run.all.rulings).set(key, [...written, { ...written.at(-1)!, known: written.at(-1)!.known + 1000 }]) };
    expect(rowsOf(later).find((r) => r.id === "inc-during")!.cars[0]!.rulings).toHaveLength(rulings.length + 1);
  });

  it("are among what the reader steps through, in order", () => {
    const titles = storyRows(run.all, run.to).filter((r) => r.mark !== undefined).sort((a, b) => a.mark! - b.mark!).map((r) => r.title);
    for (const title of ["체결기 값 끊김", "늦은 값 도착", "수집기 다시 시작"]) expect(titles).toContain(title);
    expect([spans([3, 4, 5, 9]), spans([7]), spans([2, 1])]).toEqual(["3~5, 9", "7", "1~2"]);
  });
});

describe("the guide of sixty seconds", () => {
  const run = new Replay(parseEvents(readFileSync(new URL("../public/replay/cell.jsonl", import.meta.url), "utf8")));
  const stops = stopsIn(run.all, "UNIT0000000000001");
  /** What the panel has at the end of a stop. */
  const seen = (i: number) => run.at(stops[i]!.at - LEAD + STAY - 1, stops[i]!.mode).state;

  it("takes a minute, in the order of the record", () => {
    expect(stops.length * STAY).toBe(60_000);
    expect(stops.map((s) => s.at)).toEqual(stops.map((s) => s.at).sort((a, b) => a - b));
    for (const s of stops) expect([Object.hasOwn(VIEWS, s.view), s.at - LEAD >= run.from, s.at <= run.to]).toEqual([true, true, true]);
  });

  it("shows at each stop what its words say", () => {
    expect([...seen(0).commands.values()].flatMap((c) => c.answers).map((a) => a.reason?.split(":")[0])).toEqual(["command.workorder.required", "command.workorder.mismatch"]);
    expect([...seen(1).commands.values()].at(-1)!.answers.at(-1)!.outcome).toBe("applied");
    expect(tagResult(seen(2)).tone).toBe("affected");
    const car = (i: number) => rowsOf(seen(i))[0]!.cars.find((c) => c.unit === "UNIT0000000000001")!;
    expect(car(3).status).toBe("affected-candidate");
    expect([car(4).status, car(4).rulings[0]!.status]).toEqual(["not-affected-within-scope", "affected-candidate"]);
    const ruling = run.all.rulings.get("inc-tool-check UNIT0000000000001")!.find((r) => stops[5]!.basis!.endsWith(` ${r.origin.line}`))!;
    expect(ruling.works!.length).toBeGreaterThan(0);
  });

  it("does not know the verdicts before they came", () => {
    expect(run.at(stops[3]!.at - LEAD, "observed").state.rulings.size).toBe(0);
    expect(run.at(stops[4]!.at - LEAD, "observed").state.rulings.get("inc-tool-check UNIT0000000000001")!.at(-1)!.status).toBe("affected-candidate");
  });
});

describe("the assembly line on which the doors leave their car", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
  const bytes = (path: string) => new Uint8Array(readFileSync(new URL(`../${path}`, import.meta.url)));
  const { all, from } = new Replay(parseEvents(read("public/replay/assembly.jsonl")));
  const at = (time: string) => Date.parse(`2026-11-09T${time}Z`);
  const [early, late] = all.fitting.answers.filter((a) => a.incident === STORY.incident).map((a) => a.at) as [number, number];
  const cars = [...all.bodies.keys()].sort();
  const trips = tripsOf(all);
  /** Station 1 is at -21 and the doors go on at 28; the door line has its station at 0. */
  const xOf = (station: string) => ({ "trim-doors-off": -28, "door-station1": 0, "doors-on": 28 })[station.split(":").at(-1)!]!;

  it("begins when the first car comes to the line, not when it was welded", () => expect(from).toBe(at("00:33:20")));

  it("gives every car its thirteen parts, and no part to two cars", () => {
    const fitted = cars.map((unit) => [...partsAt(all, unit, late).keys()]);
    expect(fitted.map((f) => f.length)).toEqual([13, 13, 13, 13, 13, 13]);
    expect(new Set(fitted.flat()).size).toBe(78);
  });

  it("takes the window lift off a car with its door, and brings it back with it", () => {
    const has = (time: string) => [...partsAt(all, STORY.unit, at(time)).keys()].filter((p) => /^[DL]/.test(p)).sort();
    expect([has("00:38:49"), has("00:38:50"), has("00:54:49"), has("00:54:50")]).toEqual([["D103", "D203"], [], [], ["D103", "D203", "L15", "L16"]]);
  });

  it("shows a piece of the car model for each part", async () => {
    for (const [model, unit] of [["sedan", cars[0]!], ["suv", cars[1]!]] as const) {
      const root = await openHall(bytes(`public/shops/${model}-parts.glb`));
      expect(["base", ...piecesOf(all, partsAt(all, unit, late).keys())].sort()).toEqual(root.children.map((c) => c.userData.state as string).sort());
    }
  });

  it("brings each door back to the car it came from", () => {
    expect(trips).toHaveLength(12);
    for (const t of trips) expect([t.back?.parent, t.works.length]).toEqual([t.from, 1]);
  });

  it("puts a door at the station while it is worked on, and calls every other place an estimate", () => {
    const door = trips.find((t) => t.door === "D103")!;
    const where = (time: number) => doorsAt([door], time, xOf)[0];
    expect(where(door.off.at - 1)).toBeUndefined();
    expect(where(door.off.at)).toMatchObject({ on: 1, estimated: true });
    expect(where(door.works[0]!.from)).toMatchObject({ x: 0, on: 0, estimated: false });
    expect(where(door.works[0]!.at)).toMatchObject({ x: 0, on: 0, estimated: true });
    expect(where(door.back!.at - 1)!.on).toBeCloseTo(1);
    expect(where(door.back!.at)).toBeUndefined();
    expect(between([1, 2, 3], [4, 5, 6], 1).map((v) => +v.toFixed(6))).toEqual([1, 2, 3]);
    expect(between([1, 2, 3], [4, 5, 6], 0)).toEqual([4, 5, 6]);
  });

  it("never lets two carriers stand in each other", () => {
    for (let time = from; time < late; time += 1000) {
      const on = doorsAt(trips, time, xOf).filter((d) => d.on === 0).map((d) => d.x).sort((a, b) => a - b);
      on.forEach((x, i) => { if (i) expect(x - on[i - 1]!).toBeGreaterThan(1.5); });
    }
  });

  it("tells what Sindri answered at each time, and what the record says of it", () => {
    const told = (time: number) => assemblyResult(all, time);
    expect(told(early - 1)).toMatchObject({ tone: "plain" });
    expect(told(early)).toMatchObject({ tone: "affected", title: "차량 003은 영향 후보입니다", text: "답할 때 문이 차에서 떨어져 있었습니다." });
    expect(told(late)).toMatchObject({ tone: "stop", title: "차량 003이 영향 차량으로 확정됐습니다", text: "작업 전체가 의심 구간 안에 있고, 그 문이 이 차량에 달려 있습니다." });
    const [first, last] = [answerAt(all, STORY.incident, early)!, answerAt(all, STORY.incident, late)!];
    expect(cars.map((u) => standingIn(first, u))).toEqual([null, "후보", "후보", "후보", null, null]);
    expect(cars.map((u) => standingIn(last, u))).toEqual([null, "후보", "확정", "후보", null, null]);
    expect([cars[1]!, cars[3]!].map((u) => recordOf(all, last, u))).toEqual(Array(2).fill("작업의 일부만 의심 구간과 겹칩니다."));
  });

  it("lists what happened to the doors of a car up to now", () => {
    expect(doorRows(all, STORY.unit, early).map((r) => r.state)).toEqual(["부품 장착", "부품 장착", "뗌", "뗌"]);
    expect(doorRows(all, STORY.unit, late).map((r) => r.state).slice(0, 2)).toEqual(["같은 차량", "같은 차량"]);
    expect(doingAt(all, at("00:39:35")).get("door-station1")).toBe("왼쪽 창유리 기구 장착 중");
  });

  it("has a view and a time for every stop", () => {
    for (const stop of Object.keys(ASSEMBLY_STOPS)) {
      expect(VIEWS).toHaveProperty(stop);
      if (stop !== "assembly") for (const unit of cars) expect(workAtStop(all, stop, unit)).not.toBeNull();
    }
    expect(workAtStop(all, "assembly", STORY.unit)).toBeNull();
  });

  it("binds every station of the record in its building", async () => {
    const index = await checkHall(read("public/shops/assembly.json"), { "line2-cell": file("assembly.usda"), "door-line": file("doors.usda") }, bytes("public/shops/assembly.glb"));
    const drawn = index.bindings.flatMap((b) => b.equipment.map((e) => e.equipmentInstanceId));
    for (const place of [...[...all.visits.values()].map((v) => v.station), ...all.fitting.changes.filter((c) => c.at > from).map((c) => c.station)]) expect(drawn).toContain(place.split(":").at(-1));
    for (const id of drawn) expect(nameOf(id)).not.toBe(id);
  });

  it("draws a door that is off in the colour of its car", () => {
    const paint = new MeshStandardMaterial();
    paint.name = "Paint";
    const car = new Group();
    for (const state of ["base", "door-lh"]) {
      const piece = new Group();
      piece.userData.state = state;
      piece.add(new Mesh(new BoxGeometry(), paint));
      car.add(piece);
    }
    const pieces = new Pieces(new Group(), 0.4, new Group(), new Map([["A", "sedan"], ["B", "sedan"]]));
    pieces.add("sedan", car, 0.5);
    pieces.worn = new Map([["A", ["base", "door-lh"]], ["B", ["base"]]]);
    pieces.loose = [{ unit: "B", pieces: ["door-lh"], at: [7, 1.3, -7], turn: 0, carried: true }];
    pieces.place([{ unit: "B", x: 1, z: 0 }]);
    const [base, door] = pieces.group.children as [InstancedMesh, InstancedMesh];
    expect([base.count, door.count]).toEqual([1, 1]);
    expect([...door.instanceColor!.array.slice(0, 3)]).toEqual([...base.instanceColor!.array.slice(0, 3)]);
    const placed = new Matrix4();
    door.getMatrixAt(0, placed);
    expect(new Vector3().setFromMatrixPosition(placed).toArray().map((v) => +v.toFixed(3))).toEqual([7, 1.3, -7]);
  });
});

describe("the way of the data under the scene", () => {
  const replay = new Replay(parseEvents(readFileSync(new URL("../public/replay/cell.jsonl", import.meta.url), "utf-8")));
  const at = (time: string) => Date.parse(`2026-12-28T${time}Z`);
  const flow = (time: string, mode: Mode = "observed"): Flow => flowAt(replay.at(at(time), mode).state, "nutrunner1", at(time));
  const lit = (f: Flow) => [...f.lit].filter(([way]) => way !== "collect");

  it("says nothing before anything was sent", () => {
    const f = flow("08:20:43.000");
    expect([f.stops.controller, f.stops.heimdall, f.stops.ledger, f.stops.verdict].map((s) => s.text)).toEqual(["보낸 명령 없음", "받은 명령 없음", "기록 없음", "아직 없음"]);
    expect(f.stops.tool.text).toBe("TP-10 선택됨");
    expect(lit(f)).toEqual([["report", "plain"]]);
  });

  it("lights the way to Heimdall until it answered, and none to the tool when it refused", () => {
    const [sent, denied] = [flow("08:20:47.500"), flow("08:20:48.098")];
    expect([sent.stops.heimdall.text, sent.blocked, sent.lit.get("ask"), sent.lit.has("note")]).toEqual(["확인 중", false, "plain", false]);
    expect([denied.stops.heimdall, denied.blocked, denied.lit.get("ask"), denied.lit.get("note")]).toEqual([{ text: "⊘ 작업지시 없음", tone: "stop" }, true, "stop", "stop"]);
    for (let time = replay.from; time < at("08:20:59.222"); time += 250) expect(flowAt(replay.at(time, "observed").state, "nutrunner1", time).lit.has("write")).toBe(false);
  });

  it("says why Heimdall refused in words, and gives the code of a reason that has none", () => {
    expect(["command.window", "command.ledger.untrusted: command.ledger.behind-head", "command.other: detail"].map(reasonText)).toEqual(["유효 시간 밖의 명령", "믿을 수 없는 명령 원장", "command.other"]);
  });

  it("goes on to the tool with the command that the work order allows", () => {
    const [passed, applied] = [flow("08:21:00.100"), flow("08:21:01.200")];
    expect([passed.stops.heimdall.text, passed.lit.get("write"), passed.blocked]).toEqual(["통과, 쓰는 중", "plain", false]);
    expect([applied.stops.heimdall.text, applied.stops.tool.text, applied.stops.ledger.text, applied.lit.get("write")]).toEqual(["✓ 작업지시와 같음", "TP-17 선택됨", "막힘 2 · 적용 1", "pass"]);
  });

  it("shows a change without a command at the tool alone", () => {
    const [then, later] = [flow("08:22:06.100"), flow("08:22:06.100", "hindsight")];
    for (const f of [then, later]) expect([f.lit.has("ask"), f.lit.has("write"), f.lit.has("collect")]).toEqual([false, false, true]);
    expect([then.stops.tool.tone, then.stops.history.text]).toEqual(["unknown", "실행 뒤에 판정"]);
    expect([later.stops.tool, later.stops.history]).toEqual([{ text: "TP-10 · 원장에 없는 변경", tone: "affected" }, { text: "원장에 없음 1건", tone: "affected" }]);
  });

  it("tells a verdict only once it came, also with hindsight", () => {
    for (const mode of ["observed", "hindsight"] as const) {
      const [received, first, narrowed, second] = ["08:22:43.000", "08:22:47.970", "08:23:08.000", "08:23:22.970"].map((time) => flow(time, mode)) as [Flow, Flow, Flow, Flow];
      expect([received.stops.site.text, received.stops.forseti.text, received.stops.verdict.text, received.lit.has("report"), received.lit.has("judge")]).toEqual(["점검 불합격 접수", "자료를 기다리는 중", "아직 없음", true, false]);
      expect([first.stops.verdict, first.stops.forseti.text, first.lit.get("judge"), first.lit.get("cite")]).toEqual([{ text: "영향 후보 001", tone: "affected" }, "개정 1 판정함", "affected", "affected"]);
      expect([received, first, narrowed, second].map((f) => f.basis?.split(" ")[1]?.slice(-3))).toEqual([undefined, "001", "001", "003"]);
      expect(narrowed.stops.forseti.text).toBe("자료를 기다리는 중");
      expect([second.stops.verdict.text, second.stops.forseti.text]).toEqual(["영향 후보 003", "개정 2 판정함"]);
    }
  });

  it("counts a tightening from the moment the tool gave it, and lights the way to Kafka", () => {
    const { at: first } = replay.at(replay.to, "observed").state.tightenings[0]!;
    const count = (time: number) => flowAt(replay.at(time, "hindsight").state, "nutrunner1", time);
    expect([count(first - 1).stops.kafka.text, count(first).stops.kafka.text]).toEqual(["체결 0 · 출입 1", "체결 1 · 출입 1"]);
    expect(count(first).lit.get("collect")).toBe("plain");
  });

  it("lights a way of a line that runs now from when the record came, and keeps it lit while the tool is heard", () => {
    const permit = replay.all.permits[0]!;
    const grown = new Replay([], replay.from);
    for (const e of replay.events) if (e.known <= permit.at) grown.add(e, e.kind === "permit.issued" ? e.at + 2500 : e.at);
    const running = (now: number, heard: number | null = null) => flowAt(grown.at(now, "observed").state, "nutrunner1", now, { came: (at) => grown.cameAt(at), heard }).lit;
    grown.extend(permit.at + 20_000);
    expect([permit.at + 2500 + LIT - 1, permit.at + 2500 + LIT].map((now) => running(now).has("attach"))).toEqual([true, false]);
    const quiet = permit.at + 15_000;
    expect([running(quiet).has("collect"), running(quiet, quiet - 1500).has("collect"), running(quiet, quiet - LIT).has("collect")]).toEqual([false, true, false]);
  });

  it("does not light what was long over when the viewer opened", () => {
    const permit = replay.all.permits[0]!;
    const grown = new Replay([], replay.from);
    for (const e of replay.events) if (e.known <= permit.at) grown.add(e, permit.at + 60_000);
    expect(grown.cameAt(permit.at)).toBe(permit.at);
  });

  it("goes dark when nothing comes any more", () => {
    const f = flowAt(replay.at(at("08:23:22.968") + LIT + 1, "observed").state, "nutrunner1", at("08:23:22.968") + LIT + 1);
    expect(lit(f)).toEqual([]);
  });
});

describe("how the services are connected", () => {
  const boxes = Object.entries(SERVICES) as [ServiceId, (typeof SERVICES)[ServiceId]][];
  /** The corners of a path that has only M, H and V. */
  const corners = (d: string) => {
    let [x, y] = [0, 0];
    return [...d.matchAll(/([MHV])([\d.]+)(?: ([\d.]+))?/g)].map(([, op, a, b]) => {
      if (op === "V") y = Number(a);
      else [x, y] = [Number(a), op === "M" ? Number(b) : y];
      return [x, y] as const;
    });
  };
  const at = ([x, y]: readonly [number, number]) => boxes.filter(([, { box: [bx, by, w] }]) => x >= bx - 2 && x <= bx + w + 2 && y >= by - 2 && y <= by + 48).map(([id]) => id);

  it("tells for each way what goes over it and what is checked", () => {
    expect(Object.keys(ways)).toEqual(WAY_IDS);
    for (const id of WAY_IDS) {
      expect(ways[id].carries && ways[id].checked, id).toBeTruthy();
      expect(WAYS[id].gates.length, id).toBeGreaterThan(0);
      for (const gate of WAYS[id].gates) expect(decodeURI(new URL(gateLink(gate)).hash), gate).toMatch(Number(gate.slice(1)) <= 10 ? /^#e12-/ : new RegExp(`^#${gate.toLowerCase()}-`));
      if (WAYS[id].scene) expect(isScene(WAYS[id].scene!), id).toBe(true);
    }
  });

  it("draws every way from one of its services to another", () => {
    for (const id of WAY_IDS) for (const d of WAYS[id].paths) {
      const points = corners(d);
      const [from, to] = [at(points[0]!), at(points.at(-1)!)];
      for (const end of [from, to]) expect(end.filter((s) => WAYS[id].joins.includes(s)), `${id} ${d}`).toHaveLength(1);
      expect(from).not.toEqual(to);
    }
  });

  it("keeps the boxes apart, and the ways out of the boxes of others", () => {
    for (const [a, { box: [x, y, w] }] of boxes) for (const [b, { box: [x2, y2, w2] }] of boxes) if (a < b) expect(x + w <= x2 || x2 + w2 <= x || y + 46 <= y2 || y2 + 46 <= y, `${a} ${b}`).toBe(true);
    for (const id of WAY_IDS) for (const d of WAYS[id].paths) {
      const points = corners(d);
      for (let i = 1; i < points.length; i++) {
        const [[x1, y1], [x2, y2]] = [points[i - 1]!, points[i]!];
        for (let t = 0; t <= 1; t += 0.01) for (const s of at([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t])) expect(WAYS[id].joins, `${id} over ${s}`).toContain(s);
      }
    }
  });

  it("leaves the ways of one service when it is chosen", () => {
    expect(litBy(null)).toEqual(WAY_IDS);
    expect(litBy({ way: "confirm" })).toEqual(["confirm"]);
    expect(waysOf("huginn")).toEqual(["policy", "capture", "finding"]);
    expect(waysOf("forseti")).toEqual(["release", "judge", "occupancy", "verdict"]);
    expect(READERS.map((id) => SERVICES[id].name).sort()).toEqual(SERVICES.release.role.split(" · ").sort());
    for (const [id] of boxes) expect(waysOf(id).length, id).toBeGreaterThan(0);
  });
});

describe("the end of the line, where cars are inspected and shipped", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
  const bytes = (path: string) => new Uint8Array(readFileSync(new URL(`../${path}`, import.meta.url)));
  const { all, from, to } = new Replay(parseEvents(read("public/replay/end-of-line.jsonl")));
  const unit = (n: number) => `UNIT000000000000${n}`;
  const at = (time: string) => Date.parse(`2026-11-09T${time}Z`);
  const [early, middle, final] = [...new Set(all.ending.answers.map((a) => a.at))] as [number, number, number];
  const PLACES: Record<string, { x: number; z: number }> = { "eol-align": { x: -14, z: 0 }, "eol-roll": { x: -4, z: 0 }, "eol-final": { x: 8, z: 0 }, "eol-rework": { x: -2, z: -8.6 } };
  const place = (station: string) => PLACES[station.split(":").at(-1)!]!;
  const spots = (time: number) => ending.carsAt(all, time, place);

  it("begins when the first car is inspected", () => expect(from).toBe(at("00:35:00")));

  it("tells Sindri's reason for every car, each time it was asked", () => {
    const told = (time: number) => [1, 2, 3, 4, 5, 6].map((n) => ending.reasonOf(all, ending.releaseAt(all, unit(n), time)!));
    expect(told(early)).toEqual(["출하됨", "앞바퀴 토 수리 뒤 재검사 전", "누수 수리 뒤 재검사 전", "제동력 불합격, 수리 전", "누수 검사 전", "제동력 검사 전"]);
    expect(told(middle)).toEqual(["출하됨", "작업지시가 아직 끝나지 않음", "누수 수리 뒤 재검사 전", "제동력 불합격, 수리 전", "부품 작업 뒤 앞바퀴 토 재검사 전", "휠 얼라인먼트 계측 점검 불합격으로 보류"]);
    expect(told(final)).toEqual(["출하됨", "출하됨", "출하됨", "제동력 불합격, 수리 전", "휠 얼라인먼트 계측 점검 불합격으로 보류", "출하됨"]);
  });

  it("does not say that a car may not leave once it has left", () => {
    const gone = all.ending.shipped.get(ending.STORY)!.at;
    expect(ending.endingResult(all, ending.STORY, early - 1).tone).toBe("plain");
    expect(ending.endingResult(all, ending.STORY, gone - 1)).toMatchObject({ tone: "stop", title: "아직 출하할 수 없습니다" });
    expect(ending.endingResult(all, ending.STORY, gone)).toMatchObject({ tone: "pass", title: "출하됐습니다" });
    expect(ending.endingResult(all, unit(4), final).tone).toBe("stop");
  });

  it("shows the last result of each characteristic, and a repair in its place until the next one", () => {
    const toe = (time: string) => ending.latestOf(all, ending.STORY, at(time)).get("front-toe");
    expect(toe("00:36:39")).toBeUndefined();
    expect(toe("00:36:40")!.finding).toMatchObject({ conforms: false, value: 0.18, max: 0.15 });
    expect(toe("00:39:40")).toMatchObject({ check: { repaired: ["front-toe"] } });
    expect(toe("00:39:40")!.finding).toBeUndefined();
    expect(toe("00:41:40")!.finding).toMatchObject({ conforms: true, value: 0.06 });
  });

  it("says what became of the cars that an incident concerns", () => {
    const answer = (id: string, time: number) => ending.concerned(all.fitting.answers.findLast((a) => a.incident === id && a.at <= time)!);
    expect(answer("aligner-drift", early)).toEqual([["보류", [unit(5), unit(6)]]]);
    expect(answer("aligner-drift", final)).toEqual([["보류", [unit(5)]], ["확인 뒤 해제", [unit(6)]]]);
    expect(answer("brake-tester", final)).toEqual([["접수 전 출하", [unit(1)]]]);
  });

  it("puts a car at its station while the record says so, and calls every other place an estimate", () => {
    for (const visit of all.visits.values()) {
      for (const time of [visit.enter, visit.leave! - 1]) expect(spots(time).find((s) => s.unit === visit.unit)).toMatchObject({ ...place(visit.station), estimated: false });
      expect(spots(visit.leave!).find((s) => s.unit === visit.unit)!.estimated).toBe(true);
    }
  });

  it("keeps the cars that may not leave, and lets the others go", () => {
    expect(spots(to).map((s) => s.unit)).toEqual([unit(4), unit(5)]);
  });

  it("never jumps, and never lets two cars stand in each other", () => {
    // A car is three circles in a row, each almost as wide as the car.
    const circles = ({ x, z, turn }: ending.Spot) => [-1.35, 0, 1.35].map((d) => [x + d * Math.cos(turn), z - d * Math.sin(turn)] as const);
    let before = new Map<string, ending.Spot>();
    for (let time = from; time <= to; time += 250) {
      const now = spots(time);
      for (const s of now) {
        const b = before.get(s.unit);
        if (b) expect(Math.hypot(s.x - b.x, s.z - b.z), `${s.unit} at ${new Date(time).toISOString()}`).toBeLessThan(2.6);
      }
      now.forEach((a, i) => now.slice(i + 1).forEach((b) => {
        const apart = Math.min(...circles(a).flatMap(([x, z]) => circles(b).map(([u, v]) => Math.hypot(x - u, z - v))));
        expect(apart, `${a.unit} and ${b.unit} at ${new Date(time).toISOString()}`).toBeGreaterThan(1.8);
      }));
      before = new Map(now.map((s) => [s.unit, s]));
    }
  });

  it("drives on the way that the building has", () => {
    const scene = read("scene/end_of_line.py");
    const numbers = (name: RegExp) => name.exec(scene)![1]!.match(/-?\d+\.?\d*/g)!.map(Number);
    expect(numbers(/^BACK, WEST, EAST = (.*)$/m)).toEqual([ending.WAY.back, ending.WAY.west, ending.WAY.east]);
    expect(numbers(/^ASIDE, PADS = (.*)$/m)).toEqual([ending.WAY.aside, ...ending.WAY.pads]);
    expect(numbers(/^YARD, SLOTS = (.*)$/m)).toEqual([ending.WAY.yard, ...ending.WAY.slots]);
  });

  it("has a view and a time for every stop", () => {
    for (const stop of Object.keys(ENDING_STOPS)) expect(VIEWS).toHaveProperty(stop);
    for (const stop of ["align", "roll", "final", "rework"]) expect(ending.workAt(all, stop, ending.STORY)).not.toBeNull();
    expect(ending.workAt(all, "rework", unit(1))).toBeNull();
  });

  it("binds every station of the record in its building", async () => {
    const index = await checkHall(read("public/shops/end-of-line.json"), { "eol-line": file("end-of-line.usda") }, bytes("public/shops/end-of-line.glb"));
    const drawn = index.bindings.flatMap((b) => b.equipment.map((e) => e.equipmentInstanceId));
    expect(drawn.sort()).toEqual(Object.keys(PLACES).sort());
    for (const visit of all.visits.values()) expect(drawn).toContain(visit.station.split(":").at(-1));
    for (const id of drawn) expect(nameOf(id)).not.toBe(id);
  });
});

describe("the paint line, where bodies get their layers and are baked", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
  const bytes = (path: string) => new Uint8Array(readFileSync(new URL(`../${path}`, import.meta.url)));
  const { all, from, to } = new Replay(parseEvents(read("public/replay/paint-line.jsonl")));
  const unit = (n: number) => `UNIT000000000000${n}`;
  const units = [1, 2, 3, 4, 5, 6].map(unit);
  const [early, middle, final] = [...new Set(all.painting.answers.map((a) => a.at))] as [number, number, number];
  const PLACES: Record<string, { x: number; z: number }> = Object.fromEntries([...read("public/examples/paint-line.usda").matchAll(/equipmentInstanceId = "([^"]+)"[\s\S]*?xformOp:translate = \(([^)]+)\)/g)]
    .map(([, id, at]) => { const [x, , z] = at!.split(",").map(Number); return [id!, { x: x!, z: z! }]; }));
  const place = (station: string) => PLACES[station.split(":").at(-1)!]!;
  const spots = (time: number) => painting.bodiesAt(all, time, place);

  it("tells what the paint of every body lacks, each time Sindri was asked", () => {
    const told = (time: number) => units.map((u) => painting.reasonOf(painting.answerFor(all, u, time)!));
    expect(told(early)).toEqual(["도장 완료", "도막 두께 불합격, 수리 전", "클리어 건조 시간 부족", "외관 불합격, 수리 전", "도장 완료", "도막 두께 검사 전"]);
    expect(told(middle)).toEqual(["도장 완료", "클리어 건조 시간 부족", "도장 완료", "베이스 재도장 뒤 클리어 칠하기 전", "도장 완료", "외관 수리 뒤 재검사 전"]);
    expect(told(final)).toEqual(["도장 완료", "도장 완료", "도장 완료", "재도장 뒤 도막 두께 재검사 전", "도장 완료", "도장 완료"]);
  });

  it("says that the paint is finished only after Sindri said so", () => {
    expect(painting.paintingResult(all, painting.STORY, early - 1).tone).toBe("plain");
    expect(painting.paintingResult(all, painting.STORY, early).tone).toBe("stop");
    expect(painting.paintingResult(all, painting.STORY, middle)).toMatchObject({ tone: "pass", title: "도장이 끝났습니다" });
  });

  it("shows every stay in the oven since the last coat, and none from before it", () => {
    const last = (n: number, layer: string, time = to) => painting.bakedOf(all, all.painting.coats.findLast((c) => c.unit === unit(n) && c.layer === layer && c.at <= time)!, time).map((s) => s.seconds);
    expect(last(3, "clear")).toEqual([140, 80, 170]);
    expect(last(2, "clear")).toEqual([170]);
    expect(last(1, "sealer")).toEqual([]);
  });

  it("wears the colour of its outermost layer", () => {
    const coat = (layer: string) => all.painting.coats.find((c) => c.unit === unit(1) && c.layer === layer)!;
    expect(painting.wornBy(all, unit(1), coat("e-coat").at - 1)).toEqual({ state: "welded" });
    expect(painting.wornBy(all, unit(1), coat("sealer").at)).toEqual({ state: "painted", colour: "e-coat" });
    expect(painting.wornBy(all, unit(1), coat("primer").at)).toEqual({ state: "painted", colour: "primer" });
    expect(painting.wornBy(all, unit(1), to)).toEqual({ state: "painted", colour: coat("base").colour });
  });

  it("puts a body at its station while the record says so, and calls every other place an estimate", () => {
    for (const u of units) for (const s of painting.staysOf(all, u)) {
      for (const time of [s.from, s.to! - 1]) {
        const at = spots(time).find((p) => p.unit === u)!;
        expect(at).toMatchObject({ z: place(s.station).z, estimated: false });
        expect(Math.abs(at.x - place(s.station).x)).toBeLessThanOrEqual(7);
      }
    }
  });

  it("dips every body into the tank, and lifts it over the rim", () => {
    for (const u of units) {
      const s = painting.staysOf(all, u)[0]!;
      const heights = Array.from({ length: 101 }, (_, i) => spots(s.from + ((s.to! - s.from) * i) / 101).find((p) => p.unit === u)!.lift);
      expect(Math.min(...heights)).toBeLessThan(0.11);
    }
    expect(painting.liftAt({ x: -22 - 7.4, z: 4 })).toBeGreaterThan(2.5);
    expect(painting.liftAt({ x: 0, z: 4 })).toBe(0);
    expect(painting.liftAt({ x: -22, z: -8 })).toBe(0);
  });

  it("never jumps, and never lets two bodies stand in each other", () => {
    let before = new Map<string, { x: number; z: number }>();
    for (let time = from; time <= to; time += 250) {
      const now = spots(time);
      for (const s of now) {
        const b = before.get(s.unit);
        if (b) expect(Math.hypot(s.x - b.x, s.z - b.z), `${s.unit} at ${new Date(time).toISOString()}`).toBeLessThan(2.6);
      }
      now.forEach((a, i) => now.slice(i + 1).forEach((b) => {
        expect(Math.abs(a.x - b.x) > 4.3 || Math.abs(a.z - b.z) > 1.85, `${a.unit} and ${b.unit} at ${new Date(time).toISOString()}`).toBe(true);
      }));
      before = new Map(now.map((s) => [s.unit, s]));
    }
  });

  it("goes on the way that the building has", () => {
    const scene = read("scene/paint_line.py");
    const numbers = (name: RegExp) => name.exec(scene)![1]!.match(/-?\d+\.?\d*/g)!.map(Number);
    const { out, lane, home, across, aside, west, pads } = painting.WAY;
    expect(numbers(/^OUT, LANE, HOME, ACROSS, ASIDE = (.*)$/m)).toEqual([out, lane, home, across, aside]);
    expect(numbers(/^WEST = (.*)$/m)).toEqual(west);
    expect(numbers(/^PADS = (.*)$/m)).toEqual(pads);
  });

  it("has a view and a time for every stop", () => {
    for (const stop of Object.keys(PAINT_STOPS)) expect(VIEWS).toHaveProperty(stop);
    for (const stop of Object.keys(PAINT_STOPS).slice(1)) expect(painting.workAt(all, stop, painting.STORY), stop).not.toBeNull();
  });

  it("binds every station of the record in its building", async () => {
    const index = await checkHall(read("public/shops/paint-line.json"), { "paint-line": file("paint-line.usda") }, bytes("public/shops/paint-line.glb"));
    const drawn = index.bindings.flatMap((b) => b.equipment.map((e) => e.equipmentInstanceId));
    expect(drawn.sort()).toEqual(Object.keys(PLACES).sort());
    for (const u of units) for (const s of painting.staysOf(all, u)) expect(drawn).toContain(s.station.split(":").at(-1));
    for (const id of drawn) expect(nameOf(id)).not.toBe(id);
  });
});

describe("the press line and the body line, where a body comes from its panels", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf-8");
  const bytes = (path: string) => new Uint8Array(readFileSync(new URL(`../${path}`, import.meta.url)));
  const { all, from, to } = new Replay(parseEvents(read("public/replay/body-line.jsonl")));
  const unit = (n: number) => `UNIT000000000000${n}`;
  const units = [1, 2, 3, 4, 5, 6].map(unit);
  const [early, middle, final] = [...new Set(all.making.origins.map((a) => a.at))] as [number, number, number];
  const layers = read("public/examples/press-line.usda") + read("public/examples/body-line.usda");
  const PLACES: Record<string, { x: number; z: number }> = Object.fromEntries([...layers.matchAll(/equipmentInstanceId = "([^"]+)"[\s\S]*?xformOp:translate = \(([^)]+)\)/g)]
    .map(([, id, at]) => { const [x, , z] = at!.split(",").map(Number); return [id!, { x: x!, z: z! }]; }));
  const place = (station: string) => PLACES[station.split(":").at(-1)!]!;
  const spots = (time: number) => making.bodiesAt(all, time, place);
  const size = () => ({ middle: [0, 1.2, 0] as [number, number, number], tall: 1, wide: 0.2 });
  const parts = (time: number) => making.partsAt(all, time, place, size);

  it("tells which bodies an incident concerns only once Sindri was asked", () => {
    const bases = (u: string, time: number) => Object.fromEntries([...all.incidents.keys()].map((id) => { const a = answerAt(all, id, time); return [id, a ? making.basesOf(a, u) : null]; }));
    expect(bases(unit(2), early - 1)["blank-blade"]).toBeNull();
    expect(bases(unit(2), early)).toMatchObject({ "blank-blade": ["sure"], "outer-die": ["maybe"], "door-hem": [] });
    // Its door was made while the closure cell was in doubt, and stood in the rack when Sindri was asked first.
    expect(bases(unit(2), middle)["door-hem"]).toEqual(["holding", "seen"]);
    expect(bases(unit(1), final)["door-hem"]).toEqual(["seen"]);
  });

  it("says that a body is concerned, may be concerned or is not, in the words of the record", () => {
    expect(making.makingResult(all, unit(2), early - 1).tone).toBe("plain");
    expect(making.makingResult(all, unit(2), early)).toMatchObject({ tone: "affected", title: "품질 사건 1건과 확실히 관련됩니다" });
    expect(making.makingResult(all, unit(3), early).tone).toBe("pass");
  });

  it("keeps apart what a body is surely made of and what it may be made of", () => {
    const five = making.originAt(all, unit(5), final)!;
    expect(five.maybe).toEqual(expect.arrayContaining(["OR5", "OR6", "IR5", "IR6"]));
    expect(five.sure).not.toContain("OR5");
    expect(making.originAt(all, unit(5), early)).toBeUndefined();
  });

  it("names coils, lots, panels and parts by the work that made them", () => {
    expect(["C1", "BL1", "OL1", "L1", "A1"].map((t) => making.sortOf(all, t))).toEqual(["코일", "블랭크 묶음", "패널", "부품", "부품"]);
  });

  it("names the robots of the framing cell with the program that they were permitted to run on the body that stands there", () => {
    const robots = (time: number) => Object.fromEntries([...making.doingAt(all, time)].filter(([id]) => id.startsWith("weld-robot")));
    const visits = [...all.visits.values()].filter((v) => v.station.endsWith(":weld-cell"));
    const of = (n: number) => visits.filter((v) => v.unit === unit(n)).map((v) => robots(v.leave! - 1));
    expect(of(1)).toEqual([{ "weld-robot1": "BW-10 허가", "weld-robot2": "BW-11 허가" }]);
    expect(of(2)).toEqual([{ "weld-robot1": "BW-20 허가", "weld-robot3": "BW-21 허가", "weld-robot4": "BW-22 허가" }]);
    expect(of(4)).toEqual(Array(2).fill({ "weld-robot1": "BW-10 허가", "weld-robot2": "BW-12 허가" }));
    expect(robots(visits[0]!.enter)).toEqual({});
  });

  it("has a body only after its floor was welded", () => {
    for (const u of units) {
      const built = making.builtAt(all, u);
      expect(spots(built - 1).some((s) => s.unit === u)).toBe(false);
      expect(spots(built).some((s) => s.unit === u)).toBe(true);
    }
  });

  it("puts a body in its cell while the record says so, and calls every other place an estimate", () => {
    for (const v of all.visits.values()) for (const time of [v.enter, v.leave! - 1]) {
      if (time >= making.builtAt(all, v.unit)) expect(spots(time).find((s) => s.unit === v.unit)).toMatchObject({ ...place(v.station), estimated: false });
    }
  });

  it("never jumps, and never lets two bodies stand in each other", () => {
    let before = new Map<string, { x: number; z: number }>();
    for (let time = from; time <= to; time += 250) {
      const now = spots(time);
      for (const s of now) {
        const b = before.get(s.unit);
        if (b) expect(Math.hypot(s.x - b.x, s.z - b.z), `${s.unit} at ${new Date(time).toISOString()}`).toBeLessThan(1.2);
      }
      now.forEach((a, i) => now.slice(i + 1).forEach((b) => {
        expect(Math.abs(a.x - b.x) > 4.3 || Math.abs(a.z - b.z) > 1.85, `${a.unit} and ${b.unit} at ${new Date(time).toISOString()}`).toBe(true);
      }));
      before = new Map(now.map((s) => [s.unit, s]));
    }
  });

  it("shows every part either on its body or beside it, and never at two places", () => {
    for (let time = from; time <= to; time += 2000) {
      const loose = parts(time);
      expect(new Set(loose.map((p) => p.part)).size).toBe(loose.length);
      for (const u of units) {
        const worn = making.wornBy(all, u, time);
        expect(new Set(worn).size).toBe(worn.length);
        for (const p of loose) if (p.onto === u) expect(worn, `${p.part} at ${new Date(time).toISOString()}`).not.toContain(p.piece);
      }
    }
    expect(parts(to).map((p) => p.part).sort()).toEqual(["L7"]);
  });

  it("never lets two parts of a kind wait at the same place", () => {
    for (let time = from; time <= to; time += 2000) {
      const loose = parts(time).filter((p) => p.lie === 0);
      loose.forEach((a, i) => loose.slice(i + 1).filter((b) => b.piece === a.piece).forEach((b) => {
        expect(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]), `${a.part} and ${b.part} at ${new Date(time).toISOString()}`).toBeGreaterThan(0.1);
      }));
    }
  });

  it("goes on the way that the building has", () => {
    const scene = read("scene/body_line.py");
    const numbers = (name: RegExp) => name.exec(scene)![1]!.match(/-?\d+\.?\d*/g)!.map(Number);
    const { row, lane, panels, gates, waiting } = making.WAY;
    expect(numbers(/^ROW, LANE, PANELS = (.*)$/m)).toEqual([row, lane, panels]);
    expect(numbers(/^CROSSINGS = (.*)$/m)).toEqual(gates);
    expect(numbers(/^WAITING = (.*)$/m)).toEqual([waiting]);
    for (const x of Object.values(making.WAY.into)) expect(gates).toContain(x);
  });

  it("has a view and a time for every stop", () => {
    for (const stop of Object.keys(BODY_STOPS)) expect(VIEWS).toHaveProperty(stop);
    for (const u of units) for (const stop of Object.keys(BODY_STOPS).slice(1)) expect(making.workAt(all, stop, u), `${stop} ${u}`).not.toBeNull();
  });

  it("binds every machine of the record in its building", async () => {
    const index = await checkHall(read("public/shops/body-line.json"), { "press-line": file("press-line.usda"), "body-line": file("body-line.usda") }, bytes("public/shops/body-line.glb"));
    const machines = index.bindings.flatMap((b) => b.equipment.map((e) => e.equipmentInstanceId));
    const named = [...all.works.map((w) => w.station), ...[...all.visits.values()].map((v) => v.station), ...all.permits.map((p) => p.equipment)].map((s) => s.split(":").at(-1)!);
    for (const id of new Set(named)) expect(machines).toContain(id);
    for (const id of machines) expect(nameOf(id)).not.toBe(id);
  });

  it("has a piece of both car models for every part", async () => {
    for (const model of ["sedan", "suv"]) {
      const car = await openHall(bytes(`public/shops/${model}-body.glb`));
      expect(car.children.map((c) => c.userData.state as string).sort()).toEqual(["door-lh", "door-rh", "floor", "hood", "roof", "side-lh", "side-rh"]);
    }
  });
});
