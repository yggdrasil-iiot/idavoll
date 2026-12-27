// The commands sent to the tool: what was signed, and what Heimdall wrote about each. Nothing here decides whether one passes.

import { clock } from "./player";
import { type Command, type State, lastPart } from "./replay";

const SIGNER: Record<string, string> = { "line-controller": "라인 제어기", operator: "사람 승인자", sindri: "Sindri" };
const REASON: Record<string, string> = { "command.workorder.required": "작업지시 없음", "command.workorder.mismatch": "작업지시와 다른 프로그램" };
const OUTCOME: Record<string, string> = { denied: "막힘", reserved: "통과, 실행 중", applied: "적용됨" };

/** Time a command takes on the screen from the controller to the boundary, and from there to the tool. */
export const LEG = 800;
/** unrecorded: a value that changed at the tool without a command. */
export type Mark = "sent" | "denied" | "applied" | "unrecorded";
/** along: 0 at the controller, 0.5 at the boundary, 1 at the tool. direct: on the other way, from the network of the line to the tool. */
export interface Flight { along: number; mark: Mark; text: string; direct?: boolean }

const codeOf = (reason: string) => reason.split(":")[0]!;
export const reasonText = (reason: string | null): string => (reason ? (REASON[codeOf(reason)] ?? codeOf(reason)) : "");
const leg = (from: number, time: number) => Math.min(1, Math.max(0, (time - from) / LEG)) / 2;

/** The last command, on its way. It waits at the boundary for Heimdall's answer, and a refused one stays there. */
export function flightAt(state: State, time: number): Flight | null {
  const command = [...state.commands.values()].at(-1);
  if (!command) return null;
  const answer = command.answers.at(-1);
  if (answer?.outcome === "denied") return { along: 0.5, mark: "denied", text: `${command.value} 막힘: ${reasonText(answer.reason)}` };
  if (answer?.outcome !== "applied") return { along: leg(command.sent, time), mark: "sent", text: `${command.value} 선택 명령` };
  const along = 0.5 + leg(answer.at, time);
  return { along, mark: "applied", text: along < 1 ? `${command.value} 통과` : `${command.value} 적용됨` };
}

const node = (tag: string, text = "", className = "") => Object.assign(document.createElement(tag), { textContent: text, className });

function facts(rows: [string, string][]): HTMLElement {
  const list = node("dl");
  for (const [term, value] of rows) list.append(node("dt", term), node("dd", value));
  return list;
}

function entry(command: Command): HTMLElement {
  const item = node("li");
  const answer = command.answers.at(-1);
  const head = node("p", "", "command");
  head.dataset.outcome = answer?.outcome ?? "sent";
  head.append(node("span", `${command.value} 선택`), node("span", answer ? (OUTCOME[answer.outcome] ?? answer.outcome) : "응답 대기", "state"));
  item.append(head, facts([
    ["보낸 시각", clock(command.sent)],
    ["서명", command.signers.map((s) => SIGNER[s] ?? s).join(", ")],
    ["작업지시", command.orderId ?? "없음"],
    ...(answer?.reason ? [["막힌 이유", `${reasonText(answer.reason)} (${codeOf(answer.reason)})`] as [string, string]] : []),
    ...(answer ? [["근거", `Heimdall 원장 ${answer.origin.line}번째 줄`] as [string, string]] : []),
  ]));
  return item;
}

export function drawCommands(host: HTMLElement, state: State): void {
  const list = node("ul");
  list.append(...[...state.commands.values()].map(entry));
  const { tool } = state;
  const order = state.permits.at(-1);
  host.replaceChildren(
    node("h2", "체결기 nutrunner1"),
    tool ? facts([["가동", tool.running ? "가동 중" : "멈춤"], ["토크", tool.torque.toFixed(1)], ["선택된 체결 프로그램", tool.selected], ["선택이 바뀐 횟수", String(tool.selections)]])
      : node("p", "이 시각까지 읽은 값이 없습니다.", "quiet"),
    node("h2", "명령"),
    state.commands.size ? list : node("p", "이 시각까지 보낸 명령이 없습니다.", "quiet"),
    ...(order ? [node("p", `${clock(order.at)} Sindri가 작업지시 ${order.orderId}로 ${lastPart(order.equipment)}의 ${order.joiningProcessId} 선택을 허가했습니다.`, "quiet")] : []),
  );
}
