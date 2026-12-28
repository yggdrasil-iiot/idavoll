// What the twin expects of the body store against what it read. The differences are the ones the twin reported.

import { type Happening, type Result, happenings, node, redraw } from "./panel";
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

export function driftResult(state: State): Result {
  const lanes = lanesOf(state);
  const last = state.twin.answers.at(-1);
  const about = { subject: "도장 차체 보관장", by: "resequence-twin-lab 보고" };
  if (!last) return { ...about, by: "", tone: "plain", title: "트윈이 아직 보관장을 비교하지 않았습니다" };
  if (!last.available) return { ...about, tone: "unknown", title: "트윈이 제어기를 읽지 못해 비교하지 못했습니다" };
  const found = lanes.find((l) => l.difference);
  if (!found) return { ...about, tone: "pass", title: `보관 레인 ${lanes.length}개가 트윈이 아는 상태와 같습니다` };
  const { kind, action } = found.difference!;
  return {
    ...about, tone: "stop", title: `${lastPart(found.id)}의 상태가 트윈과 다릅니다`, text: `${KIND[kind] ?? kind}입니다.`,
    facts: [
      { term: "트윈이 아는 상태", value: found.expected, note: "처음 읽은 값" }, { term: "제어기에서 읽은 상태", value: found.read, tone: "stop" },
      { term: "트윈의 제안", value: ACTION[action] ?? action, note: "판단은 사람" },
    ],
  };
}

/** The answers in which something changed, the latest first. */
function answers(state: State): Happening[] {
  return state.twin.answers.map((a): Happening => ({
    key: String(a.at), at: a.at, title: a.findings.length ? a.findings.map((f) => `${lastPart(f.equipment)} ${KIND[f.kind] ?? f.kind}`).join(", ") : "다른 점 없음",
    state: !a.available ? "읽지 못함" : a.findings.length ? "다름" : "같음", tone: !a.available ? "unknown" : a.findings.length ? "stop" : "pass",
    proof: [["보고", "resequence-twin-lab 트윈"], ["원본", `${a.origin.file} ${a.origin.line}번째 줄`]],
  })).reverse();
}

export function drawDrift(host: HTMLElement, state: State, opened: string | null, toggle: (key: string) => void): void {
  const table = node("table");
  const head = node("tr");
  head.append(...["레인", "트윈이 아는 상태", "제어기에서 읽은 상태"].map((t) => node("th", t)));
  table.append(head, ...lanesOf(state).map((row) => {
    const line = node("tr");
    line.toggleAttribute("data-differs", row.difference !== null);
    line.append(node("td", lastPart(row.id)), node("td", row.expected), node("td", row.read));
    return line;
  }));
  redraw(host, node("h3", "보관 레인"), table, ...happenings("트윈의 보고", answers(state), opened, toggle, "이 시각까지 보고가 없습니다."),
    node("p", "트윈은 제안만 하고 보관장을 바꾸지 않습니다. 보관장 제어기는 합성 서버가 대신했습니다.", "quiet"));
}
