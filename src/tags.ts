// The history of each tag of a machine: what was read, what was commanded, and what changed. The verdicts are Bifrost's.

import { type Flight, flightAt, reasonText } from "./commands";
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
      : ["plain", "", []];
    entries.push({ at: c.at, mark, title: `${text(c.from)} → ${text(c.to)}`, state, facts: tag.judged ? [when, ...facts] : [] });
  }
  const first = tag.readings[0];
  if (first) entries.push({ at: first.at, mark: "plain", title: `처음 읽은 값 ${text(first.value)}`, state: "", facts: [] });
  return entries.sort((a, b) => b.at - a.at);
}

/** What to draw at the tool: the last command on its way, or a later change that no command explains. */
export function eventAt(state: State, time: number): Flight | null {
  const last = [...state.tags.values()].filter((t) => t.valueType === "String").flatMap((t) => t.changes).filter((c) => c.verdict === "not-in-ledger").at(-1);
  const sent = [...state.commands.values()].at(-1)?.sent ?? 0;
  return last && last.at > sent ? { along: 1, mark: "unrecorded", text: `${last.from} → ${last.to}: 원장에 없음` } : flightAt(state, time);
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

function node(tag: string, text = "", className = ""): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = className;
  return e;
}

export interface TagsOptions { equipment: string | null; opened: string | null; from: number; to: number; now: number; open(tag: string): void; go(at: number): void }

export function drawTags(host: HTMLElement, state: State, o: TagsOptions): void {
  const own = tagsOf(state, o.equipment);
  const devices = [...new Set([...state.tags.values()].map((t) => lastPart(t.device)))];
  const focused = (document.activeElement as HTMLElement | null)?.dataset.key;
  if (!own.length) {
    host.replaceChildren(node("h2", "태그 이력"), node("p", `${o.equipment ? `${o.equipment}의 태그 기록은 없습니다. ` : ""}태그 기록이 있는 설비: ${devices.join(", ")}`, "quiet"));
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
  host.replaceChildren(node("h2", `${o.equipment} 태그 이력`), list);
  // The list is drawn again while the replay runs, and whoever uses the keyboard stays where they were.
  if (focused) for (const b of host.querySelectorAll<HTMLElement>("button")) if (b.dataset.key === focused) b.focus({ preventScroll: true });
}
