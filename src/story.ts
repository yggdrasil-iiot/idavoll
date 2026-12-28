// One run told as one list: the commands, the permit, the cars, the changes at the tool, the quality incident and the verdicts.
// Every row is a line that a product wrote. The latest of them decides what the panel shows first.

import { commandHappenings } from "./commands";
import { VERDICT_TONE, titleOf, verdictText } from "./incidents";
import type { Happening } from "./panel";
import { clock } from "./player";
import { type Origin, type State, type Visit, lastPart, shortName } from "./replay";
import { signalHappenings } from "./signal";
import { changesAlone } from "./tags";

export type Phase = "command" | "change" | "signal" | "incident";
/** mark: when it stands on the time line, for what the reader can step to. */
export interface Row extends Happening { phase: Phase | null; mark?: number }

/** 3, 4, 5, 9 is 3~5, 9. */
export function spans(numbers: number[]): string {
  const all: [number, number][] = [];
  for (const n of [...numbers].sort((a, b) => a - b)) {
    const last = all.at(-1);
    if (last && n === last[1] + 1) last[1] = n;
    else all.push([n, n]);
  }
  return all.map(([a, b]) => (a === b ? `${a}` : `${a}~${b}`)).join(", ");
}

/** Verdicts that came within this time are told as one. */
const TOGETHER = 1000;
const ORDER = ["affected-candidate", "insufficient-evidence", "not-affected-within-scope"];
const from = ({ file, line }: Origin): [string, string] => ["원본", `${file} ${line}번째 줄`];

function visitRows(v: Visit): Row[] {
  const row = (at: number, what: string, origin: Origin): Row => ({ key: `${what} ${v.id}`, at, title: `${shortName(v.unit)} ${what}`, state: "", tone: "plain", phase: null, text: lastPart(v.station), proof: [["기록", "차량 출입"], from(origin)] });
  return [row(v.enter, "도착", v.origin), ...(v.leave !== null && v.left ? [row(v.leave, "출발", v.left)] : [])];
}

/** What was known of every car after each time verdicts came. */
function verdictRows(state: State): Row[] {
  const all = [...state.rulings].flatMap(([key, rulings]) => rulings.map((r) => ({ ...r, unit: key.split(" ")[1]! }))).sort((a, b) => a.known - b.known);
  const cars = new Map<string, string>();
  const rows: Row[] = [];
  all.forEach((r, i) => {
    cars.set(r.unit, r.status);
    const next = all[i + 1];
    if (next && next.known - r.known < TOGETHER) return;
    const [first, ...others] = ORDER.flatMap((status) => {
      const own = [...cars].filter(([, s]) => s === status).map(([unit]) => unit.slice(-3)).sort();
      return own.length ? [{ status, text: `${verdictText(status)} ${own.join(", ")}` }] : [];
    });
    const lines = all.filter((x) => r.known - x.known < TOGETHER && x.known <= r.known).map((x) => x.origin.line);
    rows.push({
      key: `verdict ${r.origin.line}`, at: r.known, mark: r.known, phase: "incident", title: "차량 판정", state: first!.text, tone: VERDICT_TONE[first!.status] ?? "plain", text: others.map((o) => o.text).join(" · "),
      proof: [["판정", "Forseti"], ["사건", r.incidentId], ["원본", `${r.origin.file} ${spans(lines)}번째 줄`]],
    });
  });
  return rows;
}

/** Everything that the state knows and that had come by then, the latest first. */
export function storyRows(state: State, now: number): Row[] {
  const commands = commandHappenings(state).map((h): Row => {
    const answer = state.commands.get(h.key)?.answers.at(-1);
    return { ...h, phase: "command", mark: answer && answer.outcome !== "reserved" ? answer.at : undefined };
  });
  const changes = changesAlone(state).map(({ tag, change }): Row => {
    const alone = change.verdict === "not-in-ledger";
    return {
      key: `change ${change.at}`, at: change.at, mark: change.at, phase: "change", title: `설비 값 ${change.from} → ${change.to}`, state: alone ? "원장에 없는 변경" : "판정 전", tone: alone ? "affected" : "unknown",
      text: alone ? "Heimdall을 거치지 않음" : "", proof: [["태그", tag.metric], ["판정", alone ? "Bifrost 태그 이력" : "실행이 끝난 뒤에 나옵니다"], from(change.origin)],
    };
  });
  const incidents = [...state.incidents].flatMap(([id, revisions]) => revisions.map((r): Row => ({
    key: `${id} ${r.revision}`, at: r.known, mark: r.known, phase: "incident", title: r.status === "withdrawn" ? `${titleOf(r)} 철회` : r.revision === 1 ? `${titleOf(r)} 접수` : "의심 구간 변경", state: `개정 ${r.revision}`, tone: "plain",
    text: `의심 구간 ${clock(r.suspectFrom)}~${r.suspectTo === null ? "" : clock(r.suspectTo)}`, proof: [["사건", id], from(r.origin)],
  })));
  const signal = signalHappenings(state, now).map((h): Row => ({ ...h, phase: "signal" }));
  return [...commands, ...changes, ...signal, ...incidents, ...verdictRows(state), ...[...state.visits.values()].flatMap(visitRows)].filter((r) => r.at <= now).sort((a, b) => b.at - a.at);
}

/** What the reader can step to, in order. */
export const eventsOf = (rows: Row[]): number[] => rows.flatMap((r) => r.mark ?? []).sort((a, b) => a - b);

export const phaseOf = (rows: Row[]): Phase => rows.find((r) => r.phase)?.phase ?? "command";
