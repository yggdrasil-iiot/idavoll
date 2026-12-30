// The end of the line: cars are inspected, put right and shipped. Every result, every limit and every reason why a car may not
// leave is read from the record; nothing here decides whether a car is good.

import { answerAt, chips } from "./assembly";
import { nameOf } from "./names";
import { type Happening, type Result, type Tone, happenings, node, redraw, signed } from "./panel";
import { clock } from "./player";
import { type Check, type Finding, type HoldAnswer, type ReleaseAnswer, type State, type Visit, lastPart, shortName } from "./replay";

const CHARACTERISTICS: Record<string, string> = { "front-toe": "앞바퀴 토", "brake-force": "제동력", "water-leak": "누수", lamps: "등화", "film-build": "도막 두께", surface: "외관", gap: "틈새", welds: "용접 상태" };
/** The ones at the end of the line, in the order in which a car comes to them. */
const HERE = ["front-toe", "brake-force", "water-leak", "lamps"];
export const characteristicName = (id: string): string => CHARACTERISTICS[id] ?? id;
/** UN/CEFACT Recommendation 20. */
const UNITS: Record<string, string> = { DD: "°", NEW: " N", "4H": " µm", MMT: " mm" };
const unitOf = (uom = "") => UNITS[uom] ?? ` ${uom}`;

/** The car that the scene opens with. */
export const STORY = "UNIT0000000000002";

export const incidentTitle = (state: State, id: string): string => `${nameOf(lastPart(state.incidents.get(id)!.at(-1)!.equipmentRef))} 계측 점검 불합격`;

/** The last answer about a car that had been given by then. */
export const releaseAt = (state: State, unit: string, time: number): ReleaseAnswer | undefined => state.ending.answers.findLast((a) => a.unit === unit && a.at <= time);

/** Sindri's reason, in the words of the panel. */
export function reasonOf(state: State, { why, of = "" }: ReleaseAnswer): string {
  const what = characteristicName(of);
  switch (why) {
    case "has left": return "출하됨";
    case "order": return "작업지시가 아직 끝나지 않음";
    case "held": return state.incidents.has(of) ? `${incidentTitle(state, of)}으로 보류` : `보류: ${of}`;
    case "not inspected": return `${what} 검사 전`;
    case "failed and not repaired": return `${what} 불합격, 수리 전`;
    case "not inspected after its repair": return `${what} 수리 뒤 재검사 전`;
    case "not inspected after work on its parts": return `부품 작업 뒤 ${what} 재검사 전`;
    default: return why;
  }
}

const shown = (f: Finding) => (f.value === undefined ? (f.conforms ? "이상 없음" : "이상 있음") : `${f.value.toLocaleString("ko-KR")}${unitOf(f.uom)}`);
function limits({ min, max, uom }: Finding): string {
  const [low, high] = [min?.toLocaleString("ko-KR"), max?.toLocaleString("ko-KR")];
  if (low !== undefined && high !== undefined) return `${low}~${high}${unitOf(uom)}`;
  return low !== undefined ? `${low}${unitOf(uom)} 이상` : high !== undefined ? `${high}${unitOf(uom)} 이하` : "";
}

export function endingResult(state: State, unit: string, time: number): Result {
  const gone = [...state.ending.shipped].filter(([, s]) => s.at <= time).map(([u]) => u);
  const repaired = new Set(state.ending.checks.filter((c) => c.repaired && c.at <= time).map((c) => c.unit));
  const answer = releaseAt(state, unit, time);
  const base = { subject: `${shortName(unit)}의 출하`, by: "Sindri 기록", facts: [{ term: "출하한 차량", value: `${gone.length}대` }, { term: "수리한 차량", value: `${repaired.size}대` }] };
  if (gone.includes(unit)) return { ...base, tone: "pass", title: "출하됐습니다", text: `${clock(state.ending.shipped.get(unit)!.at)}에 라인을 떠났습니다.` };
  if (answer) return { ...base, tone: "stop", title: "아직 출하할 수 없습니다", text: `${reasonOf(state, answer)}. Sindri가 ${clock(answer.at)}에 답했습니다.` };
  return { ...base, tone: "plain", title: "검사하고 있습니다", text: "모든 항목이 합격이고 보류가 없으며 작업지시가 끝나야 출하됩니다." };
}

/** The last thing that the record says of each characteristic of a car. */
export function latestOf(state: State, unit: string, time: number): Map<string, { check: Check; finding?: Finding }> {
  const found = new Map<string, { check: Check; finding?: Finding }>();
  for (const check of state.ending.checks) {
    if (check.unit !== unit || check.at > time) continue;
    for (const finding of check.results ?? []) found.set(finding.of, { check, finding });
    for (const of of check.repaired ?? []) found.set(of, { check });
  }
  return found;
}

/** ids: the characteristics, a row for each. */
export function resultTable(state: State, unit: string, now: number, ids = HERE): Node[] {
  const latest = latestOf(state, unit, now);
  const table = node("table", "", "fitted");
  for (const id of ids) {
    const { check, finding } = latest.get(id) ?? {};
    const row = node("tr");
    const value = node("td", finding ? shown(finding) : check ? "수리함" : "검사 전", check ? "" : "quiet");
    if (finding && limits(finding)) value.append(node("small", limits(finding)));
    const verdict = node("td");
    if (finding) verdict.append(signed(finding.conforms ? "합격" : "불합격", finding.conforms ? "pass" : "stop"));
    row.append(node("th", characteristicName(id)), value, verdict, node("td", check ? clock(check.at) : "", "quiet"));
    table.append(row);
  }
  return [node("h3", `${shortName(unit)}의 검사 항목`), table];
}

const here = (station: string) => lastPart(station).startsWith("eol-");

const line = (key: string, c: { station: string; from: number; at: number; origin: { file: string; line: number } }, word: string, tone: Tone, text: string): Happening => ({
  key: `${key} ${c.origin.line}`, at: c.at, title: nameOf(lastPart(c.station)), state: word, tone, text,
  proof: [["스테이션", nameOf(lastPart(c.station))], ["작업", `${clock(c.from)}~${clock(c.at)}`], ["원본", `${c.origin.file} ${c.origin.line}번째 줄`]],
});
export function checkRow(c: Check): Happening {
  if (c.repaired) return line("check", c, "수리", "plain", c.repaired.map(characteristicName).join("·"));
  const good = c.results!.every((r) => r.conforms);
  return line("check", c, good ? "합격" : "불합격", good ? "pass" : "stop", c.results!.map((r) => `${characteristicName(r.of)} ${shown(r)}`).join(", "));
}

/** Everything that happened to a car here, the latest first. */
export function carRows(state: State, unit: string, now: number): Happening[] {
  const checks = state.ending.checks.filter((c) => c.unit === unit).map(checkRow);
  const works = state.fitting.changes.filter((c) => c.parent === unit && here(c.station)).map((c) => line("part", c, c.on ? "장착" : "분리", "plain", `좌석 ${c.parts.join("·")}`));
  const gone = state.ending.shipped.get(unit);
  const left: Happening[] = gone ? [{ key: "shipped", at: gone.at, title: "출하", state: "출하됨", tone: "pass", proof: [["원본", `${gone.origin.file} ${gone.origin.line}번째 줄`]] }] : [];
  return [...checks, ...works, ...left].filter((r) => r.at <= now).sort((a, b) => b.at - a.at);
}

export interface EndingParts { now: number; unit: string; opened: string | null; pick: (unit: string) => void; toggle: (key: string) => void; go: (at: number) => void }

/** What Sindri said of every car when it was asked last. */
function releaseList(state: State, cars: string[], o: EndingParts): Node[] {
  const asked = state.ending.answers.findLast((a) => a.at <= o.now);
  const heading = node("h3", "출하 확인");
  if (!asked) return [heading, chips(cars, "", o), node("p", "이 시각까지 Sindri에 묻지 않았습니다.", "quiet")];
  heading.append(node("span", `${clock(asked.at)}에 물은 답`, "quiet"));
  const table = node("table", "", "fitted release");
  for (const unit of cars) {
    const answer = releaseAt(state, unit, o.now)!;
    const row = node("tr");
    const [name, why] = [node("th"), node("td")];
    name.append(chips([unit], "", o));
    why.append(signed(reasonOf(state, answer), answer.why === "has left" ? "pass" : "stop"));
    row.append(name, why);
    table.append(row);
  }
  return [heading, table];
}

/** The cars that an incident concerns, and what became of them. */
export function concerned(a: HoldAnswer): [string, string[]][] {
  const [cleared, shipped] = [a.cleared ?? [], a.shipped ?? []];
  const kept = (a.seen ?? []).filter((u) => !cleared.includes(u) && !shipped.includes(u));
  return ([["보류", kept], ["확인 뒤 해제", cleared], ["접수 전 출하", shipped.filter((u) => !cleared.includes(u))]] as [string, string[]][]).filter(([, units]) => units.length);
}

function incidentList(state: State, o: EndingParts): Node[] {
  const known = [...state.incidents].filter(([, all]) => all[0]!.known <= o.now);
  return [node("h3", "계측 설비 점검"), ...(known.length ? known.map(([id, all]) => {
    const r = all.at(-1)!;
    const answer = answerAt(state, id, o.now);
    const box = node("div", "", "asked");
    box.append(node("b", incidentTitle(state, id)), node("small", `의심 구간 ${clock(r.suspectFrom)}~${r.suspectTo === null ? "" : clock(r.suspectTo)}`),
      ...(answer ? concerned(answer).map(([word, units]) => chips(units, word, o, word === "보류" ? word : "")) : []));
    return box;
  }) : [node("p", "이 시각까지 접수된 불합격이 없습니다.", "quiet")])];
}

export function drawEnding(host: HTMLElement, state: State, o: EndingParts): void {
  const cars = [...state.bodies.keys()].sort();
  redraw(host, ...releaseList(state, cars, o), ...resultTable(state, o.unit, o.now),
    ...happenings(`${shortName(o.unit)}의 검사와 작업`, carRows(state, o.unit, o.now), o.opened, o.toggle, "아직 검사하지 않았습니다.", "", (row) => o.go(row.at)), ...incidentList(state, o));
}

/** What each station was doing. */
export function doingAt(state: State, time: number): Map<string, string> {
  const now = (c: { station: string; from: number; at: number }) => c.from <= time && time < c.at && here(c.station);
  return new Map([
    ...state.ending.checks.filter(now).map((c): [string, string] => [lastPart(c.station), c.repaired ? `${c.repaired.map(characteristicName).join("·")} 수리 중` : `${c.results!.map((r) => characteristicName(r.of)).join("·")} 검사 중`]),
    ...state.fitting.changes.filter(now).map((c): [string, string] => [lastPart(c.station), c.on ? "좌석 장착 중" : "좌석 분리 중"]),
  ]);
}

export function marksOf(state: State): { known: number; label: string; chosen: boolean }[] {
  const asked = [...new Set(state.ending.answers.map((a) => a.at))].map((at) => ({ known: at, label: "출하 확인", chosen: true }));
  const gone = [...state.ending.shipped].map(([unit, s]) => ({ known: s.at, label: `${shortName(unit)} 출하`, chosen: false }));
  return [...asked, ...gone].sort((a, b) => a.known - b.known);
}

// ---- where a car is ------------------------------------------------------------------------------------
// The record names the stations. The way between them is that of the building, scene/end_of_line.py, and the place on it an estimate.

export const WAY = { back: -8.6, west: -24, east: 14.6, aside: -11.8, pads: [-8, -13.8, -19.6], yard: 24.6, slots: [-7.4, -4.4, -1.4, 1.6, 4.6] };
const DOOR = 34;
export interface Point { x: number; z: number }
/** turn: about the vertical, in radians. */
export interface Spot extends Point { turn: number; estimated: boolean }
const R = -WAY.back / 2;
const HALF = Math.PI * R;
const LENGTH = WAY.east - WAY.west;
const ROUND = 2 * LENGTH + 2 * HALF;

/** A place on the way round, as metres from the west end of the line. */
function onWay(metres: number): Point & { turn: number } {
  const s = metres % ROUND;
  if (s <= LENGTH) return { x: WAY.west + s, z: 0, turn: 0 };
  if (s <= LENGTH + HALF) {
    const a = (s - LENGTH) / R;
    return { x: WAY.east + R * Math.sin(a), z: -R + R * Math.cos(a), turn: a };
  }
  if (s <= 2 * LENGTH + HALF) return { x: WAY.east - (s - LENGTH - HALF), z: WAY.back, turn: Math.PI };
  const a = (s - 2 * LENGTH - HALF) / R;
  return { x: WAY.west - R * Math.sin(a), z: -R - R * Math.cos(a), turn: Math.PI + a };
}
export const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const metresOf = ({ x, z }: Point) => (z > WAY.back / 2 ? x - WAY.west : LENGTH + HALF + (WAY.east - x));

const DRIVE = 12_000; // how long a car takes to a place where it waits, and from there
const LONG = 45_000; // a car that has more time than this before its next station waits beside the way
const CHANGE = 6; // metres in which it leaves the way or comes back to it

/** Between two stations, always forward. pad: which of the places beside the way a car uses that has to wait. */
function between(from: Point, to: Point, begun: number, due: number, time: number, pad: number): Spot {
  const start = metresOf(from);
  const end = metresOf(to) + (metresOf(to) <= start ? ROUND : 0);
  const place = metresOf({ x: WAY.pads[pad]!, z: WAY.back });
  if (due - begun <= LONG || start >= place || end <= place) return { ...onWay(start + (end - start) * smooth((time - begun) / (due - begun))), estimated: true };
  const s = time < due - DRIVE ? start + (place - start) * smooth((time - begun) / DRIVE) : place + (end - place) * smooth((time - (due - DRIVE)) / DRIVE);
  const at = onWay(s);
  return { ...at, z: at.z + (WAY.aside - WAY.back) * smooth(1 - Math.abs(s - place) / CHANGE), estimated: true };
}

/** Straight on, with a change to another lane on the way. share: how much of it is behind the car. */
function across(from: Point, to: Point, share: number): Spot {
  const t = (share - 0.25) / 0.6;
  const slope = t > 0 && t < 1 ? (6 * t * (1 - t)) / 0.6 : 0;
  return { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * smooth(t), turn: Math.atan2(-(to.z - from.z) * slope, to.x - from.x), estimated: true };
}

/** Which waiting place each car gets when it leaves its last station: its own, or the next one that is free then. A car keeps it until it has driven away. */
export function slotsOf(state: State): Map<string, number> {
  const units = [...state.bodies.keys()].sort();
  const ends = units.flatMap((unit, i) => {
    const last = [...state.visits.values()].filter((v) => v.unit === unit).sort((a, b) => a.enter - b.enter).at(-1);
    return last?.leave ? [{ unit, own: i % WAY.slots.length, from: last.leave, to: (state.ending.shipped.get(unit)?.at ?? Infinity) + DRIVE }] : [];
  }).sort((a, b) => a.from - b.from);
  const given: { unit: string; slot: number; to: number }[] = [];
  for (const { unit, own, from, to } of ends) {
    const taken = new Set(given.filter((g) => g.to > from).map((g) => g.slot));
    const slot = WAY.slots.map((_, i) => (own + i) % WAY.slots.length).find((i) => !taken.has(i)) ?? own;
    given.push({ unit, slot, to });
  }
  return new Map(given.map((g) => [g.unit, g.slot]));
}

/** Where each car is. placeOf: the place of a station. A car that may not leave yet waits at the end; where, the record does not say. */
export function carsAt(state: State, time: number, placeOf: (station: string) => Point, slots = slotsOf(state)): (Spot & { unit: string })[] {
  return [...state.bodies.keys()].sort().flatMap((unit, i): (Spot & { unit: string })[] => {
    const own: Visit[] = [...state.visits.values()].filter((v) => v.unit === unit).sort((a, b) => a.enter - b.enter);
    const n = own.findLastIndex((v) => v.enter <= time);
    const [now, next] = [own[n], own[n + 1]];
    if (!now) {
      const share = next ? (time - next.enter + DRIVE) / DRIVE : -1;
      return share < 0 ? [] : [{ unit, x: -DOOR + (placeOf(next!.station).x + DOOR) * smooth(share), z: 0, turn: 0, estimated: true }];
    }
    const at = placeOf(now.station);
    if (now.leave === null || time < now.leave) return [{ unit, ...at, turn: at.z > WAY.back / 2 ? 0 : Math.PI, estimated: false }];
    if (next) return [{ unit, ...between(at, placeOf(next.station), now.leave, next.enter, time, i % WAY.pads.length) }];
    const slot = { x: WAY.yard, z: WAY.slots[slots.get(unit)!]! };
    const gone = state.ending.shipped.get(unit)?.at ?? Infinity;
    if (time < gone) return [{ unit, ...across(at, slot, smooth((time - now.leave) / DRIVE)) }];
    return time < gone + DRIVE ? [{ unit, ...across(slot, { x: DOOR, z: 0 }, smooth((time - gone) / DRIVE)) }] : [];
  });
}

/** The stops of the scene and the stations that they show. The first one shows them all. */
const SHOWS: Record<string, string> = { align: "eol-align", roll: "eol-roll", final: "eol-final", rework: "eol-rework" };
/** A time at which a car was worked on where a stop looks: the first one. */
export function workAt(state: State, stop: string, unit: string): number | null {
  const all = [...state.ending.checks.filter((c) => c.unit === unit), ...state.fitting.changes.filter((c) => c.parent === unit)];
  const work = all.filter((c) => lastPart(c.station) === SHOWS[stop]).sort((a, b) => a.at - b.at)[0];
  return work ? work.from + (work.at - work.from) / 2 : null;
}
