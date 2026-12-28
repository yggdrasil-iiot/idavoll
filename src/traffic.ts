// The requests that reached a tool's controller, and what Huginn said of each. Nothing here decides what is declared.

import { LEG, type Flight } from "./commands";
import { type Happening, type Result, happenings, list, node, redraw, signed } from "./panel";
import type { Seen, State } from "./replay";

const PEER: Record<string, string> = { "heimdall-edge": "Heimdall", "line2-historian": "이력 서버" };
const ACCESS: Record<string, string> = { READ: "읽기", WRITE: "쓰기" };
const SEVERITY: Record<string, string> = { HIGH: "높음", MEDIUM: "중간", LOW: "낮음" };
const peerName = (seen: Seen) => seen.declaredAs === null ? seen.from : (PEER[seen.declaredAs] ?? seen.declaredAs);
const accessText = (access: string) => ACCESS[access] ?? access;

/** The last request, on its way. Only the edge comes through the write boundary; the time it takes on the screen is made up. */
export function requestAt(state: State, time: number): Flight | null {
  const last = state.traffic.seen.at(-1);
  if (!last) return null;
  // Of requests at the same time, the one that nobody declared is drawn.
  const seen = state.traffic.seen.findLast((s) => s.at === last.at && !s.declared) ?? last;
  const direct = seen.declaredAs !== "heimdall-edge";
  return {
    along: Math.min(1, Math.max(0, (time - seen.at) / (direct ? LEG : 2 * LEG))), mark: seen.declared ? "sent" : "unrecorded", direct,
    text: `${peerName(seen)} ${accessText(seen.access)}${seen.declared ? "" : " · 선언에 없음"}`,
  };
}

export interface PeerRow { address: string; name: string; reads: number; writes: number; declared: boolean }

/** In the order in which they were first seen. */
export function peersOf(state: State): PeerRow[] {
  const rows = new Map<string, PeerRow>();
  for (const seen of state.traffic.seen) {
    const row = rows.get(seen.from) ?? { address: seen.from, name: peerName(seen), reads: 0, writes: 0, declared: true };
    if (seen.access === "WRITE") row.writes++;
    else row.reads++;
    rows.set(seen.from, { ...row, declared: row.declared && seen.declared });
  }
  return [...rows.values()];
}

/** The requests that are not declared, the latest first. */
export const undeclared = (state: State): Happening[] => state.traffic.seen.filter((s) => !s.declared).map((s, i): Happening => ({
  key: `${i} ${s.object}`, at: s.at, title: `${s.from} ${accessText(s.access)}`, state: `심각도 ${SEVERITY[s.severity ?? ""] ?? s.severity}`, tone: "stop" as const,
  proof: [["대상", s.object], ["판정", "Huginn이 통신 정책과 대조"], ["원본", `${s.origin.file} ${s.origin.line}번째 줄`]],
})).reverse();

export function trafficResult(state: State): Result {
  const { captured } = state.traffic;
  const found = peersOf(state).filter((p) => !p.declared);
  const count = undeclared(state).length;
  const times = (p: PeerRow) => [p.reads ? `읽기 ${p.reads}번` : "", p.writes ? `쓰기 ${p.writes}번` : ""].filter(Boolean).join(", ");
  return {
    subject: "nutrunner1 제어기", by: "Huginn 판정, 사후 분석", tone: count ? "stop" : "plain",
    title: count ? `선언에 없는 요청 ${count}건을 찾았습니다` : "여기까지는 선언에 없는 요청이 없습니다",
    facts: [
      ...found.map((p) => ({ term: "보낸 주소", value: p.address, note: times(p), tone: "stop" as const })),
      ...(captured ? [{ term: "통신 정책", value: captured.release, note: "승인된 릴리스" }] : []),
    ],
  };
}

export function drawTraffic(host: HTMLElement, state: State, opened: string | null, toggle: (key: string) => void): void {
  const { captured, seen } = state.traffic;
  const peers = node("ul", "", "peers");
  peers.append(...peersOf(state).map((p) => {
    const item = node("li");
    item.append(node("b", p.name), signed(p.declared ? "선언됨" : "선언에 없음", p.declared ? "pass" : "stop"),
      node("small", [p.name === p.address ? "" : p.address, p.reads ? `읽기 ${p.reads}번` : "", p.writes ? `쓰기 ${p.writes}번` : ""].filter(Boolean).join(" · ")));
    return item;
  }));
  redraw(host, ...happenings("선언에 없는 요청", undeclared(state), opened, toggle, "이 시각까지 없습니다."),
    node("h3", "제어기와 통신한 상대"), seen.length ? peers : node("p", "이 시각까지 온 요청이 없습니다.", "quiet"),
    ...(captured ? [node("h3", "대조한 것"), list([["제어기 주소", captured.address], ["통신 정책", `승인된 릴리스 ${captured.release}`], ["캡처", `패킷 ${captured.packets}개, 요청 ${captured.observations}건`]])] : []),
    node("p", "캡처와 주소는 합성입니다. 정책은 Bifrost가 승인된 릴리스에서 만들고, 이력 서버의 읽기는 현장이 더했습니다.", "quiet"));
}
