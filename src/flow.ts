// The way of the data under the scene, by the same clock: from the command to the tool, from the tool to Kafka, and on to
// the verdict. The wiring is that of gate E25. A record has the time at both ends of a way and none for the stops between
// them, so a way is lit as a whole, and nothing says at which stop the data was.

import { reasonText } from "./commands";
import { verdictText } from "./incidents";
import { basisId } from "./object";
import { type Tone, node } from "./panel";
import { type State, lastPart, shortName } from "./replay";
import { changesAlone } from "./tags";

export type Stop = "controller" | "permit" | "commands" | "heimdall" | "ledger" | "tool" | "muninn" | "values" | "bridge" | "kafka" | "site" | "forseti" | "verdict" | "basis" | "history";
export type Way = "attach" | "ask" | "note" | "write" | "collect" | "report" | "judge" | "cite";
export interface Said { text: string; tone: Tone }
/** lit: the ways that data took a moment ago, or is on. blocked: the last command was refused, so nothing went on to the tool. basis: the verdict that the stop of the verdicts tells. */
export interface Flow { stops: Record<Stop, Said>; lit: Map<Way, Tone>; blocked: boolean; basis: string | null }

/** How long a way stays lit after what went over it had come. A reading comes several times in a second. */
export const STAY = 3000;
const READING = 1000;
const OUTCOME: Record<string, Tone> = { denied: "stop", applied: "pass" };

const between = (from: number, to: number, now: number) => from <= now && now < to;
const plain = (text: string): Said => ({ text, tone: "plain" });
const last = <T>(items: T[]): T | undefined => items.at(-1);

/** Of a line that runs now. came: when what happened at that time came to the viewer. heard: when a message of the tool last came, or null. */
export interface Running { came: (at: number) => number; heard: number | null }
const RECORDED: Running = { came: (at) => at, heard: null };

/** What had happened by then. The state may know more: with hindsight it has all verdicts, visits and incidents. */
export function flowAt(state: State, tool: string, now: number, { came, heard }: Running = RECORDED): Flow {
  const lit = new Map<Way, Tone>();
  const light = (way: Way, from: number, to: number, tone: Tone = "plain", stay = STAY) => { if (between(from, came(to) + stay, now)) lit.set(way, tone); };

  const command = last([...state.commands.values()].filter((c) => c.sent <= now));
  const answers = [...state.commands.values()].flatMap((c) => c.answers).filter((a) => a.at <= now);
  const answer = last(command?.answers.filter((a) => a.at <= now) ?? []);
  const permit = last(state.permits.filter((p) => p.at <= now));
  if (permit) light("attach", permit.at, permit.at);
  if (command) light("ask", command.sent, answer ? command.answers[0]!.at : Infinity, answer?.outcome === "denied" ? "stop" : "plain");
  for (const a of answers) light("note", a.at, a.at, OUTCOME[a.outcome]);
  const reserved = command?.answers.find((a) => a.outcome === "reserved" && a.at <= now);
  if (reserved) light("write", reserved.at, answer!.outcome === "applied" ? answer!.at : Infinity, answer!.outcome === "applied" ? "pass" : "plain");

  const tags = [...state.tags.values()].filter((t) => lastPart(t.device) === tool);
  for (const t of tags) for (const r of [last(t.readings.filter((x) => x.at <= now)), last(t.changes.filter((x) => x.at <= now))]) if (r) light("collect", r.at, r.at, "plain", READING);
  // The values of a tag are worked out seconds after the messages came that have them.
  if (heard !== null) light("collect", heard, heard);
  const joints = state.tightenings.filter((t) => t.at <= now);
  if (joints.length) light("collect", last(joints)!.at, last(joints)!.at);
  const program = tags.find((t) => t.valueType === "String");
  const selected = last([...(program?.readings ?? []).map((r) => ({ at: r.at, value: r.value })), ...(program?.changes ?? []).map((c) => ({ at: c.at, value: c.to }))].filter((r) => r.at <= now).sort((a, b) => a.at - b.at));
  const changes = (program?.changes ?? []).filter((c) => c.at <= now);
  const alone = changesAlone(state).find(({ change }) => change === last(changes))?.change;

  // A visit has the time at which it was, and the car came or left in that moment.
  const moves = [...state.visits.values()].flatMap((v) => [{ at: v.enter, text: `${shortName(v.unit)} 도착` }, ...(v.leave === null ? [] : [{ at: v.leave, text: `${shortName(v.unit)} 출발` }])]).filter((m) => m.at <= now);
  const revisions = [...state.incidents.values()].flat().filter((r) => r.known <= now);
  const told = last([...moves, ...revisions.map((r) => ({ at: r.known, text: r.revision === 1 ? "점검 불합격 접수" : "의심 구간 변경" }))].sort((a, b) => a.at - b.at));
  if (told) light("report", told.at, told.at);

  const rulings = [...state.rulings].flatMap(([key, all]) => all.filter((r) => r.known <= now).map((r) => ({ ...r, unit: key.split(" ")[1]! }))).sort((a, b) => a.known - b.known);
  const status = new Map(rulings.map((r) => [r.unit, r.status]));
  const affected = [...status].filter(([, s]) => s === "affected-candidate").map(([unit]) => unit.slice(-3)).sort();
  const open = [...status].filter(([, s]) => s === "insufficient-evidence").length;
  const ruling = last(rulings);
  // A car that is affected is told before one that is not, though the word on the other came last.
  const shown = last(rulings.filter((r) => r.works && status.get(r.unit) === (affected.length ? "affected-candidate" : open ? "insufficient-evidence" : ruling!.status)));
  if (ruling) for (const way of ["judge", "cite"] as const) light(way, ruling.known, ruling.known, affected.length ? "affected" : "plain");

  const judged = changes.filter((c) => c.verdict);
  const missing = judged.filter((c) => c.verdict === "not-in-ledger").length;
  const denied = answers.filter((a) => a.outcome === "denied").length;
  const applied = answers.filter((a) => a.outcome === "applied").length;
  return {
    lit, blocked: answer?.outcome === "denied", basis: shown ? basisId(shown.incidentId, shown.unit, shown.origin.line) : null,
    stops: {
      controller: plain(command ? `${command.value} 선택 요청` : "보낸 명령 없음"),
      permit: plain(permit ? `${permit.orderId} 허가 · ${permit.joiningProcessId}` : "발급한 허가 없음"),
      commands: plain("명령"),
      heimdall: !command ? plain("받은 명령 없음")
        : answer?.outcome === "denied" ? { text: `⊘ ${reasonText(answer.reason)}`, tone: "stop" }
        : answer?.outcome === "applied" ? { text: "✓ 작업지시와 같음", tone: "pass" }
        : plain(answer ? "통과, 쓰는 중" : "확인 중"),
      ledger: plain(denied || applied ? `막힘 ${denied} · 적용 ${applied}` : "기록 없음"),
      tool: !selected ? plain("아직 읽은 값 없음")
        : alone?.verdict === "not-in-ledger" ? { text: `${selected.value} · 원장에 없는 변경`, tone: "affected" }
        : alone ? { text: `${selected.value} · 바뀐 까닭 판정 전`, tone: "unknown" }
        : plain(`${selected.value} 선택됨`),
      muninn: plain(program ? `정의 ${program.release}` : "아직 읽은 값 없음"),
      values: plain("수집"),
      bridge: plain("MQTT를 Kafka로"),
      kafka: plain(`체결 ${joints.length} · 출입 ${moves.length}`),
      site: plain(told?.text ?? "기록 없음"),
      forseti: plain(!revisions.length ? "접수된 사건 없음" : ruling && ruling.known >= last(revisions)!.known ? `개정 ${last(revisions)!.revision} 판정함` : "자료를 기다리는 중"),
      verdict: !ruling ? plain("아직 없음")
        : affected.length ? { text: `${verdictText("affected-candidate")} ${affected.join(", ")}`, tone: "affected" }
        : open ? { text: `${verdictText("insufficient-evidence")} ${open}대`, tone: "unknown" } : plain("영향 후보 없음"),
      basis: plain(ruling ? "정의 · 규칙 · 릴리스" : "아직 없음"),
      history: missing ? { text: `원장에 없음 ${missing}건`, tone: "affected" } : plain(!changes.length ? "바뀐 값 없음" : judged.length ? `명령으로 바뀜 ${judged.length}건` : "실행 뒤에 판정"),
    },
  };
}

type Box = [name: string, x: number, y: number, width: number];
const [WIDTH, HEIGHT, TALL] = [964, 284, 42];
const BOXES: Record<Stop, Box> = {
  controller: ["라인 제어기", 64, 14, 160], commands: ["HiveMQ", 290, 14, 110], heimdall: ["Heimdall", 466, 14, 176], tool: ["체결기 1", 760, 14, 190],
  permit: ["Sindri", 64, 76, 160], ledger: ["명령 원장", 466, 76, 176],
  muninn: ["Muninn", 64, 152, 176], values: ["HiveMQ", 300, 152, 110], bridge: ["Forseti 브리지", 470, 152, 130], kafka: ["Kafka", 660, 152, 134], site: ["출입 · 점검 기록", 832, 152, 124],
  history: ["태그 이력", 64, 230, 150], basis: ["판정 근거", 262, 230, 150], verdict: ["판정", 460, 230, 150], forseti: ["Forseti", 652, 230, 150],
};
/** A way in its pieces, each from one stop to the next. */
const WAYS: Record<Way, string[]> = {
  attach: ["M144 76V58"], ask: ["M224 35H288", "M400 35H464"], note: ["M554 56V74"], write: ["M642 35H758"],
  collect: ["M855 56V140H152V150", "M240 173H298", "M410 173H468", "M600 173H658"], report: ["M832 173H796"], judge: ["M727 194V228", "M652 251H612"], cite: ["M460 251H414"],
};
/** Files that are read together once the run is over. */
const AFTER = ["M500 118V129H48V251H62", "M690 194V212H139V228"];
const SVG = "http://www.w3.org/2000/svg";
function shape(tag: string, attributes: Record<string, string | number>, ...children: (Node | string)[]): SVGElement {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, String(v));
  e.append(...children);
  return e;
}

/** The picture. It is made once and then only told what changed, so that the focus stays where it is. */
export class FlowMap {
  private svg = shape("svg", { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: "group", "aria-label": "명령, 수집, 판정의 흐름" });
  private stops = new Map<Stop, { box: SVGElement; text: SVGElement }>();
  private ways = new Map<Way, SVGElement>();
  private blocked = shape("text", { x: 700, y: 28, "text-anchor": "middle", class: "blocked" }, "보내지 않음");
  private fold = node("button");
  private still = matchMedia("(prefers-reduced-motion: reduce)");
  private said = "";

  /** open: what a stop shows in the panel. */
  constructor(private host: HTMLElement, open: Partial<Record<Stop, () => void>>) {
    const arrow = (id: string) => shape("marker", { id, viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 8, markerHeight: 8, markerUnits: "userSpaceOnUse", orient: "auto" }, shape("path", { d: "M0 0L8 4L0 8z" }));
    this.svg.append(shape("defs", {}, arrow("flow-end")), ...([["명령", 39], ["수집", 177], ["판정", 255]] as const).map(([text, y]) => shape("text", { x: 10, y, class: "lane" }, text)));
    this.svg.append(...AFTER.map((d) => shape("path", { d, class: "after", "marker-end": "url(#flow-end)" })));
    for (const [way, pieces] of Object.entries(WAYS) as [Way, string[]][]) {
      const group = shape("g", { class: "way" }, ...pieces.flatMap((d) => [shape("path", { d, "marker-end": "url(#flow-end)" }), shape("path", { d, class: "run" })]));
      this.ways.set(way, group);
      this.svg.append(group);
    }
    for (const [stop, [name, x, y, width]] of Object.entries(BOXES) as [Stop, Box][]) {
      const text = shape("text", { x: x + 10, y: y + 34, class: "said" });
      const box = shape("g", { class: "stop" }, shape("rect", { x, y, width, height: TALL }), shape("text", { x: x + 10, y: y + 17, class: "name" }, name), text);
      const act = open[stop];
      if (act) {
        box.setAttribute("role", "button");
        box.setAttribute("tabindex", "0");
        box.addEventListener("click", act);
        box.addEventListener("keydown", (e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          act();
        });
      }
      this.stops.set(stop, { box, text });
      this.svg.append(box);
    }
    this.svg.append(this.blocked);
    const head = node("div", "", "head");
    head.append(node("h2", "데이터 흐름"), node("p", "움직이는 점은 기록의 양 끝 시각 사이에 데이터가 지나는 길입니다. 점선은 실행이 끝난 뒤에 읽는 파일입니다.", "quiet"), this.fold);
    this.fold.addEventListener("click", () => this.folded(!this.svg.classList.contains("folded")));
    this.folded(false);
    host.append(head, this.svg);
  }

  private folded(folded: boolean): void {
    this.svg.classList.toggle("folded", folded);
    this.fold.textContent = folded ? "펼치기" : "접기";
    this.fold.setAttribute("aria-expanded", String(!folded));
  }

  show(flow: Flow, now: number): void {
    // The marks on a lit way follow the clock, so they stand still when it does.
    if (!this.still.matches) this.host.style.setProperty("--run", String(-((now / 25) % 24)));
    const said = JSON.stringify([flow.stops, [...flow.lit], flow.blocked]);
    if (said === this.said) return;
    this.said = said;
    for (const [stop, { box, text }] of this.stops) {
      box.setAttribute("data-tone", flow.stops[stop].tone);
      text.textContent = flow.stops[stop].text;
    }
    for (const [way, group] of this.ways) {
      const tone = flow.lit.get(way);
      if (tone) group.setAttribute("data-lit", tone);
      else group.removeAttribute("data-lit");
    }
    this.blocked.toggleAttribute("hidden", !flow.blocked);
  }
}
