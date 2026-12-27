// The list of quality incidents: what each says, and what Forseti recorded about each car.

import { clock } from "./player";
import { type Origin, type State, type Visit, lastPart, shortName } from "./replay";

const KIND: Record<string, string> = { "tool-check-failed": "점검 불합격", "gauge-drift": "측정값 치우침" };
const STATUS: Record<string, string> = { open: "조사 중", closed: "종결", withdrawn: "철회" };
const VERDICT: Record<string, string> = { "affected-candidate": "영향 후보", "insufficient-evidence": "판단 보류", "not-affected-within-scope": "영향 없음" };
const REASON: Record<string, string> = {
  "equipment-activity": "의심 구간에 이 설비로 작업한 기록", "no-equipment-activity": "의심 구간에 이 설비로 작업한 기록 없음", "basis-provisional": "작업 기록 확정 전",
  "interval-narrowed": "의심 구간에서 벗어남", "incident-withdrawn": "사건 철회",
};
const ORDER = ["affected-candidate", "insufficient-evidence", "not-affected-within-scope"];
export const verdictText = (status: string): string => VERDICT[status] ?? status;

export interface CarRow { unit: string; name: string; status: string; reason: string; visit: Visit | null; origin: Origin; where?: string }
export interface IncidentRow { id: string; title: string; status: string; revisions: string[]; cars: CarRow[] }

export function rowsOf(state: State): IncidentRow[] {
  return [...state.incidents].sort(([a], [b]) => a.localeCompare(b)).map(([id, revisions]) => {
    const now = revisions.at(-1)!;
    const cars = [...(state.verdicts.get(id) ?? [])].map(([unit, v]) => ({
      unit, name: shortName(unit), status: v.status, reason: REASON[v.reason] ?? v.reason, visit: state.visits.get(v.basis[0] ?? "") ?? null, origin: v.origin,
    }));
    cars.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.unit.localeCompare(b.unit));
    return {
      id, title: `${lastPart(now.equipmentRef)} ${KIND[now.kind] ?? now.kind}`, status: STATUS[now.status] ?? now.status, cars,
      revisions: revisions.map((r) => r.status === "withdrawn" ? `${clock(r.known)} 도착: 사건 철회`
        : `${clock(r.known)} 도착: 의심 구간 ${clock(r.suspectFrom)}~${r.suspectTo === null ? "" : clock(r.suspectTo)}`),
    };
  });
}

const node = (tag: string, text = "", className = "") => Object.assign(document.createElement(tag), { textContent: text, className });

export function drawIncidents(host: HTMLElement, rows: IncidentRow[], chosen: string | null, on: { choose(id: string): void; rewind(car: CarRow): void; back?(): void }): void {
  const focused = (document.activeElement as HTMLElement | null)?.dataset.key;
  const list = node("ul");
  for (const row of rows) {
    const item = node("li");
    const head = node("button", "", "incident");
    head.dataset.key = row.id;
    head.setAttribute("aria-expanded", String(row.id === chosen));
    head.append(node("span", row.id, "quiet"), node("span", row.title), node("span", row.status, "state"));
    head.addEventListener("click", () => on.choose(row.id));
    item.append(head);
    if (row.id === chosen) {
      item.append(...row.revisions.map((r) => node("p", r, "quiet")));
      const cars = node("ul", "", "cars");
      for (const car of row.cars) {
        const button = node("button") as HTMLButtonElement;
        button.dataset.key = `${row.id} ${car.unit}`;
        button.dataset.verdict = car.status;
        button.disabled = !car.visit;
        button.title = `${car.reason}. 근거: Forseti ${car.origin.file} ${car.origin.line}번째 줄`;
        button.append(node("span", car.name), node("span", [car.reason, car.where && `접수 때 ${car.where}`].filter(Boolean).join(". "), "quiet"), node("span", verdictText(car.status), "state"));
        button.addEventListener("click", () => on.rewind(car));
        const line = node("li");
        line.append(button);
        cars.append(line);
      }
      item.append(cars);
      if (on.back) {
        const back = node("button", "접수 시각으로 돌아가기", "back");
        back.dataset.key = `${row.id} back`;
        back.addEventListener("click", on.back);
        item.append(back);
      }
    }
    list.append(item);
  }
  host.replaceChildren(node("h2", "품질 사건"), rows.length ? list : node("p", "이 시각까지 도착한 사건이 없습니다.", "quiet"));
  if (focused) host.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus();
}
