// A command whose answer did not come, and the values that were put back later. Every line is what one product or the gate wrote;
// nothing here joins them. Hermod names no command for a value that it put back, so the two are shown beside each other.

import { type Happening, type Result, happenings, node, redraw, signed } from "./panel";
import { clock } from "./player";
import type { Origin, State } from "./replay";

export type Target = "rpm" | "temp";
export interface Read { rpm: number; temp: number; activation: boolean }
export interface Step { id: string; state: string }
interface Told { at: number; origin: Origin }
/** One command as Hermod keeps it. */
export interface Attempt extends Told {
  id: string; target: Target; value: number; prior: number; attempt: number;
  closed?: Told & { state: string }; late?: Told & { ok: boolean }; resolved?: Told & { outcome: string; evidence: string };
}
export interface Put { target: Target; value: number; outcome: string }
/** reads: of the mixer, each when it differs from the one before. steps: as the gate read them from Hermod. recorded: by Heimdall. restored: by Hermod. */
export interface Hold {
  reads: (Read & Told)[]; steps: (Told & { steps: Step[] })[]; did: (Told & { what: string })[];
  attempts: Attempt[]; recorded: (Put & Told & { id: string })[]; restored: (Put & Told)[]; compensated: (Told & { step: string; outcome: string })[];
}

const NAME: Record<Target, string> = { rpm: "회전수", temp: "온도" };
const STEP: Record<string, string> = { sensorRead: "현재 상태 읽기", recordPlan: "계획 저장", interlockAck: "담당자 알림", preflight: "사전 점검", stageRecipe: "설정값 쓰기", activateRecipe: "레시피 활성화" };
const STATE: Record<string, string> = { PENDING: "대기", RUNNING: "실행 중", DONE: "완료", HELD: "보류", AWAITING_APPROVAL: "승인 대기", FAILED: "승인 거부로 끝남", COMPENSATED: "되돌리기 처리됨" };
const TONE: Record<string, Happening["tone"]> = { HELD: "unknown", FAILED: "stop" };
const place = ({ file, line }: Origin): string => `${file.split("/").at(-1)} ${line}번째`;

export const stepsNow = ({ hold }: State): Step[] => hold.steps.at(-1)?.steps ?? [];
const did = ({ hold }: State, what: string) => hold.did.find((d) => d.what === what);
/** The command that is waited for, until somebody says what became of it. */
export const openAttempt = ({ hold }: State): Attempt | undefined => hold.attempts.find((a) => a.closed?.state === "UNCONFIRMED" && !a.resolved);
/** Commands that Hermod sent after the one that has no answer. */
export const sentSince = ({ hold }: State, a: Attempt): number => hold.attempts.filter((b) => b.at > a.closed!.at).length;
/** Whether the mixer reads again what each command had found there. */
export function isBack({ hold }: State): boolean {
  const now = hold.reads.at(-1);
  return hold.attempts.length > 0 && hold.attempts.every((a) => now?.[a.target] === a.prior && hold.restored.some((r) => r.target === a.target && r.outcome === "RESTORED" && r.at <= now.at));
}

export function holdResult(state: State): Result {
  const { hold } = state;
  const about = { subject: "믹서 Mixer1", by: "Hermod 실행 기록" };
  const now = hold.reads.at(-1);
  const open = openAttempt(state);
  const wanted = (t: Target) => hold.attempts.find((a) => a.target === t);
  const facts: Result["facts"] = (["rpm", "temp"] as const).map((t) => {
    const a = wanted(t);
    return { term: NAME[t], value: `지금 ${now?.[t] ?? "?"}`, note: a ? `명령 ${a.value}, 쓰기 전 ${a.prior}` : "아직 명령 없음" };
  });
  if (open) facts.push({ term: "보류 뒤 보낸 명령", value: `${sentSince(state, open)}건` });
  const step = (id: string) => stepsNow(state).find((s) => s.id === id)?.state;
  if (hold.restored.length || step("activateRecipe") === "FAILED" || did(state, "rejected")) {
    facts.push({ term: "활성화 신호", value: hold.reads.some((r) => r.activation) ? "있음" : "없음", note: "믹서에서 읽은 값" });
    return isBack(state)
      ? { ...about, tone: "pass", title: "설정값이 쓰기 전으로 돌아왔습니다", text: "활성화가 승인되지 않아 Hermod가 앞서 쓴 두 값을 되돌렸습니다.", facts }
      : { ...about, tone: "stop", title: "활성화 승인이 거부됐습니다", text: "설정값은 승인 전에 이미 믹서에 반영됐으므로 되돌려야 합니다.", facts };
  }
  if (open?.late) return { ...about, tone: "unknown", title: "늦은 답이 왔지만 보류는 그대로입니다", text: "사람이 적용 여부를 확인해 기록해야 다음 단계로 갑니다.", facts };
  if (open && did(state, "workerStarted")) return { ...about, tone: "unknown", title: "워커를 다시 켜도 보류 중입니다", text: `${NAME[open.target]} 명령의 결과를 아직 확인하지 못했습니다. 같은 명령을 다시 보내지 않습니다.`, facts };
  if (open) return { ...about, tone: "unknown", title: "명령의 결과를 확인하지 못해 보류합니다", text: `${NAME[open.target]} ${open.value} 명령의 답이 오지 않았습니다. 믹서에서 읽은 값은 이미 ${now?.[open.target]}입니다.`, facts };
  if (step("activateRecipe") === "AWAITING_APPROVAL") return { ...about, tone: "plain", title: "활성화 승인을 기다립니다", text: "두 설정값은 이미 믹서에 반영됐습니다.", facts };
  if (hold.attempts.some((a) => a.resolved)) return { ...about, tone: "pass", title: "명령이 적용된 것으로 확정했습니다", text: "보류가 풀려 남은 설정값을 씁니다.", facts };
  if (hold.attempts.length) return { ...about, tone: "plain", title: "명령의 답을 기다립니다", text: `${NAME[hold.attempts[0]!.target]}를 ${hold.attempts[0]!.value}으로 바꾸라는 명령을 보냈습니다.`, facts };
  return { ...about, tone: "plain", title: "설정값을 바꾸기 전입니다", facts };
}

/** What the gate did, in its words. */
const DID: Record<string, [title: string, state: string, text: string]> = {
  asked: ["설정값 변경 요청", "승인된 레시피", "Hermod에 회전수 1500, 온도 200으로 맞추라고 요청"],
  answerKept: ["답이 중간에서 멈춤", "전달 안 됨", "게이트의 중계기가 Heimdall의 답을 붙잡음"],
  workerStopped: ["Hermod 워커 멈춤", "게이트가 끔", ""],
  workerStarted: ["Hermod 워커 다시 켬", "게이트가 켬", ""],
  answerReleased: ["붙잡은 답을 놓아줌", "늦게 전달", ""],
  rejected: ["레시피 활성화", "승인 거부", "승인자 역할의 게이트가 거부"],
};

/** The latest first. mark: it is one of the moments to step through. */
export function holdHappenings(state: State): (Happening & { mark?: number })[] {
  const { hold } = state;
  const by = (who: string, origin: Origin): [string, string][] => [["기록", who], ["원본", place(origin)]];
  const rows: (Happening & { mark?: number })[] = [];
  for (const d of hold.did) {
    const [title, word, text] = DID[d.what]!;
    rows.push({ key: d.what, at: d.at, title, state: word, text, tone: d.what === "rejected" ? "stop" : "plain", proof: by("게이트 E27", d.origin), ...(["workerStarted", "rejected"].includes(d.what) ? { mark: d.at } : {}) });
  }
  for (const a of hold.attempts) {
    const what = `${NAME[a.target]} ${a.value}`;
    rows.push({ key: `sent ${a.id}`, at: a.at, title: `${what} 명령`, state: "보냄", tone: "plain", text: `쓰기 전 값 ${a.prior}`, proof: [["명령", a.id], ...by("Hermod", a.origin)] });
    if (a.closed) {
      const unknown = a.closed.state === "UNCONFIRMED";
      rows.push({ key: `closed ${a.id}`, at: a.closed.at, title: `${what} 명령`, state: unknown ? "결과 미확인" : "적용 확인", tone: unknown ? "unknown" : "pass", text: unknown ? "15초 안에 답이 오지 않음" : "", proof: [["명령", a.id], ...by("Hermod", a.closed.origin)], ...(unknown ? { mark: a.closed.at } : {}) });
    }
    if (a.late) rows.push({ key: `late ${a.id}`, at: a.late.at, mark: a.late.at, title: "늦은 답 도착", state: "보류 유지", tone: "unknown", text: a.late.ok ? "적용했다는 답" : "적용하지 못했다는 답", proof: [["명령", a.id], ...by("Hermod", a.late.origin)] });
    if (a.resolved) rows.push({ key: `resolved ${a.id}`, at: a.resolved.at, mark: a.resolved.at, title: "명령 결과 확정", state: a.resolved.outcome === "APPLIED" ? "적용됨" : a.resolved.outcome, tone: "pass", text: "운전자 역할로 믹서 값, 원장, 늦은 답을 확인", proof: [["근거", a.resolved.evidence], ["명령", a.id], ...by("Hermod", a.resolved.origin)] });
  }
  for (const r of hold.recorded) rows.push({ key: `ledger ${r.id}`, at: r.at, title: `${NAME[r.target]} ${r.value}`, state: r.outcome === "applied" ? "원장에 적용" : r.outcome, tone: "pass", proof: [["명령", r.id], ...by("Heimdall 명령 원장", r.origin)] });
  for (const r of hold.restored) rows.push({ key: `restored ${r.target}`, at: r.at, title: `${NAME[r.target]} 되돌리기`, state: r.outcome === "RESTORED" ? "확인됨" : r.outcome, tone: r.outcome === "RESTORED" ? "pass" : "unknown", text: `쓰기 전 값 ${r.value}`, proof: by("Hermod 감사 기록", r.origin) });
  // The mixer reads the old values a moment after the last of them was put back.
  const back = isBack(state) ? hold.reads.find((r) => r.at >= hold.restored.at(-1)!.at) : undefined;
  if (back) rows.push({ key: "back", at: back.at, mark: back.at, title: "믹서 값 다시 읽음", state: `${back.rpm}, ${back.temp}`, tone: "pass", text: "두 값 모두 쓰기 전과 같음", proof: by("게이트 E27", back.origin) });
  return rows.map((row, i) => ({ row, i })).sort((a, b) => b.row.at - a.row.at || b.i - a.i).map(({ row }) => row);
}

export function drawHold(host: HTMLElement, state: State, opened: string | null, toggle: (key: string) => void, go: (row: Happening) => void): void {
  const steps = node("ol", "", "peers");
  steps.append(...stepsNow(state).map((s) => {
    const item = node("li");
    item.append(node("b", STEP[s.id] ?? s.id), signed(STATE[s.state] ?? s.state, TONE[s.state] ?? "plain"));
    return item;
  }));
  redraw(host, node("h3", "Hermod의 단계"), ...(steps.children.length ? [steps, node("p", "단계의 상태는 게이트가 읽은 시각에 바뀝니다. 되돌리기 처리와 값의 복구는 따로 적습니다.", "quiet")] : [node("p", "아직 시작하지 않았습니다.", "quiet")]),
    ...happenings("일어난 일", holdHappenings(state), opened, toggle, "이 시각까지 기록이 없습니다.", "", go));
}

// ---- the board in place of the 3D scene ----------------------------------------------------------------

const SVG = "http://www.w3.org/2000/svg";
const shape = (tag: string, attributes: Record<string, string | number>, text = ""): SVGElement => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, String(v));
  e.textContent = text;
  return e;
};

/** What a step was, one state after the other. */
export function spansOf({ hold }: State, id: string, now: number): { state: string; from: number; to: number }[] {
  const spans: { state: string; from: number; to: number }[] = [];
  for (const read of hold.steps) {
    const state = read.steps.find((s) => s.id === id)?.state ?? "PENDING";
    const last = spans.at(-1);
    if (last) last.to = read.at;
    if (last?.state !== state) spans.push({ state, from: read.at, to: now });
  }
  if (spans.length) spans.at(-1)!.to = now;
  return spans;
}

/** The marks of one line of the board. */
interface Dot { at: number; text: string; tone: Happening["tone"] }
export function dotsOf({ hold }: State): { sent: Dot[]; ledger: Dot[] } {
  const short = (p: { target: Target; value: number }) => `${NAME[p.target]} ${p.value}`;
  return {
    sent: hold.attempts.flatMap((a): Dot[] => [
      { at: a.at, text: `${short(a)} 보냄`, tone: "plain" },
      ...(a.closed?.state === "UNCONFIRMED" ? [{ at: a.closed.at, text: "답 없음", tone: "unknown" as const }] : []),
      ...(a.late ? [{ at: a.late.at, text: "늦은 답", tone: "unknown" as const }] : []),
      ...(a.resolved ? [{ at: a.resolved.at, text: "적용됨 확정", tone: "pass" as const }] : []),
    ]),
    ledger: hold.recorded.map((r) => ({ at: r.at, text: short(r), tone: "pass" })),
  };
}

const [LEFT, RIGHT, TOP, FOOT] = [160, 110, 64, 34];
/** About how wide a text is drawn: Hangul is square, the rest is half of that. */
const widthOf = (text: string): number => [...text].reduce((w, c) => w + (c > "ᄀ" ? 11.5 : 6.8), 0);
/** Marks that lie on each other share one text. */
function together(dots: readonly Dot[], x: (d: Dot) => number): Dot[][] {
  const groups: Dot[][] = [];
  for (const d of dots) {
    const last = groups.at(-1);
    if (last && x(d) - x(last[0]!) < 9) last.push(d);
    else groups.push([d]);
  }
  return groups;
}

/** Draws what was known by now against the time of the whole record. Marks that stand close to each other take turns above and below their line. */
export function drawBoard(host: HTMLElement, state: State, o: { from: number; to: number; now: number }): void {
  const width = Math.max(560, host.clientWidth - 48);
  const height = Math.max(400, Math.min(620, host.clientHeight - 32));
  const row = (height - TOP - FOOT) / 6;
  const x = (t: number) => LEFT + ((width - LEFT - RIGHT) * (Math.min(o.to, Math.max(o.from, t)) - o.from)) / (o.to - o.from);
  const middle = (n: number) => TOP + row * (n + 0.5);
  const svg = shape("svg", { viewBox: `0 0 ${width} ${height}`, width, height, class: "strip", role: "img", "aria-label": "믹서 값, Hermod의 단계, 명령과 원장의 시간 흐름" });
  const ink = (text: string, at: number, y: number, more: Record<string, string | number> = {}) => svg.append(shape("text", { x: at, y, ...more }, text));
  ink("믹서 Mixer1", 0, 18, { class: "title" });
  ink("Bifrost 시뮬레이터의 설비이고 3D 공장에는 없습니다.", 0, 38, { class: "soft" });
  const label = (n: number, name: string, by: string) => {
    ink(name, 0, middle(n) - 2, { class: "name" });
    ink(by, 0, middle(n) + 15, { class: "soft" });
    svg.append(shape("line", { x1: 0, x2: width, y1: TOP + row * n, y2: TOP + row * n, class: "axis" }));
  };
  // While Hermod holds, the whole board shows it.
  for (const s of spansOf(state, "stageRecipe", o.now)) if (s.state === "HELD") svg.append(shape("rect", { x: x(s.from), y: TOP, width: Math.max(1, x(s.to) - x(s.from)), height: row * 6, class: "held" }));

  (["rpm", "temp"] as const).forEach((t, n) => {
    label(n, NAME[t], "믹서에서 읽은 값");
    const { reads } = state.hold;
    if (!reads.length) return;
    const values = [...reads.map((r) => r[t]), ...state.hold.attempts.filter((a) => a.target === t).flatMap((a) => [a.value, a.prior])];
    const [low, high] = [Math.min(...values), Math.max(...values)];
    const y = (v: number) => middle(n) + (high === low ? 8 : row * 0.24 - ((v - low) / (high - low)) * row * 0.42);
    svg.append(shape("polyline", { points: reads.map((r, i) => `${x(r.at)},${y(r[t])} ${x(reads[i + 1]?.at ?? o.now)},${y(r[t])}`).join(" "), class: "value" }));
    reads.forEach((r, i) => {
      if (!i) ink(String(r[t]), x(r.at) - 6, y(r[t]) + 5, { class: "number", "text-anchor": "end" });
      else if (reads[i - 1]![t] !== r[t]) ink(String(r[t]), x(r.at) + 5, y(r[t]) - 6, { class: "number" });
    });
  });

  // For that time nobody ran the step.
  const [stopped, started] = [did(state, "workerStopped"), did(state, "workerStarted")];
  (["stageRecipe", "activateRecipe"] as const).forEach((id, i) => {
    const n = i + 2;
    label(n, STEP[id]!, "Hermod의 단계");
    const spans = spansOf(state, id, o.now);
    for (const s of spans) {
      if (s.state === "PENDING") continue;
      const [a, b] = [x(s.from), x(s.to)];
      svg.append(shape("rect", { x: a, y: middle(n) - 13, width: Math.max(2, b - a), height: 26, class: "state", "data-state": s.state }));
      const word = STATE[s.state] ?? s.state;
      const room = b - a > widthOf(word) + 14;
      if (room) ink(word, (s.state === "HELD" && started ? x(started.at) : a) + 7, middle(n) + 5, { class: "in", "data-state": s.state });
      else if (s === spans.at(-1)) ink(word, b + 8, middle(n) + 5);
    }
  });

  if (stopped) {
    const [a, b] = [x(stopped.at), x(started?.at ?? o.now)];
    svg.append(shape("rect", { x: a, y: middle(2) - 13, width: Math.max(2, b - a), height: 26, class: "off" }));
    ink("워커 꺼짐", a, middle(2) + 30);
  }

  const { sent, ledger } = dotsOf(state);
  ([["Hermod의 명령", "Hermod 기록", sent], ["적용 기록", "Heimdall 명령 원장", ledger]] as const).forEach(([name, by, dots], i) => {
    const n = i + 4;
    label(n, name, by);
    const ends = [-Infinity, -Infinity];
    for (const d of dots) svg.append(shape("circle", { cx: x(d.at), cy: middle(n), r: 5, "data-mark": d.tone }));
    for (const texts of together(dots, (d) => x(d.at))) {
      const left = x(texts[0]!.at) - 5;
      const text = texts.map((d) => d.text).join(", ");
      const lane = ends[0]! < left ? 0 : 1;
      ends[lane] = left + widthOf(text) + 8;
      ink(text, left, middle(n) + (lane ? 24 : -13));
    }
  });
  svg.append(shape("line", { x1: 0, x2: width, y1: TOP + row * 6, y2: TOP + row * 6, class: "axis" }));
  svg.append(shape("line", { x1: x(o.now), x2: x(o.now), y1: TOP - 6, y2: TOP + row * 6, class: "now" }));
  ink(clock(o.now), Math.min(x(o.now), width - 60), height - 12, { "text-anchor": x(o.now) > LEFT + 40 ? "middle" : "start" });
  host.replaceChildren(svg);
}
