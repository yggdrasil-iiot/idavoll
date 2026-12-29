// How the services are connected: what goes over each way, what the receiver checks, and which gate has shown it. There is no
// record behind this picture. It brings together ways that different gates have run, not one run that had them all.

import text from "./services.json";
import { button, list, node, redraw } from "./panel";
import type { SceneId } from "./scenes";

export type WayId = keyof typeof text;
export type ServiceId = "server" | "mimir" | "tyr" | "bifrost" | "release" | "policy" | "controller" | "sindri" | "commands" | "hermod" | "heimdall" | "ledger" | "plant" | "twin"
  | "muninn" | "values" | "vor" | "bridge" | "confirm" | "kafka" | "history" | "forseti" | "packets" | "huginn" | "idavoll";
/** joins: what the way connects, in the order of the data. files: nothing goes over a network. over: the protocol, or the kind of file. */
export interface Way { title: string; joins: ServiceId[]; files?: true; over: string; gates: string[]; scene?: SceneId; paths: string[]; label?: [string, number, number] }
export interface Service { name: string; role: string; box: [x: number, y: number, width: number]; own?: true }

const [A, B, C, D, E] = [64, 258, 452, 646, 834];
const W = 134;
/** own: one of the products of the project. The rest is what a plant has already. */
export const SERVICES: Record<ServiceId, Service> = {
  server: { name: "설비 서버", role: "OPC UA", box: [A, 30, W] },
  mimir: { name: "Mimir", role: "정의를 읽어 제안", box: [B, 30, W], own: true },
  tyr: { name: "Tyr", role: "매핑 작성", box: [C, 30, W], own: true },
  bifrost: { name: "Bifrost", role: "검사, 승인, 발행", box: [D, 30, W], own: true },
  release: { name: "승인된 릴리스", role: "Heimdall · Muninn · Hermod · Sindri · Forseti · 트윈 · Vor · Idavoll", box: [A, 104, 716] },
  policy: { name: "통신 정책", role: "Huginn", box: [E, 104, W] },
  controller: { name: "라인 제어기", role: "명령 제안", box: [A, 190, W] },
  sindri: { name: "Sindri", role: "작업지시, 출입, 계보", box: [A, 256, W], own: true },
  commands: { name: "HiveMQ", role: "명령", box: [B, 190, W] },
  hermod: { name: "Hermod", role: "순서대로 쓰고 되돌림", box: [B, 256, W], own: true },
  heimdall: { name: "Heimdall", role: "명령 확인", box: [C, 190, W], own: true },
  ledger: { name: "명령 원장", role: "Heimdall 기록", box: [C, 256, W] },
  plant: { name: "설비", role: "OPC UA", box: [D, 190, W] },
  twin: { name: "트윈", role: "보관장 순서, 차이", box: [E, 190, W], own: true },
  muninn: { name: "Muninn", role: "승인된 정의로 전송", box: [A, 382, W], own: true },
  values: { name: "HiveMQ", role: "수집", box: [B, 382, W] },
  vor: { name: "Vor", role: "AI에 근거와 함께 답", box: [B, 474, W], own: true },
  bridge: { name: "Forseti 브리지", role: "MQTT를 Kafka로", box: [C, 382, W], own: true },
  confirm: { name: "muninn-confirm", role: "저장된 순번 확인", box: [C, 474, W], own: true },
  kafka: { name: "Kafka", role: "값, 출입, 사건", box: [D, 382, W] },
  history: { name: "태그 이력", role: "Bifrost 판정", box: [D, 474, W], own: true },
  forseti: { name: "Forseti", role: "영향 차량 판정", box: [E, 382, W], own: true },
  packets: { name: "통신 캡처", role: "pcap", box: [A, 566, W] },
  huginn: { name: "Huginn", role: "선언에 없는 통신 찾기", box: [B, 566, W], own: true },
  idavoll: { name: "Idavoll", role: "3D로 재생", box: [E, 566, W], own: true },
};

export const WAYS: Record<WayId, Way> = {
  browse: { title: "설비 유형 읽기", joins: ["server", "mimir"], over: "OPC UA", gates: ["E01"], paths: ["M198 53H256"], label: ["유형", 227, 47] },
  schema: { title: "정의 제안", joins: ["mimir", "bifrost"], files: true, over: "정의 파일(JSON)", gates: ["E01"], paths: ["M325 30V14H713V28"], label: ["정의 제안", 519, 10] },
  snapshot: { title: "해석한 스냅샷", joins: ["mimir", "tyr"], files: true, over: "스냅샷 묶음", gates: ["E02"], paths: ["M392 53H450"], label: ["스냅샷", 421, 47] },
  submit: { title: "매핑 제출", joins: ["tyr", "bifrost"], files: true, over: "제출 묶음", gates: ["E02"], paths: ["M586 53H644"], label: ["제출", 615, 47] },
  release: { title: "승인된 릴리스", joins: ["bifrost", "release"], files: true, over: "서명된 레지스트리", gates: ["E11", "E12"], scene: "definition", paths: ["M713 76V102"] },
  policy: { title: "통신 정책", joins: ["bifrost", "policy", "huginn"], files: true, over: "정책 파일(YAML)", gates: ["E10", "E22"], scene: "communication", paths: ["M780 53H901V102"] },
  permit: { title: "작업 허가와 공동 서명", joins: ["sindri", "controller"], files: true, over: "서명 봉투(DSSE)", gates: ["E15", "E25"], scene: "write", paths: ["M131 256V238"] },
  command: { title: "서명된 명령", joins: ["controller", "commands", "heimdall"], over: "MQTT", gates: ["E15", "E25"], scene: "write", paths: ["M198 213H256", "M392 213H450"], label: ["명령", 421, 207] },
  saga: { title: "레시피 명령", joins: ["hermod", "commands", "heimdall"], over: "MQTT(Sparkplug NCMD)", gates: ["E05", "E27"], scene: "hold", paths: ["M325 256V238", "M392 213H450"] },
  ledger: { title: "명령 원장", joins: ["heimdall", "ledger"], files: true, over: "해시로 이은 기록", gates: ["E15", "E25"], scene: "write", paths: ["M519 236V254"] },
  write: { title: "확인된 명령만 쓰기", joins: ["heimdall", "plant"], over: "OPC UA", gates: ["E15", "E25", "E27"], scene: "write", paths: ["M586 213H644"], label: ["쓰기", 615, 207] },
  events: { title: "레시피 적용 결과", joins: ["hermod", "twin"], over: "MQTT, 놓친 것은 HTTP", gates: ["E07", "E08", "E12"], paths: ["M325 302V318H880V238"], label: ["적용 결과", 760, 313] },
  watch: { title: "보관장 상태 읽기", joins: ["plant", "twin"], over: "OPC UA", gates: ["E23"], scene: "drift", paths: ["M780 213H832"], label: ["읽기", 806, 207] },
  collect: { title: "설비 값 수집", joins: ["plant", "muninn"], over: "OPC UA", gates: ["E03", "E25"], scene: "history", paths: ["M713 236V358H110V380"], label: ["값, 체결 결과", 420, 353] },
  publish: { title: "정의에 맞는 값 전송", joins: ["muninn", "values"], over: "MQTT(Sparkplug B)", gates: ["E03", "E26"], scene: "outage", paths: ["M198 405H256"], label: ["MQTT", 227, 399] },
  bridge: { title: "Kafka로 옮기기", joins: ["values", "bridge", "kafka"], over: "MQTT에서 Kafka로", gates: ["E09", "E25"], scene: "history", paths: ["M392 405H450", "M586 405H644"] },
  confirm: { title: "저장 확인", joins: ["kafka", "confirm", "muninn"], over: "Kafka, MQTT", gates: ["E25", "E26"], scene: "outage", paths: ["M680 428V444H519V472", "M519 520V538H110V430"], label: ["저장된 순번", 160, 533] },
  answer: { title: "AI가 읽는 값", joins: ["values", "vor"], over: "MQTT(구독만)", gates: ["E04"], paths: ["M325 428V472"] },
  judge: { title: "영향 차량 판정", joins: ["kafka", "forseti"], over: "Kafka", gates: ["E09", "E25", "E26"], scene: "verdicts", paths: ["M780 405H832"] },
  occupancy: { title: "차량 출입과 품질 사건", joins: ["sindri", "forseti"], files: true, over: "CloudEvents 파일", gates: ["E14", "E20"], scene: "quality", paths: ["M131 302V334H901V380"], label: ["출입, 품질 사건", 250, 329] },
  history: { title: "원장에 없는 변경 찾기", joins: ["ledger", "kafka", "history"], files: true, over: "원장과 수집한 메시지", gates: ["E21", "E25"], scene: "history", paths: ["M586 279H806V497H782", "M713 428V472"] },
  capture: { title: "통신 해독", joins: ["packets", "huginn"], files: true, over: "pcap", gates: ["E10", "E22"], scene: "communication", paths: ["M198 589H256"] },
  verdict: { title: "판정 기록", joins: ["forseti", "idavoll"], files: true, over: "녹화 폴더", gates: ["E20", "E25", "E26"], scene: "verdicts", paths: ["M901 428V564"] },
  finding: { title: "대조 기록", joins: ["huginn", "idavoll"], files: true, over: "녹화 폴더", gates: ["E22"], scene: "communication", paths: ["M392 589H832"], label: ["대조 결과", 612, 583] },
  difference: { title: "차이 기록", joins: ["twin", "idavoll"], files: true, over: "녹화 폴더", gates: ["E23"], scene: "drift", paths: ["M968 213H982V589H970"] },
};
export const WAY_IDS = Object.keys(WAYS) as WayId[];

const REPOSITORY = "https://github.com/yggdrasil-iiot/yggdrasil-integration";
/** The parts of the README of yggdrasil-integration. E01 to E10 are gates of the products, which E12 runs together. */
const PLACES: Record<string, string> = {
  E11: "e11-서명된-시험-자료", E12: "e12-릴리스-후보-e01e11-고정-조합-실행", E14: "e14-실행-시스템-기록과-영향-판정", E15: "e15-작업지시와-설비-명령", E18: "e18-보관장에서-의장까지-승인된-설비와-3d-장면",
  E20: "e20-프레스에서-의장까지-한-번의-실행", E21: "e21-태그-하나의-읽기와-쓰기-이력", E22: "e22-선언하지-않은-상대의-쓰기", E23: "e23-트윈과-다른-보관장", E25: "e25-명령-차단에서-차량-판정까지", E26: "e26-끊긴-통신과-멈춘-수집기", E27: "e27-답이-오지-않은-명령과-되돌린-설정값",
};
export const gateLink = (gate: string): string => `${REPOSITORY}#${PLACES[gate] ?? PLACES.E12}`;

/** What is open in the panel: a way, a service, or nothing yet. */
export type Open = { way: WayId } | { service: ServiceId } | null;
/** They read the release, each with code of its own. The picture names them in the box of the release instead of drawing a line to each. */
export const READERS: ServiceId[] = ["heimdall", "muninn", "hermod", "sindri", "forseti", "twin", "vor", "idavoll"];
/** The ways to and from a service. */
export const waysOf = (id: ServiceId): WayId[] => WAY_IDS.filter((w) => WAYS[w].joins.includes(id) || (w === "release" && READERS.includes(id)));
export const litBy = (open: Open): WayId[] => (!open ? WAY_IDS : "way" in open ? [open.way] : waysOf(open.service));
export const namesOf = (id: WayId): string => WAYS[id].joins.map((s) => SERVICES[s].name).join(id === "history" ? " · " : " → ");

const HEIGHT = 46;
const SVG = "http://www.w3.org/2000/svg";
function shape(tag: string, attributes: Record<string, string | number>, ...children: (Node | string)[]): SVGElement {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, String(v));
  e.append(...children);
  return e;
}
function pressable(e: SVGElement, label: string, act: () => void): SVGElement {
  for (const [k, v] of Object.entries({ role: "button", tabindex: "0", "aria-label": label })) e.setAttribute(k, v);
  e.addEventListener("click", (event) => { event.stopPropagation(); act(); });
  e.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    act();
  });
  return e;
}

/** The picture and its panel. goTo: opens a scene of the viewer. */
export class ServiceMap {
  private open: Open = null;
  private ways = new Map<WayId, SVGElement>();
  private boxes = new Map<ServiceId, SVGElement>();

  constructor(host: HTMLElement, private panel: HTMLElement, private lead: string, private goTo: (id: SceneId) => Node) {
    const arrow = shape("marker", { id: "map-end", viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 8, markerHeight: 8, markerUnits: "userSpaceOnUse", orient: "auto" }, shape("path", { d: "M0 0L8 4L0 8z" }));
    const svg = shape("svg", { viewBox: "0 0 992 624", role: "group", "aria-label": "서비스 연동도" }, shape("defs", {}, arrow),
      ...([["정의", 57], ["명령", 217], ["수집", 409], ["대조", 593]] as const).map(([lane, y]) => shape("text", { x: 14, y, class: "lane" }, lane)));
    for (const id of WAY_IDS) {
      const { paths, label, files, title } = WAYS[id];
      const group = shape("g", { class: files ? "way files" : "way" }, ...paths.flatMap((d) => [shape("path", { d, class: "reach" }), shape("path", { d, class: "line", "marker-end": "url(#map-end)" })]));
      if (label) group.append(shape("text", { x: label[1], y: label[2], "text-anchor": "middle" }, label[0]));
      this.ways.set(id, pressable(group, `${title}: ${namesOf(id)}`, () => this.show({ way: id })));
      svg.append(group);
    }
    for (const [id, { name, role, box: [x, y, width], own }] of Object.entries(SERVICES) as [ServiceId, Service][]) {
      const group = shape("g", { class: own ? "service own" : "service" }, shape("rect", { x, y, width, height: HEIGHT }), shape("text", { x: x + 10, y: y + 19, class: "name" }, name), shape("text", { x: x + 10, y: y + 36, class: "role" }, role));
      this.boxes.set(id, pressable(group, `${name}, ${role}`, () => this.show({ service: id })));
      svg.append(group);
    }
    svg.addEventListener("click", () => this.show(null));
    const head = node("div", "", "head");
    const key = node("p", "", "key");
    key.append(node("span", "네트워크", "network"), node("span", "파일", "files"), node("span", "Yggdrasil 제품", "own"));
    head.append(node("h2", "서비스 연동도"), key);
    host.replaceChildren(head, svg);
    this.show(null);
  }

  show(open: Open): void {
    this.open = open;
    const lit = new Set(litBy(open));
    const joined = new Set([...lit].flatMap((id) => WAYS[id].joins));
    for (const [id, e] of this.ways) {
      e.toggleAttribute("data-lit", Boolean(open) && lit.has(id));
      e.toggleAttribute("data-dim", !lit.has(id));
      e.setAttribute("aria-pressed", String(Boolean(open) && "way" in open! && open.way === id));
    }
    for (const [id, e] of this.boxes) {
      e.toggleAttribute("data-dim", Boolean(open) && !joined.has(id));
      e.toggleAttribute("data-lit", Boolean(open) && "service" in open! && open.service === id);
      e.setAttribute("aria-pressed", String(Boolean(open) && "service" in open! && open.service === id));
    }
    this.draw();
  }

  private draw(): void {
    const { open } = this;
    const back = button("back", () => this.show(null), "‹ 연결 전체", "link");
    if (open && "way" in open) {
      const { title, over, gates, scene } = WAYS[open.way];
      const { carries, checked, refused } = text[open.way];
      const facts = list([["오가는 것", carries], ["방식", over], ["검사", checked], ...(refused ? [["어긋나면", refused] as [string, string]] : [])]);
      const proof = node("dd", "", "gates");
      proof.append(...gates.map((gate) => Object.assign(node("a", gate), { href: gateLink(gate), target: "_blank", rel: "noreferrer" })));
      facts.append(node("dt", "확인한 게이트"), proof);
      const rest = scene ? [node("h3", "3D로 보기"), this.goTo(scene)] : [];
      return redraw(this.panel, back, node("p", namesOf(open.way), "about"), node("h2", title), facts, ...rest);
    }
    const some = open ? waysOf(open.service) : WAY_IDS;
    const all = node("ul", "", "ways");
    all.append(...some.map((id) => {
      const item = node("li");
      const line = button(id, () => this.show({ way: id }));
      line.append(node("b", WAYS[id].title), node("small", namesOf(id)));
      item.append(line);
      return item;
    }));
    if (open) {
      const { name, role } = SERVICES[open.service];
      return redraw(this.panel, back, node("h2", name), node("p", role), node("h3", `이어진 연결 ${some.length}개`), all);
    }
    redraw(this.panel, node("h2", "서비스가 이어지는 방법"), node("p", this.lead), node("h3", `연결 ${some.length}개`), all);
  }
}
