// The whole plant: where each car was worked on, from the pressing of its panels to the last station. Everything here is
// read from the record. Between two processes the record says nothing, so nothing is drawn there.

import { type Result, node } from "./panel";
import { type Mode, type Run, type State, type Work, carsAt, lastPart, shortName } from "./replay";

export type RoomId = "press-shop" | "body-shop" | "paint-shop" | "hall";
export type ProcessId = "press" | "weld" | "paint" | "storage" | "line";
/** view: where to look from (views.ts). what: what a cell of the strip names. */
export interface Process { id: ProcessId; name: string; what: string; room: RoomId }
export const PROCESSES: Process[] = [
  { id: "press", name: "프레스", what: "패널", room: "press-shop" },
  { id: "weld", name: "차체", what: "로봇", room: "body-shop" },
  { id: "paint", name: "도장", what: "도료", room: "paint-shop" },
  { id: "storage", name: "보관", what: "레인", room: "hall" },
  { id: "line", name: "조립", what: "스테이션", room: "hall" },
];
const PLACES: [RegExp, ProcessId][] = [[/^press-cell$/, "press"], [/^weld-cell$/, "weld"], [/^paint-booth$/, "paint"], [/^pbs-/, "storage"], [/^station/, "line"]];

export const processAt = (station: string): ProcessId | null => PLACES.find(([name]) => name.test(lastPart(station)))?.[1] ?? null;
export const roomOf = (process: ProcessId): RoomId => PROCESSES.find((p) => p.id === process)!.room;

export interface Stay { process: ProcessId; station: string; from: number; to: number; text: string }
export interface Journey { unit: string; name: string; kind: string; colour: string | null; stays: Stay[] }

export const MODEL: Record<string, string> = { sedan: "세단", suv: "SUV" };
export const COLOUR: Record<string, string> = { red: "빨강", white: "흰색", blue: "파랑" };

/** The robots that reported that they were running within this work. */
const ranIn = (runs: Run[], work: Work) => runs.filter((r) => r.from >= work.from && r.to <= work.to).map((r) => lastPart(r.device).replace(/^\D+/, ""));

/** In the order in which the bodies were built. */
export function journeys(state: State): Journey[] {
  const at = (process: ProcessId) => state.works.filter((w) => processAt(w.station) === process).sort((a, b) => a.from - b.from);
  return at("weld").map((weld) => {
    const unit = weld.made[0]!;
    const stay = (process: ProcessId, { station, from, to }: { station: string; from: number; to: number }, text: string): Stay => ({ process, station, from, to, text });
    const pressed = at("press").filter((w) => w.made.some((m) => weld.used.includes(m)));
    const visits = [...state.visits.values()].filter((v) => v.unit === unit && ["storage", "line"].includes(processAt(v.station) ?? "")).sort((a, b) => a.enter - b.enter);
    const body = state.bodies.get(unit);
    return {
      unit, name: shortName(unit), colour: body?.colour ?? null,
      kind: [MODEL[body?.model ?? ""] ?? body?.model, COLOUR[body?.colour ?? ""] ?? body?.colour].filter(Boolean).join(" "),
      stays: [
        ...pressed.map((w) => stay("press", w, w.made.filter((m) => weld.used.includes(m)).join("·"))),
        stay("weld", weld, ranIn(state.runs, weld).join("·")),
        ...at("paint").filter((w) => w.made.includes(unit)).map((w) => stay("paint", w, w.used.join("·"))),
        ...visits.map((v) => stay(processAt(v.station)!, { station: v.station, from: v.enter, to: v.leave ?? Infinity }, lastPart(v.station).replace(/^\D+/, ""))),
      ].sort((a, b) => a.from - b.from),
    };
  });
}

export const stayAt = (journey: Journey, time: number): Stay | null => journey.stays.find((s) => s.from <= time && time < s.to) ?? null;
export const nextStay = (journey: Journey, time: number): Stay | null => journey.stays.find((s) => s.from > time) ?? null;

/** A body in a shop, before it reaches the store. It takes its colour when a coat ends, so the first coat goes on bare steel. */
export interface ShopBody { unit: string; station: string; model?: string; state: "welded" | "painted"; colour?: string }

export function bodiesIn(room: RoomId, state: State, time: number): ShopBody[] {
  const process = room === "body-shop" ? "weld" : room === "paint-shop" ? "paint" : null;
  return state.works.filter((w) => process && processAt(w.station) === process && w.from <= time && time < w.to).map((w) => {
    const unit = w.made[0]!;
    const coat = state.works.findLast((c) => c.colour && c.made.includes(unit) && c.to <= time);
    return { unit, station: w.station, model: state.bodies.get(unit)?.model, ...(coat ? { state: "painted" as const, colour: coat.colour! } : { state: "welded" as const }) };
  });
}

/** Cars in the assembly hall. One that is between two buildings is nowhere in the record. */
export const carsInHall = (state: State, time: number) =>
  carsAt(state.visits.values(), time, "hindsight").filter((c) => [c.station, ...(c.next ? [c.next] : [])].every((s) => ["storage", "line"].includes(processAt(s) ?? "")));

/** What a machine was doing, by equipment id: the work at its place, or that it reported it was running. */
export function doing(state: State, time: number): Map<string, string> {
  const notes = new Map<string, string>();
  for (const w of state.works.filter((w) => w.from <= time && time < w.to)) {
    const id = lastPart(w.station);
    if (id === "press-cell") notes.set(id, `코일 ${w.used.join("·")} → 패널 ${w.made.join("·")}`);
    if (id === "paint-booth") notes.set(id, `${COLOUR[w.colour ?? ""] ?? w.colour} 도장 중 · 도료 ${w.used.join("·")}`);
  }
  for (const r of state.runs) if (r.from <= time && time < r.to) notes.set(lastPart(r.device), "가동 중");
  return notes;
}

/** The last station of the line. A car whose record ends before it is still being built, or its record has not arrived yet. */
const LAST = "station3";
const assembled = (journey: Journey, time: number): boolean => journey.stays.some((s) => lastPart(s.station) === LAST && s.to <= time);

/** Where a car was, in words, for a reader who has the names of the processes. */
export function whereAt(journey: Journey, time: number): string {
  const stay = stayAt(journey, time);
  if (!stay) {
    if (assembled(journey, time)) return "조립을 마침";
    const last = journey.stays.findLast((s) => s.to <= time);
    return nextStay(journey, time) || !last ? "이동 중" : `${last.process === "line" ? `스테이션 ${last.text}` : PROCESSES.find((p) => p.id === last.process)!.name}까지 마침`;
  }
  const id = lastPart(stay.station);
  return stay.process === "line" ? `스테이션 ${stay.text}` : id.startsWith("pbs-lane") ? `레인 ${stay.text}` : id.startsWith("pbs-") ? "리프트" : PROCESSES.find((p) => p.id === stay.process)!.name;
}

export type When = "before" | "now" | "done";
export interface Cell { process: ProcessId; text: string; when: When; from: number }

/** One cell per process. A process that a car went through more than once, or in several places, is one cell. */
export function cellsOf(journey: Journey, time: number): Cell[] {
  return PROCESSES.flatMap(({ id }) => {
    const own = journey.stays.filter((s) => s.process === id && lastPart(s.station) !== "pbs-lift1");
    if (!own.length) return [];
    const all = journey.stays.filter((s) => s.process === id);
    const [from, to] = [all[0]!.from, Math.max(...all.map((s) => s.to))];
    // Between two places of one building the car is still in the process.
    const now = roomOf(id) === "hall" ? from <= time && time < to : all.some((s) => s.from <= time && time < s.to);
    return [{ process: id, text: [...new Set(own.flatMap((s) => s.text.split("·")))].join("·"), from, when: now ? "now" : time < from ? "before" : time >= to ? "done" : "before" } as Cell];
  });
}

/** Writes the numbers of cars into the links to the processes. A process without a known car has none: without hindsight a shop is known only once its work is done. */
export function drawSteps(host: HTMLElement, steps: Step[]): void {
  for (const { process: { id, name }, count, followed } of steps) {
    const link = [...host.querySelectorAll("a")].find((a) => a.hash === `#view=${id}`);
    if (!link) continue;
    link.replaceChildren(name, ...(count ? [node("b", String(count))] : []));
    link.setAttribute("aria-label", [name, ...(count ? [`지금 차량 ${count}대`] : []), ...(followed ? ["따라가는 차량이 있음"] : [])].join(", "));
    link.toggleAttribute("data-followed", followed);
  }
}

/** What is going on now, in the whole plant. */
export function plantResult(all: Journey[], time: number, mode: Mode = "hindsight"): Result {
  const observed = mode === "observed";
  const now = all.flatMap((j) => cellsOf(j, time).filter((c) => c.when === "now").map((c) => c.process));
  const busy = PROCESSES.flatMap(({ id, name }) => { const n = now.filter((p) => p === id).length; return n ? [`${name} ${n}대`] : []; });
  const done = all.filter((j) => assembled(j, time)).length;
  return {
    subject: PROCESSES.map((p) => p.name).join(", "), by: observed ? "당시 관측" : "사후 분석", tone: "plain",
    title: !observed ? `차량 ${all.length}대가 공정 다섯 개를 지납니다` : all.length ? `차량 ${all.length}대의 기록이 도착했습니다` : "아직 도착한 차량 기록이 없습니다",
    text: observed ? "프레스, 차체, 도장의 작업 기록은 작업이 끝난 뒤에 도착합니다." : undefined,
    facts: [{ term: "지금 공정 안", value: busy.join(", ") || "없음" }, { term: "조립을 마침", value: `${done}대` }],
  };
}

/** A process of the whole plant, how many cars are in it now, and whether the followed car is one of them. */
export interface Step { process: Process; count: number; followed: boolean }
export function stepsOf(all: Journey[], time: number, followed: string | null): Step[] {
  return PROCESSES.map((process) => {
    const here = all.filter((j) => cellsOf(j, time).some((c) => c.process === process.id && c.when === "now"));
    return { process, count: here.length, followed: here.some((j) => j.unit === followed) };
  });
}

/** The next time at which a car, or the one that is followed, comes to a place where it is worked on or kept, and the cars that do. */
export function nextWork(all: Journey[], time: number, followed: string | null): { units: string[]; stay: Stay } | null {
  const stays = all.filter((j) => !followed || j.unit === followed)
    .flatMap((j) => j.stays.filter((s) => s.from > time && lastPart(s.station) !== "pbs-lift1").map((stay) => ({ unit: j.unit, stay })))
    .sort((a, b) => a.stay.from - b.stay.from);
  const first = stays[0];
  return first ? { stay: first.stay, units: stays.filter((s) => s.stay.from === first.stay.from && s.stay.station === first.stay.station).map((s) => s.unit) } : null;
}

const WHEN: Record<When, string> = { before: "아직", now: "지금", done: "지남" };

export interface StripActions { go: (process: ProcessId) => void; see: (unit: string, process: ProcessId) => void; follow: (unit: string | null) => void; inspect: (unit: string) => void }

export function drawStrip(host: HTMLElement, all: Journey[], time: number, room: { process: ProcessId; followed: string | null }, actions: StripActions): void {
  const button = (key: string, label: string, act: () => void) => {
    const b = node("button") as HTMLButtonElement;
    b.type = "button";
    b.dataset.key = key;
    b.title = label;
    b.setAttribute("aria-label", label);
    b.addEventListener("click", act);
    return b;
  };
  const table = node("table");
  const head = node("tr");
  head.append(node("td"), ...PROCESSES.map(({ id, name, what }) => {
    const b = button(id, `${name} 구역 보기`, () => actions.go(id));
    b.append(node("span", name), node("small", what));
    b.setAttribute("aria-pressed", String(id === room.process));
    const cell = node("th");
    cell.append(b);
    return cell;
  }));
  table.append(head, ...all.map((journey) => {
    const line = node("tr");
    const followed = journey.unit === room.followed;
    const name = button(journey.unit, `${journey.name} 따라가기`, () => actions.follow(followed ? null : journey.unit));
    name.append(node("span", journey.name), node("small", journey.kind));
    name.setAttribute("aria-pressed", String(followed));
    const first = node("th");
    first.append(name);
    const cells = cellsOf(journey, time);
    line.append(first, ...PROCESSES.map(({ id, name: process, what }) => {
      const cell = node("td");
      const at = cells.find((c) => c.process === id);
      if (!at) return cell;
      const b = button(`${journey.unit} ${id}`, `${journey.name} ${process}, ${what} ${at.text}, ${WHEN[at.when]}`, () => actions.see(journey.unit, id));
      b.dataset.when = at.when;
      b.textContent = at.text;
      cell.append(b);
      return cell;
    }));
    return line;
  }));
  // The table is built again when something changed; the button in use keeps the keyboard.
  const focused = (document.activeElement as HTMLElement | null)?.dataset?.key;
  host.replaceChildren(node("h3", "차량마다 지나온 공정"),
    node("p", "차량을 고르면 재생 중에 그 차량을 따라 구역을 옮깁니다. 구역과 구역 사이의 이동은 기록에 없어 건너뜁니다.", "quiet"), table,
    ...(room.followed ? [button("inspect", `${shortName(room.followed)}의 부품 이력`, () => actions.inspect(room.followed!))] : []));
  host.querySelector<HTMLElement>("[data-key=inspect]")?.append("부품 이력 보기");
  if (focused) host.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus();
}
