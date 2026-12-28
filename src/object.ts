// What one record says of a car, a piece of equipment or a definition. Everything comes from the state it is given, so
// nothing is told that had not arrived yet, and nothing is taken from another record.

import { STATUS, VERDICT_TONE, titleOf, verdictText } from "./incidents";
import { type Tone, button, list, node, redraw, signed } from "./panel";
import { COLOUR, MODEL, processAt } from "./plant";
import { clock } from "./player";
import type { Definition, Row } from "./report";
import { type State, type Work, lastPart, shortName } from "./replay";

export type Picked = { kind: "car" | "equipment" | "definition"; id: string };

/** Material that went into a car, and the other cars that have some of it. */
export interface Part { at: number; from: string; to: string; shared: { name: string; units: string[] } }

const weldOf = (state: State, unit: string): Work | undefined => state.works.find((w) => processAt(w.station) === "weld" && w.made.includes(unit));
const carsWith = (state: State, panels: string[]) => state.works.filter((w) => processAt(w.station) === "weld" && w.used.some((u) => panels.includes(u))).map((w) => w.made[0]!);

/** From the coil to the panels to the car, and each batch of paint. Only what the record of work names. */
export function partsOf(state: State, unit: string): Part[] {
  const weld = weldOf(state, unit);
  const pressed = state.works.filter((w) => processAt(w.station) === "press");
  const panels = pressed.flatMap((w) => {
    const own = w.made.filter((m) => weld?.used.includes(m));
    if (!own.length) return [];
    return w.used.map((coil): Part => ({
      at: w.to, from: `코일 ${coil}`, to: `패널 ${own.join("·")}`,
      shared: { name: `코일 ${coil}`, units: carsWith(state, pressed.filter((p) => p.used.includes(coil)).flatMap((p) => p.made)) },
    }));
  });
  const coats = state.works.filter((w) => processAt(w.station) === "paint");
  const paint = coats.filter((w) => w.made.includes(unit)).flatMap((w) => w.used.map((batch): Part => ({
    at: w.to, from: `도료 ${batch}`, to: `${COLOUR[w.colour ?? ""] ?? w.colour ?? ""} 도장`.trim(),
    shared: { name: `도료 ${batch}`, units: coats.filter((c) => c.used.includes(batch)).flatMap((c) => c.made) },
  })));
  return [...panels, ...paint].map((p) => ({ ...p, shared: { ...p.shared, units: [...new Set(p.shared.units)].filter((u) => u !== unit).sort() } }));
}

/** A time at a place. now: whether it is going on at the shown time. */
export interface Stop { from: number; to: number | null; place: string; text: string }

/** Where a car was, in order. Work and a visit to the same place at the same time are one stop. */
export function stopsOf(state: State, unit: string): Stop[] {
  const works = state.works.filter((w) => w.made.includes(unit)).map((w): Stop => ({ from: w.from, to: w.to, place: lastPart(w.station), text: w.used.join("·") }));
  const visits = [...state.visits.values()].filter((v) => v.unit === unit).map((v): Stop => ({ from: v.enter, to: v.leave, place: lastPart(v.station), text: "" }));
  return [...works, ...visits.filter((v) => !works.some((w) => w.place === v.place && w.from === v.from))].sort((a, b) => a.from - b.from);
}

/** What was made or worked on at a machine, and when a robot ran. */
export function workAt(state: State, equipment: string): Stop[] {
  const name = (id: string) => (id.startsWith("UNIT") ? shortName(id) : id);
  const works = state.works.filter((w) => lastPart(w.station) === equipment).map((w): Stop => ({ from: w.from, to: w.to, place: w.made.map(name).join("·"), text: w.used.length ? `쓴 것 ${w.used.join("·")}` : "" }));
  const runs = state.runs.filter((r) => lastPart(r.device) === equipment).map((r): Stop => ({ from: r.from, to: r.to, place: "가동", text: "설비가 보낸 신호" }));
  const visits = [...state.visits.values()].filter((v) => lastPart(v.station) === equipment).map((v): Stop => ({ from: v.enter, to: v.leave, place: shortName(v.unit), text: "" }));
  return [...works, ...runs, ...visits.filter((v) => !works.some((w) => w.from === v.from))].sort((a, b) => a.from - b.from);
}

export interface ObjectParts {
  /** What the binding check says, by equipment. */
  rows: Row[]; stateOf: (row: Row) => string;
  state: State | null; now: number;
  open: (picked: Picked) => void; back: () => void;
}

const span = ({ from, to }: Stop) => `${clock(from)}~${to === null || to === Infinity ? "" : clock(to)}`;
const full = (d: Definition) => `${d.id} ${d.version}`;
const keyOf = (d: Definition) => `${d.id} ${d.version} ${d.sha256}`;

function stopList(title: string, stops: Stop[], now: number): Node[] {
  if (!stops.length) return [];
  const all = node("ol", "", "happenings");
  all.append(...stops.map((s) => {
    const item = node("li");
    item.toggleAttribute("data-now", s.from <= now && (s.to === null || now < s.to));
    const line = node("div", "", "ruling");
    line.append(node("time", clock(s.from)), node("b", s.place), node("span", span(s).split("~")[1] ? `${span(s).split("~")[1]}까지` : "", "quiet"), ...(s.text ? [node("small", s.text)] : []));
    item.append(line);
    return item;
  }));
  return [node("h3", title), all];
}

function chips(units: string[], open: ObjectParts["open"]): HTMLElement {
  const line = node("div", "", "cars");
  line.append(...units.map((unit) => {
    const b = button(`part ${unit}`, () => open({ kind: "car", id: unit }), unit.slice(-3));
    b.setAttribute("aria-label", `${shortName(unit)} 보기`);
    return b;
  }));
  return line;
}

function carParts(unit: string, { state, now, open }: ObjectParts): Node[] {
  if (!state) return [];
  const body = state.bodies.get(unit);
  const kind = [MODEL[body?.model ?? ""] ?? body?.model, COLOUR[body?.colour ?? ""] ?? body?.colour].filter(Boolean).join(" · ");
  const verdicts = [...state.verdicts].flatMap(([id, all]) => { const v = all.get(unit); return v ? [{ id, status: v.status, revision: state.incidents.get(id)?.at(-1) }] : []; });
  const parts = partsOf(state, unit);
  const history = node("ul", "", "parts");
  history.append(...parts.map((p) => {
    const item = node("li");
    item.append(node("b", `${p.from} → ${p.to}`), node("time", clock(p.at), "quiet"));
    if (p.shared.units.length) item.append(node("small", `같은 ${p.shared.name}: 차량`), chips(p.shared.units, open));
    return item;
  }));
  const judged = node("ul", "", "peers");
  judged.append(...verdicts.map(({ id, status, revision }) => {
    const item = node("li");
    item.append(node("span", `${id} ${revision ? titleOf(revision) : ""}`.trim()), signed(verdictText(status), VERDICT_TONE[status] as Tone ?? "plain"));
    return item;
  }));
  return [
    ...(kind ? [node("p", kind, "quiet")] : []),
    ...(parts.length ? [node("h3", "부품 이력"), history] : []),
    ...stopList("지나온 곳", stopsOf(state, unit), now),
    ...(verdicts.length ? [node("h3", "이 차량의 판정"), judged] : []),
  ];
}

function equipmentParts(id: string, { rows, stateOf, state, now, open }: ObjectParts): Node[] {
  const row = rows.find((r) => r.equipment.equipmentInstanceId === id);
  const defined = node("dl");
  if (row) {
    const { equipment: e } = row;
    const add = (term: string, values: (string | Node)[]) => defined.append(node("dt", term), ...(values.length ? values : ["없음"]).map((v) => { const dd = node("dd"); dd.append(v); return dd; }));
    add("상태", [stateOf(row)]);
    add("작성 당시 정의", e.authoredDefinitions?.map(full) ?? ["확인 불가"]);
    add("현재 정의", e.currentDefinitions.map((d) => button(`definition ${keyOf(d)}`, () => open({ kind: "definition", id: keyOf(d) }), full(d), "link")));
    add("장면의 프림", e.primPaths);
    add("승인된 프림", e.approvedPrimPath ? [e.approvedPrimPath] : []);
  }
  const named = node("ul", "", "peers");
  named.append(...[...(state?.incidents ?? [])].filter(([, all]) => lastPart(all.at(-1)!.equipmentRef) === id).map(([incident, all]) => {
    const item = node("li");
    item.append(node("span", `${incident} ${titleOf(all.at(-1)!)}`), node("span", STATUS[all.at(-1)!.status] ?? all.at(-1)!.status));
    return item;
  }));
  return [
    ...(row ? [node("h3", "정의와 결속"), defined] : []),
    ...(named.childElementCount ? [node("h3", "이 설비의 품질 사건"), named] : []),
    ...(state ? stopList("이 설비의 기록", workAt(state, id), now) : []),
  ];
}

function definitionParts(key: string, { rows, open }: ObjectParts): Node[] {
  const using = rows.filter((r) => r.equipment.currentDefinitions.some((d) => keyOf(d) === key));
  const [d] = using[0]?.equipment.currentDefinitions.filter((x) => keyOf(x) === key) ?? [];
  if (!d) return [];
  const all = node("ul", "", "others");
  all.append(...using.map(({ equipment: e }) => {
    const item = node("li");
    const b = button(`uses ${e.equipmentInstanceId}`, () => open({ kind: "equipment", id: e.equipmentInstanceId }));
    b.append(node("b", e.equipmentInstanceId), node("span", "설비 보기", "quiet"));
    item.append(b);
    return item;
  }));
  return [list([["정의", d.id], ["버전", d.version], ["SHA-256", d.sha256]]), node("h3", "이 정의를 쓰는 설비"), all];
}

const TITLE = (p: Picked) => (p.kind === "car" ? shortName(p.id) : p.kind === "equipment" ? p.id : p.id.split(" ").slice(0, 2).join(" "));
const DRAW = { car: carParts, equipment: equipmentParts, definition: definitionParts };

export function drawObject(host: HTMLElement, picked: Picked, parts: ObjectParts): void {
  const found = DRAW[picked.kind](picked.id, parts);
  redraw(host, button("back", parts.back, "‹ 돌아가기", "link"), node("h2", TITLE(picked)), ...(found.length ? found : [node("p", "이 시각까지 도착한 기록이 없습니다.", "quiet")]));
}
