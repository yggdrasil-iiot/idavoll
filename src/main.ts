import "./style.css";
import type { Object3D, Vector3 } from "three";
import * as crowded from "./crowded";
import * as ending from "./ending";
import * as making from "./making";
import * as painting from "./painting";
import { STORY, answerAt, assemblyResult, between, doingAt, doorsAt, drawAssembly, marksOf, onto, partsAt, piecesOf, standingOf, tripsOf, workAt } from "./assembly";
import { Fleet, Pieces, Whole, placeBodies } from "./cars";
import type { View as ViewPoint } from "./views";
import { type Definition, type Mark, type Report, type Row, type View, headline, parseReport, sha256, together, viewOf } from "./report";
import { wholeRecord } from "./commands";
import { type Change, definitionResult, drawDefinition, releaseResult } from "./definition";
import { blockedNow, drawDrift, driftResult, laneNotes } from "./drift";
import { FlowMap, flowAt } from "./flow";
import { Guide, LEAD, stopsIn } from "./guide";
import { drawBoard, drawHold, holdHappenings, holdResult } from "./hold";
import { type HallIndex, checkHall, findExported, openHall } from "./hall";
import { nameOf } from "./names";
import { type ProcessId, type RoomId, drawSteps, journeys, plantResult, stepsOf, whereAt } from "./plant";
import { type CarRow, drawIncidents, knownBy, rowsOf } from "./incidents";
import { drawJoints, noteAt } from "./joints";
import { Link, wordsOf } from "./live";
import { drawResult, happenings, node, redraw } from "./panel";
import { type Picked, basisId, drawObject } from "./object";
import { type Moment, Player, type PlayerOptions } from "./player";
import { type Origins, Replay, type State, lastPart, parseEvents, readEvent, readEvents, shortName } from "./replay";
import { type Placed, findPrim, openScene, paint } from "./scene";
import { GROUPS, SCENES, SCENE_IDS, type SceneId, addressOf, sceneIn } from "./scenes";
import { ServiceMap } from "./services";
import { Stage } from "./stage";
import { type Phase, eventsOf, phaseOf, storyRows } from "./story";
import { changesAlone, drawTags, eventAt, tagResult } from "./tags";
import { Store, clearSkids, drawStore, spotOf, storeResult, storeRows } from "./store";
import * as whole from "./whole";
import { type Building, MODELS, building } from "./rooms";
import { type Room, Tour, isProcess, placeOf } from "./tour";
import { drawTraffic, requestAt, trafficResult, undeclared } from "./traffic";
import { drawSignal, signalHappenings, signalNote, signalResult } from "./signal";
import { ASSEMBLY_STOPS, BODY_STOPS, CROWDED_STOPS, ENDING_STOPS, PAINT_STOPS, SHOP_STOPS, SHOP_VIEWS, STOPS, VIEWS, nameIn, viewNamed } from "./views";

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const SIGN: Record<Mark, string> = { match: "✓", problem: "⊘", unknown: "?", none: "" };
const stage = newStage();
let shown: Row[] = [];
let latest = 0;
/** What the panel shows in place of the scene, and what the record says at the shown moment. */
let picked: Picked | null = null;
let shownMoment: Moment | null = null;
const TOOL = "nutrunner1";
/** The judged layers of the hall, by the scene id of their approved prim table. */
const LAYERS = { "line2-cell": "examples/line2.usda", "pbs-exit": "examples/pbs.usda" };
const SHOPS: Record<Exclude<RoomId, "hall">, string> = { "press-shop": "examples/press.usda", "body-shop": "examples/body.usda", "paint-shop": "examples/paint.usda" };

/** What a scene of the hall shows: the reports of the judged layers, and a record to play back or a change of definitions. release: the scene is about the check itself. store: the lanes hold only recorded bodies. focus: the incident and the car that the scene is about. */
interface Example { reports: Partial<Record<keyof typeof LAYERS, string>>; record?: { manifest: string; player: (replay: Replay) => PlayerOptions }; change?: string; release?: boolean; store?: boolean; focus?: { incident: string; unit: string } }
/** A scene opens at the event that it is about, and stands still there. at: the times of what the reader can step through. of: which of them it opens at. */
const live = (at: (all: State) => number[], of: number, more: Partial<PlayerOptions> = {}) => ({ all, from }: Replay): PlayerOptions => {
  const events = at(all);
  return { start: events.at(of) ?? from, speed: 1, modes: false, events, ...more };
};
/** The run of the tool: from the commands to the verdicts on the cars. Its scenes open the one record at different events. The car was a candidate until the interval was narrowed. */
const CELL = { incident: "inc-tool-check", unit: "UNIT0000000000001" };
const cell = (start: (all: State) => number, mode: PlayerOptions["mode"]): Example => ({
  reports: { "line2-cell": "republished" }, focus: CELL,
  record: { manifest: "cell.manifest.json", player: ({ all, to }) => ({ start: start(all), speed: 1, modes: true, mode, events: eventsOf(storyRows(all, to)) }) },
});
const BOTH = { "line2-cell": "store-line2-cell", "pbs-exit": "store-pbs-exit" };
const EXAMPLES: Record<Exclude<SceneId, "plant" | "quality" | "hold" | "making" | "layers" | "doors" | "shipping" | "whole" | "crowded">, Example> = {
  // The second command is the one for the program of another car model.
  write: cell((all) => [...all.commands.values()][1]!.answers.at(-1)!.at, "observed"),
  // It opens when the readings of the tool have stopped, with a car under it.
  outage: { reports: { "line2-cell": "republished" }, record: { manifest: "outage.manifest.json", player: ({ all, to }) => ({
    start: signalHappenings(all, to)[0]!.mark, speed: 1, modes: true, mode: "observed", events: eventsOf(storyRows(all, to)),
  }) } },
  definition: { reports: { "line2-cell": "revised" }, change: "revised-change.json" },
  communication: { reports: { "line2-cell": "republished" }, record: { manifest: "traffic.manifest.json", player: live((all) => all.traffic.seen.filter((s) => !s.declared).map((s) => s.at), -1, { mode: "hindsight", note: "캡처와 주소는 합성이고, 요청이 지나는 길의 모양은 보기용입니다." }) } },
  drift: { reports: BOTH, record: { manifest: "drift.manifest.json", player: live((all) => all.twin.answers.map((a) => a.at), 1, { note: "레인에 서 있는 차체는 보기용입니다." }) } },
  history: cell((all) => changesAlone(all).at(-1)!.change.at, "hindsight"),
  store: {
    reports: BOTH, store: true,
    record: {
      manifest: "store.manifest.json",
      player: ({ from }) => ({ start: from + 5000, speed: 15, modes: false, mode: "hindsight", note: "레인 안의 자리와 이동 중인 위치는 기록된 순서와 시각으로 추정했습니다." }),
    },
  },
  verdicts: cell((all) => storyRows(all, Infinity).findLast((r) => r.key.startsWith("verdict"))!.at, "hindsight"),
  republished: { reports: { "line2-cell": "republished" }, release: true },
};

const STATE: Record<string, string> = {
  match: "일치", "definition-changed": "정의가 바뀜", missing: "장면에 없음", unresolved: "등록되지 않은 설비",
  unverifiable: "확인 불가", "no-definition": "비교할 정의 없음",
};
const WITHHELD: Record<NonNullable<View["withheld"]>, [string, string]> = {
  "other-scene": ["이 장면의 판정이 아닙니다", "판정 파일에 적힌 장면 해시가 지금 연 장면과 다릅니다."],
  expired: ["판정의 유효 기간이 지났습니다", "검사기를 다시 실행해 새 판정 파일을 만들어야 합니다."],
  "not-judged": ["판정하지 못한 장면입니다", "검사기가 장면이나 현재 릴리스를 확인하지 못했습니다."],
};

const stateOf = (row: Row) =>
  row.findings.some((f) => f.code.endsWith(".equipment-duplicate")) ? "프림이 둘 이상"
    : row.equipment.primStatus === "elsewhere" ? "승인된 프림이 아님"
    : row.equipment.primStatus === "not-approved" && row.equipment.status !== "unresolved" ? "대응이 승인되지 않음"
    : (STATE[row.equipment.status] ?? row.equipment.status);
const time = (iso: string) => new Date(iso).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" });
const named = (d: Definition) => `${d.id} ${d.version}`;

function newStage(): Stage {
  try {
    return new Stage(el("stage"));
  } catch (e) {
    verdict("unknown", "3D 화면을 만들 수 없습니다", "이 브라우저에서 WebGL을 쓸 수 없습니다.");
    throw e;
  }
}

/** The result of the binding check. It is one line at the foot of the panel; opened, it lists the equipment. */
function verdict(mark: Mark, title: string, ...lines: string[]): void {
  el("binding").dataset.mark = mark;
  el("mark").textContent = SIGN[mark];
  el("verdict").textContent = title;
  el("why").replaceChildren(...lines.map((line) => node("p", line, "quiet")));
  // A scene without a record is about the check itself, and a check that did not pass is never folded away.
  el<HTMLDetailsElement>("binding").open = Boolean(el("result").hidden) || mark !== "match";
}

function select(id: string | null): void {
  stage.select(id);
  for (const b of el("equipment").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.id === id));
}

/** Shows a car, a piece of equipment or a definition in the panel, in place of what the scene is about. null goes back. */
function inspect(next: Picked | null, focus = true): void {
  const opened = next && !picked;
  picked = next;
  el("object").hidden = !next;
  document.querySelector("aside")!.toggleAttribute("data-object", Boolean(next));
  if (next?.kind === "equipment") select(next.id);
  inspected = "";
  drawPicked();
  if (next) document.querySelector("aside")!.scrollTop = 0;
  if (opened && focus) el("object").querySelector("button")?.focus({ preventScroll: true });
}
let inspected = "";
function drawPicked(): void {
  if (!picked) return;
  const now = shownMoment?.time ?? 0;
  // To the second: the lists mark what was going on.
  const looked = `${shownMoment?.version} ${Math.floor(now / 1000)}`;
  if (looked === inspected) return;
  inspected = looked;
  drawObject(el("object"), picked, { rows: shown, stateOf, state: shownMoment?.state ?? null, now, open: inspect, back: () => inspect(null) });
}

/** One judged layer: what the report says, and the paths of it that could not be drawn. */
interface Judged { report: Report; view: View; absent: string[] }

function describe(judged: Judged[]): void {
  const notes = judged.flatMap(({ view, absent }) =>
    [...view.general.map((f) => f.detail), ...(absent.length ? [`화면에 그릴 수 없는 프림: ${absent.join(", ")}`] : [])]);
  const withheld = judged.find((j) => j.view.withheld)?.view.withheld;
  if (withheld) {
    const [title, reason] = WITHHELD[withheld];
    return verdict("unknown", title, reason, ...notes);
  }
  const [mark, [title, ...others]] = together(judged.map((j) => headline(j.report, j.view, j.absent.length)));
  const facts = judged.flatMap(({ report }) => [
    ...(report.authoredAgainst && report.current ? [`장면 작성 기준 ${named(report.authoredAgainst)}, 검사 당시 릴리스 ${named(report.current)}`] : []),
    `${time(report.head!.checkedAt)}에 검사, ${time(report.head!.expires)}까지 유효`,
  ]);
  const rows = judged.flatMap(({ view }) => view.rows);
  const none = rows.filter((r) => r.mark === "none").length;
  verdict(mark, title!, ...others, `설비 ${rows.length}개${none ? ` 가운데 ${none}개는 비교할 정의가 없습니다` : "를 비교했습니다"}.`, ...new Set(facts), ...notes);
}

function list(rows: Row[]): void {
  el("equipment").replaceChildren(...rows.map((row) => {
    const button = node("button");
    button.dataset.id = row.equipment.equipmentInstanceId;
    button.dataset.mark = row.mark;
    button.append(node("span", "", "dot"), node("span", nameOf(row.equipment.equipmentInstanceId)), node("span", row.equipment.equipmentInstanceId, "id"), node("span", stateOf(row), "state"));
    button.addEventListener("click", () => inspect({ kind: "equipment", id: row.equipment.equipmentInstanceId }));
    const item = node("li");
    item.append(button);
    return item;
  }));
}

/** The replay in the exported hall. more: fetches what is drawn after the first picture. */
interface Hall { fleet: Fleet; focus?: Example["focus"]; replay: Replay; options: PlayerOptions; store: Store | null; more: (() => Promise<void>) | null }
/** judged: each layer with the report written for its bytes. root: what is drawn for them. */
interface Loaded { judged: { scene: Bytes; report: string }[]; root: Object3D; find: typeof findPrim; hall?: Hall; change?: Change; release?: boolean }
type Prepared = { root: Object3D; rows: Row[]; painted: (Judged & { placed: Placed[] })[] };

async function prepare({ judged, root, find }: Loaded, recorded: boolean): Promise<Prepared> {
  const views = await Promise.all(judged.map(async ({ scene, report: text }) => {
    const report = parseReport(text);
    return { report, view: viewOf(report, await sha256(scene), recorded && report.head ? new Date(report.head.checkedAt) : new Date()) };
  }));
  const usable = views.every(({ view }) => !view.withheld);
  return { root, painted: views.map((v) => ({ ...v, ...paint(root, usable ? v.view.rows : [], find) })), rows: usable ? views.flatMap(({ view }) => view.rows) : [] };
}

function present({ root, painted, rows }: Prepared, view?: ViewPoint): void {
  shown = rows;
  stage.show(root, painted.flatMap((p) => p.placed), view);
  list(rows);
  describe(painted);
  select(rows.find((r) => r.mark === "problem")?.equipment.equipmentInstanceId ?? null);
}

/** Which parts of the page an example uses. */
/** tour: the stops are the processes of the whole plant. */
type Section = "replay" | "flow" | "stops" | "hold" | "assembly" | "making" | "painting" | "ending" | "whole" | "crowded" | "incidents" | "story" | "joints" | "signal" | "store" | "plant" | "tags" | "traffic" | "drift" | "definition";
function sections(used: Partial<Record<Section | "tour" | "release" | "map", boolean>>): void {
  for (const id of ["replay", "flow", "stops", "hold", "assembly", "making", "painting", "ending", "whole", "crowded", "incidents", "story", "joints", "signal", "store", "plant", "tags", "traffic", "drift", "definition"] as const) el(id).hidden = !used[id];
  el("board").hidden = !used.hold;
  el("map").hidden = el("way").hidden = !used.map;
  el("stage").hidden = el("binding").hidden = Boolean(used.hold || used.map);
  inspect(null);
  shownMoment = null;
  el("result").hidden = !Object.keys(used).some((id) => id !== "replay" && id !== "flow" && id !== "stops" && id !== "map" && Boolean(used[id as Section]));
  drawStops(used.tour ? SHOP_STOPS : used.assembly ? ASSEMBLY_STOPS : used.making ? BODY_STOPS : used.painting ? PAINT_STOPS : used.ending ? ENDING_STOPS : used.crowded ? CROWDED_STOPS : used.whole ? Object.fromEntries(whole.AREAS.map((a) => [a.id, a.name])) : STOPS);
  el("stops").toggleAttribute("data-flow", Boolean(used.tour || used.whole));
}

function showNothing(title: string, e: unknown): void {
  player?.close();
  sections({});
  shown = [];
  stage.show(null, []);
  list([]);
  select(null);
  failed(title, e);
}
const failed = (title: string, e: unknown) => verdict("unknown", title, e instanceof Error ? e.message : String(e));

/** An example is a recorded run, so it is shown as of the moment it was checked. */
async function open(load: () => Promise<Loaded>, recorded: boolean): Promise<void> {
  const turn = ++latest;
  tour = null;
  player?.close();
  try {
    const loaded = await load();
    const prepared = await prepare(loaded, recorded);
    if (turn !== latest) return;
    const { root, hall, change, release } = loaded;
    const all = hall?.replay.all;
    const live = Boolean(hall?.options.live);
    const tags = live || Boolean(all?.tags.size);
    const signal = Boolean(all?.signal.readings.length);
    sections({
      replay: Boolean(hall), flow: tags, stops: Boolean(hall || change || release), incidents: live || Boolean(all?.incidents.size), story: tags || signal, signal, tags, joints: live || Boolean(all?.tightenings.length),
      store: Boolean(hall?.store), traffic: Boolean(all?.traffic.captured), drift: Boolean(all?.twin.expected), definition: Boolean(change), release,
    });
    present(prepared, hall || change || release ? viewNamed(location.hash) : undefined);
    if (hall) startReplay(root, hall);
    if (release) {
      const result = releaseResult(prepared.painted[0]!.report);
      if (result && !prepared.painted[0]!.view.withheld) drawResult(el("result"), result);
      else sections({ stops: true });
    }
    if (change) {
      if (change.sceneSha256 !== prepared.painted[0]!.report.sceneSha256) throw new Error("정의 변경 파일이 이 장면의 판정과 다른 장면을 가리킵니다.");
      drawResult(el("result"), definitionResult(change));
      drawDefinition(el("definition"), change);
    }
    // Drawing the replay adds labels, so what is selected is marked again.
    select(shown.find((r) => r.mark === "problem")?.equipment.equipmentInstanceId ?? (tags || signal ? TOOL : null));
    hall?.more?.().then(() => { if (turn === latest) player?.refresh(); }, (e: unknown) => { if (turn === latest) failed("차체 모델을 열 수 없습니다", e); });
  } catch (e) {
    if (turn === latest) showNothing("파일을 열 수 없습니다", e);
  }
}

async function fetched(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

type Bytes = Uint8Array<ArrayBuffer>;
type Five = [Bytes, Bytes, Bytes, Bytes, Bytes];

let player: Player | null = null;
let link: Link | null = null;

/** What a stop of the data opens. The replay on the page says what is behind the commands and the verdict. */
let behind: { command(): void; verdict(): void } | null = null;
const flow = new FlowMap(el("flow"), {
  heimdall: () => behind?.command(), ledger: () => behind?.command(), tool: () => inspect({ kind: "equipment", id: TOOL }),
  verdict: () => behind?.verdict(), basis: () => behind?.verdict(),
});
function unlink(): void {
  link?.close();
  link = null;
  el("kind").removeAttribute("data-live");
}

function startReplay(root: Object3D, { fleet, focus, replay, options, store }: Hall): void {
  const place = (path: string) => placeOf(root, path);
  /** The record tells of the tool, or will. */
  const ofSignal = replay.all.signal.readings.length > 0;
  const ofTool = Boolean(options.live) || replay.all.tags.size > 0;
  let chosen: string | null = focus?.incident ?? null;
  let drawn = "";
  let still: string | null = null;
  let opened: string | null = null;
  let metric: string | null = "SelectedJoiningProcessId";
  /** The tightening whose proof is shown, and whether all of them are listed. */
  let [joint, allJoints]: [string | null, boolean] = [null, false];
  let shownPhase: Phase | null = null;
  /** The visit that the reader went back to from a verdict. While the clock stands in it the panel keeps the verdict. */
  let kept: CarRow["visit"] = null;
  /** The car whose verdicts are shown. */
  let car: string | null = focus?.unit ?? null;
  const toggle = (key: string) => { opened = key; drawn = ""; player!.refresh(); };
  behind = {
    command: () => {
      const command = [...(shownMoment?.state.commands.values() ?? [])].at(-1);
      if (!command) return;
      inspect(null);
      toggle(command.id);
      el("story").scrollIntoView({ block: "nearest" });
    },
    verdict: () => {
      const basis = shownMoment && flowAt(shownMoment.state, TOOL, shownMoment.time).basis;
      if (basis) inspect({ kind: "basis", id: basis });
    },
  };
  const drawCars = (rows: ReturnType<typeof rowsOf>, { state, time: now }: Moment, brief: boolean, incident = chosen, unit = car): void => drawIncidents(el("result"), el("incidents"), rows, {
    chosen: incident, unit, now, brief,
    trace: (unit, line) => inspect({ kind: "basis", id: basisId(incident!, unit, line) }),
    pick: (unit) => { car = unit; player!.refresh(); },
    inspect: (id) => inspect({ kind: "car", id }),
    choose: (id) => {
      chosen = id;
      car = null;
      const revision = state.incidents.get(id)?.at(-1);
      if (revision) select(lastPart(revision.equipmentRef));
      player!.refresh();
    },
    // What is known about the visit came later, so going back to it means looking with hindsight.
    rewind: ({ visit }) => {
      player!.pause();
      kept = visit;
      [chosen, car] = [incident, visit!.unit];
      player!.show((visit!.enter + (visit!.leave ?? visit!.enter)) / 2, "hindsight");
      player!.tell(`${shortName(visit!.unit)}의 작업 시각으로 옮겼습니다. 판정은 이보다 뒤에 나왔습니다.`);
      location.hash = "view=station1";
      select(lastPart(replay.all.incidents.get(incident!)!.at(-1)!.equipmentRef));
    },
  });
  const onMoment = (moment: Moment) => {
    const { mode, time: now, state, cars, version } = moment;
    shownMoment = moment;
    drawPicked();
    const verdicts = state.verdicts.get(chosen ?? "");
    const visits = [...state.visits.values()];
    const spots = cars.map((car) => store && spotOf(store.floor, visits, car, now));
    const moved = store?.move(visits, spots.filter((s) => s !== null), now);
    stage.showCars(fleet, cars.map((car, i) => {
      const at = spots[i] ?? place(car.station);
      if (!spots[i] && car.next) (at as Vector3).lerp(place(car.next), car.fraction);
      const inStore = store && (store.floor.lanes.has(lastPart(car.station)) || lastPart(car.station) === store.floor.lift.id);
      return {
        unit: car.unit, name: shortName(car.unit), verdict: verdicts?.get(car.unit)?.status ?? null, estimated: car.next !== null || Boolean(store?.floor.lanes.has(lastPart(car.station))),
        // At the tool the name stands on the door, for the names of the tools are over the roof.
        ...(ofTool || ofSignal ? { label: 1.15, side: 1 } : {}),
        x: at.x, z: at.z, lift: spots[i]?.lift, state: inStore ? "painted" : "doors-off", ...state.bodies.get(car.unit),
      };
    }), moved);
    if (store) {
      const rows = storeRows(store.floor, state, cars, now);
      const text = JSON.stringify(rows);
      if (drawn !== text) {
        drawResult(el("result"), storeResult(rows));
        drawStore(el("store"), rows);
      }
      drawn = text;
      return;
    }
    if (ofSignal) {
      const rows = storyRows(state, now);
      if (kept && (mode === "observed" || now < kept.enter || now > (kept.leave ?? replay.to))) kept = null;
      const phase = kept ? "incident" : phaseOf(rows);
      const told = signalNote(state, now);
      stage.annotate(new Map(told ? [[TOOL, told]] : []), null);
      const looked = `${version} ${phase} ${opened} ${chosen} ${car} ${Math.floor(now / 250)}`;
      if (drawn === looked) return;
      drawn = looked;
      // The incident that came last by then, and in it the car that nothing can be said of, until the reader chooses.
      const latest = [...state.incidents].filter(([, r]) => r[0]!.known <= now).at(-1)?.[0] ?? null;
      const known = rowsOf(state).filter((r) => mode === "hindsight" || r.cars.length || r.id === latest);
      el("incidents").hidden = phase !== "incident";
      if (phase === "incident") {
        const shownIncident = known.find((r) => r.id === (chosen ?? latest)) ?? known[0]!;
        drawCars(known, moment, true, shownIncident.id, car ?? shownIncident.cars.find((c) => c.status === "insufficient-evidence")?.unit ?? null);
      } else drawResult(el("result"), signalResult(state, TOOL, now));
      if (opened && !rows.some((r) => r.key === opened)) opened = null;
      redraw(el("story"), ...happenings("일어난 일", rows, opened, toggle, "이 시각까지 도착한 기록이 없습니다.", "", (row) => { player!.pause(); player!.show(rows.find((r) => r.key === row.key)?.mark ?? row.at); }));
      drawSignal(el("signal"), state, { tool: TOOL, from: replay.from, to: replay.to, now });
      const period = phase === "incident" ? state.incidents.get(chosen ?? latest ?? "")?.at(-1) : undefined;
      player?.mark(storyRows(mode === "hindsight" ? replay.all : state, mode === "hindsight" ? replay.to : now).flatMap((r) => (r.mark === undefined ? [] : [{ known: r.mark, label: `${r.title} ${r.state}`, chosen: r.tone === "affected" || r.tone === "unknown" }])),
        period ? [period.suspectFrom, period.suspectTo ?? replay.to] : null);
      return;
    }
    if (ofTool) {
      const line = options.live?.();
      flow.show(flowAt(state, TOOL, now, line && { came: (at) => replay.cameAt(at), heard: line.on ? line.heard : null }), now);
      const rows = storyRows(state, now);
      if (kept && (mode === "observed" || now < kept.enter || now > (kept.leave ?? replay.to))) kept = null;
      const phase = kept ? "incident" : phaseOf(rows);
      const flight = phase === "incident" ? null : eventAt(state, now);
      const picture = JSON.stringify(flight);
      if (picture !== still) stage.showCommand(TOOL, flight);
      still = picture;
      const told = noteAt(state, TOOL, now);
      stage.annotate(new Map(told ? [[TOOL, told]] : []), null);
      // The strips follow the clock, a quarter of a second at a time.
      const looked = `${version} ${phase} ${opened} ${metric} ${joint} ${allJoints} ${chosen} ${car} ${Math.floor(now / 250)}`;
      if (drawn === looked) return;
      drawn = looked;
      if (phase !== shownPhase) {
        // The history of the tool comes first when it is what the result is about.
        if (phase === "change") el("story").before(el("tags"));
        else el("story").after(el("tags"));
        shownPhase = phase;
      }
      const go = (at: number) => { player!.pause(); player!.show(at); };
      const known = rowsOf(state);
      // Without a verdict there is nothing to say of a car.
      el("incidents").hidden = phase !== "incident" || !known.some((r) => r.cars.length);
      if (phase === "incident") drawCars(known, moment, true);
      else drawResult(el("result"), tagResult(state));
      if (opened && !rows.some((r) => r.key === opened)) opened = null;
      redraw(el("story"), ...happenings("일어난 일", rows, opened, toggle, "이 시각까지 도착한 기록이 없습니다.", options.live ? "" : wholeRecord(replay.all), (row) => go(rows.find((r) => r.key === row.key)?.mark ?? row.at)),
        ...(rows.some((r) => r.phase === "incident") ? [] : [node("p", "품질 판정 대기: 이 시각까지 접수된 품질 사건이 없습니다.", "quiet")]));
      drawTags(el("tags"), state, { equipment: TOOL, opened: metric, from: replay.from, to: replay.to, now, go, open: (next) => { metric = metric === next ? null : next; player!.refresh(); } });
      drawJoints(el("joints"), state, {
        tool: TOOL, from: replay.from, to: replay.to, now, opened: joint, whole: allJoints, go,
        toggle: (key) => { joint = key; player!.refresh(); }, more: () => { allJoints = !allJoints; player!.refresh(); },
      });
      const period = phase === "incident" ? state.incidents.get(chosen ?? "")?.at(-1) : undefined;
      player?.mark(storyRows(mode === "hindsight" ? replay.all : state, replay.to).flatMap((r) => (r.mark === undefined ? [] : [{ known: r.mark, label: `${r.title} ${r.state}`, chosen: r.tone === "stop" || r.tone === "affected" }])),
        period ? [period.suspectFrom, period.suspectTo ?? replay.to] : null);
      return;
    }
    if (replay.all.traffic.captured) {
      const request = requestAt(state, now);
      const picture = JSON.stringify(request);
      if (picture !== still) stage.showCommand(TOOL, request, true);
      still = picture;
      if (drawn !== version) {
        drawResult(el("result"), trafficResult(state));
        if (opened && !undeclared(state).some((h) => h.key === opened)) opened = null;
        drawTraffic(el("traffic"), state, opened, toggle);
        player?.mark(state.traffic.seen.filter((s) => !s.declared).map((s) => ({ known: s.at, label: `${s.from} 선언에 없음`, chosen: true })), null);
      }
      drawn = version;
      return;
    }
    if (replay.all.twin.expected) {
      if (drawn === version) return;
      drawn = version;
      drawResult(el("result"), driftResult(state));
      if (opened && !state.twin.answers.some((a) => String(a.at) === opened)) opened = null;
      drawDrift(el("drift"), state, opened, toggle);
      player?.mark(state.twin.answers.map((a) => ({ known: a.at, label: a.findings.length ? "트윈과 다름" : "트윈과 같음", chosen: a.findings.length > 0 })), null);
      stage.block(blockedNow(state));
      stage.annotate(laneNotes(state), null);
      stage.differ(new Set(state.twin.answers.at(-1)?.findings.map((f) => lastPart(f.equipment))));
      return;
    }
    // The list changes only when something arrived, so a playing replay does not rebuild it in every frame.
    const rows = rowsOf(state);
    // With hindsight the list is the same at every time, but which verdict was known then is not.
    const known = rows.flatMap((r) => r.cars.flatMap((c) => c.rulings)).filter((r) => knownBy(r, now)).length;
    if (drawn === `${version} ${chosen} ${car} ${known}`) return;
    drawn = `${version} ${chosen} ${car} ${known}`;
    drawCars(rows, moment, false);
    const period = state.incidents.get(chosen ?? "")?.at(-1);
    player?.mark([...state.incidents].flatMap(([id, all]) => all.map((r) => ({ known: r.known, label: `${id} 개정 ${r.revision} 도착`, chosen: id === chosen }))),
      period && period.status !== "withdrawn" ? [period.suspectFrom, period.suspectTo ?? (mode === "observed" ? now : replay.to)] : null);
  };
  player?.close();
  player = new Player(el("replay"), replay, options, onMoment);
  drawn = "";
  player.refresh();
  if (guided) startGuide(replay);
}

/** The guide, and whether the scene that is being opened begins with it. */
let guide: Guide | null = null;
let guided = false;
function leaveGuide(): void {
  guide?.close();
  [guide, guided] = [null, false];
}
function startGuide(replay: Replay): void {
  const own = player!;
  guide = new Guide(el("guide"), stopsIn(replay.all, CELL.unit), {
    still: matchMedia("(prefers-reduced-motion: reduce)").matches,
    go: ({ at, mode, view, basis }, play) => {
      inspect(null);
      own.pause();
      own.show(play && !basis ? at - LEAD : at, mode);
      history.replaceState(null, "", `#view=${view}`);
      markStop();
      stage.fly(viewNamed(location.hash));
      if (basis) inspect({ kind: "basis", id: basis }, false);
      else if (play) own.play();
      document.querySelector("aside")!.scrollTop = 0;
    },
    play: (on) => (on && !picked ? own.play() : own.pause()),
    ended: () => {
      leaveGuide();
      history.replaceState(null, "", `?scene=write${location.hash}`);
      address = location.search;
      el("start").focus();
    },
  });
  // In a narrow window the panel is under the scene.
  el("guide").scrollIntoView({ block: "nearest" });
}
el("start").addEventListener("click", () => {
  history.pushState(null, "", `?guide#view=${SCENES.write.view}`);
  address = location.search;
  unlink();
  showScene("write", true);
});

let tour: Tour | null = null;

const nameEquipment = (root: Object3D, index: HallIndex) => {
  for (const { equipmentInstanceId, primPath } of index.bindings.flatMap((b) => b.equipment)) findExported(root, primPath)!.userData.equipment = equipmentInstanceId;
};

/** The record named in a manifest, once it has the hash written there. */
async function recordOf(listed: string, turn = latest): Promise<Replay> {
  const text = new TextDecoder();
  const { events: named, origin } = JSON.parse(text.decode(await fetched(`replay/${listed}`))) as { events: { file: string; sha256: string }; origin: Origins };
  if (turn === latest) drawOrigins(origin);
  const events = await fetched(`replay/${named.file}`);
  if ((await sha256(events)) !== named.sha256) throw new Error("재생 기록이 목록에 적힌 파일과 다릅니다.");
  return new Replay(parseEvents(text.decode(events)));
}

const PLANT: PlayerOptions = { start: 0, speed: 15, modes: true, note: "구역 사이의 이동은 기록에 없어 그리지 않습니다. 레인 안의 자리와 조립 건물 안에서 이동 중인 위치는 추정입니다." };
/** A minute in which three robots run. */
const FIRST: { process: ProcessId; after: number } = { process: "weld", after: 1_180_000 };

/** The whole plant. The first building comes with the car model; the others are fetched while the first is on the screen. incident: the scene follows it to the cars it concerns. */
async function openPlant(incident: string | null = null): Promise<void> {
  const turn = ++latest;
  tour = null;
  const text = new TextDecoder();
  const report = async (id: string) => text.decode(await fetched(`examples/plant-${id}.json`));
  try {
    const [replay, hallIndex, carFile] = await Promise.all([recordOf("plant.manifest.json"), fetched("hall/hall.json").then((b) => JSON.parse(text.decode(b)) as HallIndex), fetched("hall/car.glb")]);
    if ((await sha256(carFile)) !== hallIndex.carSha256) throw new Error("차체 모델 파일이 색인에 적힌 파일과 다릅니다.");
    const model = await openHall(carFile);

    const loadShop = async (id: Exclude<RoomId, "hall">): Promise<Loaded> => {
      const [layer, listed, glb, judged] = await Promise.all([fetched(SHOPS[id]), fetched(`shops/${id}.json`), fetched(`shops/${id}.glb`), report(id)]);
      const index = await checkHall(text.decode(listed), { [id]: layer }, glb);
      const root = await openHall(glb);
      nameEquipment(root, index);
      return { judged: [{ scene: layer, report: judged }], root, find: findExported };
    };
    const loadHall = async (): Promise<Loaded> => {
      const [line, pbs, listed, glb, ...judged] = await Promise.all([fetched(LAYERS["line2-cell"]), fetched(LAYERS["pbs-exit"]), fetched("hall/hall.json"), fetched("hall/hall.glb"), report("line2-cell"), report("pbs-exit")]);
      const index = await checkHall(text.decode(listed), { "line2-cell": line, "pbs-exit": pbs }, glb);
      const root = await openHall(glb);
      nameEquipment(root, index);
      const stored = index.bodies.filter((b) => b.state === "painted");
      clearSkids(root, stored);
      root.add(placeBodies(model, index.bodies.filter((b) => !stored.includes(b))));
      return { judged: [{ scene: line, report: judged[0]! }, { scene: pbs, report: judged[1]! }], root, find: findExported };
    };
    const rooms = new Map<RoomId, Promise<Room>>();
    const room = (id: RoomId): Promise<Room> => {
      const known = rooms.get(id);
      if (known) return known;
      const loading = (id === "hall" ? loadHall() : loadShop(id)).then(async (loaded) => {
        const prepared = await prepare(loaded, true);
        let on = false;
        return {
          root: loaded.root, store: id === "hall" ? new Store(loaded.root) : null,
          show: (process: ProcessId) => {
            const view = { ...VIEWS, ...SHOP_VIEWS }[process]!;
            on = shownRoot === loaded.root;
            // Within a building the camera flies. Into another one it cuts.
            if (on) return stage.fly(view);
            shownRoot = loaded.root;
            present(prepared, view);
          },
        };
      });
      rooms.set(id, loading);
      // A building that did not come can be asked for again.
      loading.catch(() => rooms.delete(id));
      return loading;
    };
    let shownRoot: Object3D | null = null;
    /** Draws the incident again when a verdict becomes known, or when the reader goes back before one. */
    let retell: ((moment: Moment) => void) | null = null;

    const wanted = nameIn(location.hash, { ...VIEWS, ...SHOP_VIEWS });
    const begin = isProcess(wanted) && location.hash ? wanted : incident ? "line" : FIRST.process;
    const { root: body } = await room("body-shop"); // its skid is the one that every body stands on
    const fleet = new Fleet(body.getObjectByName("Skid")!, [...replay.all.bodies.keys()], hallIndex.lineHeights.skid);
    fleet.add("sedan", model, hallIndex.lineHeights.body);
    if (turn !== latest) return;

    sections({ replay: true, stops: true, tour: true, plant: !incident, incidents: Boolean(incident) });
    const current = new Tour({
      stage, fleet, host: el("plant"), room,
      looking: (process, ready) => {
        history.replaceState(null, "", `#view=${process}`);
        markStop();
        el("stage").toggleAttribute("data-loading", !ready);
      },
      failed: (e) => { if (turn === latest) { el("stage").removeAttribute("data-loading"); failed("이 구역을 열 수 없습니다", e); } },
      told: (all, { time, mode }, followed) => {
        drawSteps(el("stops"), stepsOf(all, time, followed));
        if (!incident) drawResult(el("result"), plantResult(all, time, mode));
      },
      inspect: (id) => inspect({ kind: "car", id }),
    }, replay.all, begin, incident);
    player?.pause();
    const reported = incident ? replay.all.incidents.get(incident)!.at(-1)! : null;
    // The verdicts arrive a moment after the report.
    const judgedAt = Math.max(...[...replay.all.rulings.values()].flat().filter((r) => r.incidentId === incident).map((r) => r.known));
    const start = (reported && judgedAt) ?? (begin === FIRST.process ? replay.from + FIRST.after : replay.from);
    player = new Player(el("replay"), replay, { ...PLANT, start, events: reported ? [judgedAt] : undefined, jump: reported ? undefined : { text: "다음 작업", after: (time) => current.hasNext(time), go: () => current.next() } }, (moment) => {
      shownMoment = moment;
      current.draw(moment);
      drawPicked();
      retell?.(moment);
    });
    current.player = player;
    tour = current;
    if (reported) {
      const rowsIn = (state: State) => {
        const all = journeys(state);
        return rowsOf(state).filter((r) => r.id === incident).map((r) => ({ ...r, cars: r.cars.map((c) => ({ ...c, where: whereAt(all.find((j) => j.unit === c.unit)!, reported.known) })) }));
      };
      let [car, drawn]: [string | null, string] = [null, ""];
      const draw = (rows: ReturnType<typeof rowsIn>, now: number): void => drawIncidents(el("result"), el("incidents"), rows, {
        chosen: incident, unit: car, now,
        choose: () => {},
        inspect: (id) => inspect({ kind: "car", id }),
        pick: (unit) => { car = unit; player!.refresh(); },
        // The robots ran in the middle of a visit.
        rewind: ({ name, visit }) => {
          player!.pause();
          void current.at("weld", visit!.enter + 5000, "hindsight").then(() => {
            select(lastPart(reported.equipmentRef));
            player!.tell(`${name}의 용접 시각으로 옮겼습니다. 판정은 이보다 뒤에 나왔습니다.`);
          });
        },
        back: () => { player!.pause(); void current.at("line", judgedAt); },
      });
      let [rows, version]: [ReturnType<typeof rowsIn>, string] = [[], ""];
      retell = ({ time: now, state, version: next }) => {
        if (next !== version) [rows, version] = [rowsIn(state), next];
        const known = `${version} ${car} ${rows.flatMap((r) => r.cars.flatMap((c) => c.rulings)).filter((r) => knownBy(r, now)).length}`;
        if (known === drawn) return;
        drawn = known;
        draw(rows, now);
        if (rows.length) player!.mark([{ known: reported.known, label: `${incident} 접수`, chosen: true }], [reported.suspectFrom, reported.suspectTo ?? replay.to]);
        else player!.mark([], null);
      };
      player.refresh();
    }
    if (reported || begin === FIRST.process) await current.look(begin);
    else current.go(begin);
    if (turn !== latest) return;
    await addSuv(fleet, hallIndex).then(() => { if (turn === latest) player?.refresh(); }, (e: unknown) => { if (turn === latest) failed("차체 모델을 열 수 없습니다", e); });
    for (const id of ["press-shop", "body-shop", "paint-shop", "hall"] as const) if (turn === latest) await room(id).catch(() => {});
  } catch (e) {
    if (turn === latest) showNothing("전 공정 기록을 열 수 없습니다", e);
  }
}

/** The judged layers of the assembly building, by the scene id of their approved prim tables. */
const ASSEMBLY_LAYERS = { "line2-cell": "examples/assembly.usda", "door-line": "examples/doors.usda" };
/** The height of the middle of a door on its carrier. */
const ON_CARRIER = 1.32;

/** The longer assembly line. The doors leave their car, get their windows on a line of their own and come back to the same car. */
async function openAssembly(): Promise<void> {
  const turn = ++latest;
  tour = null;
  player?.close();
  const text = new TextDecoder();
  try {
    const [replay, line, doors, listed, glb, ...reports] = await Promise.all([recordOf("assembly.manifest.json"), fetched(ASSEMBLY_LAYERS["line2-cell"]), fetched(ASSEMBLY_LAYERS["door-line"]), fetched("shops/assembly.json"),
      fetched("shops/assembly.glb"), ...["line2-cell", "door-line"].map((id) => fetched(`examples/assembly-${id}.json`))]);
    const index = await checkHall(text.decode(listed), { "line2-cell": line, "door-line": doors }, glb);
    const root = await openHall(glb);
    nameEquipment(root, index);
    const prepared = await prepare({ judged: [line, doors].map((scene, i) => ({ scene, report: text.decode(reports[i]) })), root, find: findExported }, true);
    if (turn !== latest) return;
    const { all } = replay;
    const fleet = new Pieces(root.getObjectByName("Skid")!, index.lineHeights.skid, root.getObjectByName("DoorCarrier")!, new Map([...all.bodies].map(([unit, b]) => [unit, b.model ?? "sedan"])));
    root.add(fleet.group);
    sections({ replay: true, stops: true, assembly: true });
    present(prepared, viewNamed(location.hash));
    const xOf = (station: string) => placeOf(root, station).x;
    const doorLine = placeOf(root, "door-station1").z;
    const trips = tripsOf(all);
    const marks = marksOf(all);
    let [unit, opened, drawn]: [string, string | null, string] = [STORY.unit, null, ""];
    const pick = (next: string) => { [unit, opened] = [next, null]; own.refresh(); };
    const own = (player = new Player(el("replay"), replay, { start: marks[0]!.known, speed: 15, modes: false, mode: "hindsight", events: marks.map((m) => m.known), note: "스테이션 사이를 가는 차량과 문의 위치는 앞뒤 기록의 시각으로 추정했습니다." }, (moment) => {
      const { time: now, cars } = moment;
      shownMoment = moment;
      drawPicked();
      const loose = doorsAt(trips, now, xOf).flatMap(({ trip, x, on, estimated }) => {
        const pieces = [trip.side, ...piecesOf(all, onto(all, trip.door, now).keys())];
        const station = on > 0 ? xOf(now < (trip.works[0]?.from ?? Infinity) ? trip.off.station : trip.back!.station) : x;
        const middle = fleet.middleOf(trip.from, trip.side, station, 0);
        // The inside of either door faces the slide that brings the window lift.
        return middle ? [{ trip, estimated, unit: trip.from, pieces, at: between(middle, [x, ON_CARRIER, doorLine], on), turn: trip.side === "door-lh" ? Math.PI * (1 - on) : 0, carried: on === 0 }] : [];
      });
      fleet.loose = loose;
      fleet.worn = new Map([...all.bodies.keys()].map((u) => [u, ["base", ...piecesOf(all, partsAt(all, u, now).keys())]]));
      const answer = answerAt(all, STORY.incident, now);
      // The record does not tell how a car went back to a station that it had left behind.
      const shownCars = cars.filter((c) => !c.next || xOf(c.next) >= xOf(c.station)).map((c) => {
        const standing = standingOf(answer, c.unit);
        const from = xOf(c.station);
        return { unit: c.unit, name: shortName(c.unit), verdict: standing, framed: standing !== null, estimated: c.next !== null, x: c.next ? from + (xOf(c.next) - from) * c.fraction : from, z: 0 };
      });
      stage.showFlags(loose.filter((l) => l.unit === unit).map(({ trip, at, estimated }) => ({ id: trip.door, text: `문 ${trip.door}`, at: [at[0], at[1] + 0.85, at[2]], estimated })));
      stage.showCars(fleet, shownCars, JSON.stringify([fleet.loose.map((l) => [l.at, l.pieces.length]), [...fleet.worn.values()].map((w) => w.length)]));
      stage.annotate(doingAt(all, now), unit);
      const told = `${unit} ${opened} ${all.fitting.changes.filter((c) => c.at <= now).length} ${all.fitting.answers.filter((a) => a.at <= now).length}`;
      if (told === drawn) return;
      drawn = told;
      drawResult(el("result"), assemblyResult(all, now));
      drawAssembly(el("assembly"), all, { now, unit, opened, pick, toggle: (key) => { opened = key; own.refresh(); }, go: (at) => { own.pause(); own.show(at); } });
    }));
    const { suspectFrom, suspectTo } = all.incidents.get(STORY.incident)!.at(-1)!;
    own.mark(marks, [suspectFrom, suspectTo ?? replay.to]);
    pickAssembly = pick;
    stopAssembly = (stop) => {
      const at = workAt(all, stop, unit);
      if (at === null) return;
      own.pause();
      own.show(at);
      own.tell(`${shortName(unit)}의 작업 시각으로 옮겼습니다.`);
    };
    for (const model of ["sedan", "suv"] as const) {
      const file = await fetched(`shops/${model}-parts.glb`);
      if ((await sha256(file)) !== index.carParts![model]) throw new Error("차체 모델 파일이 색인에 적힌 파일과 다릅니다.");
      const car = await openHall(file);
      if (turn !== latest) return;
      fleet.add(model, car, model === "suv" ? index.lineHeights.suv : index.lineHeights.body);
      own.refresh();
    }
  } catch (e) {
    if (turn === latest) showNothing("조립 기록을 열 수 없습니다", e);
  }
}

/** The end of the line. Finished cars are inspected, put right and shipped. */
async function openEnding(): Promise<void> {
  const turn = ++latest;
  tour = null;
  player?.close();
  const text = new TextDecoder();
  try {
    const [replay, layer, listed, glb, report, cars] = await Promise.all([recordOf("end-of-line.manifest.json"), fetched("examples/end-of-line.usda"), fetched("shops/end-of-line.json"), fetched("shops/end-of-line.glb"),
      fetched("examples/ending-eol-line.json"), fetched("shops/assembly.json")]);
    const index = await checkHall(text.decode(listed), { "eol-line": layer }, glb);
    const root = await openHall(glb);
    nameEquipment(root, index);
    const prepared = await prepare({ judged: [{ scene: layer, report: text.decode(report) }], root, find: findExported }, true);
    if (turn !== latest) return;
    const { all } = replay;
    const fleet = new Whole(new Map([...all.bodies].map(([unit, b]) => [unit, b.model ?? "sedan"])));
    root.add(fleet.group);
    sections({ replay: true, stops: true, ending: true });
    present(prepared, viewNamed(location.hash));
    const place = (station: string) => { const { x, z } = placeOf(root, station); return { x, z }; };
    const marks = ending.marksOf(all);
    let [unit, opened, drawn]: [string, string | null, string] = [ending.STORY, null, ""];
    const pick = (next: string) => { [unit, opened] = [next, null]; own.refresh(); };
    const own = (player = new Player(el("replay"), replay, { start: marks.find((m) => m.chosen)!.known, speed: 15, modes: false, mode: "hindsight", events: marks.map((m) => m.known), note: "스테이션 사이의 길과 대기 자리는 추정입니다. 기록에는 스테이션에 들어오고 나간 시각이 남습니다." }, (moment) => {
      const { time: now } = moment;
      shownMoment = moment;
      drawPicked();
      const spots = ending.carsAt(all, now, place);
      fleet.turned = new Map(spots.map((s) => [s.unit, s.turn]));
      stage.showCars(fleet, spots.map((s) => {
        const answer = ending.releaseAt(all, s.unit, now);
        const held = answer?.why === "held";
        return { unit: s.unit, name: shortName(s.unit), verdict: held ? "보류" : null, framed: held, estimated: s.estimated, x: s.x, z: s.z, label: 2.1, grounded: true };
      }), JSON.stringify(spots.map((s) => s.turn)));
      stage.annotate(ending.doingAt(all, now), unit);
      const told = `${unit} ${opened} ${all.ending.checks.filter((c) => c.at <= now).length} ${all.fitting.changes.filter((c) => c.at <= now).length} ${all.ending.answers.filter((a) => a.at <= now).length} ${[...all.ending.shipped.values()].filter((s) => s.at <= now).length} ${[...all.incidents.values()].filter(([r]) => r!.known <= now).length}`;
      if (told === drawn) return;
      drawn = told;
      drawResult(el("result"), ending.endingResult(all, unit, now));
      ending.drawEnding(el("ending"), all, { now, unit, opened, pick, toggle: (key) => { opened = key; own.refresh(); }, go: (at) => { own.pause(); own.show(at); } });
    }));
    own.mark(marks, null);
    pickAssembly = pick;
    stopAssembly = (stop) => {
      const at = ending.workAt(all, stop, unit);
      if (at === null) return;
      own.pause();
      own.show(at);
      own.tell(`${shortName(unit)}의 작업 시각으로 옮겼습니다.`);
    };
    const { carParts } = JSON.parse(text.decode(cars)) as HallIndex;
    for (const model of ["sedan", "suv"] as const) {
      const file = await fetched(`shops/${model}-parts.glb`);
      if ((await sha256(file)) !== carParts![model]) throw new Error("차체 모델 파일이 색인에 적힌 파일과 다릅니다.");
      const car = await openHall(file);
      if (turn !== latest) return;
      fleet.add(model, car);
      own.refresh();
    }
  } catch (e) {
    if (turn === latest) showNothing("검사 기록을 열 수 없습니다", e);
  }
}

/** The press line and the body line. Panels become parts and parts become bodies, and Sindri answers what each body was made of. */
async function openBodyLine(): Promise<void> {
  const turn = ++latest;
  tour = null;
  player?.close();
  const text = new TextDecoder();
  const scenes = ["press-line", "body-line"] as const;
  try {
    const [replay, listed, glb, ...layers] = await Promise.all([recordOf("body-line.manifest.json"), fetched("shops/body-line.json"), fetched("shops/body-line.glb"),
      ...scenes.map((id) => fetched(`examples/${id}.usda`)), ...scenes.map((id) => fetched(`examples/making-${id}.json`))]);
    const [press, body, ...reports] = layers;
    const index = await checkHall(text.decode(listed), { "press-line": press!, "body-line": body! }, glb);
    const root = await openHall(glb);
    nameEquipment(root, index);
    const prepared = await prepare({ judged: [press!, body!].map((scene, i) => ({ scene, report: text.decode(reports[i]) })), root, find: findExported }, true);
    if (turn !== latest) return;
    const { all } = replay;
    const fleet = new Pieces(root.getObjectByName("Skid")!, index.lineHeights.skid, null, new Map([...all.bodies].map(([unit, b]) => [unit, b.model!])), 4);
    root.add(fleet.group);
    sections({ replay: true, stops: true, making: true });
    present(prepared, viewNamed(location.hash));
    const place = (station: string) => { const { x, z } = placeOf(root, station); return { x, z }; };
    const marks = making.marksOf(all);
    let [unit, opened, drawn]: [string, string | null, string] = [making.STORY, null, ""];
    const pick = (next: string) => { [unit, opened] = [next, null]; own.refresh(); };
    const own = (player = new Player(el("replay"), replay, { start: marks.find((m) => m.chosen)!.known, speed: 15, modes: false, mode: "hindsight", events: marks.map((m) => m.known), note: "설비 사이의 길과 부품이 기다리는 자리는 추정입니다. 기록에는 작업마다 쓴 것과 만든 것, 시각이 남습니다." }, (moment) => {
      const { time: now } = moment;
      shownMoment = moment;
      drawPicked();
      const waiting = making.partsAt(all, now, place, (u, piece) => fleet.sizeOf(u, piece));
      fleet.loose = waiting.map((p) => ({ unit: p.unit, pieces: [p.piece], at: p.at, turn: 0, lie: (p.lie * Math.PI) / 2, carried: false }));
      fleet.worn = new Map([...all.bodies.keys()].map((u) => [u, making.wornBy(all, u, now)]));
      stage.showFlags(waiting.filter((p) => p.onto === unit).map(({ part, at, estimated }) => ({ id: part, text: part, at: [at[0], at[1] + 0.75, at[2]], estimated })));
      stage.showCars(fleet, making.bodiesAt(all, now, place).map((s) => {
        const bases = [...all.incidents.keys()].flatMap((id) => { const a = answerAt(all, id, now); return a ? making.basesOf(a, s.unit) : []; });
        const verdict = bases.some((b) => b === "sure" || b === "holding") ? "관련" : bases.includes("maybe") ? "가능성" : null;
        return { ...s, name: shortName(s.unit), verdict, framed: verdict === "관련" };
      }), JSON.stringify([waiting.map((p) => [p.part, p.at, p.lie]), [...fleet.worn.values()].map((w) => w.length)]));
      stage.annotate(making.doingAt(all, now), unit);
      const told = `${unit} ${opened} ${all.fitting.changes.filter((c) => c.at <= now).length} ${all.ending.checks.filter((c) => c.at <= now).length} ${all.permits.filter((p) => p.at <= now).length} ${all.making.origins.filter((a) => a.at <= now).length} ${[...all.incidents.values()].filter(([r]) => r!.known <= now).length}`;
      if (told === drawn) return;
      drawn = told;
      drawResult(el("result"), making.makingResult(all, unit, now));
      making.drawMaking(el("making"), all, { now, unit, opened, pick, toggle: (key) => { opened = key; own.refresh(); }, go: (at) => { own.pause(); own.show(at); } });
    }));
    own.mark(marks, null);
    pickAssembly = pick;
    stopAssembly = (stop) => {
      const at = making.workAt(all, stop, unit);
      if (at === null) return;
      own.pause();
      own.show(at);
      own.tell(`${shortName(unit)}의 작업 시각으로 옮겼습니다.`);
    };
    for (const model of ["sedan", "suv"] as const) {
      const file = await fetched(`shops/${model}-body.glb`);
      if ((await sha256(file)) !== index.bodyParts![model]) throw new Error("차체 모델 파일이 색인에 적힌 파일과 다릅니다.");
      const car = await openHall(file);
      if (turn !== latest) return;
      fleet.add(model, car, model === "suv" ? index.lineHeights.suv : index.lineHeights.body);
      own.refresh();
    }
  } catch (e) {
    if (turn === latest) showNothing("차체 기록을 열 수 없습니다", e);
  }
}

/** The whole paint line. Bodies get their layers, are baked and checked, and some of them are painted again. */
async function openPaintLine(): Promise<void> {
  const turn = ++latest;
  tour = null;
  player?.close();
  const text = new TextDecoder();
  try {
    const [replay, layer, listed, glb, report, hall, sedan] = await Promise.all([recordOf("paint-line.manifest.json"), fetched("examples/paint-line.usda"), fetched("shops/paint-line.json"), fetched("shops/paint-line.glb"),
      fetched("examples/painting-paint-line.json"), fetched("hall/hall.json"), fetched("hall/car.glb")]);
    const index = await checkHall(text.decode(listed), { "paint-line": layer }, glb);
    const hallIndex = JSON.parse(text.decode(hall)) as HallIndex;
    if ((await sha256(sedan)) !== hallIndex.carSha256) throw new Error("차체 모델 파일이 색인에 적힌 파일과 다릅니다.");
    const [root, model] = await Promise.all([openHall(glb), openHall(sedan)]);
    nameEquipment(root, index);
    const prepared = await prepare({ judged: [{ scene: layer, report: text.decode(report) }], root, find: findExported }, true);
    if (turn !== latest) return;
    const { all } = replay;
    const fleet = new Fleet(root.getObjectByName("Skid")!, [...all.bodies.keys()], hallIndex.lineHeights.skid);
    fleet.hang(root.getObjectByName("Hanger")!, hallIndex.lineHeights.skid);
    fleet.add("sedan", model, hallIndex.lineHeights.body);
    root.add(fleet.group);
    sections({ replay: true, stops: true, painting: true });
    present(prepared, viewNamed(location.hash));
    const place = (station: string) => { const { x, z } = placeOf(root, station); return { x, z }; };
    const marks = painting.marksOf(all);
    let [unit, opened, drawn]: [string, string | null, string] = [painting.STORY, null, ""];
    const pick = (next: string) => { [unit, opened] = [next, null]; own.refresh(); };
    const own = (player = new Player(el("replay"), replay, { start: marks.find((m) => m.chosen)!.known, speed: 15, modes: false, mode: "hindsight", events: marks.map((m) => m.known), note: "스테이션 안에서의 위치와 스테이션 사이의 길은 추정입니다. 기록에는 들어오고 나간 시각과 칠한 시각이 남습니다." }, (moment) => {
      const { time: now } = moment;
      shownMoment = moment;
      drawPicked();
      stage.showCars(fleet, painting.bodiesAt(all, now, place).map((s) => {
        const short = (painting.answerFor(all, s.unit, now)?.why ?? "finished") !== "finished";
        return { ...s, ...painting.wornBy(all, s.unit, now), model: all.bodies.get(s.unit)!.model, name: shortName(s.unit), verdict: short ? "미완료" : null, framed: false };
      }));
      stage.annotate(painting.doingAt(all, now), unit);
      const told = `${unit} ${opened} ${all.painting.coats.filter((c) => c.at <= now).length} ${[...all.visits.values()].filter((v) => v.enter <= now).length} ${[...all.visits.values()].filter((v) => v.leave !== null && v.leave <= now).length} ${all.ending.checks.filter((c) => c.at <= now).length} ${all.painting.answers.filter((a) => a.at <= now).length} ${[...all.incidents.values()].filter(([r]) => r!.known <= now).length}`;
      if (told === drawn) return;
      drawn = told;
      drawResult(el("result"), painting.paintingResult(all, unit, now));
      painting.drawPainting(el("painting"), all, { now, unit, opened, pick, toggle: (key) => { opened = key; own.refresh(); }, go: (at) => { own.pause(); own.show(at); } });
    }));
    own.mark(marks, null);
    pickAssembly = pick;
    stopAssembly = (stop) => {
      const at = painting.workAt(all, stop, unit);
      if (at === null) return;
      own.pause();
      own.show(at);
      own.tell(`${shortName(unit)}의 작업 시각으로 옮겼습니다.`);
    };
    await addSuv(fleet, hallIndex);
    if (turn === latest) own.refresh();
  } catch (e) {
    if (turn === latest) showNothing("도장 기록을 열 수 없습니다", e);
  }
}

/** The larger body store while the assembly line stands still. */
async function openCrowded(): Promise<void> {
  const turn = ++latest;
  tour = null;
  player?.close();
  const text = new TextDecoder();
  try {
    const [replay, layer, listed, glb, report, hall, sedan] = await Promise.all([recordOf("crowded.manifest.json"), fetched("examples/body-store.usda"), fetched("shops/body-store.json"), fetched("shops/body-store.glb"),
      fetched("examples/crowded-pbs-exit.json"), fetched("hall/hall.json"), fetched("hall/car.glb")]);
    const index = await checkHall(text.decode(listed), { "pbs-exit": layer }, glb);
    const hallIndex = JSON.parse(text.decode(hall)) as HallIndex;
    if ((await sha256(sedan)) !== hallIndex.carSha256) throw new Error("차체 모델 파일이 색인에 적힌 파일과 다릅니다.");
    const [root, model] = await Promise.all([openHall(glb), openHall(sedan)]);
    nameEquipment(root, index);
    const prepared = await prepare({ judged: [{ scene: layer, report: text.decode(report) }], root, find: findExported }, true);
    if (turn !== latest) return;
    const { all } = replay;
    const ways = crowded.waysOf(all);
    const fleet = new Fleet(root.getObjectByName("Skid")!, [...all.bodies.keys()], hallIndex.lineHeights.skid);
    fleet.add("sedan", model, hallIndex.lineHeights.body);
    root.add(fleet.group);
    const store = new Store(root);
    const visits = [...all.visits.values()];
    sections({ replay: true, stops: true, crowded: true });
    present(prepared, viewNamed(location.hash));
    const marks = crowded.marksOf(all, ways);
    const [wet] = all.skids.asked;
    let [unit, opened, drawn]: [string, string | null, string] = [crowded.STORY, null, ""];
    const pick = (next: string) => { [unit, opened] = [next, null]; own.refresh(); };
    const own = (player = new Player(el("replay"), replay, { start: crowded.fullest(ways) + 60_000, speed: 15, modes: false, mode: "hindsight", events: [...new Set(marks.map((m) => m.known))], note: "레인 안의 자리는 들어온 순서로 정했고, 구르는 동안의 위치는 추정입니다. 기록에는 레인과 리프트에 들어오고 나간 시각이 남습니다." }, (moment) => {
      const { time: now } = moment;
      shownMoment = moment;
      drawPicked();
      const wrong = crowded.mistaken(all, now);
      const spots = crowded.bodiesAt(store.floor, ways, now);
      stage.showCars(fleet, spots.map((s) => ({ ...s, state: "painted" as const, ...all.bodies.get(s.unit), name: shortName(s.unit), verdict: wrong.has(s.unit) ? "기록과 다름" : null, framed: wrong.has(s.unit) })), store.move(visits, spots, now));
      stage.annotate(new Map(), unit);
      const told = `${unit} ${opened} ${Math.floor(now / 1000)}`;
      if (told === drawn) return;
      drawn = told;
      drawResult(el("result"), crowded.crowdedResult(all, ways, now));
      crowded.drawCrowded(el("crowded"), all, ways, { now, unit, opened, pick, toggle: (key) => { opened = key; own.refresh(); }, go: (at) => { own.pause(); own.show(at); } });
    }));
    own.mark(marks, wet ? [wet.from, wet.to] : null);
    pickAssembly = pick;
    await addSuv(fleet, hallIndex);
    if (turn === latest) own.refresh();
  } catch (e) {
    if (turn === latest) showNothing("보관장 기록을 열 수 없습니다", e);
  }
}

/** The buildings of the run through the whole plant, with their judged layers and the reports of those. */
const BUILDINGS: Record<whole.RoomId, { shop: string; layers: Record<string, string>; reports: string[] }> = {
  "body-line": { shop: "shops/body-line", layers: { "press-line": "examples/press-line.usda", "body-line": "examples/body-line.usda" }, reports: ["making-press-line", "making-body-line"] },
  "paint-line": { shop: "shops/paint-line", layers: { "paint-line": "examples/paint-line.usda" }, reports: ["painting-paint-line"] },
  hall: { shop: "hall/hall", layers: LAYERS, reports: ["store-line2-cell", "store-pbs-exit"] },
  assembly: { shop: "shops/assembly", layers: ASSEMBLY_LAYERS, reports: ["assembly-line2-cell", "assembly-door-line"] },
  "end-of-line": { shop: "shops/end-of-line", layers: { "eol-line": "examples/end-of-line.usda" }, reports: ["ending-eol-line"] },
};

/** Twelve cars from the coil to the yard. The building on the screen comes first, and the others while the reader looks at it. */
async function openWhole(): Promise<void> {
  const turn = ++latest;
  tour = null;
  player?.close();
  const text = new TextDecoder();
  try {
    const [replay, hall, shop, body] = await Promise.all([recordOf("whole-plant.manifest.json"), ...["hall/hall.json", "shops/assembly.json", "shops/body-line.json"].map((f) => fetched(f).then((b) => JSON.parse(text.decode(b)) as HallIndex))]) as [Replay, HallIndex, HallIndex, HallIndex];
    const { all } = replay;
    const stays = new Map([...all.bodies.keys()].map((u) => [u, whole.staysOf(all, u)]));
    const listed: Record<string, string | undefined> = {
      "hall/car.glb": hall.carSha256, "hall/suv.glb": hall.suvSha256, ...Object.fromEntries(MODELS.flatMap((m) => [[`shops/${m}-parts.glb`, shop.carParts![m]], [`shops/${m}-body.glb`, body.bodyParts![m]]])),
    };
    /** Two buildings use the same car models. */
    const models = new Map<string, Promise<Object3D>>();
    const model = (path: string) => {
      const loading = models.get(path) ?? fetched(path).then(async (file) => {
        if ((await sha256(file)) !== listed[path]) throw new Error("차체 모델 파일이 색인에 적힌 파일과 다릅니다.");
        return openHall(file);
      });
      models.set(path, loading);
      loading.catch(() => models.delete(path));
      return loading;
    };
    const rooms = new Map<whole.RoomId, Promise<{ prepared: Prepared; drawn: Building }>>();
    const room = (id: whole.RoomId) => {
      const known = rooms.get(id);
      if (known) return known;
      const { shop: path, layers, reports } = BUILDINGS[id];
      const load = async () => {
        const [index, glb, ...files] = await Promise.all([fetched(`${path}.json`), fetched(`${path}.glb`), ...Object.values(layers).map(fetched), ...reports.map((r) => fetched(`examples/${r}.json`))]);
        const scenes = files.slice(0, reports.length);
        const checked = await checkHall(text.decode(index), Object.fromEntries(Object.keys(layers).map((l, i) => [l, scenes[i]!])), glb!);
        const root = await openHall(glb!);
        nameEquipment(root, checked);
        if (id === "hall") clearSkids(root, checked.bodies.filter((b) => b.state === "painted"));
        const prepared = await prepare({ judged: scenes.map((scene, i) => ({ scene, report: text.decode(files[reports.length + i]) })), root, find: findExported }, true);
        const drawn = building(id, root, checked.lineHeights ?? hall.lineHeights, stage, all, stays);
        // The first car model is enough for a picture. The other one follows.
        const add = async (m: (typeof MODELS)[number]) => { drawn.add(m, await model(drawn.files[m])); if (turn === latest) player?.refresh(); };
        await add("sedan");
        void add("suv").catch((e: unknown) => { if (turn === latest) failed("차체 모델을 열 수 없습니다", e); });
        return { prepared, drawn };
      };
      const loading = load();
      rooms.set(id, loading);
      loading.catch(() => rooms.delete(id));
      return loading;
    };

    const marks = whole.marksOf(all);
    const start = marks.findLast((m) => m.chosen)!.known;
    const asked = nameIn(location.hash);
    let area: whole.AreaId = whole.AREAS.find((a) => a.id === asked)?.id ?? "ending";
    let shownRoom: { id: whole.RoomId; drawn: Building } | null = null;
    let [unit, opened, every, drawn]: [string, string | null, boolean, string] = [whole.STORY, null, false, ""];
    let follows = whole.areaAt(stays.get(unit)!, start) === area;
    let look = 0;
    const first = await room(whole.roomOf(area));
    if (turn !== latest) return;
    sections({ replay: true, stops: true, whole: true });

    /** Behind the last station a car waits in the yard. */
    const viewFor = (next: whole.AreaId, now: number) => VIEWS[next === "ending" && now >= stays.get(unit)!.at(-1)!.to ? "yard" : next]!;
    const enter = async (next: whole.AreaId): Promise<void> => {
      const own = ++look;
      area = next;
      history.replaceState(null, "", `#view=${next}`);
      markStop();
      const id = whole.roomOf(next);
      // Within a building the camera flies. Into another one it cuts.
      if (shownRoom?.id === id) return stage.fly(viewFor(next, player!.now));
      el("stage").toggleAttribute("data-loading", true);
      try {
        const { prepared, drawn: building } = await room(id);
        if (own !== look || turn !== latest) return;
        shownRoom = { id, drawn: building };
        present(prepared, viewFor(next, player!.now));
        player?.refresh();
      } catch (e) {
        if (own === look && turn === latest) failed("이 구역을 열 수 없습니다", e);
      }
      if (own === look) el("stage").removeAttribute("data-loading");
    };
    const moments = whole.momentsOf(all, stays);
    const told = (now: number) => moments.findLastIndex((at) => at <= now);
    const goTo = (at: number, to?: whole.AreaId) => {
      own.pause();
      if (to) { follows = false; if (to !== area) void enter(to); }
      own.show(at);
    };
    const pick = (next: string) => { [unit, opened, follows] = [next, null, true]; own.refresh(); };
    const draw = (now: number) => {
      const next = whole.areaAt(stays.get(unit)!, now);
      if (follows && next !== area) void enter(next);
      if (shownRoom?.id === whole.roomOf(area)) shownRoom.drawn.draw(now, unit);
      const looked = `${unit} ${opened} ${every} ${follows} ${told(now)}`;
      if (looked === drawn) return;
      drawn = looked;
      const counts = whole.countsAt(stays, now);
      for (const a of el("stops").querySelectorAll("a")) {
        const count = counts.get(new URLSearchParams(a.hash.slice(1)).get("view") as whole.AreaId);
        a.querySelector("b")?.remove();
        if (count) a.append(node("b", String(count)));
      }
      drawResult(el("result"), whole.wholeResult(all, unit, stays.get(unit)!, now));
      whole.drawWhole(el("whole"), all, stays, {
        now, unit, opened, every, follows, pick,
        follow: () => { follows = !follows; own.refresh(); },
        toggle: (key) => { opened = key; own.refresh(); },
        more: () => { every = !every; own.refresh(); },
        go: (row) => goTo(row.at, row.area),
        see: (car, to) => {
          const stay = stays.get(car)!.find((s) => s.area === to);
          if (!stay) return;
          [unit, opened] = [car, null];
          goTo(stay.from, to);
          follows = true;
          own.tell(`${shortName(car)}: ${whole.AREAS.find((a) => a.id === to)!.name} 구역에 들어온 시각으로 옮겼습니다.`);
        },
      });
    };
    const own = (player = new Player(el("replay"), replay, { start, speed: 15, modes: false, mode: "hindsight", events: marks.map((m) => m.known), note: "스테이션 사이의 길과 대기 자리는 추정입니다. 구역 사이의 이동은 기록에 없어 그리지 않습니다." }, (moment) => {
      shownMoment = moment;
      drawPicked();
      draw(moment.time);
    }));
    own.mark(marks, null);
    shownRoom = { id: whole.roomOf(area), drawn: first.drawn };
    present(first.prepared, viewFor(area, start));
    markStop();
    own.refresh();
    pickAssembly = pick;
    stopAssembly = (stop) => {
      const next = stop as whole.AreaId;
      follows = false;
      const { from, to } = whole.hoursOf(all, stays, next);
      const moved = own.now < from || own.now >= to;
      void enter(next);
      if (!moved) return own.refresh();
      own.pause();
      own.show(from);
      own.tell(`${whole.AREAS.find((a) => a.id === next)!.name} 작업이 시작되는 시각으로 옮겼습니다.`);
    };
    for (const id of Object.keys(BUILDINGS) as whole.RoomId[]) if (turn === latest) await room(id).catch(() => {});
  } catch (e) {
    if (turn === latest) showNothing("전 공정 기록을 열 수 없습니다", e);
  }
}

/** What a click on a car does in the assembly building, on the body line, on the paint line and at the end of the line. Its section of the panel is about one car. */
let pickAssembly: (unit: string) => void = () => {};
/** What a stop does there besides the camera. */
let stopAssembly: (stop: string) => void = () => {};

/** A record without a place in the hall. A board of its times stands where the scene would be. */
async function openHold(): Promise<void> {
  const turn = ++latest;
  tour = null;
  player?.close();
  try {
    const replay = await recordOf("hold.manifest.json");
    if (turn !== latest) return;
    shown = [];
    stage.show(null, []);
    sections({ replay: true, hold: true });
    const marks = holdHappenings(replay.all).filter((r) => r.mark !== undefined).reverse();
    let [opened, drawn, moment]: [string | null, string, Moment | null] = [null, "", null];
    const board = () => moment && drawBoard(el("board"), moment.state, { from: replay.from, to: replay.to, now: moment.time });
    const own = (player = new Player(el("replay"), replay, { start: marks[0]!.mark!, speed: 2, modes: false, events: marks.map((r) => r.mark!), note: "이 시각까지 남은 기록만 보여 줍니다. 단계의 상태는 게이트가 읽은 시각에 바뀝니다." }, (next) => {
      moment = next;
      board();
      if (drawn === `${next.version} ${opened}`) return;
      if (opened && !holdHappenings(next.state).some((r) => r.key === opened)) opened = null;
      drawn = `${next.version} ${opened}`;
      drawResult(el("result"), holdResult(next.state));
      drawHold(el("hold"), next.state, opened, (key) => { opened = key; own.refresh(); }, (row) => { own.pause(); own.show(row.at); });
    }));
    own.mark(marks.map((r) => ({ known: r.mark!, label: `${r.title} ${r.state}`, chosen: r.tone === "unknown" || r.tone === "stop" })), null);
    redrawBoard = board;
  } catch (e) {
    if (turn === latest) showNothing("기록을 열 수 없습니다", e);
  }
}
let redrawBoard: () => unknown = () => {};
new ResizeObserver(() => { if (!el("board").hidden) redrawBoard(); }).observe(el("board"));

/** A second car model is large and most records do without it, so it comes after the first picture. */
async function addSuv(fleet: Fleet, index: HallIndex): Promise<void> {
  const glb = await fetched("hall/suv.glb");
  if ((await sha256(glb)) !== index.suvSha256) throw new Error("차체 모델 파일이 색인에 적힌 파일과 다릅니다.");
  fleet.add("suv", await openHall(glb), index.lineHeights.suv);
}

/** The hall with the judged layers, and the record that plays in it. room: for how many cars, when the record does not name them yet. */
async function hallOf({ reports, change, release, store, focus }: Example, recorded: Promise<{ replay: Replay; options: PlayerOptions; room?: number } | null>): Promise<Loaded> {
  const text = new TextDecoder();
  const [[line, pbs, hallIndex, glb, car], record, changed, ...judged] = await Promise.all([
    Promise.all([LAYERS["line2-cell"], LAYERS["pbs-exit"], "hall/hall.json", "hall/hall.glb", "hall/car.glb"].map(fetched)) as Promise<Five>,
    recorded,
    change ? fetched(`examples/${change}`) : null,
    ...Object.entries(reports).map(async ([id, report]) => ({ id: id as keyof typeof LAYERS, report: text.decode(await fetched(`examples/${report}.json`)) })),
  ]);
  const layers = { "line2-cell": line, "pbs-exit": pbs };
  const index = await checkHall(text.decode(hallIndex), layers, glb, car);
  const { bodies, lineHeights } = index;
  const [root, model] = await Promise.all([openHall(glb), openHall(car)]);
  nameEquipment(root, index);
  const { all } = record?.replay ?? {};
  const fleet = new Fleet(root.getObjectByName("Skid")!, [...new Set([...(all?.visits.values() ?? [])].map((v) => v.unit))], lineHeights.skid, record?.room);
  fleet.add("sedan", model, lineHeights.body);
  const stored = bodies.filter((b) => b.state === "painted");
  if (store) clearSkids(root, stored);
  root.add(placeBodies(model, store ? bodies.filter((b) => !stored.includes(b)) : bodies), fleet.group);
  const hasSuv = Boolean(record?.room) || [...(all?.bodies.values() ?? [])].some((b) => b.model === "suv");
  return {
    judged: judged.map(({ id, report }) => ({ scene: layers[id], report })), root, find: findExported,
    release,
    change: changed ? JSON.parse(text.decode(changed)) as Change : undefined,
    hall: record ? { fleet, focus, ...record, store: store ? new Store(root) : null, more: hasSuv ? () => addSuv(fleet, index) : null } : undefined,
  };
}

function showScene(id: SceneId, withGuide = false): void {
  leaveGuide();
  guided = withGuide;
  drawMenu(id);
  drawScene(id);
  drawOrigins(null);
  if (id === "plant") return void openPlant();
  if (id === "quality") return void openPlant("robot1");
  if (id === "hold") return void openHold();
  if (id === "making") return void openBodyLine();
  if (id === "layers") return void openPaintLine();
  if (id === "doors") return void openAssembly();
  if (id === "shipping") return void openEnding();
  if (id === "whole") return void openWhole();
  if (id === "crowded") return void openCrowded();
  const example = EXAMPLES[id];
  const { record } = example;
  void open(() => hallOf(example, record ? recordOf(record.manifest).then((replay) => ({ replay, options: record.player(replay) })) : Promise.resolve(null)), true);
}

/** How the services are connected. It is no scene: nothing is replayed, and the 3D view stays away. */
function openMap(): void {
  latest++;
  tour = null;
  player?.close();
  leaveGuide();
  shown = [];
  stage.show(null, []);
  drawMenu("map");
  drawOrigins(null, "연동 구성");
  document.title = "서비스 연동도 · Idavoll";
  el("scene").hidden = true;
  document.querySelector("aside")!.scrollTop = 0;
  sections({ map: true });
  new ServiceMap(el("map"), el("way"), "서비스는 코드를 공유하지 않고 발행한 파일과 메시지로만 이어집니다. 선을 누르면 오가는 데이터와 받는 쪽의 검사, 연결을 확인한 게이트가 나옵니다. 상자를 누르면 그 서비스에 이어진 선만 남습니다.", (id) => linkTo(id, SCENES[id].title));
}

/** The line that runs on this computer now. The published page has no server that could tell of one. */
function openLive(): void {
  leaveGuide();
  drawMenu(null);
  el("where").replaceChildren(node("span", "이 컴퓨터 / "), node("b", "지금 도는 라인"));
  drawOrigins(null, "연결 전");
  document.title = "지금 도는 라인 · Idavoll";
  el("scene").hidden = false;
  el("scene").replaceChildren(node("p", "이 컴퓨터에서 도는 게이트 E25의 기록을 오는 대로 보여 줍니다. 명령, 설비 값, 차량 출입과 품질 사건은 바로 나오고, 품질 판정과 태그 이력 판정은 실행을 마감한 뒤에 나옵니다."));
  const example: Example = { reports: { "line2-cell": "republished" }, focus: CELL };
  let replay: Replay;
  let origin: Origins | null = null;
  let said = "";
  const line = () => {
    const { standing, beat, now } = mine;
    const words = wordsOf(standing, beat);
    if (words.title !== said) {
      drawOrigins(origin, `합성 설비 · ${words.title}`);
      el("kind").toggleAttribute("data-live", standing === "live");
      said = words.title;
    }
    return { ...words, now: now ?? replay.to, on: standing === "live", heard: beat?.heard ?? null };
  };
  /** Nothing is known of the cars yet. The line has three stations. */
  const begin = (from: number) => {
    const next = (replay = new Replay([], from));
    const options: PlayerOptions = { start: from, speed: 1, modes: false, events: () => eventsOf(storyRows(next.all, next.to)), live: line };
    void open(() => hallOf(example, Promise.resolve({ replay: next, options, room: 12 })), true);
  };
  const mine = (link = new Link({
    hello: (h) => { [origin, said] = [h.origin, ""]; begin(Date.parse(h.began)); },
    record: (e) => replay.add(readEvent(e, replay.events.length + 1), mine.now ?? undefined),
    closed: ({ outcome, events }) => {
      if (outcome !== "PASS") return;
      const whole = new Replay(readEvents(events));
      el("kind").removeAttribute("data-live");
      drawOrigins(origin, "마감된 합성 기록");
      void open(() => hallOf(example, Promise.resolve({ replay: whole, options: EXAMPLES.verdicts.record!.player(whole) })), true);
    },
    failed: (e) => showNothing("실시간 기록을 읽을 수 없습니다", e),
  }));
  begin(Date.now());
}

function openFiles(files: File[]): void {
  unlink();
  leaveGuide();
  drawMenu(null);
  drawOrigins(null, "직접 연 파일");
  el("scene").hidden = true;
  void open(async () => {
    const scene = files.filter((f) => f.name.endsWith(".usda"));
    const report = files.filter((f) => f.name.endsWith(".json"));
    if (scene.length !== 1 || report.length !== 1) throw new Error("장면(.usda)과 판정(.json) 파일을 하나씩 함께 골라 주세요.");
    const bytes = new Uint8Array(await scene[0]!.arrayBuffer());
    return { judged: [{ scene: bytes, report: await report[0]!.text() }], root: openScene(bytes), find: findPrim };
  }, false);
}

const linkTo = (id: SceneId, text: string): HTMLAnchorElement => {
  const link = node("a", text) as HTMLAnchorElement;
  link.href = addressOf(id);
  link.addEventListener("click", (e) => {
    // A new tab or window is the browser's own business.
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    goTo(id);
  });
  return link;
};

/** The menu, where the reader is in it, and the scenes before and after. id: null for a file of the reader's own. */
function drawMenu(here: SceneId | "map" | null): void {
  const id = here === "map" ? null : here;
  openMenu(false);
  el("scenes").textContent = `☰ 장면 ${SCENE_IDS.length}개`;
  el("groups").replaceChildren(...Object.entries(GROUPS).flatMap(([group, name]) => {
    const list = node("ul");
    list.append(...SCENE_IDS.filter((s) => SCENES[s].group === group).map((s) => {
      const item = node("li");
      const link = linkTo(s, SCENES[s].title);
      if (s === id) link.setAttribute("aria-current", "page");
      item.append(link);
      return item;
    }));
    return [node("h2", name), list];
  }));
  const services = node("a", "서비스 연동도") as HTMLAnchorElement;
  services.href = "?map";
  if (here === "map") services.setAttribute("aria-current", "page");
  services.addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    history.pushState(null, "", "?map");
    address = location.search;
    unlink();
    openMap();
  });
  const first = node("ul");
  first.append(node("li"));
  first.firstElementChild!.append(services);
  el("groups").prepend(node("h2", "전체 구성"), first);
  // Only the development server passes on what a line on this computer tells, and the published page is built without it.
  if (import.meta.env.DEV) {
    const running = node("a", "실시간으로 보기") as HTMLAnchorElement;
    running.href = "?live#view=boundary";
    if (link) running.setAttribute("aria-current", "page");
    const [list, item] = [node("ul"), node("li")];
    item.append(running);
    list.append(item);
    el("groups").append(node("h2", "이 컴퓨터"), list);
  }
  el("where").replaceChildren(...(id ? [node("span", `${GROUPS[SCENES[id].group]} / `), node("b", SCENES[id].title)] : [node("b", here ? "서비스 연동도" : "직접 연 파일")]));
  if (!id) return el("pager").replaceChildren();
  const at = SCENE_IDS.indexOf(id);
  const step = (by: number, sign: string, label: string) => {
    const to = SCENE_IDS[at + by];
    if (!to) return node("span", sign, "quiet");
    const link = linkTo(to, sign);
    link.setAttribute("aria-label", `${label} 장면: ${SCENES[to].title}`);
    link.title = SCENES[to].title;
    return link;
  };
  el("pager").replaceChildren(step(-1, "‹", "앞"), node("span", `${at + 1} / ${SCENE_IDS.length}`), step(1, "›", "다음"));
}

/** The menu lies over the page when the window is narrow. */
function openMenu(open: boolean): void {
  const was = document.body.hasAttribute("data-menu");
  document.body.toggleAttribute("data-menu", open);
  el("scenes").setAttribute("aria-expanded", String(open));
  if (open) (el("menu").querySelector<HTMLElement>("[aria-current]") ?? el("menu").querySelector("a"))?.focus();
  else if (was) el("scenes").focus();
}
el("scenes").addEventListener("click", () => openMenu(!document.body.hasAttribute("data-menu")));
addEventListener("keydown", (e) => { if (e.key === "Escape" && document.body.hasAttribute("data-menu")) openMenu(false); });
addEventListener("pointerdown", (e) => {
  if (document.body.hasAttribute("data-menu") && !(e.target as Element).closest("#menu, #scenes")) openMenu(false);
});
el("sources").addEventListener("click", () => el<HTMLDialogElement>("about").showModal());

const PRODUCT: Record<string, string> = { bifrost: "Bifrost", forseti: "Forseti", hermod: "Hermod", huginn: "Huginn", muninn: "Muninn", sindri: "Sindri", tyr: "Tyr", "resequence-twin-lab": "트윈(resequence-twin-lab)" };
function drawOrigins(origin: Origins | null, kind = "검사 결과"): void {
  el("kind").textContent = `${origin?.synthetic && kind === "검사 결과" ? "합성 기록" : kind} · 읽기 전용`;
  el("products").hidden = !origin;
  if (!origin) return;
  const own = origin.repository.split("/").at(-1)!;
  const commits = Object.entries(origin.commits ?? (origin.commit ? { [own]: origin.commit } : {}));
  const list = node("ul");
  list.append(...commits.map(([name, commit]) => {
    const item = node("li");
    const link = node("a", commit.slice(0, 7)) as HTMLAnchorElement;
    Object.assign(link, { href: `${origin.repository.slice(0, -own.length)}${name}/commit/${commit}`, target: "_blank", rel: "noreferrer" });
    item.append(node("span", PRODUCT[name] ?? name), link);
    return item;
  }));
  const box = node("div");
  box.append(list, node("p", origin.gate ? `${own}의 게이트 ${origin.gate}가 남긴 기록입니다.` : `${PRODUCT[own] ?? own}의 시험 각본으로 만든 기록입니다.`, "quiet"));
  el("products").replaceChildren(node("summary", `이 실행에 쓴 제품: ${commits.map(([name]) => (PRODUCT[name] ?? name).split("(")[0]).join(", ")}`), box);
}
addEventListener("click", (e) => { if (!(e.target as Element).closest?.("#products")) el<HTMLDetailsElement>("products").open = false; });

/** Goes to a scene, which has an address of its own. */
function goTo(id: SceneId): void {
  history.pushState(null, "", addressOf(id));
  document.querySelector("aside")!.scrollTop = 0;
  address = location.search;
  unlink();
  showScene(id);
}

function drawScene(id: SceneId): void {
  const { title, text, next } = SCENES[id];
  document.title = `${title} · Idavoll`;
  el("scene").hidden = false;
  el("scene").replaceChildren(node("p", text));
  if (!next) return;
  el("scene").append(linkTo(next, `이어서 보기: ${SCENES[next].title}`));
}

/** Opens the scene that the address names. The view of the scene is used when the address names none. */
function openAddress(): void {
  unlink();
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("live")) return openLive();
  if (new URLSearchParams(location.search).has("map")) return openMap();
  const id = sceneIn(location.search);
  if (!id) {
    latest++;
    tour = null;
    leaveGuide();
    drawMenu("write");
    el("where").replaceChildren(node("b", "없는 장면"));
    el("pager").replaceChildren();
    for (const a of el("groups").querySelectorAll("[aria-current]")) a.removeAttribute("aria-current");
    drawOrigins(null, "기록 없음");
    el("scene").hidden = true;
    sections({});
    return showNothing("이 주소의 장면이 없습니다", new Error("메뉴에서 장면을 골라 주세요."));
  }
  const withGuide = id === "write" && new URLSearchParams(location.search).has("guide");
  if (!location.hash) history.replaceState(null, "", withGuide ? `?guide#view=${SCENES.write.view}` : addressOf(id));
  showScene(id, withGuide);
}
let address = location.search;
addEventListener("popstate", () => {
  if (location.search !== address) openAddress();
  address = location.search;
});
const input = el<HTMLInputElement>("files");
input.addEventListener("change", () => {
  if (input.files?.length) openFiles([...input.files]);
  input.value = "";
});
document.addEventListener("dragover", (e) => e.preventDefault());
document.addEventListener("drop", (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files.length) openFiles([...e.dataTransfer.files]);
});
stage.onPick = (id) => inspect({ kind: "equipment", id });
stage.onPickCar = (id) => (["assembly", "making", "painting", "ending", "whole", "crowded"].every((part) => el(part).hidden) ? inspect({ kind: "car", id }) : pickAssembly(id));
function drawStops(named: Record<string, string>): void {
  el("stops").replaceChildren(...Object.entries(named).map(([name, text]) => {
    const link = node("a", text) as HTMLAnchorElement;
    link.href = `#view=${name}`;
    link.addEventListener("click", (e) => {
      if (tour) {
        e.preventDefault();
        return tour.go(name as ProcessId);
      }
      if (!el("whole").hidden) {
        e.preventDefault();
        return stopAssembly(name);
      }
      if (["assembly", "making", "painting", "ending"].some((part) => !el(part).hidden)) stopAssembly(name);
      // The same stop again brings the camera back, although the address does not change.
      if (nameIn(location.hash) === name) stage.fly(viewNamed(`#view=${name}`));
    });
    return link;
  }));
  markStop();
}
function markStop(): void {
  const name = tour ? tour.process : nameIn(location.hash);
  for (const a of el("stops").querySelectorAll("a")) a.setAttribute("aria-current", String(a.hash === `#view=${name}`));
}
addEventListener("hashchange", () => {
  const { process } = tour ?? {};
  const asked = nameIn(location.hash, { ...VIEWS, ...SHOP_VIEWS });
  if (tour) return void (asked !== process && isProcess(asked) && tour.go(asked));
  if (!el("whole").hidden) return whole.AREAS.some((a) => a.id === asked) ? stopAssembly(asked) : undefined;
  markStop();
  if (!el("stops").hidden) stage.fly(viewNamed(location.hash));
});
openAddress();
