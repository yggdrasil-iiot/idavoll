// The history of each tag of a machine: what was read, what was commanded, and what changed. The verdicts are Bifrost's.

import { type Flight, commandResult, flightAt, reasonText } from "./commands";
import { type Result, node, redraw } from "./panel";
import { clock } from "./player";
import { type State, type Tag, lastPart } from "./replay";

export type EntryMark = "denied" | "explained" | "unrecorded" | "undecided" | "plain";
export interface Entry { at: number; mark: EntryMark; title: string; state: string; facts: string[] }

const OUTCOME: Record<string, string> = { denied: "막힘", applied: "적용됨" };
const UNDECIDED: Record<string, string> = {
  "no-definition": "그 시각의 승인된 정의가 없음", "ledger-incomplete": "원장에 결과가 없음", "command-unconfirmed": "명령 뒤의 값을 확인하지 못함",
  "effects-undeclared": "명령이 바꾸는 태그가 정의에 없음", clock: "시계가 맞지 않음",
};

const isNumber = (tag: Tag) => /^(U?Int|Float|Double|Byte|SByte)/.test(tag.valueType);
/** 45 and 45.0 are the same reading. */
export const valueText = (tag: Tag, value: string | undefined): string => (value === undefined ? "값 없음" : isNumber(tag) ? String(Number(value)) : value);

export const tagsOf = (state: State, equipmentId: string | null): Tag[] => [...state.tags.values()].filter((t) => lastPart(t.device) === equipmentId);

/** What happened to a tag, the latest first. */
export function entriesOf(tag: Tag): Entry[] {
  const text = (value: string | undefined) => valueText(tag, value);
  const entries: Entry[] = tag.commands.map((c) => ({
    at: c.at, mark: c.outcome === "denied" ? "denied" : c.outcome === "applied" ? "explained" : "undecided",
    title: c.requested === undefined ? "쓰기 명령" : `쓰기 명령 ${c.requested}`, state: OUTCOME[c.outcome] ?? c.outcome,
    facts: [
      ...(c.reason ? [`이유: ${reasonText(c.reason)}`] : []),
      ...(c.outcome === "applied" ? [`쓰기 직전 값 ${text(c.before)}, 쓴 뒤 확인한 값 ${text(c.after)}`] : []),
      `명령 ${c.cmdId.slice(0, 8)}`,
    ],
  }));
  for (const c of tag.changes) {
    const when = `${[...new Set([clock(Date.parse(c.after)), clock(c.at)])].join("~")}에 바뀜`;
    const [mark, state, facts]: [EntryMark, string, string[]] =
      c.verdict === "explained" ? ["explained", "명령으로 바뀜", [`명령 ${c.cmdId!.slice(0, 8)}`]]
      : c.verdict === "not-in-ledger" ? ["unrecorded", "원장에 없는 변경", ["Heimdall 원장에 맞는 명령이 없음"]]
      : c.verdict === "undecided" ? ["undecided", "판정 불가", [UNDECIDED[c.reason!] ?? c.reason!]]
      : ["plain", tag.judged ? "판정 전" : "", []];
    entries.push({ at: c.at, mark, title: `${text(c.from)} → ${text(c.to)}`, state, facts: tag.judged ? [when, ...facts] : [] });
  }
  const first = tag.readings[0];
  if (first) entries.push({ at: first.at, mark: "plain", title: `처음 읽은 값 ${text(first.value)}`, state: "", facts: [] });
  return entries.sort((a, b) => b.at - a.at);
}

type Changed = { tag: Tag; change: Tag["changes"][number] };
/** The changes of the chosen program that are not the one that the command before them asked for. */
export function changesAlone(state: State): Changed[] {
  const commands = [...state.commands.values()];
  return [...state.tags.values()].filter((t) => t.valueType === "String").flatMap((tag) => tag.changes.map((change) => ({ tag, change })))
    .filter(({ change }) => change.to !== commands.findLast((c) => c.sent < change.at)?.value);
}

/** The last of them, when it came after the last command. */
function changeAfter(state: State): Changed | null {
  const last = changesAlone(state).at(-1);
  const command = [...state.commands.values()].at(-1);
  return last && (!command || last.change.at > command.sent) ? last : null;
}

/** What to draw at the tool: the last command on its way, or a later change to another value. */
export function eventAt(state: State, time: number): Flight | null {
  const after = changeAfter(state)?.change;
  if (!after) return flightAt(state, time);
  const alone = after.verdict === "not-in-ledger";
  return { along: 1, mark: alone ? "unrecorded" : "sent", text: `${after.from} → ${after.to}${alone ? ": 원장에 없음" : ""}` };
}

export function tagResult(state: State): Result {
  const after = changeAfter(state);
  if (!after) return commandResult(state);
  const { tag, change } = after;
  const judged = change.verdict !== undefined;
  const alone = change.verdict === "not-in-ledger";
  const applied = [...state.commands.values()].findLast((c) => c.answers.at(-1)?.outcome === "applied");
  return {
    subject: `체결기 ${lastPart(tag.device)}`, by: judged ? "Bifrost 판정, 사후 분석" : "당시 관측", tone: alone ? "affected" : "unknown",
    title: alone ? `원장에 없는 변경: ${change.from} → ${change.to}` : `값이 바뀌었습니다: ${change.from} → ${change.to}`,
    text: alone ? "Heimdall을 거치지 않고 설비에서 값이 바뀌었습니다." : "명령으로 바뀌었는지는 기록이 끝난 뒤에 판정합니다.",
    facts: [
      ...(applied ? [{ term: "마지막 명령", value: applied.value, note: `${clock(applied.sent)} 적용됨` }] : []),
      { term: "설비에서 읽은 것", value: change.to, note: `${clock(change.at)}에 읽음`, tone: "affected" as const },
      { term: "바뀐 태그", value: tag.metric },
    ],
  };
}

const SVG = "http://www.w3.org/2000/svg";
function shape(tag: string, attributes: Record<string, string | number>, text = ""): SVGElement {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, String(v));
  e.textContent = text;
  return e;
}

const [WIDTH, HEIGHT, TOP] = [318, 40, 10];
/** The values of a tag over the whole record, drawn up to now. Marks stand where a command came or a value changed without one. */
function strip(tag: Tag, from: number, to: number, now: number): SVGElement {
  const x = (t: number) => (WIDTH * (Math.min(to, Math.max(from, t)) - from)) / (to - from);
  const svg = shape("svg", { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: "strip", "aria-hidden": "true" });
  svg.append(shape("line", { x1: 0, x2: WIDTH, y1: HEIGHT - 1, y2: HEIGHT - 1, class: "axis" }));
  const values = tag.readings.filter((r) => r.value !== undefined);
  // Of the readings before the car came only the last one is on the strip.
  const shown = values.filter((_, i) => (values[i + 1]?.at ?? now) > from);
  const end = (i: number) => x(shown[i + 1]?.at ?? now);
  if (isNumber(tag)) {
    const numbers = shown.map((r) => Number(r.value));
    const most = Math.max(1, ...numbers);
    const y = (v: number) => HEIGHT - 3 - ((HEIGHT - TOP - 6) * v) / most;
    if (numbers.length) svg.append(shape("path", { d: numbers.map((v, i) => `${i ? "V" : `M${x(shown[0]!.at)} `}${y(v)}H${end(i)}`).join(""), class: "value" }));
  } else {
    shown.forEach((r, i) => {
      const width = end(i) - x(r.at);
      svg.append(shape("rect", { x: x(r.at), y: TOP + 4, width: Math.max(0, width - 1), height: HEIGHT - TOP - 9, class: "band" }));
      if (width > 44) svg.append(shape("text", { x: x(r.at) + 6, y: HEIGHT - 11 }, valueText(tag, r.value)));
    });
  }
  for (const { at, mark } of entriesOf(tag)) {
    if (mark === "plain" || at < from) continue;
    svg.append(shape("line", { x1: x(at), x2: x(at), y1: TOP - 2, y2: HEIGHT - 2, "data-mark": mark }), shape("circle", { cx: x(at), cy: 5, r: 4, "data-mark": mark }));
  }
  svg.append(shape("line", { x1: x(now), x2: x(now), y1: 0, y2: HEIGHT, class: "now" }));
  return svg;
}

export interface TagsOptions { equipment: string | null; opened: string | null; from: number; to: number; now: number; open(tag: string): void; go(at: number): void }

export function drawTags(host: HTMLElement, state: State, o: TagsOptions): void {
  const own = tagsOf(state, o.equipment);
  const devices = [...new Set([...state.tags.values()].map((t) => lastPart(t.device)))];
  if (!own.length) {
    redraw(host, node("h3", "태그 이력"), node("p", devices.length ? `${o.equipment ? `${o.equipment}의 태그 기록은 없습니다. ` : ""}태그 기록이 있는 설비: ${devices.join(", ")}` : "아직 읽은 태그가 없습니다.", "quiet"));
    return;
  }
  const list = node("ul");
  for (const tag of own) {
    const item = node("li");
    const open = tag.metric === o.opened;
    const head = node("button", "", "tag-head");
    head.dataset.key = tag.metric;
    head.setAttribute("aria-expanded", String(open));
    const last = tag.readings.at(-1);
    head.append(node("span", tag.metric), node("span", last ? valueText(tag, last.value) : "아직 읽지 않음", "state"));
    head.addEventListener("click", () => o.open(tag.metric));
    item.append(head, strip(tag, o.from, o.to, o.now));
    if (open) {
      item.append(node("p", `승인된 정의 ${tag.release}${tag.judged ? "" : ". 명령으로 바뀌는 태그가 아니어서 원장과 맞추지 않습니다."}`, "quiet"));
      const entries = node("ol");
      for (const e of entriesOf(tag)) {
        const go = node("button");
        go.dataset.key = `${tag.metric} ${e.at} ${e.title}`;
        go.dataset.mark = e.mark;
        go.append(node("span", clock(e.at), "when"), node("span", e.title), node("span", e.state, "state"), ...(e.facts.length ? [node("small", e.facts.join(". "))] : []));
        go.addEventListener("click", () => o.go(e.at));
        const row = node("li");
        row.append(go);
        entries.append(row);
      }
      item.append(entries);
    }
    list.append(item);
  }
  redraw(host, node("h3", `${o.equipment} 태그 이력`), list);
}
