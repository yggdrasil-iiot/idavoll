import "./style.css";
import { type Object3D, Vector3 } from "three";
import { Fleet, placeBodies } from "./cars";
import { type Definition, type Mark, type Report, type Row, type View, headline, parseReport, sha256, together, viewOf } from "./report";
import { drawCommands, flightAt } from "./commands";
import { type HallIndex, checkHall, findExported, openHall } from "./hall";
import { drawIncidents, rowsOf } from "./incidents";
import { type Moment, Player, type PlayerOptions } from "./player";
import { Replay, lastPart, parseEvents, shortName } from "./replay";
import { findPrim, openScene, paint } from "./scene";
import { Stage } from "./stage";
import { Store, clearSkids, drawStore, spotOf, storeRows } from "./store";
import { STOPS, nameIn, viewNamed } from "./views";

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = newStage();
let shown: Row[] = [];
let latest = 0;
const TOOL = "nutrunner1";
/** The judged layers of the hall, by the scene id of their approved prim table. */
const LAYERS = { "line2-cell": "examples/line2.usda", "pbs-exit": "examples/pbs.usda" };

/** What an example shows: the reports of the judged layers, a record to play back, and where to look first. store: the lanes hold only recorded bodies. */
interface Example { reports: Partial<Record<keyof typeof LAYERS, string>>; manifest: string; player: (from: number) => PlayerOptions; view?: string; store?: boolean }
// 200 s after the first arrival there is a car at station 1 and one at station 3.
const LINE = { manifest: "manifest.json", player: (from: number) => ({ start: from + 200_000, speed: 30, modes: true }) };
const EXAMPLES: Record<string, Example> = {
  revised: { reports: { "line2-cell": "revised" }, ...LINE },
  republished: { reports: { "line2-cell": "republished" }, ...LINE },
  command: { reports: { "line2-cell": "republished" }, manifest: "command.manifest.json", player: (from) => ({ start: from, speed: 1, modes: false }), view: "boundary" },
  store: {
    reports: { "line2-cell": "store-line2-cell", "pbs-exit": "store-pbs-exit" }, manifest: "store.manifest.json", view: "storage", store: true,
    player: (from) => ({ start: from + 5000, speed: 15, modes: false, mode: "hindsight", note: "레인 안의 자리와 이동 중인 위치는 기록된 순서와 시각으로 추정했습니다." }),
  },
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

function node(tag: string, text = "", className = ""): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = className;
  return e;
}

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

function verdict(mark: Mark, title: string, ...lines: string[]): void {
  el("verdict").dataset.mark = mark;
  el("verdict").replaceChildren(node("h2", title), ...lines.map((line) => node("p", line, "quiet")));
}

function select(id: string | null): void {
  stage.select(id);
  for (const b of el("equipment").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.id === id));
  const row = shown.find((r) => r.equipment.equipmentInstanceId === id);
  if (!row) return el("detail").replaceChildren();
  const { equipment: e } = row;
  const list = node("dl");
  const add = (term: string, values: string[]) =>
    list.append(node("dt", term), ...(values.length ? values : ["없음"]).map((v) => node("dd", v)));
  add("상태", [stateOf(row)]);
  add("작성 당시 정의", e.authoredDefinitions?.map(named) ?? ["확인 불가"]);
  add("현재 정의", e.currentDefinitions.map(named));
  add("장면의 프림", e.primPaths);
  add("승인된 프림", e.approvedPrimPath ? [e.approvedPrimPath] : []);
  el("detail").replaceChildren(node("h2", e.equipmentInstanceId), list);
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
    ...(report.authoredAgainst && report.current ? [`장면 작성 기준 ${named(report.authoredAgainst)}, 현재 릴리스 ${named(report.current)}`] : []),
    `${time(report.head!.checkedAt)}에 검사, ${time(report.head!.expires)}까지 유효`,
  ]);
  verdict(mark, title!, ...others, ...new Set(facts), ...notes);
}

function list(rows: Row[]): void {
  el("equipment").replaceChildren(...rows.map((row) => {
    const button = node("button");
    button.dataset.id = row.equipment.equipmentInstanceId;
    button.dataset.mark = row.mark;
    button.append(node("span", "", "dot"), node("span", row.equipment.equipmentInstanceId), node("span", stateOf(row), "state"));
    button.addEventListener("click", () => select(row.equipment.equipmentInstanceId));
    const item = node("li");
    item.append(button);
    return item;
  }));
}

/** The replay in the exported hall. more: fetches what is drawn after the first picture. */
interface Hall { fleet: Fleet; replay: Replay; options: PlayerOptions; store: Store | null; more: (() => Promise<void>) | null }
/** judged: each layer with the report written for its bytes. root: what is drawn for them. */
interface Loaded { judged: { scene: Bytes; report: string }[]; root: Object3D; find: typeof findPrim; hall?: Hall }

/** An example is a recorded run, so it is shown as of the moment it was checked. */
async function open(load: () => Promise<Loaded>, recorded: boolean): Promise<void> {
  const turn = ++latest;
  const failed = (title: string, e: unknown) => verdict("unknown", title, e instanceof Error ? e.message : String(e));
  try {
    const { judged: given, root, find, hall } = await load();
    const views = await Promise.all(given.map(async ({ scene, report: text }) => {
      const report = parseReport(text);
      return { report, view: viewOf(report, await sha256(scene), recorded && report.head ? new Date(report.head.checkedAt) : new Date()) };
    }));
    if (turn !== latest) return;
    const usable = views.every(({ view }) => !view.withheld);
    const painted = views.map((v) => ({ ...v, ...paint(root, usable ? v.view.rows : [], find) }));
    shown = usable ? views.flatMap(({ view }) => view.rows) : [];
    stage.show(root, painted.flatMap((p) => p.placed), hall && viewNamed(location.hash));
    el("stops").hidden = el("replay").hidden = !hall;
    const commands = Boolean(hall?.replay.all.commands.size);
    el("incidents").hidden = !hall || commands || Boolean(hall.store);
    el("commands").hidden = !commands;
    el("store").hidden = !hall?.store;
    if (hall) startReplay(root, hall);
    list(shown);
    describe(painted);
    select(shown.find((r) => r.mark === "problem")?.equipment.equipmentInstanceId ?? null);
    hall?.more?.().then(() => { if (turn === latest) player?.refresh(); }, (e: unknown) => { if (turn === latest) failed("차체 모델을 열 수 없습니다", e); });
  } catch (e) {
    if (turn !== latest) return;
    shown = [];
    stage.show(null, []);
    list([]);
    select(null);
    failed("파일을 열 수 없습니다", e);
  }
}

async function fetched(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

type Bytes = Uint8Array<ArrayBuffer>;
type Six = [Bytes, Bytes, Bytes, Bytes, Bytes, Bytes];

let player: Player | null = null;

function startReplay(root: Object3D, { fleet, replay, options, store }: Hall): void {
  const place = (path: string) => {
    const machine = root.children.find((c) => typeof c.userData.primPath === "string" && c.userData.equipment === lastPart(path));
    if (!machine) throw new Error(`장면에 ${lastPart(path)}이(가) 없습니다.`);
    return machine.getWorldPosition(new Vector3());
  };
  let chosen: string | null = "inc-1";
  let drawn = "";
  let still: string | null = null;
  const onMoment = ({ mode, time: now, state, cars, version }: Moment) => {
    const verdicts = state.verdicts.get(chosen ?? "");
    const visits = [...state.visits.values()];
    const spots = cars.map((car) => store && spotOf(store.floor, visits, car, now));
    const moved = store?.move(visits, spots.filter((s) => s !== null), now);
    stage.showCars(fleet, cars.map((car, i) => {
      const at = spots[i] ?? place(car.station);
      if (!spots[i] && car.next) (at as Vector3).lerp(place(car.next), car.fraction);
      const inStore = store && (store.floor.lanes.has(lastPart(car.station)) || lastPart(car.station) === store.floor.lift.id);
      return {
        unit: car.unit, name: shortName(car.unit), verdict: verdicts?.get(car.unit)?.status ?? null, estimated: car.next !== null,
        x: at.x, z: at.z, lift: spots[i]?.lift, state: inStore ? "painted" : "doors-off", ...state.bodies.get(car.unit),
      };
    }), moved);
    if (store) {
      const rows = storeRows(store.floor, state, cars, now);
      const text = JSON.stringify(rows);
      if (drawn !== text) drawStore(el("store"), rows);
      drawn = text;
      return;
    }
    if (replay.all.commands.size) {
      const flight = flightAt(state, now);
      const picture = JSON.stringify(flight);
      if (picture !== still) stage.showCommand(TOOL, flight);
      still = picture;
      if (drawn !== version) {
        drawCommands(el("commands"), state);
        player?.mark([...replay.all.commands.values()].flatMap((c) => c.answers.filter((a) => a.outcome !== "reserved" && a.at <= now)
          .map((a) => ({ known: a.at, label: `${c.value} ${a.outcome}`, chosen: a.outcome === "denied" }))), null);
      }
      drawn = version;
      return;
    }
    // The list changes only when something arrived, so a playing replay does not rebuild it in every frame.
    if (drawn === `${version} ${chosen}`) return;
    drawn = `${version} ${chosen}`;
    drawIncidents(el("incidents"), rowsOf(state), chosen, {
      choose: (id) => {
        chosen = id === chosen ? null : id;
        const revision = state.incidents.get(id)?.at(-1);
        if (chosen && revision) select(lastPart(revision.equipmentRef));
        player!.refresh();
      },
      // What is known about the visit came later, so going back to it means looking with hindsight.
      rewind: ({ visit }) => {
        player!.pause();
        player!.show((visit!.enter + (visit!.leave ?? visit!.enter)) / 2, "hindsight");
        location.hash = "view=station1";
        select(lastPart(replay.all.incidents.get(chosen!)!.at(-1)!.equipmentRef));
      },
    });
    const period = state.incidents.get(chosen ?? "")?.at(-1);
    player?.mark([...state.incidents].flatMap(([id, all]) => all.map((r) => ({ known: r.known, label: `${id} 개정 ${r.revision} 도착`, chosen: id === chosen }))),
      period && period.status !== "withdrawn" ? [period.suspectFrom, period.suspectTo ?? (mode === "observed" ? now : replay.to)] : null);
  };
  player?.pause();
  player = new Player(el("replay"), replay, options, onMoment);
  drawn = "";
  player.refresh();
}

/** A second car model is large and most records do without it, so it comes after the first picture. */
async function addSuv(fleet: Fleet, index: HallIndex): Promise<void> {
  const glb = await fetched("hall/suv.glb");
  if ((await sha256(glb)) !== index.suvSha256) throw new Error("차체 모델 파일이 색인에 적힌 파일과 다릅니다.");
  fleet.add("suv", await openHall(glb), index.lineHeights.suv);
}

function openExample(name: string): void {
  const { reports, manifest: listed, player: options, store } = EXAMPLES[name]!;
  void open(async () => {
    const text = new TextDecoder();
    const [[line, pbs, hallIndex, glb, car, manifest], ...judged] = await Promise.all([
      Promise.all([LAYERS["line2-cell"], LAYERS["pbs-exit"], "hall/hall.json", "hall/hall.glb", "hall/car.glb", `replay/${listed}`].map(fetched)) as Promise<Six>,
      ...Object.entries(reports).map(async ([id, report]) => ({ id: id as keyof typeof LAYERS, report: text.decode(await fetched(`examples/${report}.json`)) })),
    ]);
    const layers = { "line2-cell": line, "pbs-exit": pbs };
    const index = await checkHall(text.decode(hallIndex), layers, glb, car);
    const { bodies, bindings, lineHeights } = index;
    const [root, model] = await Promise.all([openHall(glb), openHall(car)]);
    for (const { equipmentInstanceId, primPath } of bindings.flatMap((b) => b.equipment)) findExported(root, primPath)!.userData.equipment = equipmentInstanceId;
    const { events: named } = JSON.parse(text.decode(manifest)) as { events: { file: string; sha256: string } };
    const events = await fetched(`replay/${named.file}`);
    if ((await sha256(events)) !== named.sha256) throw new Error("재생 기록이 목록에 적힌 파일과 다릅니다.");
    const replay = new Replay(parseEvents(text.decode(events)));
    const fleet = new Fleet(root.getObjectByName("Skid")!, [...new Set([...replay.all.visits.values()].map((v) => v.unit))], lineHeights.skid);
    fleet.add("sedan", model, lineHeights.body);
    const stored = bodies.filter((b) => b.state === "painted");
    if (store) clearSkids(root, stored);
    root.add(placeBodies(model, store ? bodies.filter((b) => !stored.includes(b)) : bodies), fleet.group);
    const hasSuv = [...replay.all.bodies.values()].some((b) => b.model === "suv");
    return {
      judged: judged.map(({ id, report }) => ({ scene: layers[id], report })), root, find: findExported,
      hall: { fleet, replay, options: options(replay.from), store: store ? new Store(root) : null, more: hasSuv ? () => addSuv(fleet, index) : null },
    };
  }, true);
}

function openFiles(files: File[]): void {
  example.value = "";
  void open(async () => {
    const scene = files.filter((f) => f.name.endsWith(".usda"));
    const report = files.filter((f) => f.name.endsWith(".json"));
    if (scene.length !== 1 || report.length !== 1) throw new Error("장면(.usda)과 판정(.json) 파일을 하나씩 함께 골라 주세요.");
    const bytes = new Uint8Array(await scene[0]!.arrayBuffer());
    return { judged: [{ scene: bytes, report: await report[0]!.text() }], root: openScene(bytes), find: findPrim };
  }, false);
}

const example = el<HTMLSelectElement>("example");
example.addEventListener("change", () => {
  const { view } = EXAMPLES[example.value]!;
  if (view) location.hash = `view=${view}`;
  openExample(example.value);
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
stage.onPick = select;
const stops = el("stops");
stops.append(...Object.entries(STOPS).map(([name, text]) => {
  const link = node("a", text) as HTMLAnchorElement;
  link.href = `#view=${name}`;
  // The same stop again brings the camera back, although the address does not change.
  link.addEventListener("click", () => { if (nameIn(location.hash) === name) stage.fly(viewNamed(`#view=${name}`)); });
  return link;
}));
function markStop(): void {
  for (const a of stops.querySelectorAll("a")) a.setAttribute("aria-current", String(a.hash === `#view=${nameIn(location.hash)}`));
}
markStop();
addEventListener("hashchange", () => {
  markStop();
  if (!stops.hidden) stage.fly(viewNamed(location.hash));
});
openExample(example.value);
