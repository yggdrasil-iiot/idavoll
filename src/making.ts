// The press line and the body line: panels come from coils by way of blanks, parts from panels, and a body from a floor, sides, a
// roof, doors and a hood. What a body was made of, where a panel went and which bodies an incident concerns are read from what Sindri
// answered; nothing here follows a chain of its own.

import type { Vector3Tuple } from "three";
import { answerAt, between, chips, onto } from "./assembly";
import { type EndingParts, type Point, type Spot, checkRow, resultTable, smooth } from "./ending";
import { nameOf } from "./names";
import { type Happening, type Result, happenings, node, redraw } from "./panel";
import { clock } from "./player";
import { type HoldAnswer, type OriginAnswer, type PartChange, type State, type Visit, lastPart, shortName } from "./replay";

const PARTS: Record<string, string> = { "side-lh": "왼쪽 사이드", "side-rh": "오른쪽 사이드", roof: "지붕", "door-lh": "왼쪽 문", "door-rh": "오른쪽 문", hood: "후드" };
const CHECKED = ["gap", "welds"];
/** The number of a part names the car model that it is for: door-lh-suv. */
export const pieceOf = (state: State, part: string): string => state.fitting.numbers.get(part)!.replace(/-(sedan|suv)$/, "");
const modelOf = (state: State, part: string): string | undefined => /(sedan|suv)$/.exec(state.fitting.numbers.get(part)!)?.[1];
const partName = (state: State, part: string) => (state.fitting.numbers.has(part) ? PARTS[pieceOf(state, part)]! : "");

/** The body that the scene opens with. Its door was made while the closure cell was in doubt, and was in the body only later. */
export const STORY = "UNIT0000000000002";

const PROBLEMS: Record<string, string> = {
  "blank-blade": "블랭킹 칼날", "outer-die": "바깥판 금형", "hood-die": "후드 금형", "left-gun": "왼쪽 셀 용접건", "door-hem": "문 헤밍", "hood-hem": "후드 헤밍", "right-fixture": "오른쪽 셀 고정구", "robot-tip": "로봇 전극 팁",
};
export const incidentTitle = (id: string): string => `${PROBLEMS[id] ?? id} 점검 불합격`;
/** sure and maybe: made of what was worked on then. seen: in the cell then. holding: with a part that was made there. */
const BASES: Record<string, string> = { sure: "확실", maybe: "가능성", holding: "그때 만든 부품이 달린 차량", seen: "그때 셀에 있던 차량" };
type Basis = "sure" | "maybe" | "holding" | "seen";
export const basesOf = (a: HoldAnswer, unit: string): Basis[] => (Object.keys(BASES) as Basis[]).filter((basis) => a[basis]?.includes(unit));

export const originAt = (state: State, unit: string, time: number): OriginAnswer | undefined => state.making.origins.findLast((a) => a.unit === unit && a.at <= time);
const askedAt = (state: State, time: number): number | undefined => state.making.origins.findLast((a) => a.at <= time)?.at;
const reported = (state: State, time: number): string[] => [...state.incidents].filter(([, all]) => all[0]!.known <= time).map(([id]) => id);

export function makingResult(state: State, unit: string, time: number): Result {
  const answer = originAt(state, unit, time);
  const concerned = reported(state, time).flatMap((id) => { const a = answerAt(state, id, time); return a ? [{ id, bases: basesOf(a, unit) }] : []; }).filter((c) => c.bases.length);
  const sure = concerned.filter((c) => c.bases.includes("sure") || c.bases.includes("holding"));
  const facts = answer ? [{ term: "확실한 재료", value: `${answer.sure.length}개` }, { term: "가능성이 있는 재료", value: `${answer.maybe.length}개` }, { term: "관련된 품질 사건", value: `${concerned.length}건` }] : [];
  const base = { subject: `${shortName(unit)}의 계보`, by: "Sindri 기록", facts };
  if (!answer) return { ...base, tone: "plain", title: "차체를 만들고 있습니다", text: "코일에서 블랭크와 패널을 거쳐 차체가 되기까지, 작업마다 쓴 것과 만든 것이 기록에 남습니다." };
  const text = `Sindri가 ${clock(answer.at)}에 답했습니다.`;
  if (sure.length) return { ...base, tone: "affected", title: `품질 사건 ${sure.length}건과 확실히 관련됩니다`, text: `${sure.map((c) => incidentTitle(c.id)).join(", ")}. ${text}` };
  if (concerned.length) return { ...base, tone: "unknown", title: "관련됐을 가능성이 있는 사건이 있습니다", text: `${concerned.map((c) => incidentTitle(c.id)).join(", ")}. ${text}` };
  return { ...base, tone: "pass", title: "관련된 품질 사건이 없습니다", text };
}

/** Coils came in, lots were cut, panels were pressed, and parts have a number. A thing that nothing made is a coil. */
export function sortOf(state: State, thing: string): "코일" | "블랭크 묶음" | "패널" | "부품" {
  const work = state.works.find((w) => w.made.includes(thing));
  if (!work) return "코일";
  const line = lastPart(work.station);
  return line === "blanking-cell" ? "블랭크 묶음" : line === "press-cell" ? "패널" : "부품";
}

const SORTS = ["부품", "패널", "블랭크 묶음", "코일"] as const;
function originTable(state: State, unit: string, now: number): Node[] {
  const answer = originAt(state, unit, now);
  const heading = node("h3", `${shortName(unit)}을 만든 재료`);
  if (!answer) return [heading, node("p", askedAt(state, now) === undefined ? "이 시각까지 Sindri에 묻지 않았습니다." : "이 차체는 물었을 때 아직 없었습니다.", "quiet")];
  heading.append(node("span", `${clock(answer.at)}에 물은 답`, "quiet"));
  const table = node("table", "", "fitted made");
  for (const sort of SORTS) {
    const of = (list: string[]) => list.filter((t) => sortOf(state, t) === sort).sort();
    const [sure, maybe] = [of(answer.sure), of(answer.maybe)];
    if (!sure.length && !maybe.length) continue;
    const row = node("tr");
    const what = node("td", sure.join(", "));
    if (maybe.length) what.append(node("small", `가능성: ${maybe.join(", ")}`));
    row.append(node("th", sort), what);
    table.append(row);
  }
  return [heading, table, node("p", "묶음에서 어느 장을 꺼냈는지는 기록되지 않습니다. 그래서 같은 묶음에서 나온 패널은 가능성으로 답합니다.", "quiet")];
}

function incidentList(state: State, o: EndingParts): Node[] {
  const known = reported(state, o.now);
  return [node("h3", "품질 사건과 관련 차량"), ...(known.length ? known.map((id) => {
    const r = state.incidents.get(id)!.at(-1)!;
    const answer = answerAt(state, id, o.now);
    const box = node("div", "", "asked");
    const given = answer ? (Object.keys(BASES) as Basis[]).filter((basis) => answer[basis]?.length) : [];
    box.append(node("b", incidentTitle(id)), node("small", `${nameOf(lastPart(r.equipmentRef))} · 의심 구간 ${clock(r.suspectFrom)}~${r.suspectTo === null ? "" : clock(r.suspectTo)}`),
      ...(answer ? (given.length ? given.map((basis) => chips(answer[basis]!, BASES[basis]!, o)) : [node("small", "관련 차량이 아직 없습니다.")]) : [node("small", "아직 Sindri에 묻지 않았습니다.")]));
    return box;
  }) : [node("p", "이 시각까지 접수된 불합격이 없습니다.", "quiet")])];
}

/** Where a coil, a lot or a panel went. Those that are still waiting have gone nowhere. */
function wentList(state: State, o: EndingParts): Node[] {
  const at = askedAt(state, o.now);
  const told = state.making.went.filter((w) => w.at === at);
  if (!told.length) return [];
  return [node("h3", "재료가 쓰인 차량"), ...told.map((w) => {
    const box = node("div", "", "asked");
    box.append(node("b", `${sortOf(state, w.thing)} ${w.thing}`), node("small", w.parts.length ? `부품 ${w.parts.join(", ")}` : "아직 부품이 되지 않았습니다."),
      ...(["sure", "maybe"] as const).flatMap((basis) => (w[basis].length ? [chips(w[basis], BASES[basis]!, o)] : [])),
      ...(w.parts.length && !w.sure.length && !w.maybe.length ? [node("small", "부품이 아직 차체에 달리지 않았습니다.")] : []));
    return box;
  })];
}

/** The program that each robot of the framing cell was permitted to run on this body, for every time that it came. */
function permitTable(state: State, unit: string, now: number): Node[] {
  const own = state.permits.filter((p) => p.unit === unit && p.at <= now);
  if (!own.length) return [];
  const table = node("table", "", "fitted");
  for (const p of own) {
    const row = node("tr");
    row.append(node("th", nameOf(lastPart(p.equipment))), node("td", p.joiningProcessId), node("td", p.orderId, "quiet"), node("td", clock(p.at), "quiet"));
    table.append(row);
  }
  return [node("h3", `${shortName(unit)}에 허가된 용접 프로그램`), table];
}

const proof = (station: string, from: number, at: number, file: string, line: number): [string, string][] => [["설비", nameOf(lastPart(station))], ["작업", `${clock(from)}~${clock(at)}`], ["원본", `${file} ${line}번째 줄`]];
/** Everything that was put on a body or taken off it, and every check and repair, the latest first. */
export function bodyRows(state: State, unit: string, now: number): Happening[] {
  const changes = state.fitting.changes.filter((c) => c.parent === unit && c.at <= now).map((c): Happening => ({
    key: `part ${c.origin.line}`, at: c.at, title: nameOf(lastPart(c.station)), state: c.on ? "장착" : "분리", tone: "plain", text: c.parts.map((p) => `${partName(state, p)} ${p}`).join(", "),
    proof: proof(c.station, c.from, c.at, c.origin.file, c.origin.line),
  }));
  return [...changes, ...state.ending.checks.filter((c) => c.unit === unit && c.at <= now).map(checkRow)].sort((a, b) => b.at - a.at);
}

export function drawMaking(host: HTMLElement, state: State, o: EndingParts): void {
  const units = [...state.bodies.keys()].sort();
  redraw(host, chips(units, "차량", o), ...originTable(state, o.unit, o.now), ...incidentList(state, o), ...wentList(state, o), ...permitTable(state, o.unit, o.now), ...resultTable(state, o.unit, o.now, CHECKED),
    ...happenings(`${shortName(o.unit)}의 작업`, bodyRows(state, o.unit, o.now), o.opened, o.toggle, "아직 조립하지 않았습니다.", "", (row) => o.go(row.at)));
}

/** What each machine was doing. The robots of the framing cell are named with the program that they were permitted to run. */
export function doingAt(state: State, time: number): Map<string, string> {
  const now = (c: { from: number; at: number }) => c.from <= time && time < c.at;
  const works = state.works.filter((w) => w.from <= time && time < w.to).map((w): [string, string] => {
    const station = lastPart(w.station);
    const parts = w.made.filter((m) => state.fitting.numbers.has(m));
    if (station === "blanking-cell") return [station, "블랭크 절단 중"];
    if (station === "press-cell") return [station, `패널 ${w.made.length}장 성형 중`];
    return [station, parts.length ? `${[...new Set(parts.map((p) => partName(state, p)))].join("·")} 제작 중` : "바닥 용접 중"];
  });
  const fitted = state.fitting.changes.filter(now).map((c): [string, string] => [lastPart(c.station), `${c.parts.map((p) => partName(state, p)).join("·")} ${c.on ? "장착 중" : "떼는 중"}`]);
  const checked = state.ending.checks.filter(now).map((c): [string, string] => [lastPart(c.station), c.repaired ? "수리 중" : "검사 중"]);
  const robots = [...state.visits.values()].filter((v) => lastPart(v.station) === "weld-cell" && v.enter <= time && (v.leave === null || time < v.leave))
    .flatMap((v) => state.permits.filter((p) => p.unit === v.unit && p.at >= v.enter && p.at <= time && (v.leave === null || p.at < v.leave)).map((p): [string, string] => [lastPart(p.equipment), `${p.joiningProcessId} 허가`]));
  return new Map([...works, ...fitted, ...checked, ...robots]);
}

export function marksOf(state: State): { known: number; label: string; chosen: boolean }[] {
  const asked = [...new Set(state.making.origins.map((a) => a.at))].map((at) => ({ known: at, label: "계보 확인", chosen: true }));
  const found = [...state.incidents].map(([id, all]) => ({ known: all[0]!.known, label: incidentTitle(id), chosen: false }));
  return [...asked, ...found].sort((a, b) => a.known - b.known);
}

// ---- where things are ----------------------------------------------------------------------------------
// The record names the cell. The ways between the cells are those of the building, scene/body_line.py, and so are the racks. The place on
// a way is an estimate.

export const WAY = {
  row: 4, lane: -3, panels: -8.6, gone: 40,
  /** Between the row and the lane. */
  gates: [-14, 1.5, 16.5, 28.5],
  /** Where a body that has long to wait stands. */
  waiting: 33.2,
  /** The gate through which a body comes from the lane, by cell. */
  into: { "weld-cell": -14, "closure-cell": 16.5, "body-inspect": 16.5 } as Record<string, number>,
};
const FLOW = ["underbody-cell", "weld-cell", "closure-cell", "body-inspect"];
const LONG = 90_000; // a body that has more time than this before it is worked on again goes to the place at the end of the lane
const AWAY = 20_000; // how long it needs to a place where it waits
const BACK = 22_000; // and from there into its cell
const LEAVE = 12_000; // how long a finished body needs out of the building

/** A place on straight pieces, as a share of their length. */
function along(path: Point[], share: number): Point {
  const lengths = path.slice(1).map((p, i) => Math.hypot(p.x - path[i]!.x, p.z - path[i]!.z));
  let left = share * lengths.reduce((a, b) => a + b, 0);
  for (const [i, length] of lengths.entries()) {
    const [a, b] = [path[i]!, path[i + 1]!];
    if (left <= length || i === lengths.length - 1) return length === 0 ? b : { x: a.x + ((b.x - a.x) * Math.min(left, length)) / length, z: a.z + ((b.z - a.z) * Math.min(left, length)) / length };
    left -= length;
  }
  return path[0]!;
}

const share = (time: number, from: number, to: number) => smooth((time - from) / (to - from));

/** Between two cells. A body goes straight to the next one. To any other it takes the lane, and waits there until its cell is free. */
function goes(here: Visit, next: Visit, from: Point, to: Point, time: number): Point {
  const [begun, due] = [here.leave!, next.enter];
  const step = FLOW.indexOf(lastPart(next.station)) - FLOW.indexOf(lastPart(here.station));
  if (step === 0) return from;
  if (step === 1) return along([from, to], share(time, begun, due));
  const out = WAY.gates.find((x) => x > from.x)!;
  const into = WAY.into[lastPart(next.station)]!;
  const waits = { x: due - begun > LONG ? (step > 0 ? out + 2.5 : WAY.waiting) : into, z: WAY.lane };
  const turn = Math.max(begun + AWAY, due - BACK);
  if (time < turn) return along([from, { x: out, z: WAY.row }, { x: out, z: WAY.lane }, waits], share(time, begun, waits.x === into ? turn : begun + AWAY));
  return along([waits, { x: into, z: WAY.lane }, { x: into, z: WAY.row }, to], share(time, turn, due));
}

const visitsOf = (state: State, unit: string): Visit[] => [...state.visits.values()].filter((v) => v.unit === unit).sort((a, b) => a.enter - b.enter);
/** A body gets its number when its floor is welded. Before that there is none. */
export const builtAt = (state: State, unit: string): number => state.works.find((w) => w.made.includes(unit))!.to;

/** Where each body is. placeOf: the middle of a cell. */
export function bodiesAt(state: State, time: number, placeOf: (station: string) => Point): (Omit<Spot, "turn"> & { unit: string })[] {
  return [...state.bodies.keys()].sort().flatMap((unit): (Omit<Spot, "turn"> & { unit: string })[] => {
    if (time < builtAt(state, unit)) return [];
    const visits = visitsOf(state, unit);
    const n = visits.findLastIndex((v) => v.enter <= time);
    const [here, next] = [visits[n]!, visits[n + 1]];
    const from = placeOf(here.station);
    if (here.leave === null || time < here.leave) return [{ unit, ...from, estimated: false }];
    if (next) return [{ unit, ...goes(here, next, from, placeOf(next.station), time), estimated: true }];
    const left = (time - here.leave) / LEAVE;
    return left < 1 ? [{ unit, ...along([from, { x: WAY.gone, z: WAY.row }], smooth(left)), estimated: true }] : [];
  });
}

/** The pieces that are on a body: its floor, and the parts that were put on it. */
export const wornBy = (state: State, unit: string, time: number): string[] => ["floor", ...[...onto(state, unit, time).keys()].map((p) => pieceOf(state, p))];

const REACH = 7000; // how long a part needs from its rack to its body, or back
/** A part that is not on a body, with the middle of it. lie: how far it lies flat, from 0 to 1. unit: a body of the model that it is for. */
export interface PartAt { part: string; piece: string; unit: string; onto: string | null; at: Vector3Tuple; lie: number; estimated: boolean }
/** Where the parts wait, from the middle of their cell, as x and z with the height of their lower edge. */
const RACKS = { side: { z: 1.75, slot: 0.42, y: 0.37 }, door: { z: 2.75, x: 0.88, y: 0.38 }, hood: { x: -3, z: -1.9, y: 0.72, step: 0.2 }, roof: { x: -8.1, y: 0.42, step: 0.14 }, fixture: { z: -0.75, y: 0.5 }, table: { x: 2.4, z: -2.6, y: 1.02 } };

/** size: the height and the middle of a piece on its body, which stands at the origin. */
export function partsAt(state: State, time: number, placeOf: (station: string) => Point, size: (unit: string, piece: string) => { middle: Vector3Tuple; tall: number; wide: number } | null): PartAt[] {
  const counted = new Map<string, number>();
  return [...state.fitting.numbers.keys()].flatMap((part): PartAt[] => {
    const work = state.works.find((w) => w.made.includes(part))!;
    const piece = pieceOf(state, part);
    const order = counted.get(piece) ?? 0;
    counted.set(piece, order + 1);
    const changes = state.fitting.changes.filter((c) => c.parts.includes(part));
    if (time < (piece === "roof" ? work.to : work.from)) return [];
    const last = changes.findLast((c) => c.at <= time);
    if (last?.on && time >= last.at) return [];
    const next: PartChange | undefined = changes.find((c) => c.on && c.at > time);
    const unit = next?.parent ?? last?.parent ?? ([...state.bodies].find(([, b]) => b.model === modelOf(state, part)) ?? [...state.bodies][0]!)[0];
    const s = size(unit, piece);
    if (!s) return [];
    const cell = placeOf(work.station);
    const sides = piece.startsWith("side");
    const beside = piece === "door-lh" ? -1 : 1;
    const { side, door, hood, roof, fixture, table } = RACKS;
    // Two right sides came out of one piece of work. They stand one behind the other.
    const made: Vector3Tuple = sides ? [cell.x, fixture.y + s.tall / 2, cell.z + fixture.z + 0.3 * work.made.indexOf(part)] : [cell.x + table.x, table.y + (piece === "hood" ? s.tall : s.wide) / 2, cell.z + table.z];
    const rack: Vector3Tuple = sides ? [cell.x, side.y + s.tall / 2, cell.z + side.z + side.slot * ((order % 3) - 1)]
      : piece === "roof" ? [roof.x, roof.y + s.tall / 2 + roof.step * order, WAY.panels]
      : piece === "hood" ? [cell.x + hood.x, hood.y + s.tall / 2 + hood.step * (order % 2), cell.z + hood.z]
      : [cell.x + door.x * (order % 2 ? 1 : -1), door.y + s.tall / 2, cell.z + beside * door.z];
    const flat = sides || piece === "roof" || piece === "hood" ? 0 : 1;
    const found = (at: Vector3Tuple, lie: number, estimated: boolean) => [{ part, piece, unit, onto: next?.parent ?? null, at, lie, estimated }];
    if (piece !== "roof" && time < work.to) return found(made, flat, false);
    const stored = (since: number, from: Vector3Tuple, lies: number): PartAt[] => {
      const on = share(time, since, since + REACH);
      return found(between(rack, from, on), lies * (1 - on), true);
    };
    // Its body stands in the cell while it is put on or taken off.
    const bodyAt = (c: PartChange): Vector3Tuple => { const p = placeOf(c.station); return [p.x + s.middle[0], s.middle[1], p.z + s.middle[2]]; };
    if (next && time >= next.from) return found(between(bodyAt(next), rack, share(time, next.from, next.from + REACH)), 0, time < next.from + REACH);
    if (last) return stored(last.at, bodyAt(last), 0);
    return piece === "roof" ? found(rack, 0, true) : stored(work.to, made, flat);
  });
}

const SHOWS: Record<string, string> = { floor: "underbody-cell", framing: "weld-cell", closures: "closure-cell", bodycheck: "body-inspect" };
/** A time at which something was done for this body where a stop looks: the first one. */
export function workAt(state: State, stop: string, unit: string): number | null {
  const middle = (from: number, to: number) => from + (to - from) / 2;
  if (SHOWS[stop]) {
    if (stop === "floor") { const w = state.works.find((x) => x.made.includes(unit))!; return middle(w.from, w.to); }
    const visit = visitsOf(state, unit).find((v) => lastPart(v.station) === SHOWS[stop]);
    return visit ? middle(visit.enter, visit.leave ?? visit.enter) : null;
  }
  const sure = state.making.origins.findLast((a) => a.unit === unit)!.sure;
  const lots = state.making.origins.findLast((a) => a.unit === unit)!.maybe;
  const work = state.works.find((w) => lastPart(w.station) === { blank: "blanking-cell", stamp: "press-cell", sides: "side-lh-cell" }[stop] && w.made.some((m) => sure.includes(m) || lots.includes(m)));
  return work ? middle(work.from, work.to) : null;
}
