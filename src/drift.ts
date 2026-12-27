// What the twin expects of the body store against what it read. The differences are the ones the twin reported.

import { clock } from "./player";
import { type Difference, type State, lastPart } from "./replay";

const KIND: Record<string, string> = { UNEXPECTED_BLOCK: "예상 못 한 차단", CAPACITY_CHANGED: "용량이 바뀜" };
const ACTION: Record<string, string> = { REVIEW_BLOCK: "막힌 이유 확인 제안" };

export interface LaneRow { id: string; expected: string; read: string; difference: Difference | null }

export function lanesOf(state: State): LaneRow[] {
  const { expected, answers } = state.twin;
  const last = answers.at(-1);
  if (!expected) return [];
  const text = (blocked: string[], id: string) => (blocked.includes(id) ? "막힘" : "열림");
  return Object.keys(expected.capacity).map((id) => ({
    id, expected: text(expected.blocked, id), read: last?.available ? text(last.blocked, id) : "읽지 못함", difference: last?.findings.find((f) => f.equipment === id) ?? null,
  }));
}

/** Lanes that are blocked now, whether or not the twin has read it. */
export const blockedNow = (state: State): string[] => [...state.twin.blocked].map(lastPart);

/** What to say next to a lane in the hall. */
export function laneNotes(state: State): Map<string, string> {
  const notes = new Map(blockedNow(state).map((id) => [id, "막힘"]));
  for (const { id, difference } of lanesOf(state)) if (difference) notes.set(lastPart(id), "막힘 · 트윈과 다름");
  return notes;
}

const node = (tag: string, text = "", className = "") => Object.assign(document.createElement(tag), { textContent: text, className });

export function drawDrift(host: HTMLElement, state: State): void {
  const rows = lanesOf(state);
  const table = node("table");
  const head = node("tr");
  head.append(...["레인", "트윈이 아는 상태", "제어기에서 읽은 상태"].map((t) => node("th", t)));
  table.append(head, ...rows.map((row) => {
    const line = node("tr");
    line.toggleAttribute("data-differs", row.difference !== null);
    line.append(node("td", lastPart(row.id)), node("td", row.expected), node("td", row.read));
    return line;
  }));
  const last = state.twin.answers.at(-1);
  const found = rows.flatMap(({ id, difference: d }) => d ? [
    node("p", `${lastPart(id)}: ${KIND[d.kind] ?? d.kind}`, "finding"), node("p", `${clock(last!.at)} 트윈이 보고. ${ACTION[d.action] ?? d.action}`, "quiet"),
  ] : []);
  host.replaceChildren(node("h2", "보관 레인"), table, node("h2", "트윈의 보고"),
    ...(!last?.available ? [node("p", "트윈이 제어기를 읽지 못해 비교하지 못했습니다.", "quiet")] : found.length ? found : [node("p", "다른 점이 없습니다.", "quiet")]),
    node("p", "트윈이 아는 상태는 처음 읽은 값입니다. 트윈은 제안만 하고 보관장을 바꾸지 않습니다. 보관장 제어기는 합성 서버가 대신했습니다.", "quiet"));
}
