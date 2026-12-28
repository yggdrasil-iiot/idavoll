// What one record says of a car, a piece of equipment or a definition. Everything comes from the state it is given, so
// nothing is told that had not arrived yet, and nothing is taken from another record.

import { STATUS, VERDICT_TONE, reasonOf, titleOf, verdictText } from "./incidents";
import { jointRows, jointsOf, summaryOf } from "./joints";
import { nameOf } from "./names";
import { type Tone, button, list, node, redraw, signed } from "./panel";
import { COLOUR, MODEL, processAt } from "./plant";
import { clock } from "./player";
import type { Definition, Row } from "./report";
import { type State, type Work, lastPart, rulingKey, shortName } from "./replay";

export type Picked = { kind: "car" | "equipment" | "definition" | "basis"; id: string };
/** A verdict is found by the line that has it. */
export const basisId = (incident: string, unit: string, line: number): string => `${incident} ${unit} ${line}`;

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

/** The tightenings on a car, or at a tool, in the words of the list beside the scene. */
function tightened(joints: State["tightenings"], state: State, withCar: boolean): Node[] {
  if (!joints.length) return [];
  const all = node("ol", "", "happenings");
  all.append(...jointRows(joints, state.visits, withCar).reverse().map((r) => {
    const item = node("li");
    const line = node("div", "", "ruling");
    line.append(node("time", clock(r.at)), node("b", r.title), signed(r.state, r.tone), node("small", r.text));
    item.append(line);
    return item;
  }));
  const heading = node("h3", "체결 결과");
  heading.append(node("span", summaryOf(joints), "quiet"));
  return [heading, all];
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
    ...tightened(state.tightenings.filter((t) => t.unit === unit && t.at <= now), state, false),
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
    ...(state ? tightened(jointsOf(state, id, now), state, true) : []),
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

/** One thing that a verdict rests on. It opens to the digest and the line that name it. */
function step(key: string, title: string, note: string, proof: [string, string][]): HTMLElement {
  const box = node("details", "", "step") as HTMLDetailsElement;
  box.dataset.key = key;
  const line = node("summary");
  line.append(node("b", title), node("small", note));
  box.append(line, list(proof));
  return box;
}

const place = (file: string, line: number) => `${file} ${line}번째 줄`;
const TOPIC: Record<string, string> = { "ot.messages": "설비 메시지", "ot.sessions": "설비 접속", "mfg.occupancy": "차량 출입", "quality.incidents": "품질 사건" };
const RULE: Record<string, string> = { "attribution-rules": "작업 귀속 규칙", "impact-rules": "영향 판정 규칙" };
const NTH: Record<number, string> = { 1: "첫", 2: "두", 3: "세", 4: "네" };
const LACKS: Record<string, string> = { "session-gap": "수집이 끊긴 시간", "missing-periods": "빠진 주기", "no-observed-periods": "관측한 주기 없음", "unknown-activity": "가동 여부를 모르는 시간" };
const RECORD: Record<string, string> = { complete: "확정", provisional: "확정 전", insufficient: "근거 부족" };

/** What a verdict rests on: first what it says about this car, then the run that computed it. Each line was named by Forseti. */
function basisParts(id: string, { state, now }: ObjectParts): Node[] {
  const [incident, unit, line] = id.split(" ") as [string, string, string];
  const ruling = state?.rulings.get(rulingKey(incident, unit))?.find((r) => r.origin.line === +line);
  if (!state || !ruling?.works) return [];
  const revision = state.incidents.get(incident)?.find((r) => r.revision === ruling.revision);
  const tool = revision && lastPart(revision.equipmentRef);
  const why = ruling.works.map((w) => {
    const visit = state.visits.get(w.visit);
    const ran = w.ran.find((r) => r.equipment === revision?.equipmentRef);
    const times = ran?.intervals.map(([from, to]) => `${clock(from)}~${clock(to)}`).join(", ");
    return step("work", times ? `${tool} 가동 ${times}` : `${tool} 가동 기록 없음`,
      `${visit ? `${lastPart(visit.station)}에 ${clock(visit.enter)}~${visit.leave === null ? "" : clock(visit.leave)} 머문 동안` : w.visit} · 작업 기록 ${RECORD[w.status] ?? w.status}`, [
        ["방문", w.visit], ["개정", String(w.revision)], ...(ran ? [["관측한 주기", `${ran.observed}개, 빠진 주기 ${ran.missing}개`] as [string, string]] : []), ...(w.lacks ? [["모자란 것", w.lacks.map((l) => LACKS[l] ?? l).join(", ")] as [string, string]] : []), ["SHA-256", w.sha256], ["원본", place(w.file, w.line)]]);
  });
  const run = ruling.runId ? state.judgings.get(ruling.runId) : undefined;
  const definition = run?.definitions.find((d) => d.equipment === revision?.equipmentRef);
  const about = node("p");
  about.append(signed(verdictText(ruling.status), VERDICT_TONE[ruling.status] ?? "plain", "b"), ` · ${reasonOf(ruling.reason)}`);
  return [
    about, node("p", `${clock(ruling.known)} 판정 · 이 차량의 ${NTH[ruling.ordinal!] ?? ruling.ordinal} 번째 판정`, "quiet"),
    node("h3", "이렇게 판정한 이유"),
    ...(revision ? [step("incident", `${titleOf(revision)} · 개정 ${revision.revision}`, `의심 구간 ${clock(revision.suspectFrom)}~${revision.suspectTo === null ? "" : clock(revision.suspectTo)}`, [["사건", incident], ["도착", clock(revision.known)], ["원본", place(revision.origin.file, revision.origin.line)]])] : []),
    ...(why.length ? why : [node("p", "이 판정은 작업 기록을 근거로 들지 않습니다.", "quiet")]),
    node("h3", "이 판정을 계산한 실행"),
    ...(run ? [
      ...(definition ? [step("definition", `설비 정의 ${definition.id} ${definition.version}`, tool!, [["SHA-256", definition.sha256], ["원본", definition.file], ["실행이 쓴 정의", run.definitions.map((d) => `${lastPart(d.equipment)} ${d.id} ${d.version}`).join(", ")]])] : []),
      step("rules", `판정 규칙 ${run.release.id} ${run.release.version}`, `서명된 헤드 ${run.head.stream} v${run.head.version} · ${run.head.signers.join(", ")} 서명`, [
        ["릴리스", run.release.sha256], ["헤드", run.head.sha256], ["서명", run.head.file], ...run.rules.map((r) => [RULE[r.file.split("/").at(-2)!] ?? r.id, `${r.id} ${r.version} ${r.sha256}`] as [string, string])]),
      step("captured", `수집한 메시지 ${Object.values(run.captured.messages).reduce((a, b) => a + b, 0).toLocaleString("ko")}개`, "실행 전체가 읽은 범위입니다. 이 차량만의 것이 아닙니다.", [
        ...Object.entries(run.captured.messages).map(([topic, n]) => [TOPIC[topic.split("/").at(-1)!] ?? topic, `${n.toLocaleString("ko")}개`] as [string, string]), ["SHA-256", run.captured.sha256], ["원본", run.captured.file]]),
      step("run", `Forseti ${run.engine}`, `${clock(run.at)} 완료`, [["실행", ruling.runId!], ["원본", place(run.origin.file, run.origin.line)]]),
    ] : [node("p", `계보 기록은 실행이 끝난 뒤에 도착합니다. ${clock(now)}에는 아직 없습니다.`, "quiet")]),
    node("p", `판정 원본 ${place(ruling.origin.file, ruling.origin.line)}`, "quiet"),
  ];
}

const TITLE = (p: Picked) => (p.kind === "basis" ? `${shortName(p.id.split(" ")[1]!)}의 판정 근거` : p.kind === "car" ? shortName(p.id) : p.kind === "equipment" ? (nameOf(p.id) === p.id ? p.id : `${nameOf(p.id)} (${p.id})`) : p.id.split(" ").slice(0, 2).join(" "));
const DRAW = { car: carParts, equipment: equipmentParts, definition: definitionParts, basis: basisParts };

export function drawObject(host: HTMLElement, picked: Picked, parts: ObjectParts): void {
  const found = DRAW[picked.kind](picked.id, parts);
  const open = new Set([...host.querySelectorAll<HTMLElement>("details[open]")].map((d) => d.dataset.key));
  for (const part of found) if (part instanceof HTMLDetailsElement) part.open = open.has(part.dataset.key);
  redraw(host, button("back", parts.back, "‹ 돌아가기", "link"), node("h2", TITLE(picked)), ...(found.length ? found : [node("p", "이 시각까지 도착한 기록이 없습니다.", "quiet")]));
}
