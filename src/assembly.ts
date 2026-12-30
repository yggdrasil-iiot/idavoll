// The assembly line on which the doors leave their car. What is on a car, where a door is and what Sindri answered are read
// from the record; nothing here decides which car is affected.

import type { Vector3Tuple } from "three";
import { nameOf } from "./names";
import { type Happening, type Result, type Tone, button, happenings, node, redraw } from "./panel";
import { clock } from "./player";
import { type HoldAnswer, type PartChange, type State, lastPart, shortName } from "./replay";

const PARTS: Record<string, string> = {
  "door-lh": "왼쪽 문", "door-rh": "오른쪽 문", "window-lift-lh": "왼쪽 창유리 기구", "window-lift-rh": "오른쪽 창유리 기구", cockpit: "운전석 모듈", seat: "앞좌석",
  windshield: "앞유리", engine: "엔진", "battery-pack": "배터리 팩", wheel: "바퀴",
};
/** How many of each a car gets. It has one of the two drives. */
const WANTED: [string, number][] = [["door-lh", 1], ["door-rh", 1], ["window-lift-lh", 1], ["window-lift-rh", 1], ["cockpit", 1], ["seat", 2], ["windshield", 1], ["engine", 1], ["battery-pack", 1], ["wheel", 4]];
const DRIVE: Record<string, string> = { sedan: "engine", suv: "battery-pack" };
const isDoor = (number: string | undefined) => Boolean(number?.startsWith("door-"));

const numberOf = (state: State, part: string) => state.fitting.numbers.get(part);
/** Whose the change is: a car, or a door off its car. */
export const onto = (state: State, parent: string, time: number): Map<string, PartChange> => {
  const found = new Map<string, PartChange>();
  for (const c of state.fitting.changes) {
    if (c.parent !== parent || c.at > time) continue;
    for (const part of c.parts) if (c.on) found.set(part, c); else found.delete(part);
  }
  return found;
};

/** Everything that is on a car at a time, also what came with its doors. */
export function partsAt(state: State, unit: string, time: number): Map<string, PartChange> {
  const own = onto(state, unit, time);
  for (const part of [...own.keys()]) if (isDoor(numberOf(state, part))) for (const [inner, c] of onto(state, part, time)) own.set(inner, c);
  return own;
}

/** The pieces of the car model that show these parts. The first car has an engine and the second a battery; both are the piece named drive. */
export function piecesOf(state: State, parts: Iterable<string>): string[] {
  const seen = new Map<string, number>();
  return [...parts].sort().map((part) => {
    const number = numberOf(state, part)!;
    if (number === "engine" || number === "battery-pack") return "drive";
    if (number !== "seat" && number !== "wheel") return number;
    seen.set(number, (seen.get(number) ?? 0) + 1);
    return `${number}-${seen.get(number)}`;
  });
}

/** A door from the time at which it was taken off a car until it is on one again. */
export interface Trip { door: string; side: "door-lh" | "door-rh"; from: string; off: PartChange; works: PartChange[]; back: PartChange | null }

export function tripsOf(state: State): Trip[] {
  const { changes } = state.fitting;
  return changes.flatMap((off, i) => (off.on ? [] : off.parts.map((door): Trip => {
    const later = changes.slice(i + 1);
    return { door, side: numberOf(state, door) as Trip["side"], from: off.parent, off, works: later.filter((c) => c.on && c.parent === door), back: later.find((c) => c.on && c.parts.includes(door)) ?? null };
  })));
}

/** Where a door is while it is off. on: how much of the way from its own line to the side of a car. estimated: no record says that it was just there. */
export interface DoorAt { trip: Trip; x: number; on: number; estimated: boolean }
const REACH = 8000; // how long a door takes between a car and its line, in milliseconds
const APART = 0.9; // the left door goes before the right one
/** A door clears its station at once, for the next one comes a few seconds later. */
const CLEAR = { time: 5000, way: 2.2 };
/** The last stretch waits until the doors of the car before are gone. */
const LAST = { time: 40000, way: 5 };

const share = (time: number, from: number, to: number) => Math.min(1, Math.max(0, to > from ? (time - from) / (to - from) : 1));

/** xOf: the place of a station along the lines. */
export function doorsAt(trips: Trip[], time: number, xOf: (station: string) => number): DoorAt[] {
  return trips.flatMap((trip): DoorAt[] => {
    const { off, works, back, side } = trip;
    if (time < off.at || (back && time >= back.at)) return [];
    const beside = side === "door-lh" ? APART : -APART;
    const [begun, done] = [works[0]?.from ?? Infinity, works.at(-1)?.at ?? Infinity];
    const place = works[0] ? xOf(works[0].station) : xOf(off.station) + beside;
    if (time < begun) return [{ trip, x: xOf(off.station) + beside + (place - xOf(off.station) - beside) * share(time, off.at + REACH, begun), on: 1 - share(time, off.at, off.at + REACH), estimated: true }];
    if (time < done || !back) return [{ trip, x: place, on: 0, estimated: false }];
    const way = xOf(back.station) + beside - place - CLEAR.way - LAST.way;
    const x = place + CLEAR.way * share(time, done, done + CLEAR.time) + way * share(time, done + CLEAR.time, back.from - LAST.time) + LAST.way * share(time, back.from - LAST.time, back.from);
    return [{ trip, x, on: share(time, back.at - REACH, back.at), estimated: true }];
  });
}

/** Where the middle of a door is. car: the same on its car. line: on its own line. It is lifted over what stands between. */
export function between(car: Vector3Tuple, line: Vector3Tuple, on: number): Vector3Tuple {
  const eased = on * on * (3 - 2 * on);
  return [line[0] + (car[0] - line[0]) * eased, line[1] + (car[1] - line[1]) * eased + 2.4 * Math.sin(Math.PI * eased), line[2] + (car[2] - line[2]) * eased];
}

/** What each station was doing. */
export function doingAt(state: State, time: number): Map<string, string> {
  const now = state.fitting.changes.filter((c) => c.from <= time && time < c.at);
  return new Map(now.map((c) => [lastPart(c.station), `${[...new Set(c.parts.map((p) => PARTS[numberOf(state, p)!]))].join("·")} ${c.on ? "장착 중" : "떼는 중"}`]));
}

export const incidentTitle = (state: State, id: string): string => `${nameOf(lastPart(state.incidents.get(id)!.at(-1)!.equipmentRef))} 공구 점검 불합격`;
/** The last answer about an incident that had been given by then. */
export const answerAt = (state: State, incident: string, time: number): HoldAnswer | undefined => state.fitting.answers.findLast((a) => a.incident === incident && a.at <= time);
export type Standing = "확정" | "후보" | "그 시간에 있던 차량";
const TONE: Record<Standing, Tone> = { 확정: "stop", 후보: "affected", "그 시간에 있던 차량": "affected" };
export const groups = (a: HoldAnswer): [Standing, string[]][] => ([["확정", a.sure ?? []], ["후보", a.maybe ?? []], ["그 시간에 있던 차량", a.seen ?? []]] as [Standing, string[]][]).filter(([, units]) => units.length);
export const standingOf = (a: HoldAnswer | undefined, unit: string): Standing | null => (a && groups(a).find(([, units]) => units.includes(unit))?.[0]) ?? null;

/** What the record says of the work on the doors of a car in the suspect time, as it was when Sindri was asked. */
export function recordOf(state: State, a: HoldAnswer, unit: string): string {
  const { stationRef, suspectFrom, suspectTo } = state.incidents.get(a.incident)!.at(-1)!;
  const until = suspectTo ?? Infinity;
  const works = tripsOf(state).filter((t) => t.from === unit).flatMap((t) => t.works.filter((w) => w.station === stationRef && w.at > suspectFrom && w.from < until).map((w) => ({ t, w })));
  if (!works.length) return "";
  if (works.every(({ t }) => !t.back || t.back.at > a.at)) return "답할 때 문이 차에서 떨어져 있었습니다.";
  return works.some(({ w }) => w.from >= suspectFrom && w.at <= until) ? "작업 전체가 의심 구간 안에 있고, 그 문이 이 차량에 달려 있습니다." : "작업의 일부만 의심 구간과 겹칩니다.";
}

/** The incident and the car that the scene is about. */
export const STORY = { incident: "door-tool", unit: "UNIT0000000000003" };

export function assemblyResult(state: State, time: number): Result {
  const trips = tripsOf(state).filter((t) => t.off.at <= time);
  const back = trips.filter((t) => t.back && t.back.at <= time);
  const facts = [
    { term: "떼어 낸 문", value: `${trips.length}짝` },
    { term: "문 라인", value: `${trips.length - back.length}짝` },
    { term: "다시 단 문", value: `${back.length}짝`, note: back.length ? `${back.filter((t) => t.back!.parent === t.from).length}짝이 원래 차량` : undefined },
  ];
  const answer = answerAt(state, STORY.incident, time);
  const standing = standingOf(answer, STORY.unit);
  const by = "Sindri 기록";
  if (!answer || !standing) return { subject: "문을 떼고 만드는 조립 라인", by, tone: "plain", title: "떼어 낸 문이 문 라인에서 조립됩니다", text: "문에는 차량과 따로 이력이 남습니다. 문이 돌아오면 그 이력이 차량의 이력에 이어집니다.", facts };
  return { subject: incidentTitle(state, STORY.incident), by, tone: TONE[standing], title: standing === "확정" ? `${shortName(STORY.unit)}이 영향 차량으로 확정됐습니다` : `${shortName(STORY.unit)}은 영향 후보입니다`, text: recordOf(state, answer, STORY.unit), facts };
}

export interface AssemblyParts { now: number; unit: string; opened: string | null; pick: (unit: string) => void; toggle: (key: string) => void; go: (at: number) => void }

export function chips(units: string[], label: string, o: Pick<AssemblyParts, "unit" | "pick">, tone = ""): HTMLElement {
  const line = node("div", "", "cars");
  line.append(...(label ? [node("span", label)] : []), ...units.map((unit) => {
    const b = button(`${label} ${unit}`, () => o.pick(unit), unit.slice(-3));
    b.setAttribute("aria-label", `${shortName(unit)}${tone ? `, ${label}` : ""}`);
    b.setAttribute("aria-pressed", String(unit === o.unit));
    if (tone) b.dataset.verdict = "affected-candidate";
    return b;
  }));
  return line;
}

function incidentList(state: State, o: AssemblyParts): Node[] {
  const known = [...state.incidents].filter(([, all]) => all[0]!.known <= o.now);
  return [node("h3", "품질 사건"), ...(known.length ? known.flatMap(([id, all]) => {
    const r = all.at(-1)!;
    const answer = answerAt(state, id, o.now);
    const box = node("div", "", "asked");
    box.append(node("b", incidentTitle(state, id)), node("small", `의심 구간 ${clock(r.suspectFrom)}~${r.suspectTo === null ? "" : clock(r.suspectTo)}`),
      ...(answer ? [...groups(answer).map(([standing, units]) => chips(units, standing, o, standing)), node("small", `Sindri가 ${clock(answer.at)}에 답함`)] : []));
    return [box];
  }) : [node("p", "이 시각까지 접수된 품질 사건이 없습니다.", "quiet")])];
}

/** Every part that a car gets, with the ones that are not on it yet. */
function partTable(state: State, { unit, now }: AssemblyParts): Node[] {
  const on = partsAt(state, unit, now);
  const drive = DRIVE[state.bodies.get(unit)?.model ?? ""];
  const table = node("table", "", "fitted");
  let count = 0;
  for (const [number, wanted] of WANTED) {
    if ((number === "engine" || number === "battery-pack") && number !== drive) continue;
    const found = [...on].filter(([part]) => numberOf(state, part) === number);
    count += found.length;
    const row = node("tr");
    const change = found.at(-1)?.[1];
    const away = isDoor(number) && !found.length && tripsOf(state).some((t) => t.from === unit && t.side === number && t.off.at <= now);
    row.append(node("th", wanted > 1 ? `${PARTS[number]} ${wanted}` : PARTS[number]), node("td", found.map(([part]) => part).join(" ") || (away ? "문 라인에 있음" : "아직 없음"), found.length ? "" : "quiet"),
      node("td", change ? clock(change.at) : "", "quiet"));
    table.append(row);
  }
  const heading = node("h3", `${shortName(unit)}의 부품`);
  heading.append(node("span", `13개 가운데 ${count}개`, "quiet"));
  return [heading, table];
}

/** What happened to the doors of a car, up to now. */
export function doorRows(state: State, unit: string, now: number): Happening[] {
  const rows = tripsOf(state).filter((t) => t.from === unit).flatMap((t): Happening[] => {
    const what = `${PARTS[t.side]} ${t.door}`;
    const line = (c: PartChange, title: string, text: string, tone: Tone, word: string): Happening => ({ key: `${t.door} ${c.origin.line}`, at: c.at, title, state: word, tone, text,
      proof: [["스테이션", nameOf(lastPart(c.station))], ["작업", `${clock(c.from)}~${clock(c.at)}`], ["원본", `${c.origin.file} ${c.origin.line}번째 줄`]] });
    return [
      line(t.off, what, `${shortName(t.off.parent)}에서 떼어 냄`, "plain", "뗌"),
      ...t.works.map((c) => line(c, what, `${c.parts.map((p) => `${PARTS[numberOf(state, p)!]} ${p}`).join("·")} 장착`, "plain", "부품 장착")),
      ...(t.back ? [line(t.back, what, `${shortName(t.back.parent)}에 다시 장착`, t.back.parent === t.from ? "pass" : "stop", t.back.parent === t.from ? "같은 차량" : "다른 차량")] : []),
    ];
  });
  return rows.filter((r) => r.at <= now).sort((a, b) => b.at - a.at);
}

export function drawAssembly(host: HTMLElement, state: State, o: AssemblyParts): void {
  const cars = [...state.bodies.keys()].sort();
  const rows = doorRows(state, o.unit, o.now);
  redraw(host, ...incidentList(state, o), chips(cars, "부품을 볼 차량", o), ...partTable(state, o),
    ...happenings(`${shortName(o.unit)}의 문`, rows, o.opened, o.toggle, "아직 문을 떼지 않았습니다.", "", (row) => o.go(row.at)));
}

/** The stops of the scene and the stations that they show. The first one shows them all. */
const SHOWS: Record<string, string> = { "doors-off": "trim-doors-off", "door-line": "door-station1", glass: "glass-cell", marriage: "marriage", wheels: "wheel-station", "doors-on": "doors-on" };
/** A time at which a car, or a door of it, was worked on where a stop looks. */
export function workAt(state: State, stop: string, unit: string): number | null {
  const doors = tripsOf(state).filter((t) => t.from === unit).map((t) => t.door);
  const work = state.fitting.changes.find((c) => lastPart(c.station) === SHOWS[stop] && [unit, ...doors].includes(c.parent));
  return work ? work.from + (work.at - work.from) / 4 : null;
}

/** The times at which something about the story became known. */
export function marksOf(state: State): { known: number; label: string; chosen: boolean }[] {
  const returned = tripsOf(state).find((t) => t.from === STORY.unit)?.back;
  const answers = state.fitting.answers.filter((a) => a.incident === STORY.incident);
  return [...answers.map((a) => ({ known: a.at, label: `${shortName(STORY.unit)} ${standingOf(a, STORY.unit)}`, chosen: true })),
    ...(returned ? [{ known: returned.at, label: `${shortName(STORY.unit)}의 문이 돌아옴`, chosen: false }] : [])].sort((a, b) => a.known - b.known);
}
