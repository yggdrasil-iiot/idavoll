// The larger body store, as full as it was in the record. Which body stood in which lane and when, which body was read on which skid
// and what Sindri said of its paint are recorded. The places within a lane follow from the order; the ways in and out are drawn.

import { type Happening, type Result, button, happenings, list, node, redraw } from "./panel";
import { clock } from "./player";
import { type Misread, type OriginAnswer, type State, type Visit, lastPart, shortName } from "./replay";
import { type Floor, crossing, heightAt, rankOf } from "./store";

/** The body that was read on the skid of another one. */
export const STORY = "UNIT0000000000012";
/** How fast the rollers go, in metres in a millisecond, and between which walls. */
const [SPEED, WEST, EAST] = [0.0012, -36.2, 36.2];

const COLOUR: Record<string, string> = { red: "빨강", white: "흰색", blue: "파랑" };
const MODEL: Record<string, string> = { sedan: "세단", suv: "SUV" };
const short = (unit: string) => unit.slice(-3);
const laneName = (station: string) => `레인 ${lastPart(station).at(-1)}`;
const isLane = (v: Visit) => lastPart(v.station).startsWith("pbs-lane");
export const kindOf = (state: State, unit: string): string => {
  const body = state.bodies.get(unit);
  return [MODEL[body?.model ?? ""], COLOUR[body?.colour ?? ""]].filter(Boolean).join(" · ");
};

/** The stay of a body in its lane, and the one on the lift. */
export interface Way { unit: string; lane: Visit; lift: Visit | null }
export const waysOf = (all: State): Way[] => [...all.visits.values()].filter(isLane).sort((a, b) => a.enter - b.enter)
  .map((lane) => ({ unit: lane.unit, lane, lift: [...all.visits.values()].find((v) => v.unit === lane.unit && !isLane(v)) ?? null }));

export interface Spot { unit: string; x: number; z: number; lift: number; estimated: boolean }
/** Where the bodies are. One that comes in rolls up to the last one of its lane; behind the lift it rolls out of the building. */
export function bodiesAt(floor: Floor, ways: Way[], time: number): Spot[] {
  const stays = ways.map((w) => w.lane);
  return ways.flatMap(({ unit, lane, lift }): Spot[] => {
    if (time < lane.enter) return [];
    const { exit, z } = floor.lanes.get(lastPart(lane.station))!;
    if (lane.leave === null || time < lane.leave) {
      // Two that come at once come one behind the other.
      const before = stays.filter((v) => v.station === lane.station && v.enter < lane.enter && (lane.enter - v.enter) * SPEED < floor.pitch).length;
      const x = Math.min(exit - rankOf(stays, lane, time) * floor.pitch, WEST - before * floor.pitch + (time - lane.enter) * SPEED);
      return x < WEST ? [] : [{ unit, x, z, lift: 0, estimated: true }];
    }
    if (!lift) return [];
    if (time < lift.enter) return [{ unit, ...crossing(floor, { exit, z }, (time - lane.leave) / (lift.enter - lane.leave)), estimated: true }];
    if (lift.leave === null || time < lift.leave) return [{ unit, x: floor.lift.x, z: floor.lift.z, lift: heightAt(lift, time), estimated: false }];
    const x = floor.lift.x + (time - lift.leave) * SPEED;
    return x > EAST ? [] : [{ unit, x, z: floor.lift.z, lift: 0, estimated: true }];
  });
}

/** By lane: who is in it, the first to leave first. */
export function heldAt(state: State, ways: Way[], time: number): { station: string; units: string[]; places: number }[] {
  return Object.entries(state.twin.expected?.capacity ?? {}).map(([station, places]) => ({
    station, places, units: ways.filter(({ lane }) => lane.station === station && lane.enter <= time && (lane.leave === null || time < lane.leave)).map((w) => w.unit),
  }));
}
/** In the order in which they left their lanes. */
export const leftBy = (ways: Way[], time: number): string[] => ways.filter(({ lane }) => lane.leave !== null && lane.leave <= time).sort((a, b) => a.lane.leave! - b.lane.leave!).map((w) => w.unit);

const answerOf = (state: State, unit: string, time: number): OriginAnswer | undefined => state.making.origins.findLast((a) => a.unit === unit && a.at <= time);
const misreadOf = (state: State, time: number): Misread[] => state.skids.misread.filter((m) => m.at <= time);
/** Bodies that were read on a skid of another one and are not put right in the record yet. */
export const mistaken = (state: State, time: number): Set<string> => {
  const right = new Set(state.skids.corrected.filter((c) => c.at <= time).map((c) => c.unit));
  return new Set(misreadOf(state, time).map((m) => m.unit).filter((u) => !right.has(u)));
};
/** In words. sure and maybe are what Sindri answered. */
const paintText = ({ sure, maybe }: OriginAnswer): string => (maybe.length ? `${[...sure, ...maybe].join(" 또는 ")}, 확정할 수 없음` : `${sure.join(", ")} 확정`);

export function crowdedResult(state: State, ways: Way[], time: number): Result {
  const lanes = heldAt(state, ways, time);
  const inside = lanes.reduce((n, l) => n + l.units.length, 0);
  const full = lanes.filter((l) => l.units.length === l.places);
  const wrong = [...mistaken(state, time)].sort();
  const base = { subject: "도장 차체 보관장", by: "resequence-twin-lab, Sindri 기록",
    facts: [{ term: "보관 중", value: `${inside}대 / ${lanes.reduce((n, l) => n + l.places, 0)}칸` }, { term: "가득 찬 레인", value: full.map((l) => laneName(l.station)).join(", ") || "없음" },
      { term: "조립으로 보냄", value: `${leftBy(ways, time).length}대` }] };
  const answered = state.making.origins.some((a) => a.at <= time);
  if (state.skids.corrected.some((c) => c.at <= time)) return { ...base, tone: "pass", title: "기록을 바로잡아 도료를 확정했습니다", text: "정정한 뒤 다시 물었더니 Sindri가 차량마다 도료 배치를 하나로 답했습니다." };
  if (wrong.length && answered) return { ...base, tone: "unknown", title: `차량 ${wrong.length}대의 도료를 확정할 수 없습니다`, text: "스키드가 바뀐 채 도장 기록이 남아, Sindri가 도료 배치를 후보로만 답했습니다." };
  if (wrong.length) return { ...base, tone: "stop", title: `차량 ${wrong.length}대의 스키드가 기록과 다릅니다`, text: "두 대 모두 빨강이라 색으로는 알 수 없고, 차체 번호를 읽어 찾았습니다." };
  if (full.length) return { ...base, tone: "plain", title: `${full.map((l) => laneName(l.station)).join(", ")}이 가득 찼습니다` };
  return { ...base, tone: "plain", title: inside ? "도장을 마친 차체를 보관하고 있습니다" : "보관장이 비어 있습니다" };
}

/** What happened in the store, the latest first. */
export function crowdedRows(all: State, ways: Way[], time: number): (Happening & { units: string[] })[] {
  const rows: (Happening & { units: string[] })[] = [];
  for (const m of all.skids.misread) {
    const [here] = [...all.visits.values()].filter((v) => v.unit === m.unit && v.enter <= m.at && isLane(v)).slice(-1);
    const out = Boolean(here && here.leave !== null && here.leave <= m.at);
    rows.push({ key: `read ${m.origin.line}`, at: m.at, units: [m.unit, m.recorded], title: `스키드 ${m.carrier}`, state: "기록과 다름", tone: "stop",
      text: `레인${out ? "에서 나갈" : "에 들어올"} 때 읽은 번호는 차량 ${short(m.unit)}, Sindri 기록은 차량 ${short(m.recorded)}입니다.`, proof: [["읽은 차량", short(m.unit)], ["기록된 차량", short(m.recorded)], ["원본", `${m.origin.file} ${m.origin.line}번째 줄`]] });
  }
  for (const [station, places] of Object.entries(all.twin.expected?.capacity ?? {})) {
    const filling = ways.filter((w) => w.lane.station === station).map((w) => w.lane).find((v) => heldAt(all, ways, v.enter).find((l) => l.station === station)!.units.length === places);
    if (!filling) continue;
    const colour = all.bodies.get(filling.unit)?.colour;
    const next = ways.find((w) => w.lane.enter > filling.enter && w.lane.station !== station && all.bodies.get(w.unit)?.colour === colour);
    rows.push({ key: `full ${station}`, at: filling.enter, units: [filling.unit], title: laneName(station), state: "가득 참", tone: "plain", text: `${places}칸이 모두 찼습니다. 마지막 칸은 차량 ${short(filling.unit)}입니다.`, proof: [["원본", `${filling.origin.file} ${filling.origin.line}번째 줄`]] });
    if (next) rows.push({ key: `other ${next.unit}`, at: next.lane.enter, units: [next.unit], title: `차량 ${short(next.unit)}`, state: `${laneName(next.lane.station)}로 이동`, tone: "plain",
      text: `${COLOUR[colour ?? ""]} 차량이지만 ${laneName(station)}에 자리가 없었습니다. 이때부터 색만으로는 레인을 알 수 없습니다.`, proof: [["원본", `${next.lane.origin.file} ${next.lane.origin.line}번째 줄`]] });
  }
  for (const a of all.skids.asked) {
    const colour = all.bodies.get(a.units[0]!)?.colour;
    const alike = [...all.bodies.values()].filter((b) => b.colour === colour).length;
    rows.push({ key: `asked ${a.station}`, at: a.to, units: a.units, title: `${laneName(a.station)}에 물이 떨어짐`, state: `${a.units.length}대 확인`, tone: "affected",
      text: `${clock(a.from)}부터 ${clock(a.to)} 사이에 이 레인에 있던 차량입니다. ${COLOUR[colour ?? ""]} 차량은 모두 ${alike}대지만 ${alike - a.units.length}대는 다른 레인에 있었습니다.`,
      proof: [["차량", a.units.map(short).join(" ")], ["확인", "E35 게이트"], ["원본", `${a.origin.file}`]] });
  }
  const suspects = [...new Set(all.skids.misread.map((m) => m.unit))].sort();
  for (const at of new Set(all.making.origins.map((a) => a.at))) {
    const told = suspects.map((u) => all.making.origins.find((a) => a.at === at && a.unit === u)!);
    const sure = told.every((a) => !a.maybe.length);
    rows.push({ key: `paint ${at}`, at, units: suspects, title: "도료 확인", state: sure ? "확정" : "확정할 수 없음", tone: sure ? "pass" : "unknown", text: told.map((a) => `차량 ${short(a.unit)}: ${paintText(a)}`).join(" / "), proof: [["답한 제품", "Sindri"], ["원본", told[0]!.origin.file]] });
  }
  const fixed = all.skids.corrected;
  if (fixed.length) rows.push({ key: "corrected", at: fixed[0]!.at, units: fixed.map((c) => c.unit), title: "스키드 기록 정정", state: "정정", tone: "plain", text: `실제로 실려 있던 차체: ${fixed.map((c) => `${c.carrier}에 차량 ${short(c.unit)}`).join(", ")}`,
    proof: [["원본", `${fixed[0]!.origin.file} ${fixed.map((c) => c.origin.line).join(", ")}번째 줄`], ["앞선 기록", "지우지 않고 오류로 표시"]] });
  const order = (r: Happening) => (r.key === "corrected" ? 0 : 1);
  return rows.filter((r) => r.at <= time).sort((a, b) => b.at - a.at || order(b) - order(a));
}

export interface CrowdedParts { now: number; unit: string; opened: string | null; pick: (unit: string) => void; toggle: (key: string) => void; go: (at: number) => void }

function laneTable(state: State, ways: Way[], o: CrowdedParts): HTMLElement {
  const table = node("table", "", "lanes");
  const wrong = mistaken(state, o.now);
  const wet = state.skids.asked.find((a) => o.now >= a.from && o.now < a.to);
  const head = node("tr");
  const way = node("td", "입구") as HTMLTableCellElement;
  const out = node("td", "출구") as HTMLTableCellElement;
  way.colSpan = 5;
  out.colSpan = 5;
  head.append(node("th", ""), way, out, node("td", ""));
  table.append(head, ...heldAt(state, ways, o.now).map(({ station, units, places }) => {
    const row = node("tr");
    row.toggleAttribute("data-full", units.length === places);
    const cells = Array.from({ length: places }, (_, i) => {
      const unit = units[places - 1 - i];
      const cell = node("td");
      if (!unit) return cell;
      const b = button(`lane ${unit}`, () => o.pick(unit), short(unit));
      b.dataset.colour = state.bodies.get(unit)?.colour ?? "";
      b.toggleAttribute("data-wrong", wrong.has(unit));
      b.setAttribute("aria-pressed", String(unit === o.unit));
      b.setAttribute("aria-label", `${shortName(unit)}, ${kindOf(state, unit)}, ${laneName(station)}${wrong.has(unit) ? ", 스키드가 기록과 다름" : ""}`);
      cell.append(b);
      return cell;
    });
    const name = node("th", laneName(station));
    if (wet?.station === station) name.append(node("small", "물 떨어짐"));
    row.append(name, ...cells, node("td", `${units.length}/${places}`, "count"));
    return row;
  }));
  return table;
}

function carFacts(state: State, ways: Way[], { now, unit }: CrowdedParts): HTMLElement[] {
  const way = ways.find((w) => w.unit === unit)!;
  const heading = node("h3", shortName(unit));
  heading.append(node("span", kindOf(state, unit), "quiet"));
  if (now < way.lane.enter) return [heading, node("p", "아직 보관장에 들어오지 않았습니다.", "quiet")];
  const ahead = heldAt(state, ways, way.lane.enter).find((l) => l.station === way.lane.station)!.units.length - 1;
  const left = leftBy(ways, now).indexOf(unit);
  const read = misreadOf(state, now).findLast((m) => m.unit === unit);
  const fixed = state.skids.corrected.find((c) => c.unit === unit && c.at <= now);
  const answer = answerOf(state, unit, now);
  return [heading, list([
    ["들어온 때", `${clock(way.lane.enter)}, ${laneName(way.lane.station)}에 ${ahead ? `앞선 차량 ${ahead}대` : "첫 번째로"}`],
    ["나간 순서", left < 0 ? "아직 보관 중" : `${left + 1}번째, ${clock(way.lane.leave!)}`],
    ...(read ? [["스키드", fixed ? `${fixed.carrier}, ${clock(fixed.at)}에 정정` : `${read.carrier}, 기록에는 차량 ${short(read.recorded)}`] as [string, string]] : []),
    ["도료 배치", answer ? paintText(answer) : "이 시각까지 묻지 않음"],
  ])];
}

export function drawCrowded(host: HTMLElement, state: State, ways: Way[], o: CrowdedParts): void {
  const rows = crowdedRows(state, ways, o.now);
  const gone = leftBy(ways, o.now);
  const order = node("p", gone.length ? gone.map(short).join(" ") : "아직 없음", "sequence");
  redraw(host, node("h3", "레인별 차체"), laneTable(state, ways, o), node("h3", "조립으로 보낸 순서"), order, ...carFacts(state, ways, o),
    ...happenings("일어난 일", rows, o.opened, o.toggle, "아직 일어난 일이 없습니다.", "", (row) => o.go(row.at)));
}

/** What the reader can step through. */
export const marksOf = (all: State, ways: Way[]): { known: number; label: string; chosen: boolean }[] =>
  crowdedRows(all, ways, Infinity).map((r) => ({ known: r.at, label: `${r.title} ${r.state}`, chosen: r.tone === "stop" || r.tone === "unknown" })).sort((a, b) => a.known - b.known);
/** When the most bodies were inside: after the last one that rolled in while the first one had not left. */
export const fullest = (ways: Way[]): number => {
  const inside = (t: number) => ways.filter(({ lane }) => lane.enter <= t && (lane.leave === null || t < lane.leave)).length;
  return ways.map((w) => w.lane.enter).reduce((best, t) => (inside(t) >= inside(best) ? t : best), ways[0]!.lane.enter);
};
