// The requests that reached a tool's controller, and what Huginn said of each. Nothing here decides what is declared.

import { LEG, type Flight } from "./commands";
import { clock } from "./player";
import type { Seen, State } from "./replay";

const PEER: Record<string, string> = { "heimdall-edge": "에지(Heimdall)", "line2-historian": "이력 서버" };
const ACCESS: Record<string, string> = { READ: "읽기", WRITE: "쓰기" };
const SEVERITY: Record<string, string> = { HIGH: "높음", MEDIUM: "중간", LOW: "낮음" };
const peerName = (seen: Seen) => seen.declaredAs === null ? seen.from : (PEER[seen.declaredAs] ?? seen.declaredAs);
const accessText = (access: string) => ACCESS[access] ?? access;

/** The last request, on its way. Only the edge comes through the write boundary; the time it takes on the screen is made up. */
export function requestAt(state: State, time: number): Flight | null {
  const seen = state.traffic.seen.at(-1);
  if (!seen) return null;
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

const node = (tag: string, text = "", className = "") => Object.assign(document.createElement(tag), { textContent: text, className });

export function drawTraffic(host: HTMLElement, state: State): void {
  const { captured, seen } = state.traffic;
  const peers = node("ul");
  peers.append(...peersOf(state).map((p) => {
    const item = node("li");
    item.toggleAttribute("data-undeclared", !p.declared);
    item.append(node("span", p.name), node("span", p.declared ? "선언됨" : "선언에 없음", "state"),
      node("small", [p.name === p.address ? "" : p.address, p.reads ? `읽기 ${p.reads}번` : "", p.writes ? `쓰기 ${p.writes}번` : ""].filter(Boolean).join(" · ")));
    return item;
  }));
  const found = node("ul");
  found.append(...seen.filter((s) => !s.declared).map((s) => {
    const item = node("li");
    item.toggleAttribute("data-undeclared", true);
    item.append(node("span", `${s.from} ${accessText(s.access)}`), node("span", `심각도 ${SEVERITY[s.severity ?? ""] ?? s.severity}`, "state"), node("small", `${clock(s.at)} · ${s.object}`));
    return item;
  }));
  const facts = node("dl");
  for (const [term, value] of captured ? [["제어기 주소", captured.address], ["통신 정책", `승인된 릴리스 ${captured.release}`], ["캡처", `패킷 ${captured.packets}개, 요청 ${captured.observations}건`]] : []) facts.append(node("dt", term), node("dd", value));
  host.replaceChildren(
    node("h2", "nutrunner1 제어기와 통신한 상대"), seen.length ? peers : node("p", "이 시각까지 온 요청이 없습니다.", "quiet"),
    node("h2", "Huginn이 찾은 선언에 없는 요청"), found.childElementCount ? found : node("p", "이 시각까지 없습니다.", "quiet"),
    facts, node("p", "캡처와 주소는 합성입니다. 정책은 Bifrost가 승인된 릴리스에서 만들고, 이력 서버의 읽기는 현장이 더했습니다.", "quiet"),
  );
}
