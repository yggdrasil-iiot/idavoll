// The whole paint line: bodies get their layers one after another, are baked and checked. Which layer a body has, what its paint
// lacks and which bodies an incident concerns are read from the record; nothing here decides whether the paint is good.

import { answerAt, chips } from "./assembly";
import { type EndingParts, type Point, type Spot, characteristicName, checkRow, resultTable, smooth } from "./ending";
import { nameOf } from "./names";
import { type Happening, type Result, happenings, node, redraw, signed } from "./panel";
import { clock } from "./player";
import { type Coat, type PaintAnswer, type State, type Visit, lastPart, shortName } from "./replay";

/** From the metal outwards. */
const LAYERS: Record<string, string> = { "e-coat": "전착", sealer: "실러", primer: "중도", base: "베이스", clear: "클리어" };
export const layerName = (id: string): string => LAYERS[id] ?? id;
const REASONS: Record<string, string> = { "too-thin": "두께 부족", dust: "먼지" };
/** Where a layer is baked. */
const OVENS: Record<string, string> = { "e-coat": "ed-oven", clear: "paint-oven" };
const CHECKED = ["film-build", "surface"];

/** The body that the scene opens with. It leaves the oven too early, twice. */
export const STORY = "UNIT0000000000003";

export const incidentTitle = (state: State, id: string): string => {
  const { equipmentRef, kind } = state.incidents.get(id)!.at(-1)!;
  return `${nameOf(lastPart(equipmentRef))} ${kind === "gauge-drift" ? "계측 점검" : "점검"} 불합격`;
};
export const answerFor = (state: State, unit: string, time: number): PaintAnswer | undefined => state.painting.answers.findLast((a) => a.unit === unit && a.at <= time);

/** Sindri's reason, in the words of the panel. */
export function reasonOf({ why, of = "", under = "" }: PaintAnswer): string {
  switch (why) {
    case "finished": return "도장 완료";
    case "not applied": return `${layerName(of)} 칠하기 전`;
    case "not applied after": return `${layerName(under)} 재도장 뒤 ${layerName(of)} 칠하기 전`;
    case "not baked long enough": return `${layerName(of)} 건조 시간 부족`;
    case "not inspected": return `${characteristicName(of)} 검사 전`;
    case "failed and not repaired": return `${characteristicName(of)} 불합격, 수리 전`;
    case "not inspected after its repair": return `${characteristicName(of)} 수리 뒤 재검사 전`;
    case "not inspected after the last coat": return `재도장 뒤 ${characteristicName(of)} 재검사 전`;
    default: return why;
  }
}

const coatsOf = (state: State, unit: string, time: number): Coat[] => state.painting.coats.filter((c) => c.unit === unit && c.at <= time);

export function paintingResult(state: State, unit: string, time: number): Result {
  const coats = coatsOf(state, unit, time);
  const again = coats.filter((c) => c.reason).length;
  const answer = answerFor(state, unit, time);
  const base = { subject: `${shortName(unit)}의 도장`, by: "Sindri 기록", facts: [{ term: "칠한 층", value: `${Object.keys(LAYERS).length}개 중 ${new Set(coats.map((c) => c.layer)).size}개` }, { term: "재도장", value: `${again}회` }] };
  if (answer?.why === "finished") return { ...base, tone: "pass", title: "도장이 끝났습니다", text: `Sindri가 ${clock(answer.at)}에 답했습니다.` };
  if (answer) return { ...base, tone: "stop", title: "도장이 아직 끝나지 않았습니다", text: `${reasonOf(answer)}. Sindri가 ${clock(answer.at)}에 답했습니다.` };
  return { ...base, tone: "plain", title: "층을 차례로 칠하고 있습니다", text: "모든 층을 순서대로 칠하고, 정한 시간만큼 굽고, 검사에 합격해야 끝납니다." };
}

/** Of this line. The record begins before, in the body shop. */
const visitsOf = (state: State, unit: string): Visit[] => [...state.visits.values()].filter((v) => v.unit === unit && Object.values(SHOWS).includes(lastPart(v.station))).sort((a, b) => a.enter - b.enter);

/** The stays in the oven of a layer since it was applied last. One that goes on has no end yet. */
export function bakedOf(state: State, coat: Coat, time: number): { from: number; seconds: number | null }[] {
  const oven = OVENS[coat.layer];
  return visitsOf(state, coat.unit).filter((v) => lastPart(v.station) === oven && v.enter >= coat.at && v.enter <= time)
    .map((v) => ({ from: v.enter, seconds: v.leave === null || v.leave > time ? null : (v.leave - v.enter) / 1000 }));
}

function layerTable(state: State, unit: string, now: number): Node[] {
  const table = node("table", "", "fitted");
  const coats = coatsOf(state, unit, now);
  for (const [id, name] of Object.entries(LAYERS)) {
    const own = coats.filter((c) => c.layer === id);
    const coat = own.at(-1);
    const row = node("tr");
    const what = node("td", coat ? coat.batches.join(" + ") : "칠하기 전", coat ? "" : "quiet");
    if (own.length > 1) what.append(node("small", `${own.length}번째 도장`));
    const stays = coat ? bakedOf(state, coat, now) : [];
    const heat = node("td", stays.length ? stays.map((s) => (s.seconds === null ? "건조 중" : `${s.seconds}초`)).join(", ") : "", "quiet");
    if (stays.length && stays[0]!.seconds !== null) heat.prepend("건조 ");
    row.append(node("th", name), what, heat, node("td", coat ? clock(coat.at) : "", "quiet"));
    table.append(row);
  }
  return [node("h3", `${shortName(unit)}의 도장 층`), table];
}

/** Every coat, check and repair of a body, the latest first. */
export function bodyRows(state: State, unit: string, now: number): Happening[] {
  const coats = coatsOf(state, unit, now).map((c): Happening => ({
    key: `coat ${c.origin.line}`, at: c.at, title: `${layerName(c.layer)} · ${nameOf(lastPart(c.station))}`, state: c.reason ? "재도장" : "도장", tone: "plain",
    text: `도료 ${c.batches.join(", ")}${c.reason ? ` · 이유: ${REASONS[c.reason] ?? c.reason}` : ""}`,
    proof: [["스테이션", nameOf(lastPart(c.station))], ["작업", `${clock(c.from)}~${clock(c.at)}`], ["원본", `${c.origin.file} ${c.origin.line}번째 줄`]],
  }));
  return [...coats, ...state.ending.checks.filter((c) => c.unit === unit && c.at <= now).map(checkRow)].sort((a, b) => b.at - a.at);
}

/** What Sindri said of the paint of every body when it was asked last. */
function answerList(state: State, units: string[], o: EndingParts): Node[] {
  const asked = state.painting.answers.findLast((a) => a.at <= o.now);
  const heading = node("h3", "도장 확인");
  if (!asked) return [heading, chips(units, "", o), node("p", "이 시각까지 Sindri에 묻지 않았습니다.", "quiet")];
  heading.append(node("span", `${clock(asked.at)}에 물은 답`, "quiet"));
  const table = node("table", "", "fitted release");
  for (const unit of units) {
    const answer = answerFor(state, unit, o.now)!;
    const row = node("tr");
    const [name, why] = [node("th"), node("td")];
    name.append(chips([unit], "", o));
    why.append(signed(reasonOf(answer), answer.why === "finished" ? "pass" : "stop"));
    row.append(name, why);
    table.append(row);
  }
  return [heading, table];
}

/** sure and maybe: painted while it was in doubt. seen: in the oven then. */
const BASES: Record<string, string> = { sure: "확실", maybe: "가능성", seen: "그때 안에 있던 차량" };
function incidentList(state: State, o: EndingParts): Node[] {
  const known = [...state.incidents].filter(([, all]) => all[0]!.known <= o.now);
  return [node("h3", "설비 점검과 관련 차량"), ...(known.length ? known.map(([id, all]) => {
    const r = all.at(-1)!;
    const answer = answerAt(state, id, o.now);
    const box = node("div", "", "asked");
    box.append(node("b", incidentTitle(state, id)), node("small", `의심 구간 ${clock(r.suspectFrom)}~${r.suspectTo === null ? "" : clock(r.suspectTo)}`),
      ...(answer ? Object.entries(BASES).flatMap(([basis, word]) => { const units = answer[basis as "sure"]; return units?.length ? [chips(units, word, o)] : []; }) : [node("small", "아직 Sindri에 묻지 않았습니다.")]));
    return box;
  }) : [node("p", "이 시각까지 접수된 불합격이 없습니다.", "quiet")])];
}

function batchList(state: State, o: EndingParts): Node[] {
  const told = state.painting.batches.filter((b) => b.at <= o.now);
  if (!told.length) return [];
  return [node("h3", "도료 배치가 쓰인 차량"), ...told.map((b) => {
    const box = node("div", "", "asked");
    box.append(node("b", b.batch), ...(["sure", "maybe"] as const).flatMap((basis) => (b[basis]?.length ? [chips(b[basis], BASES[basis]!, o)] : [])));
    return box;
  })];
}

export function drawPainting(host: HTMLElement, state: State, o: EndingParts): void {
  redraw(host, ...answerList(state, [...state.bodies.keys()].sort(), o), ...layerTable(state, o.unit, o.now), ...resultTable(state, o.unit, o.now, CHECKED),
    ...happenings(`${shortName(o.unit)}의 도장과 검사`, bodyRows(state, o.unit, o.now), o.opened, o.toggle, "아직 칠하지 않았습니다.", "", (row) => o.go(row.at)), ...incidentList(state, o), ...batchList(state, o));
}

/** What each station was doing. */
export function doingAt(state: State, time: number): Map<string, string> {
  const now = (c: { from: number; at: number }) => c.from <= time && time < c.at;
  return new Map([
    ...state.painting.coats.filter(now).map((c): [string, string] => [lastPart(c.station), `${layerName(c.layer)} ${c.reason ? "재도장" : "도장"} 중`]),
    ...state.ending.checks.filter(now).map((c): [string, string] => [lastPart(c.station), c.repaired ? "수리 중" : "검사 중"]),
  ]);
}

export function marksOf(state: State): { known: number; label: string; chosen: boolean }[] {
  const asked = [...new Set(state.painting.answers.map((a) => a.at))].map((at) => ({ known: at, label: "도장 확인", chosen: true }));
  const reported = [...state.incidents].map(([id, all]) => ({ known: all[0]!.known, label: incidentTitle(state, id), chosen: false }));
  return [...asked, ...reported].sort((a, b) => a.known - b.known);
}

/** The colour of the outermost layer. Sealer goes on the seams, and clear has no colour of its own. */
export function wornBy(state: State, unit: string, time: number): { state: "welded" | "painted"; colour?: string } {
  const coats = coatsOf(state, unit, time);
  const top = coats.findLast((c) => c.layer === "base" || c.layer === "primer" || c.layer === "e-coat");
  return top ? { state: "painted", colour: top.layer === "base" ? top.colour : top.layer } : { state: "welded" };
}

// ---- where a body is -----------------------------------------------------------------------------------
// The record names the station: by a scan, or by a coat in a booth where nobody scans. The way between them is that of the building,
// scene/paint_line.py. The place on it and the place inside a long station are estimates.

/** mouth: where a body waits in front of the paint oven, clear of the booth behind it and of the body that went in before it. */
export const WAY = { out: 4, lane: -3.4, home: -8, across: 30, aside: -0.6, mouth: -0.6, west: [-32.6, -22.1], pads: [-16, -10.5, -5, 0.5, 6, 11.5] };
/** How far from its middle a body begins and ends in a long station. */
const REACH: Record<string, number> = { "pt-ed-cell": 4.6, "ed-oven": 7, "paint-oven": 7 };
/** How long a body needs from one end to the other. One that leaves sooner has gone faster. */
const GATE = 38;
const DRIVE = 20_000;
const STEP = 12_000; // from one booth or oven to the next: a body waits for its turn before it goes
const TURN = 10_000; // how long it waits when nothing else says when to go
const LONG = 90_000; // a body that has more time than this before it is painted again waits beside the lane
const TANK = -22; // the middle of the tank
const HIGH = 2.55;

interface Stay { station: string; from: number; to: number | null }
/** The stations of a body one after another. */
export function staysOf(state: State, unit: string): Stay[] {
  const scanned = visitsOf(state, unit).map((v): Stay => ({ station: v.station, from: v.enter, to: v.leave }));
  const stations = new Set(scanned.map((s) => s.station));
  const sprayed = state.painting.coats.filter((c) => c.unit === unit && !stations.has(c.station)).map((c): Stay => ({ station: c.station, from: c.from, to: c.at }));
  return [...scanned, ...sprayed].sort((a, b) => a.from - b.from);
}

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

const homeward = (p: Point) => p.z < WAY.lane;
const metres = (p: Point) => (homeward(p) ? WAY.across + (WAY.across - p.x) + 100 : p.x);
/** The corners between two places on the way that every body goes once. */
const corners = (from: Point, to: Point): Point[] => (homeward(from) === homeward(to) ? [] : [{ x: WAY.across, z: WAY.out }, { x: WAY.across, z: WAY.home }]);

/** Between two stations. A body that goes back leaves the way before the next station, and waits at its own place if it has time. */
function between(from: Point, to: Point, begun: number, due: number, time: number, pad: number): Point {
  const passed = (a: number, b: number) => smooth((time - a) / (b - a));
  if (metres(to) > metres(from)) {
    if (!homeward(from)) return along([from, ...corners(from, to), to], passed(begun, due));
    const go = Math.min(begun + TURN, due - STEP);
    const mouth = { x: WAY.mouth, z: WAY.home };
    if (due - begun < 2 * STEP || from.x <= mouth.x || to.x >= mouth.x) return along([from, to], passed(go, go + STEP));
    return time < due - STEP ? along([from, mouth], passed(begun, begun + STEP)) : along([mouth, to], passed(due - STEP, due));
  }
  const exit = WAY.west.toReversed().find((x) => x < from.x)!;
  const waits = { x: WAY.pads[pad]!, z: WAY.aside };
  const away = [from, { x: exit, z: WAY.home }, { x: exit, z: WAY.lane }];
  const last = WAY.west.at(-1)!;
  const back = (at: Point) => (to.x < last ? [{ x: last, z: WAY.lane }, { x: last, z: WAY.home }, to] : [{ x: WAY.across, z: WAY.lane }, { x: WAY.across, z: WAY.home }, to]).filter((p) => p !== at);
  if (due - begun <= LONG) return to.x === from.x ? from : along([...away, ...back(from)], passed(begun, due));
  if (time < due - DRIVE) return along([...away, { x: waits.x, z: WAY.lane }, waits], passed(begun, begun + DRIVE));
  return along([waits, { x: waits.x, z: WAY.lane }, ...back(waits)], passed(due - DRIVE, due));
}

/** How high a body hangs over its skid conveyor on the way through the tank. */
export function liftAt({ x, z }: Point): number {
  if (z !== WAY.out) return 0;
  const at = Math.abs(x - TANK);
  if (at < 5.2) return 0.1 + (HIGH - 0.1) * smooth((at - 3.6) / 1.6);
  return HIGH * (1 - smooth((at - 9.6) / 2));
}

/** When nobody is at the check for as long as a body needs to pass it. Someone who is checked again soon stays there. */
function freeFrom(state: State, time: number): number {
  const taken = [...state.bodies.keys()].flatMap((unit) => {
    const blocks: { from: number; to: number }[] = [];
    for (const { station, from, to } of staysOf(state, unit)) {
      if (lastPart(station) !== "paint-inspect") continue;
      const last = blocks.at(-1);
      if (last && from - last.to <= LONG) last.to = to ?? Infinity;
      else blocks.push({ from, to: to ?? Infinity });
    }
    return blocks;
  }).sort((a, b) => a.from - b.from);
  let free = time;
  for (const { from, to } of taken) if (from - STEP < free + STEP && to + STEP > free) free = to + STEP;
  return free;
}

/** Where each body is. placeOf: the middle of a station. goesOn: whether the record tells of a body after this line. */
export function bodiesAt(state: State, time: number, placeOf: (station: string) => Point, goesOn = (unit: string) => answerFor(state, unit, Infinity)?.why === "finished"): (Omit<Spot, "turn"> & { unit: string; lift: number })[] {
  return [...state.bodies.keys()].sort().flatMap((unit, i) => {
    const stays = staysOf(state, unit);
    const inside = (s: Stay, share: number): Point => {
      const { x, z } = placeOf(s.station);
      const reach = REACH[lastPart(s.station)] ?? 0;
      return { x: x + (z > WAY.lane ? 1 : -1) * reach * (2 * share - 1), z };
    };
    const n = stays.findLastIndex((s) => s.from <= time);
    const [now, next] = [stays[n], stays[n + 1]];
    let at: Point | null = null;
    let estimated = true;
    if (!now) {
      const share = next ? (time - next.from + DRIVE) / DRIVE : -1;
      if (share >= 0) at = along([{ x: -GATE, z: WAY.out }, inside(next!, 0)], smooth(share));
    } else if (now.to === null || time < now.to) {
      at = inside(now, now.to === null ? 0.5 : (time - now.from) / (now.to - now.from));
      estimated = false;
    } else if (next) {
      at = between(inside(now, 1), inside(next, 0), now.to, next.from, time, i % WAY.pads.length);
    } else {
      // The check is the last station. A body that comes from the oven stops before it, and one whose paint is not finished stays there.
      const from = inside(now, 1);
      const early = from.x > WAY.west.at(-1)!;
      const stop = early ? { x: WAY.west.at(-1)!, z: WAY.home } : from;
      const kept = early && !goesOn(unit);
      const gone = (time - (early ? freeFrom(state, now.to + STEP) : now.to)) / STEP;
      if (gone <= 0 || kept) at = along([from, stop], smooth((time - now.to) / STEP));
      else if (gone < 1) at = along([stop, { x: -GATE, z: WAY.home }], smooth(gone));
    }
    return at ? [{ unit, ...at, lift: liftAt(at), estimated }] : [];
  });
}

const SHOWS: Record<string, string> = { dip: "pt-ed-cell", "dip-oven": "ed-oven", sealer: "sealer-cell", primer: "primer-booth", base: "paint-booth", clear: "clear-booth", bake: "paint-oven", check: "paint-inspect" };
/** A time at which a body was worked on where a stop looks: the first one. */
export function workAt(state: State, stop: string, unit: string): number | null {
  const stay = staysOf(state, unit).find((s) => lastPart(s.station) === SHOWS[stop]);
  return stay ? stay.from + ((stay.to ?? stay.from) - stay.from) / 2 : null;
}
