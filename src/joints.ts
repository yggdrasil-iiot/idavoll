// The tightenings of a tool, one line each: which car, which joint, with which program, and the torque between its limits.
// Good or not is what the tool said. That the car stood there then is Forseti's word, and it comes later.

import { type Happening, type Tone, happenings, button, redraw } from "./panel";
import { clock } from "./player";
import { type State, type Visit, lastPart, shortName } from "./replay";

export type Joint = State["tightenings"][number];
const SAID: Record<Joint["evaluation"], [string, Tone]> = { ok: ["합격", "pass"], "not-ok": ["불합격", "stop"], missing: ["합격 여부를 받지 못함", "unknown"], undefined: ["평가 없음", "unknown"], "not-decidable": ["평가할 수 없음", "unknown"] };
const REASON: Record<string, string> = {
  "no-visit": "이 차량의 출입 기록이 없음", "outside-visit": "이 차량이 스테이션에 없던 시각", "vehicle-mismatch": "그 시각에 다른 차량이 있었음", "no-vehicle": "결과에 차량 번호가 없음",
  simulated: "모의로 표시된 결과", ambiguous: "한 방문으로 정할 수 없음", undecided: "내용이 서로 다른 결과가 있음", "visit-retracted": "출입 기록이 철회됨",
};

const number = (v: number) => v.toFixed(1);
export const torqueText = (t: Joint): string => `${number(t.torque)} N·m`;
export const jointsOf = (state: State, tool: string, now: number): Joint[] => state.tightenings.filter((t) => t.tool.toLowerCase() === tool && t.at <= now).sort((a, b) => a.at - b.at);

/** Where Forseti put it. The visits are those that had come by then. */
function givenText({ given, unit }: Joint, visits: Map<string, Visit>): string {
  if (!given) return "Forseti가 아직 차량 방문과 맞추지 않음";
  const visit = visits.get(given.visit ?? "");
  if (!visit) return `방문에 넣지 못함: ${REASON[given.reason ?? ""] ?? given.reason}`;
  return `${shortName(unit)}이 ${lastPart(visit.station)}에 ${clock(visit.enter)}~${visit.leave === null ? "" : clock(visit.leave)} 머문 동안의 체결`;
}

/** One line per tightening, the latest first. withCar: false in the card of a car. */
export function jointRows(joints: Joint[], visits: Map<string, Visit>, withCar = true): Happening[] {
  return joints.map((t): Happening => {
    const [state, tone] = SAID[t.evaluation];
    return {
      key: `tightening ${t.id}`, at: t.at, title: `${withCar ? `${shortName(t.unit)} · ` : ""}${t.joint} · ${torqueText(t)}`, state, tone,
      text: `프로그램 ${t.program} · 허용 ${number(t.low)}~${number(t.high)}`,
      proof: [["체결기", t.tool], ["순번", String(t.number)], ["귀속", givenText(t, visits)], ["결과 ID", t.id], ["원본", `${t.origin.file} ${t.origin.line}번째 줄`],
        ...(t.given ? [["판정", `${t.given.origin.file} ${t.given.origin.line}번째 줄`] as [string, string]] : [])],
    };
  }).reverse();
}

export const summaryOf = (joints: Joint[]): string => `${joints.length}건 가운데 합격 ${joints.filter((t) => t.evaluation === "ok").length}건`;

/** What the tool shows in the scene for a moment after a tightening. */
export const SHOWN = 3000;
export function noteAt(state: State, tool: string, now: number): string | null {
  const last = jointsOf(state, tool, now).at(-1);
  return last && now - last.at < SHOWN ? `${last.joint} ${torqueText(last)} ${SAID[last.evaluation][0]}` : null;
}

const SVG = "http://www.w3.org/2000/svg";
const shape = (tag: string, attributes: Record<string, string | number>, text = ""): SVGElement => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, String(v));
  e.textContent = text;
  return e;
};

const [WIDTH, HEIGHT, LEFT] = [318, 74, 24];
/** Every tightening by time and torque, between the limits of its program. The cars are named over the time in which they were worked on. */
function chart(joints: Joint[], from: number, to: number, now: number, chosen: string | undefined): SVGElement {
  const { low, high } = joints.at(-1)!;
  const all = joints.map((t) => t.torque);
  const [least, most] = [Math.min(low, ...all) - 5, Math.max(high, ...all) + 5];
  const x = (t: number) => LEFT + ((WIDTH - LEFT - 5) * (Math.min(to, Math.max(from, t)) - from)) / (to - from);
  const y = (v: number) => 14 + ((HEIGHT - 18) * (most - v)) / (most - least);
  const svg = shape("svg", { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: "strip", "aria-hidden": "true" });
  svg.append(shape("rect", { x: LEFT, y: y(high), width: WIDTH - LEFT, height: y(low) - y(high), class: "band" }), shape("text", { x: 0, y: y(high) + 4 }, String(high)), shape("text", { x: 0, y: y(low) + 4 }, String(low)));
  for (const unit of new Set(joints.map((t) => t.unit))) {
    const own = joints.filter((t) => t.unit === unit);
    svg.append(shape("text", { x: (x(own[0]!.at) + x(own.at(-1)!.at)) / 2, y: 10, "text-anchor": "middle" }, unit.slice(-3)));
  }
  for (const t of joints) svg.append(shape("circle", { cx: x(t.at), cy: y(t.torque), r: `tightening ${t.id}` === chosen ? 5 : 3, "data-mark": SAID[t.evaluation][1] }));
  svg.append(shape("line", { x1: x(now), x2: x(now), y1: 0, y2: HEIGHT, class: "now" }));
  return svg;
}

/** How many lines stand under the chart before the reader asks for all. */
const FEW = 3;
export interface JointsOptions { tool: string; from: number; to: number; now: number; opened: string | null; whole: boolean; toggle(key: string): void; more(): void; go(at: number): void }

export function drawJoints(host: HTMLElement, state: State, o: JointsOptions): void {
  const joints = jointsOf(state, o.tool, o.now);
  const rows = jointRows(joints, state.visits);
  const opened = rows.some((r) => r.key === o.opened) ? o.opened : null;
  const few = !o.whole && rows.length > FEW;
  const [heading, list] = happenings(`${o.tool} 체결 결과`, few ? rows.slice(0, FEW) : rows, opened ?? (o.opened === "" ? "" : null), o.toggle, "아직 끝난 체결이 없습니다.", joints.length ? summaryOf(joints) : "", (row) => o.go(row.at));
  redraw(host, heading!, ...(joints.length ? [chart(joints, o.from, o.to, o.now, opened ?? rows[0]?.key)] : []), list!, ...(few || (o.whole && rows.length > FEW) ? [button("all joints", o.more, few ? `체결 ${rows.length}건 모두 보기` : "줄여 보기", "link")] : []));
}
