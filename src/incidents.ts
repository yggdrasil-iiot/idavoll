// The list of quality incidents: what each says, and what Forseti recorded about each car.

import { clock } from "./player";
import { type Result, type Tone, button, drawResult, list, node, redraw, signed } from "./panel";
import { type Origin, type Revision, type State, type Visit, lastPart, rulingKey, shortName } from "./replay";

const KIND: Record<string, string> = { "tool-check-failed": "점검 불합격", "gauge-drift": "측정값 치우침" };
export const STATUS: Record<string, string> = { open: "조사 중", closed: "종결", withdrawn: "철회" };
const VERDICT: Record<string, string> = { "affected-candidate": "영향 후보", "insufficient-evidence": "판단 보류", "not-affected-within-scope": "조사 범위 내 영향 없음" };
const REASON: Record<string, string> = {
  "equipment-activity": "의심 구간에 이 설비로 작업한 기록", "no-equipment-activity": "의심 구간에 이 설비로 작업한 기록 없음", "basis-provisional": "작업 기록 확정 전", "basis-insufficient": "작업 기록의 근거 부족",
  "interval-narrowed": "의심 구간에서 벗어남", "incident-withdrawn": "사건 철회",
};
export const VERDICT_TONE: Record<string, Tone> = { "affected-candidate": "affected", "insufficient-evidence": "unknown" };
const ORDER = ["affected-candidate", "insufficient-evidence", "not-affected-within-scope"];
export const reasonOf = (reason: string): string => REASON[reason] ?? reason;
export const verdictText = (status: string): string => VERDICT[status] ?? status;

/** The equipment of an incident and what was wrong with it. */
export const titleOf = (r: Revision): string => `${lastPart(r.equipmentRef)} ${KIND[r.kind] ?? r.kind}`;

export interface CarRow { unit: string; name: string; status: string; reason: string; visit: Visit | null; where?: string; rulings: Ruling[] }
/** A verdict on a car, and when it arrived. traced: the record says what it rests on. */
export interface Ruling { known: number; status: string; reason: string; origin: Origin; traced: boolean }
export interface IncidentRow { id: string; equipment: string; title: string; status: string; withdrawn: boolean; period: string; revisions: string[]; cars: CarRow[] }

/** The visit that a verdict names as its basis: the last verdict that names one, since a car that is out of the interval has none. */
function visitOf(state: State, id: string, unit: string): Visit | null {
  const basis = state.rulings.get(rulingKey(id, unit))!.findLast((r) => r.basis.length)?.basis[0];
  return state.visits.get(basis ?? "") ?? null;
}

export function rowsOf(state: State): IncidentRow[] {
  return [...state.incidents].sort(([a], [b]) => a.localeCompare(b)).map(([id, revisions]) => {
    const now = revisions.at(-1)!;
    const cars = [...(state.verdicts.get(id) ?? [])].map(([unit, v]) => ({
      unit, name: shortName(unit), status: v.status, reason: REASON[v.reason] ?? v.reason, visit: visitOf(state, id, unit),
      // A late reading makes Forseti write the same verdict again. Those that came at one time are one line.
      rulings: state.rulings.get(rulingKey(id, unit))!.filter((r, i, all) => !(all[i + 1]?.known === r.known && all[i + 1]!.status === r.status && all[i + 1]!.reason === r.reason)).map((r) => ({ known: r.known, status: r.status, reason: reasonOf(r.reason), origin: r.origin, traced: Boolean(r.works) })),
    }));
    cars.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.unit.localeCompare(b.unit));
    return {
      id, equipment: lastPart(now.equipmentRef), withdrawn: now.status === "withdrawn", period: `${clock(now.suspectFrom)}~${now.suspectTo === null ? "" : clock(now.suspectTo)}`, title: titleOf(now), status: STATUS[now.status] ?? now.status, cars,
      revisions: revisions.map((r) => r.status === "withdrawn" ? `${clock(r.known)} 도착: 사건 철회`
        : `${clock(r.known)} 도착: 의심 구간 ${clock(r.suspectFrom)}~${r.suspectTo === null ? "" : clock(r.suspectTo)}`),
    };
  });
}

/** To the second, as the clock on the page shows it. */
export const knownBy = (ruling: Ruling, now: number): boolean => Math.floor(ruling.known / 1000) <= Math.floor(now / 1000);

export function incidentResult(row: IncidentRow): Result {
  const count = (status: string) => row.cars.filter((c) => c.status === status).length;
  const [found, held] = [count("affected-candidate"), count("insufficient-evidence")];
  const about = { subject: `${row.id} ${row.title}`, by: row.cars.length ? "Forseti 판정" : "Forseti 판정 전" };
  if (row.withdrawn) return { ...about, tone: "plain", title: "사건이 철회됐습니다" };
  const text = `의심 구간 ${row.period}`;
  if (found) return { ...about, tone: "affected", title: `차량 ${found}대가 영향 후보입니다`, text };
  if (held) return { ...about, tone: "unknown", title: `차량 ${held}대의 판단을 보류했습니다`, text };
  return { ...about, tone: "plain", title: row.cars.length ? "영향 후보가 없습니다" : "품질 판정을 기다립니다", text };
}

export interface IncidentsOptions {
  chosen: string | null; unit: string | null; now: number;
  /** Leaves out when the incident was received, for a panel that has it in another list. */
  brief?: boolean;
  choose(id: string): void; pick(unit: string): void; rewind(car: CarRow): void; back?(): void; inspect(unit: string): void; trace?(unit: string, line: number): void;
}

/** The result of the chosen incident with every car it was judged for, and how the verdict on the picked car came about. */
export function drawIncidents(result: HTMLElement, host: HTMLElement, rows: IncidentRow[], o: IncidentsOptions): void {
  const row = rows.find((r) => r.id === o.chosen) ?? rows[0];
  if (!row) {
    drawResult(result, { subject: "품질 사건", by: "", tone: "plain", title: "이 시각까지 도착한 사건이 없습니다" });
    return redraw(host);
  }
  const groups = ORDER.flatMap((status) => {
    const cars = row.cars.filter((c) => c.status === status);
    if (!cars.length) return [];
    const line = node("div", "", "cars");
    line.append(node("span", verdictText(status)), ...cars.map((car) => {
      const b = button(`${row.id} ${car.unit}`, () => o.pick(car.unit), car.unit.slice(-3));
      b.setAttribute("aria-label", `${car.name}, ${verdictText(status)}`);
      b.setAttribute("aria-pressed", String(car.unit === o.unit));
      b.dataset.verdict = status;
      return b;
    }));
    return [line];
  });
  drawResult(result, incidentResult(row), ...groups);

  const parts: Node[] = [];
  const car = row.cars.find((c) => c.unit === o.unit) ?? row.cars[0];
  if (car) {
    const known = car.rulings.findLastIndex((r) => knownBy(r, o.now));
    const all = node("ol", "", "happenings");
    all.append(...car.rulings.map((r, i) => {
      const item = node("li");
      item.toggleAttribute("data-now", i === known);
      const when = i === known ? "지금 보는 시각에 알던 것" : !knownBy(r, o.now) ? "나중에 확인됨" : "";
      const line = node("div", "", "ruling");
      line.append(node("time", clock(r.known)), signed(verdictText(r.status), VERDICT_TONE[r.status] ?? "plain", "b"), node("small", [r.reason, when].filter(Boolean).join(" · ")),
        node("small", `원본 ${r.origin.file} ${r.origin.line}번째 줄`));
      if (r.traced && o.trace) line.append(button(`trace ${r.origin.line}`, () => o.trace!(car.unit, r.origin.line), "근거 보기", "trace"));
      item.append(line);
      return item;
    }));
    const to = button("rewind", () => o.rewind(car), "작업 당시로 이동", "rewind");
    to.disabled = !car.visit;
    const buttons = node("div", "", "moves");
    buttons.append(to, ...(o.back ? [button("back", o.back, "접수 시각으로 이동", "back")] : []), button("inspect", () => o.inspect(car.unit), "차량 보기", "inspect"));
    parts.push(node("h3", car.rulings.length > 1 ? `${car.name}의 판정이 바뀐 과정` : `${car.name}의 판정`), all,
      ...(car.where ? [list([["접수 때 위치", car.where]])] : []), buttons);
  }
  const others = node("ul", "", "others");
  others.append(...rows.filter((r) => r !== row).map((r) => {
    const item = node("li");
    const b = button(r.id, () => o.choose(r.id));
    b.append(node("b", `${r.id} ${r.title}`), node("span", r.status));
    item.append(b);
    return item;
  }));
  parts.push(...(o.brief ? [] : [node("h3", "사건 접수"), ...row.revisions.map((r) => node("p", r, "quiet"))]), ...(others.childElementCount ? [node("h3", "다른 사건"), others] : []));
  redraw(host, ...parts);
}
