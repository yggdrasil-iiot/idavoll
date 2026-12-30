// Twelve cars through the whole plant in one run. The five buildings are those of the other scenes, and each gets the part of the
// record that happened in it. Why a car may not leave, which cars an incident concerns and what a robot did are read from the
// record; nothing here decides them.

import { answerAt, chips } from "./assembly";
import * as ending from "./ending";
import { nameOf } from "./names";
import * as painting from "./painting";
import { type Happening, type Result, type Tone, button, happenings, node, redraw, signed } from "./panel";
import { COLOUR, MODEL } from "./plant";
import { clock } from "./player";
import { type HoldAnswer, type ReleaseAnswer, type State, type Visit, lastPart, shortName } from "./replay";
import { sortOf } from "./making";

export type RoomId = "body-line" | "paint-line" | "hall" | "assembly" | "end-of-line";
export type AreaId = "stamp" | "making" | "coating" | "storage" | "assembly" | "ending";
/** An area is also the name of the view into it (views.ts). lines: the lines of the record that are in it. */
export interface Area { id: AreaId; name: string; room: RoomId; lines: string[] }
export const AREAS: Area[] = [
  { id: "stamp", name: "프레스", room: "body-line", lines: ["press-line"] },
  { id: "making", name: "차체", room: "body-line", lines: ["body-line"] },
  { id: "coating", name: "도장", room: "paint-line", lines: ["paint-line"] },
  { id: "storage", name: "보관", room: "hall", lines: ["pbs"] },
  { id: "assembly", name: "조립", room: "assembly", lines: ["line2", "door-line"] },
  { id: "ending", name: "최종 검사", room: "end-of-line", lines: ["eol-line"] },
];
const lineOf = (station: string): string => station.split(":")[1]!;
export const areaOf = (station: string): Area => AREAS.find((a) => a.lines.includes(lineOf(station)))!;
export const roomOf = (area: AreaId): RoomId => AREAS.find((a) => a.id === area)!.room;

/** The car that the scene opens with. Its left side was made for another car, by a gun that was in doubt then. */
export const STORY = "UNIT0000000000003";

/** The part of the record that happened in a building. */
export function within(all: State, room: RoomId): State {
  const here = (station: string) => areaOf(station).room === room;
  let changes = all.fitting.changes.filter((c) => here(c.station));
  if (room === "assembly") {
    // The doors come on their bodies, as they were put on last. The other panels stay on them, and are not told apart here.
    const before = all.fitting.changes.filter((c) => areaOf(c.station).room === "body-line");
    const came = before.flatMap((c) => {
      const parts = c.on ? c.parts.filter((p) => all.fitting.numbers.get(p)!.startsWith("door-") && before.findLast((d) => d.parts.includes(p)) === c) : [];
      return parts.length ? [{ ...c, parts }] : [];
    });
    changes = [...came, ...changes];
  }
  const works = all.works.filter((w) => here(w.station));
  // The body shop knows only the parts that it made.
  const numbers = room === "body-line" ? new Map([...all.fitting.numbers].filter(([part]) => works.some((w) => w.made.includes(part)))) : all.fitting.numbers;
  return {
    ...all, works, visits: new Map([...all.visits].filter(([, v]) => here(v.station))), fitting: { ...all.fitting, changes, numbers },
    ending: { ...all.ending, checks: all.ending.checks.filter((c) => here(c.station)) },
  };
}

/** A time that a car spent at a station. Nobody scans in some of the paint booths; there the coat tells it. */
export interface Stay { area: AreaId; station: string; from: number; to: number }
export function staysOf(all: State, unit: string): Stay[] {
  const visits = [...all.visits.values()].filter((v: Visit) => v.unit === unit).map((v) => ({ station: v.station, from: v.enter, to: v.leave ?? Infinity }));
  const scanned = new Set(visits.map((v) => v.station));
  const sprayed = all.painting.coats.filter((c) => c.unit === unit && !scanned.has(c.station)).map((c) => ({ station: c.station, from: c.from, to: c.at }));
  return [...visits, ...sprayed].map((s) => ({ ...s, area: areaOf(s.station).id })).sort((a, b) => a.from - b.from);
}

/** Where a car is, or was last. Before it is there, its panels are pressed. */
export const areaAt = (stays: Stay[], time: number): AreaId => stays.findLast((s) => s.from <= time)?.area ?? "stamp";

export function whereAt(all: State, unit: string, stays: Stay[], time: number): string {
  const last = stays.findLast((s) => s.from <= time);
  if (!last) return "차체를 만들기 전";
  if (time < last.to) return nameOf(lastPart(last.station));
  if ((all.ending.shipped.get(unit)?.at ?? Infinity) <= time) return "출하됨";
  return stays.at(-1) === last ? "출하 대기" : `${nameOf(lastPart(last.station))} 작업을 마침`;
}

export const kindOf = (all: State, unit: string): string => {
  const { model = "", colour = "" } = all.bodies.get(unit) ?? {};
  return [MODEL[model] ?? model, COLOUR[colour] ?? colour].filter(Boolean).join(" ");
};

export const incidentTitle = (state: State, id: string): string => {
  const { equipmentRef } = state.incidents.get(id)!.at(-1)!;
  return `${nameOf(lastPart(equipmentRef))} 점검 불합격`;
};

/** Sindri's reason, in the words of the panel. */
export function reasonOf(state: State, { why, of = "", under }: ReleaseAnswer): string {
  if (why === "held" && state.incidents.has(of)) return `${incidentTitle(state, of)}으로 보류`;
  // A layer has words of its own. A characteristic has none there.
  if (painting.layerName(of) !== of) return painting.reasonOf({ unit: "", at: 0, why, of, under, origin: { file: "", line: 0 } });
  return ending.reasonOf(state, { unit: "", at: 0, why, of, origin: { file: "", line: 0 } });
}

const reported = (state: State, time: number): string[] => [...state.incidents].filter(([, all]) => all[0]!.known <= time).sort((a, b) => a[1][0]!.known - b[1][0]!.known).map(([id]) => id);

/** What an incident means for the cars that it concerns. A car is named once: when it was cleared or had left, not with the ones that are kept. */
export function concerned(a: HoldAnswer): [string, string[]][] {
  const [cleared, shipped] = [a.cleared ?? [], a.shipped ?? []];
  const kept = (units: string[] = []) => units.filter((u) => !cleared.includes(u) && !shipped.includes(u));
  return ([["확실", kept(a.sure)], ["가능성", kept(a.maybe)], ["그때 안에 있던 차량", kept(a.seen)], ["확인 뒤 해제", cleared], ["접수 전 출하", shipped.filter((u) => !cleared.includes(u))]] as [string, string[]][]).filter(([, units]) => units.length);
}
/** The incidents that keep a car at a time, as Sindri answered last. */
export const heldBy = (state: State, unit: string, time: number): string[] =>
  reported(state, time).filter((id) => { const a = answerAt(state, id, time); return a && concerned(a).slice(0, 3).some(([word, units]) => ["확실", "가능성", "그때 안에 있던 차량"].includes(word) && units.includes(unit)); });

/** Nothing went wrong with a car that has not come to a step yet. */
const onItsWay = (a: ReleaseAnswer): boolean => ["not applied", "not inspected", "order"].includes(a.why);

export function wholeResult(state: State, unit: string, stays: Stay[], time: number): Result {
  const units = [...state.bodies.keys()];
  const gone = units.filter((u) => (state.ending.shipped.get(u)?.at ?? Infinity) <= time);
  const answer = ending.releaseAt(state, unit, time);
  const base = { subject: `${shortName(unit)} · ${kindOf(state, unit)}`, by: "Sindri 기록", facts: [{ term: "지금 위치", value: whereAt(state, unit, stays, time) }, { term: "출하한 차량", value: `${units.length}대 가운데 ${gone.length}대` }] };
  if (gone.includes(unit)) return { ...base, tone: "pass", title: "출하됐습니다", text: `${clock(state.ending.shipped.get(unit)!.at)}에 라인을 떠났습니다.` };
  if (answer && onItsWay(answer)) return { ...base, tone: "plain", title: "공정을 지나고 있습니다", text: `${reasonOf(state, answer)}. Sindri가 ${clock(answer.at)}에 답했습니다.` };
  if (answer) return { ...base, tone: "stop", title: "아직 출하할 수 없습니다", text: `${reasonOf(state, answer)}. Sindri가 ${clock(answer.at)}에 답했습니다.` };
  return { ...base, tone: "plain", title: "공정을 지나고 있습니다", text: "공정마다 정한 일을 마치고, 모든 검사에 합격하고, 보류가 없어야 출하됩니다." };
}

// ---- what happened to a car ----------------------------------------------------------------------------

const PARTS: Record<string, string> = {
  "side-lh": "왼쪽 사이드", "side-rh": "오른쪽 사이드", roof: "지붕", hood: "후드", "door-lh": "왼쪽 문", "door-rh": "오른쪽 문", "window-lift-lh": "왼쪽 창유리 기구", "window-lift-rh": "오른쪽 창유리 기구",
  cockpit: "운전석 모듈", seat: "앞좌석", windshield: "앞유리", engine: "엔진", "battery-pack": "배터리 팩", wheel: "바퀴",
};
const partName = (state: State, part: string): string => PARTS[state.fitting.numbers.get(part) ?? ""] ?? "";

/** notable: more than the work that every car gets. */
export interface Row extends Happening { area: AreaId; notable: boolean }

/** Every robot whose welds were not the ones that it was permitted, on every visit. */
function robotRows(state: State, unit: string): Row[] {
  return state.welding.compared.filter((c) => c.unit === unit).flatMap((c) => Object.entries(c.robots).filter(([, found]) => found !== "as-permitted").map(([robot, found]): Row => {
    const visit = state.visits.get(c.visit)!;
    const permit = state.permits.find((p) => p.unit === unit && lastPart(p.equipment) === robot && p.at >= visit.enter && p.at <= (visit.leave ?? Infinity));
    const ran = [...new Set(state.welding.welds.filter((w) => w.visit === c.visit && w.robot === robot).map((w) => w.program))];
    return {
      key: `robot ${c.visit} ${robot}`, at: c.at, area: "making", notable: true, title: nameOf(robot), state: found === "other-program" ? "허가와 다른 프로그램" : "용접하지 않음", tone: "stop",
      text: [permit && `허가 ${permit.joiningProcessId}`, ran.length && `실제 ${ran.join(", ")}`].filter(Boolean).join(", "),
      proof: [["허가", permit ? `${permit.origin.file} ${permit.origin.line}번째 줄` : "없음"], ["원본", state.welding.welds.filter((w) => w.visit === c.visit && w.robot === robot).map((w) => `${w.origin.file} ${w.origin.line}번째 줄`).join(", ") || `${c.origin.file} ${c.origin.line}번째 줄`]],
    };
  }));
}

/** The parts of a car that a machine made or worked on in a period, with when. */
function madeThere(state: State, unit: string, station: string, from: number, to: number | null): string {
  const on = new Set(state.fitting.changes.filter((c) => c.on && c.parent === unit).flatMap((c) => c.parts));
  const during = (w: { from: number; to: number }) => w.to >= from && w.from <= (to ?? Infinity);
  const made = state.works.filter((w) => w.station === station && during(w)).flatMap((w) => w.made.filter((p) => on.has(p)).map((part) => ({ part, at: w.to })));
  const fitted = state.fitting.changes.filter((c) => c.on && c.station === station && on.has(c.parent) && during({ from: c.from, to: c.at })).map((c) => ({ part: c.parent, at: c.at }));
  return [...made, ...fitted].map(({ part, at }) => `이 차량의 ${partName(state, part)} ${part}: ${clock(at)}에 이 설비에서 작업했습니다.`).join(" ");
}

/** The latest first. */
export function carRows(state: State, unit: string, time: number): Row[] {
  const work = (c: { station: string; from: number; at: number; origin: { file: string; line: number } }): [string, string][] => [["스테이션", nameOf(lastPart(c.station))], ["작업", `${clock(c.from)}~${clock(c.at)}`], ["원본", `${c.origin.file} ${c.origin.line}번째 줄`]];
  const doors = new Set(state.fitting.changes.filter((c) => c.parent === unit).flatMap((c) => c.parts).filter((p) => state.fitting.numbers.get(p)?.startsWith("door-")));
  const seen = new Set<string>();
  const changes = state.fitting.changes.filter((c) => c.parent === unit || doors.has(c.parent)).map((c): Row => {
    // The assembly line takes every door off and puts it on again. Only in the body shop is that a repair.
    const shop = areaOf(c.station).id;
    const again = shop === "making" && (!c.on || c.parts.some((p) => seen.has(p)));
    if (!c.on) c.parts.forEach((p) => seen.add(p));
    return {
      key: `part ${c.origin.line}`, at: c.at, area: shop, notable: again || lastPart(c.station) === "eol-rework", title: nameOf(lastPart(c.station)), state: !c.on ? "분리" : again ? "다시 장착" : "장착", tone: "plain",
      text: c.parts.map((p) => `${partName(state, p)} ${p}`).join(", "), proof: work(c),
    };
  });
  const coats = state.painting.coats.filter((c) => c.unit === unit).map((c): Row => ({
    key: `coat ${c.origin.line}`, at: c.at, area: "coating", notable: Boolean(c.reason), title: `${painting.layerName(c.layer)} · ${nameOf(lastPart(c.station))}`, state: c.reason ? "재도장" : "도장", tone: "plain", text: `도료 ${c.batches.join(", ")}`, proof: work(c),
  }));
  const checks = state.ending.checks.filter((c) => c.unit === unit);
  const failed = new Set<string>();
  const checked = checks.map((c): Row => {
    const again = Boolean(c.results?.some((r) => failed.has(r.of)));
    for (const r of c.results ?? []) if (!r.conforms) failed.add(r.of);
    return { ...ending.checkRow(c), area: areaOf(c.station).id, notable: Boolean(c.repaired) || again || c.results!.some((r) => !r.conforms) };
  });
  // A body that is baked again got no new coat, so nothing else tells of it.
  const baked = [...state.visits.values()].filter((v) => v.unit === unit && lastPart(v.station).endsWith("-oven")).sort((a, b) => a.enter - b.enter);
  const again = baked.flatMap((v, i): Row[] => {
    const before = baked.slice(0, i).findLast((b) => b.station === v.station);
    const painted = before && state.painting.coats.some((c) => c.unit === unit && c.at > before.enter && c.at <= v.enter);
    return before && !painted ? [{ key: `oven ${v.id}`, at: v.enter, area: "coating", notable: true, title: nameOf(lastPart(v.station)), state: "다시 굽기", tone: "plain", text: `앞서 ${clock(before.enter)}~${clock(before.leave!)}에 구웠습니다.`, proof: [["들어온 시각", clock(v.enter)], ["원본", `${v.origin.file} ${v.origin.line}번째 줄`]] }] : [];
  });
  const incidents = [...state.incidents].flatMap(([id, all]): Row[] => {
    const answers = state.fitting.answers.filter((a) => a.incident === id);
    const named = (a: HoldAnswer) => [...(a.sure ?? []), ...(a.maybe ?? []), ...(a.seen ?? [])].includes(unit);
    const first = answers.find(named);
    const freed = answers.find((a) => a.cleared?.includes(unit));
    const { equipmentRef, suspectFrom, suspectTo } = all.at(-1)!;
    const about = (a: HoldAnswer): [string, string][] => [["설비", nameOf(lastPart(equipmentRef))], ["의심 구간", `${clock(suspectFrom)}~${suspectTo === null ? "" : clock(suspectTo)}`], ["원본", `${a.origin.file} ${a.origin.line}번째 줄`]];
    const row = (key: string, a: HoldAnswer, word: string, tone: Tone, text: string): Row => ({ key: `${key} ${id}`, at: a.at, area: areaOf(equipmentRef).id, notable: true, title: incidentTitle(state, id), state: word, tone, text, proof: about(a) });
    const basis = first && concerned({ ...first, cleared: [], shipped: [] }).find(([, units]) => units.includes(unit))![0];
    return [
      ...(first && first !== freed ? [row("held", first, "관련", "affected", basis === "가능성" ? "이 차량이 관련됐을 가능성이 있습니다." : basis === "확실" ? (madeThere(state, unit, equipmentRef, suspectFrom, suspectTo) || "그때 만든 부품이 이 차량에 있습니다.") : "의심 구간에 그 설비에 있었습니다.")] : []),
      ...(freed ? [row("freed", freed, "확인 뒤 해제", "pass", freed.spared?.includes(unit) ? "Forseti가 이 로봇은 이 차량을 용접하지 않았다고 판정했습니다." : "점검해 이상이 없어 보류를 풀었습니다.")] : []),
    ];
  });
  const gone = state.ending.shipped.get(unit);
  const left: Row[] = gone ? [{ key: "shipped", at: gone.at, area: "ending", notable: true, title: "출하", state: "출하됨", tone: "pass", proof: [["원본", `${gone.origin.file} ${gone.origin.line}번째 줄`]] }] : [];
  return [...changes, ...coats, ...checked, ...robotRows(state, unit), ...again, ...incidents, ...left].filter((r) => r.at <= time).sort((a, b) => b.at - a.at);
}

// ---- the panel -----------------------------------------------------------------------------------------

export interface WholeParts {
  now: number; unit: string; opened: string | null; every: boolean; follows: boolean; follow: () => void;
  pick: (unit: string) => void; toggle: (key: string) => void; go: (row: Row) => void; see: (unit: string, area: AreaId) => void; more: () => void;
}

const COLUMNS = AREAS.filter((a) => a.id !== "stamp");
type When = "before" | "now" | "done";
export interface Cell { area: AreaId; when: When; marked: boolean }
/** One cell for each area. marked: by then something happened to the car there that does not happen to every car. */
export function cellsOf(stays: Stay[], rows: Row[], time: number): Cell[] {
  return COLUMNS.map(({ id }) => {
    const own = stays.filter((s) => s.area === id);
    const when = !own.length || time < own[0]!.from ? "before" : time < Math.max(...own.map((s) => s.to)) ? "now" : "done";
    return { area: id, when, marked: rows.some((r) => r.area === id && r.notable && r.tone !== "pass") };
  });
}

const WHEN: Record<When, string> = { before: "아직", now: "지금", done: "지남" };
function carTable(state: State, stays: Map<string, Stay[]>, o: WholeParts): Node[] {
  const units = [...state.bodies.keys()].sort();
  const asked = state.ending.answers.findLast((a) => a.at <= o.now);
  const heading = node("h3", `차량 ${units.length}대와 출하 확인`);
  heading.append(node("span", asked ? `${clock(asked.at)}에 물은 답` : "아직 묻지 않음", "quiet"));
  const table = node("table", "", "cars-by-area");
  const head = node("tr");
  head.append(node("th", "차량"), ...COLUMNS.map((c) => node("th", c.id === "ending" ? "검사" : c.name)));
  table.append(head, ...units.flatMap((unit) => {
    const gone = (state.ending.shipped.get(unit)?.at ?? Infinity) <= o.now;
    const answer = ending.releaseAt(state, unit, o.now);
    const own = stays.get(unit)!;
    const row = node("tr");
    row.toggleAttribute("data-chosen", unit === o.unit);
    const name = node("th");
    const pick = button(`car ${unit}`, () => o.pick(unit), unit.slice(-3));
    pick.setAttribute("aria-label", `${shortName(unit)}, ${kindOf(state, unit)}`);
    pick.setAttribute("aria-pressed", String(unit === o.unit));
    pick.append(node("small", kindOf(state, unit)));
    name.append(pick);
    row.append(name, ...cellsOf(own, carRows(state, unit, o.now), o.now).map((c) => {
      const cell = node("td");
      const area = COLUMNS.find((a) => a.id === c.area)!.name;
      const b = button(`${unit} ${c.area}`, () => o.see(unit, c.area), c.marked ? "!" : c.when === "now" ? "●" : c.when === "done" ? "✓" : "");
      b.dataset.when = c.when;
      b.toggleAttribute("data-marked", c.marked);
      b.title = `${shortName(unit)} ${area}: ${WHEN[c.when]}${c.marked ? ", 불합격·수리·보류 기록 있음" : ""}`;
      b.setAttribute("aria-label", b.title);
      cell.append(b);
      return cell;
    }));
    const why = node("tr", "", "why");
    why.toggleAttribute("data-chosen", unit === o.unit);
    const says = node("td") as HTMLTableCellElement;
    says.colSpan = COLUMNS.length + 1;
    says.append(gone ? signed("출하됨", "pass") : answer ? signed(reasonOf(state, answer), onItsWay(answer) ? "plain" : "stop") : node("span", whereAt(state, unit, own, o.now), "quiet"));
    why.append(says);
    return [row, why];
  }));
  return [heading, table, node("p", "✓ 지남 · ● 지금 · ! 불합격이나 수리, 보류가 있었던 구역. 칸을 누르면 그 차량이 그 구역에 있던 시각으로 갑니다.", "quiet")];
}

function incidentList(state: State, o: WholeParts): Node[] {
  const known = reported(state, o.now);
  return [node("h3", "품질 사건과 관련 차량"), ...(known.length ? known.map((id) => {
    const r = state.incidents.get(id)!.at(-1)!;
    const answer = answerAt(state, id, o.now);
    const box = node("div", "", "asked");
    box.append(node("b", incidentTitle(state, id)), node("small", `${AREAS.find((a) => a.id === areaOf(r.equipmentRef).id)!.name} · 의심 구간 ${clock(r.suspectFrom)}~${r.suspectTo === null ? "" : clock(r.suspectTo)}`),
      ...(answer ? concerned(answer).map(([word, units]) => chips(units, word, o, ["확실", "가능성", "그때 안에 있던 차량"].includes(word) ? "보류" : "")) : [node("small", "아직 Sindri에 묻지 않았습니다.")]),
      ...(answer?.spared ? [node("small", `Forseti 판정: 이 로봇이 용접하지 않은 차량 ${answer.spared.map((u) => u.slice(-3)).join(", ")}`)] : []));
    return box;
  }) : [node("p", "이 시각까지 접수된 불합격이 없습니다.", "quiet")])];
}

/** What a thing is called: a batch of paint, a part, or what sheet metal is called on its way. */
export const sortOfThing = (state: State, thing: string): string =>
  state.painting.coats.some((c) => c.batches.includes(thing)) ? "도료" : partName(state, thing) || sortOf(state, thing);
function materialList(state: State, o: WholeParts): Node[] {
  const told = state.painting.batches.filter((b) => b.at <= o.now);
  if (!told.length) return [];
  return [node("h3", "재료가 쓰인 차량"), ...told.map((b) => {
    const box = node("div", "", "asked");
    box.append(node("b", `${sortOfThing(state, b.batch)} ${b.batch}`), ...(["sure", "maybe"] as const).flatMap((basis) => (b[basis].length ? [chips(b[basis], basis === "sure" ? "확실" : "가능성", o)] : [])));
    return box;
  })];
}

export function drawWhole(host: HTMLElement, state: State, stays: Map<string, Stay[]>, o: WholeParts): void {
  const rows = carRows(state, o.unit, o.now);
  const shown = o.every ? rows : rows.filter((r) => r.notable);
  const follow = button("follow", o.follow, `${shortName(o.unit)} ${o.follows ? "따라가는 중" : "따라가기"}`);
  follow.setAttribute("aria-pressed", String(o.follows));
  redraw(host, follow, ...happenings(`${shortName(o.unit)}에 일어난 일`, shown, o.opened, o.toggle, rows.length ? "정해진 일 말고는 아직 없습니다." : "아직 기록이 없습니다.", "", (row) => o.go(rows.find((r) => r.key === row.key)!)),
    ...(rows.length > rows.filter((r) => r.notable).length ? [button("every", o.more, o.every ? "눈여겨볼 일만 보기" : `정해진 작업까지 모두 보기 (${rows.length}건)`, "link")] : []),
    ...carTable(state, stays, o), ...incidentList(state, o), ...materialList(state, o));
}

/** When the panel can have something new to say. */
export const momentsOf = (all: State, stays: Map<string, Stay[]>): number[] => [
  ...[...stays.values()].flat().flatMap((s) => [s.from, s.to]), ...all.fitting.changes.map((c) => c.at), ...all.painting.coats.map((c) => c.at), ...all.ending.checks.map((c) => c.at), ...all.welding.compared.map((c) => c.at),
  ...all.ending.answers.map((a) => a.at), ...[...all.ending.shipped.values()].map((s) => s.at), ...[...all.incidents.values()].map(([first]) => first!.known),
].sort((a, b) => a - b);

/** When there was work in an area. */
export function hoursOf(all: State, stays: Map<string, Stay[]>, area: AreaId): { from: number; to: number } {
  const own = area === "stamp" ? all.works.filter((w) => areaOf(w.station).id === area) : [...stays.values()].flat().filter((s) => s.area === area);
  return { from: Math.min(...own.map((w) => w.from)), to: Math.max(...own.map((w) => w.to)) };
}

/** How many cars are in each area at a time. */
export const countsAt = (stays: Map<string, Stay[]>, time: number): Map<AreaId, number> => {
  const counts = new Map<AreaId, number>();
  for (const own of stays.values()) {
    const here = own.find((s) => s.from <= time && time < s.to);
    if (here) counts.set(here.area, (counts.get(here.area) ?? 0) + 1);
  }
  return counts;
};

export function marksOf(state: State): { known: number; label: string; chosen: boolean }[] {
  const asked = [...new Set(state.ending.answers.map((a) => a.at))].map((at) => ({ known: at, label: "출하 확인", chosen: true }));
  const found = [...state.incidents].map(([id, all]) => ({ known: all[0]!.known, label: incidentTitle(state, id), chosen: false }));
  return [...asked, ...found].sort((a, b) => a.known - b.known);
}
