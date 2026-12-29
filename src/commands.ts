// The commands sent to the tool: what was signed, and what Heimdall wrote about each. Nothing here decides whether one passes.

import type { Happening, Result, Tone } from "./panel";
import { type Command, type State, lastPart, shortName } from "./replay";

const SIGNER: Record<string, string> = { "line-controller": "라인 제어기", operator: "사람 승인자", sindri: "Sindri" };
/** What Heimdall may answer to a command that selects a program. */
const REASON: Record<string, string> = {
  "command.workorder.required": "작업지시 없음", "command.workorder.mismatch": "작업지시와 다른 프로그램", "command.workorder.visit": "다른 차의 작업지시",
  "command.workorder.issuer": "허가 발급처 불일치", "command.window": "유효 시간 밖의 명령", "command.replay": "이미 쓴 명령", "command.unsigned": "서명 없는 명령",
  "command.signature": "서명이 틀린 명령", "command.sig.invalid": "서명이 틀린 명령", "command.principal.unknown": "등록되지 않은 서명자", "command.policy.denied": "정책에 어긋난 명령",
  "command.opa.denied": "정책에 어긋난 명령", "command.link.endpoint": "승인된 것과 다른 설비", "command.ledger.untrusted": "믿을 수 없는 명령 원장",
};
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

const TONE: Record<string, Tone> = { denied: "stop", applied: "pass" };
const origin = ({ file, line }: { file: string; line: number }) => `${file} ${line}번째 줄`;

/** The program that the tool said it has, and how often it was chosen. */
function toolOf(state: State): { selected: string; selections: string } | null {
  const last = (metric: string) => [...state.tags.values()].find((t) => t.metric === metric)?.readings.at(-1)?.value;
  const [selected, selections] = [last("SelectedJoiningProcessId"), last("SelectionCount")];
  return selected === undefined || selections === undefined ? null : { selected, selections };
}

/** The last command: what it asked for, what was permitted, and what the tool has. */
export function commandResult(state: State): Result {
  const tool = toolOf(state);
  const command = [...state.commands.values()].at(-1);
  const read = tool ? [{ term: "설비에서 읽은 것", value: tool.selected, note: `선택이 바뀐 횟수 ${tool.selections}` }] : [];
  if (!command) return { subject: "체결기 nutrunner1", by: "", tone: "plain", title: "아직 보낸 명령이 없습니다", facts: read };
  const answer = command.answers.at(-1);
  const car = [...state.visits.values()].find((v) => command.device.startsWith(`${v.station}:`) && v.enter <= command.sent && (v.leave === null || command.sent < v.leave));
  const permit = state.permits.find((p) => p.orderId === command.orderId);
  const tone = TONE[answer?.outcome ?? ""] ?? "plain";
  const title = answer?.outcome === "denied" ? "선택이 막혔습니다" : answer?.outcome === "applied" ? "선택이 적용됐습니다" : "선택 명령의 응답을 기다립니다";
  return {
    subject: `체결기 ${lastPart(command.device)}${car ? ` · ${shortName(car.unit)}` : ""}`, by: answer ? "Heimdall 판정" : "", tone, title: `${command.value} ${title}`,
    text: answer?.reason ? (codeOf(answer.reason) === "command.workorder.required" ? "작업지시 없이 보낸 명령입니다." : codeOf(answer.reason) === "command.workorder.mismatch" && permit ? `이 차의 작업지시는 ${permit.joiningProcessId}입니다.` : `${reasonText(answer.reason)}입니다.`) : answer?.outcome === "applied" ? "작업지시와 같은 프로그램입니다." : undefined,
    facts: [
      { term: "요청한 것", value: command.value, note: `${command.signers.map((s) => SIGNER[s] ?? s).join(", ")} 서명`, tone: tone === "stop" ? "stop" : undefined },
      { term: "허가받은 것", value: permit?.joiningProcessId ?? "없음", note: permit ? `Sindri ${permit.orderId}` : "작업 허가가 붙지 않음" },
      ...read,
    ],
  };
}

/** Every command and permit so far, the latest first. */
export function commandHappenings(state: State): Happening[] {
  const sent = [...state.commands.values()].map((c: Command): Happening => {
    const answer = c.answers.at(-1);
    return {
      key: c.id, at: c.sent, title: `${c.value} 선택 요청`, state: answer ? (OUTCOME[answer.outcome] ?? answer.outcome) : "응답 대기", tone: TONE[answer?.outcome ?? ""] ?? "plain",
      text: reasonText(answer?.reason ?? null),
      proof: [
        ["서명", c.signers.map((s) => SIGNER[s] ?? s).join(", ")], ["작업지시", c.orderId ?? "없음"],
        ...(answer?.reason ? [["사유 코드", codeOf(answer.reason)] as [string, string]] : []),
        ...(answer ? [["판정", "Heimdall 명령 원장"], ["원본", origin(answer.origin)]] as [string, string][] : []),
      ],
    };
  });
  const permits = state.permits.map((p): Happening => ({
    key: `permit ${p.orderId}`, at: p.at, title: `작업지시 ${p.orderId} 허가`, state: "발급", tone: "plain", text: `Sindri, ${p.joiningProcessId}`,
    proof: [["설비", lastPart(p.equipment)], ["기록", "Sindri 작업 허가"], ["원본", origin(p.origin)]],
  }));
  return [...sent, ...permits].sort((a, b) => b.at - a.at);
}

/** How the commands of a whole record ended. */
export function wholeRecord(all: State): string {
  const ends = [...all.commands.values()].map((c) => c.answers.at(-1)?.outcome);
  return `기록 전체: 막힘 ${ends.filter((e) => e === "denied").length}건, 적용 ${ends.filter((e) => e === "applied").length}건`;
}
