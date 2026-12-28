// The panel beside the 3D scene: the result first, then what happened. A line that is opened shows where it is written.
// Nothing here decides anything; each scene gives the words of its own record.

import { clock } from "./player";

/** pass, stop, affected and unknown each have a sign, so that the colour is never the only difference. */
export type Tone = "pass" | "stop" | "affected" | "unknown" | "plain";
const SIGN: Record<Tone, string> = { pass: "✓", stop: "⊘", affected: "!", unknown: "?", plain: "" };

export interface Fact { term: string; value: string; note?: string; tone?: Tone }
/** by: the product whose record says so. */
export interface Result { subject: string; by: string; tone: Tone; title: string; text?: string; facts?: Fact[] }
/** proof: where it is written, as term and value. */
export interface Happening { key: string; at: number; title: string; state: string; tone: Tone; text?: string; proof: [string, string][] }

export const node = (tag: string, text = "", className = ""): HTMLElement => Object.assign(document.createElement(tag), { textContent: text, className });

export function list(rows: [string, string][]): HTMLElement {
  const dl = node("dl");
  for (const [term, value] of rows) dl.append(node("dt", term), node("dd", value));
  return dl;
}

export function button(key: string, act: () => void, text = "", className = ""): HTMLButtonElement {
  const b = node("button", text, className) as HTMLButtonElement;
  b.type = "button";
  b.dataset.key = key;
  b.addEventListener("click", act);
  return b;
}

/** Draws a part of the panel again. The button in use, named by its key, keeps the keyboard. */
export function redraw(host: HTMLElement, ...parts: (Node | string)[]): void {
  const focused = host.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
  host.replaceChildren(...parts);
  if (focused) for (const b of host.querySelectorAll<HTMLElement>("button")) if (b.dataset.key === focused) b.focus({ preventScroll: true });
}

export function signed(text: string, tone: Tone, tag = "span"): HTMLElement {
  const e = node(tag);
  e.dataset.tone = tone;
  if (SIGN[tone]) {
    const sign = node("span", SIGN[tone], "sign");
    sign.setAttribute("aria-hidden", "true");
    e.append(sign);
  }
  e.append(text);
  return e;
}

export function drawResult(host: HTMLElement, { subject, by, tone, title, text, facts }: Result, ...more: Node[]): void {
  const head = node("p", "", "about");
  head.append(node("span", subject), node("span", by));
  const table = node("table");
  table.append(...(facts ?? []).map((f) => {
    const row = node("tr");
    const value = node("td", f.value) as HTMLTableCellElement;
    if (f.tone) value.dataset.tone = f.tone;
    row.append(node("th", f.term), value);
    if (f.note) row.append(node("td", f.note, "quiet"));
    else value.colSpan = 2;
    return row;
  }));
  redraw(host, head, signed(title, tone, "h2"), ...(text ? [node("p", text)] : []), ...(facts?.length ? [table] : []), ...more);
}

function proofOf(row: Happening, go?: (row: Happening) => void): HTMLElement {
  const proof = list(row.proof);
  if (go) {
    const place = node("dd", "", "go");
    place.append(button(`go ${row.key}`, () => go(row), "이 시각으로 이동", "link"));
    proof.append(place);
  }
  return proof;
}

/** The latest first. whole: about the whole record, also what comes after the shown time. opened: the key of the line whose proof is shown; null shows the first. */
export function happenings(title: string, rows: Happening[], opened: string | null, toggle: (key: string) => void, empty: string, whole = "", go?: (row: Happening) => void): HTMLElement[] {
  const all = node("ol", "", "happenings");
  const shown = opened ?? rows[0]?.key;
  for (const row of rows) {
    const item = node("li");
    const open = row.key === shown;
    const line = button(row.key, () => toggle(open ? "" : row.key));
    line.setAttribute("aria-expanded", String(open));
    line.append(node("time", clock(row.at)), node("b", row.title), signed(row.state, row.tone), ...(row.text ? [node("small", row.text)] : []));
    item.append(line);
    if (open) item.append(proofOf(row, go));
    all.append(item);
  }
  const heading = node("h3", title);
  if (whole) heading.append(node("span", whole, "quiet"));
  return [heading, rows.length ? all : node("p", empty, "quiet")];
}
