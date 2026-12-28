// What was read of a tool, and when it arrived: the readings that came at once, those that Muninn kept and sent later, and the
// times in which nobody read. The numbers and the reader are what Muninn wrote on each reading; only the silence is measured here.

import { type Happening, type Result, node, redraw } from "./panel";
import { clock } from "./player";
import { type Origin, type State, lastPart } from "./replay";

export type Reading = State["signal"]["readings"][number];
/** Without a reading for this long, the tool has fallen silent. Muninn reads it four times a second. */
export const SILENT = 5000;

/** A time without a reading that came at once. to: the first one after it, or null while there is none. missing: how many numbers are left out in it, and null when another reader came, which counts anew. late: those that came afterwards. */
export interface Hole { from: Reading; to: Reading | null; until: number; missing: number | null; late: Reading[] }

/** now: until when a reading could have come. */
export function holesOf({ signal }: State, now: number): Hole[] {
  const readings = [...signal.readings].sort((a, b) => a.at - b.at);
  // A reader that starts again sends its first reading late, but with it the silence is over.
  const prompt = readings.filter((r) => !r.late || (r.reader > 1 && r.number === 0));
  return prompt.flatMap((from, i): Hole[] => {
    const to = prompt[i + 1] ?? null;
    const until = to?.at ?? now;
    if (until - from.at < SILENT || from.last) return [];
    // By number: two readings can be from the same moment.
    const end = to?.reader === from.reader ? to.number : Infinity;
    const late = readings.filter((r) => r.late && r.reader === from.reader && r.number > from.number && r.number < end);
    return [{ from, to, until, missing: to && (to.reader === from.reader ? to.number - from.number - 1 : null), late }];
  });
}

const word = (r: Reading): string => (r.running ? "가동 중" : "멈춤");
const seconds = (ms: number): string => `${Math.floor(ms / 1000)}초`;
const cameAt = (h: Hole): number => Math.max(...h.late.map((r) => r.known));
/** A reading with the same reader's next number missing before it is still to come. */
const waits = (h: Hole): boolean => h.missing !== null && h.late.length < h.missing;

function stateOf(h: Hole): Pick<Happening, "state" | "tone"> {
  if (!h.to && !h.late.length) return { state: "값이 오지 않음", tone: "unknown" };
  if (h.missing === null && h.to) return { state: "읽은 값 없음", tone: "unknown" };
  if (waits(h)) return { state: `${h.missing! - h.late.length}건 빠짐`, tone: "unknown" };
  return { state: `재전송 ${h.late.length}건`, tone: "pass" };
}

/** What the gate says it did in that time, once the record has it. */
const WHAT: Record<string, string> = { cut: "게이트가 통신을 끊음", killed: "게이트가 수집기를 멈춤" };
function causeOf(state: State, h: Hole): [string, string][] {
  const cause = state.signal.changes.find((c) => WHAT[c.what] && Math.abs(c.at - h.from.at) < SILENT);
  return cause ? [["원인", `${clock(cause.at)} ${WHAT[cause.what]}`]] : [];
}
const place = ({ file, line }: Origin): string => `${file} ${line}번째 줄`;

/** mark: when the silence shows, and when what was missing has come. */
export function signalHappenings(state: State, now: number): (Happening & { mark: number })[] {
  return holesOf(state, now).flatMap((h) => {
    const last: [string, string] = ["마지막 값", `${clock(h.from.at)} ${word(h.from)}, 순번 ${h.from.number}`];
    const rows = [{ key: `silent ${h.from.at}`, at: h.from.at, mark: h.from.at + SILENT + 1, title: "체결기 값 끊김", ...stateOf(h), text: h.to ? `${clock(h.from.at)}~${clock(h.until)}` : "",
      proof: [last, ...causeOf(state, h), ["원본", place(h.from.origin)]] as [string, string][] }];
    if (h.late.length) {
      const [came, ran] = [cameAt(h), h.late.filter((r) => r.running)];
      rows.push({ key: `late ${h.from.at}`, at: came, mark: came, title: "늦은 값 도착", state: `재전송 ${h.late.length}건`, tone: "pass", text: ran.length ? `${clock(ran[0]!.at)}~${clock(ran.at(-1)!.at)}에 가동한 기록 포함` : "",
        proof: [["보낸 곳", "Muninn이 보관했다가 다시 보낸 값"], ["순번", `${h.late[0]!.number}~${h.late.at(-1)!.number}`], ["원본", place(h.late.at(-1)!.origin)]] });
    } else if (h.to && h.missing === null) {
      rows.push({ key: `again ${h.to.at}`, at: h.to.known, mark: h.to.known, title: "수집기 다시 시작", state: "새 순번", tone: "plain", text: `멈춘 ${seconds(h.until - h.from.at)} 동안은 읽은 값이 없음`,
        proof: [["순번", `${h.to.number}부터`], ["원본", place(h.to.origin)]] });
    }
    return rows;
  });
}

/** Said of the tool until there is an incident to tell of. */
export function signalResult(state: State, tool: string, now: number): Result {
  const about = { subject: `체결기 ${tool}`, by: "Muninn 수집 기록" };
  const last = state.signal.readings.reduce<Reading | null>((a, r) => (!a || r.at > a.at ? r : a), null);
  if (!last) return { ...about, tone: "plain", title: "아직 받은 값이 없습니다" };
  const hole = holesOf(state, now).at(-1);
  if (hole && !hole.to && !hole.late.length) return { ...about, tone: "unknown", title: `${seconds(now - hole.from.at)}째 값이 오지 않습니다`, text: `마지막 값은 ${clock(hole.from.at)}의 '${word(hole.from)}'입니다. 지금 도는지는 알 수 없습니다.` };
  if (hole?.to && hole.missing === null) return { ...about, tone: "unknown", title: `${seconds(hole.until - hole.from.at)} 동안 읽은 값이 없습니다`, text: "수집기가 멈춰 있던 시간이라 나중에 올 값도 없습니다." };
  if (hole?.late.length) return { ...about, tone: "pass", title: `끊긴 동안의 값 ${hole.late.length}건이 도착했습니다`, text: waits(hole) ? `아직 ${hole.missing! - hole.late.length}건이 빠져 있습니다.` : hole.missing === null ? "" : "순번이 이어져 빠진 값이 없습니다." };
  return { ...about, tone: "plain", title: "값이 제때 도착하고 있습니다", text: `${clock(last.at)} ${word(last)}` };
}

/** What stands at the tool in the scene: only what matters, that it runs or that nothing is known of it. */
export function signalNote(state: State, now: number): string | null {
  const before = state.signal.readings.filter((r) => r.at <= now);
  const last = before.reduce<Reading | null>((a, r) => (!a || r.at > a.at ? r : a), null);
  if (!last) return null;
  if (now - last.at >= SILENT && !last.last) return `값 없음 ${seconds(now - last.at)}`;
  return last.running ? `가동 중${last.late ? " (재전송)" : ""}` : null;
}

const SVG = "http://www.w3.org/2000/svg";
const shape = (tag: string, attributes: Record<string, string | number>, text = ""): SVGElement => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, String(v));
  e.textContent = text;
  return e;
};

/** Readings after each other that came the same way and say the same. */
export function runsOf(readings: Reading[]): { from: number; to: number; running: boolean; late: boolean }[] {
  const runs: { from: number; to: number; running: boolean; late: boolean }[] = [];
  for (const r of [...readings].sort((a, b) => a.at - b.at)) {
    const last = runs.at(-1);
    if (last && last.running === r.running && last.late === Boolean(r.late) && r.at - last.to <= SILENT) last.to = r.at;
    else {
      // Without a silence between them, one run goes on until the next begins.
      if (last && r.at - last.to <= SILENT) last.to = r.at;
      runs.push({ from: r.at, to: r.at, running: r.running, late: Boolean(r.late) });
    }
  }
  return runs;
}

const [WIDTH, LEFT, HEIGHT] = [318, 58, 88];
const LANES = [["차량", 4], ["제때 도착", 30], ["재전송", 56]] as const;
function chart(state: State, from: number, to: number, now: number): SVGElement {
  const x = (t: number) => LEFT + ((WIDTH - LEFT) * (Math.min(to, Math.max(from, t)) - from)) / (to - from);
  const svg = shape("svg", { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: "strip", "aria-hidden": "true" });
  for (const [name, y] of LANES) svg.append(shape("text", { x: 0, y: y + 14 }, name));
  for (const v of state.visits.values()) {
    if (v.enter > now) continue;
    const [a, b] = [x(v.enter), x(v.leave === null || v.leave > now ? now : v.leave)];
    svg.append(shape("rect", { x: a, y: 4, width: Math.max(1, b - a), height: 19, class: "band" }));
    if (b - a > 22) svg.append(shape("text", { x: (a + b) / 2, y: 18, "text-anchor": "middle" }, v.unit.slice(-3)));
  }
  for (const h of holesOf(state, now)) svg.append(shape("rect", { x: x(h.from.at), y: 30, width: x(h.until) - x(h.from.at), height: 19, class: "hole" }));
  for (const r of runsOf(state.signal.readings)) {
    const [y, height] = r.running ? [30, 19] : [37, 5];
    svg.append(shape("rect", { x: x(r.from), y: y + (r.late ? 26 : 0), width: Math.max(1, x(r.to) - x(r.from)), height, class: r.late ? "late" : "prompt" }));
  }
  svg.append(shape("line", { x1: x(now), x2: x(now), y1: 0, y2: HEIGHT, class: "now" }));
  return svg;
}

export function drawSignal(host: HTMLElement, state: State, o: { tool: string; from: number; to: number; now: number }): void {
  const heading = node("h3", `${lastPart(o.tool)}에서 읽은 값`);
  const late = holesOf(state, o.now).reduce((n, h) => n + h.late.length, 0);
  heading.append(node("span", `${state.signal.readings.length}건${late ? `, 끊긴 뒤 재전송 ${late}건` : ""}`, "quiet"));
  redraw(host, heading, chart(state, o.from, o.to, o.now), node("p", "굵은 부분은 가동 중, 점선 칸은 제때 온 값이 없는 시간입니다.", "quiet"));
}
