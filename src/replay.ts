// Plays recorded events back. Verdicts are read from the record: nothing here decides which car is affected.

import type { Hold, Put, Read, Step, Target } from "./hold";

export type Mode = "observed" | "hindsight";

export interface Revision {
  revision: number; kind: string; status: string; stationRef: string; equipmentRef: string;
  detectedAt: number; suspectFrom: number; suspectTo: number | null;
}
export interface Verdict { incidentId: string; revision: number; status: string; reason: string; basis: string[]; runId?: string; ordinal?: number; works?: Cited[] }
/** The work record that a verdict cites, found by its digest. ran: when each machine was active in that visit, and how many periods were seen. */
export interface Cited {
  visit: string; revision: number; status: string; sha256: string; file: string; line: number;
  /** What Forseti found wanting in it. */
  lacks?: string[];
  ran: { equipment: string; intervals: [number, number][]; observed: number; missing: number }[];
}
interface Named { id: string; version: string; sha256: string; file: string }
/** The run that computed the verdicts: what it judged with, and what it read, as its lineage says. */
export interface Judging {
  engine: string; definitions: (Named & { equipment: string })[]; rules: Named[]; release: Named;
  head: { stream: string; version: number; sha256: string; file: string; signers: string[] };
  /** messages: how many of each topic. They were read for the whole run, not for one verdict. */
  captured: { messages: Record<string, number>; sha256: string; file: string };
}
/** What was signed. orderId: the work order its permit names, or null when it carries none. */
export interface Proposal { device: string; value: string; signers: string[]; orderId: string | null }
/** A line Heimdall wrote in its ledger. */
export interface Answer { phase: string; outcome: string; reason: string | null }
export interface Permit { orderId: string; equipment: string; joiningProcessId: string }
/** A tag as the release defines it. judged: the release says that a command changes it, so each of its changes is looked for in the ledger. */
export interface TagDefinition { device: string; metric: string; valueType: string; release: string; judged: boolean }
/** A value that was read first at that time. */
export interface TagReading { value?: string; statusCode: number }
export interface TagCommand { cmdId: string; requested?: string; outcome: string; reason?: string; before?: string; after?: string }
/** What Bifrost's tag history says of a change to a judged tag. It was written after the run. */
export interface TagVerdict { verdict: "explained" | "not-in-ledger" | "undecided"; cmdId?: string; reason?: string }
export interface TagChange extends Partial<TagVerdict> { from: string; to: string; after: string; observedGap: boolean }
/** One tightening, as the tool told it. low and high: the limits it was held to. */
export interface Tightening { number: number; unit: string; joint: string; program: string; tool: string; torque: number; low: number; high: number; evaluation: "missing" | "undefined" | "ok" | "not-ok" | "not-decidable" }
/** The visit that Forseti gave a tightening to, or why it gave it to none. */
export interface Attribution { state: "attributed" | "unattributed"; reason: string | null; visit: string | null }
/** One reading of a tool. reader: the process that read it, which numbers its readings from 0. late: it was kept and sent again, for the connection was gone. last: the capture has none after it. */
export interface Reading { reader: number; number: number; running: boolean; late?: true; last?: true }
/** What the gate did to the connection or to the reader. */
export interface ReaderChange { what: "cut" | "restored" | "killed" | "startedAgain" }
/** What was built and painted. A part that the record does not tell is left out. */
export interface Body { model?: string; colour?: string }
/** Work with a place and a start. used and made name coils, panels, lots, batches of paint and bodies. */
export interface Work { station: string; from: number; to: number; used: string[]; made: string[]; colour?: string }
/** A time in which a robot reported that it was running. */
export interface Run { device: string; from: number; to: number }
/** What Huginn was given: a capture, and the policy made from a release. */
export interface Captured { address: string; release: string; captureSha256: string; packets: number; conversations: number; observations: number; undecidable: number }
/** A request on the wire. declared: whether the policy allows it, as Huginn found. declaredAs: the peer that has this address in the policy. */
export interface Seen { from: string; declaredAs: string | null; access: string; object: string; declared: boolean; severity: string | null }
/** What the twin expects of the body store, by equipment. */
export interface Expected { capacity: Record<string, number>; blocked: string[] }
export interface Difference { equipment: string; kind: string; expected: string; observed: string; action: string }
/** available: whether the twin could read the store. Without that, no difference means nothing. */
export interface Compared { available: boolean; blocked: string[]; findings: Difference[] }
/** Where a record comes from, as its manifest says: the gate that made it, and the commit of each product in it. */
export interface Origins { repository: string; gate?: string; commit?: string; commits?: Record<string, string>; synthetic: boolean }
/** Where an event comes from in the record. */
export interface Origin { file: string; line: number }
interface Base { subject: string; at: number; known: number; origin: Origin }
export type ReplayEvent = Base & (
  | { kind: "visit.arrived"; data: { station: string; arrivalEventId: string } }
  | { kind: "visit.departed"; data: { station: string; arrivalEventId: string } }
  | { kind: "incident.revised"; data: Revision }
  | { kind: "verdict.recorded"; data: Verdict }
  | { kind: "run.completed"; data: Judging }
  | { kind: "permit.issued"; data: Permit }
  | { kind: "command.proposed"; data: Proposal }
  | { kind: "command.recorded"; data: Answer }
  | { kind: "body.built"; data: { model: string } }
  | { kind: "body.painted"; data: { colour: string } }
  | { kind: "work.recorded"; data: { station: string; startedAt: string; used: string[]; made: string[]; colour?: string } }
  | { kind: "robot.ran"; data: { startedAt: string } }
  | { kind: "weld.recorded"; data: { arrivalEventId: string; robot: string; program: string; ok: boolean } }
  | { kind: "robots.compared"; data: { arrivalEventId: string; robots: Record<string, string> } }
  | { kind: "tag.defined"; data: TagDefinition }
  | { kind: "tag.read"; data: TagReading }
  | { kind: "tag.commanded"; data: TagCommand }
  | { kind: "tag.changed"; data: TagChange }
  | { kind: "tag.judged"; data: TagVerdict }
  | { kind: "tightening.recorded"; data: Tightening }
  | { kind: "tightening.attributed"; data: Attribution }
  | { kind: "signal.received"; data: Reading }
  | { kind: "reader.changed"; data: ReaderChange }
  | { kind: "traffic.captured"; data: Captured }
  | { kind: "traffic.seen"; data: Seen }
  | { kind: "store.expected"; data: Expected }
  | { kind: "store.changed"; data: { name: string; value: boolean | number } }
  | { kind: "store.compared"; data: Compared }
  | { kind: "mixer.read"; data: Read }
  | { kind: "gate.did"; data: { what: string } }
  | { kind: "saga.read"; data: { steps: Step[] } }
  | { kind: "attempt.sent"; data: { target: Target; value: number; prior: number; attempt: number } }
  | { kind: "attempt.closed"; data: { state: string } }
  | { kind: "attempt.late"; data: { ok: boolean } }
  | { kind: "attempt.resolved"; data: { outcome: string; evidence: string } }
  | { kind: "setpoint.recorded"; data: Put }
  | { kind: "setpoint.restored"; data: Put }
  | { kind: "step.compensated"; data: { outcome: string } }
  | { kind: "part.received"; data: { parts: string[] } }
  | { kind: "part.installed"; data: { station: string; startedAt: string; parts: string[] } }
  | { kind: "part.removed"; data: { station: string; startedAt: string; parts: string[] } }
  | { kind: "unit.inspected"; data: { station: string; startedAt: string; results: Finding[] } }
  | { kind: "unit.repaired"; data: { station: string; startedAt: string; repaired: string[] } }
  | { kind: "unit.shipped"; data: object }
  | { kind: "release.answered"; data: { why: string; of?: string; under?: string } }
  | { kind: "body.coated"; data: { station: string; startedAt: string; layer: string; colour: string; batches: string[]; reason?: string } }
  | { kind: "paint.answered"; data: { why: string; of?: string; under?: string } }
  | { kind: "batch.answered"; data: { sure: string[]; maybe: string[] } }
  | { kind: "origin.answered"; data: { sure: string[]; maybe: string[] } }
  | { kind: "went.answered"; data: { parts: string[]; sure: string[]; maybe: string[] } }
  | { kind: "hold.answered"; data: Omit<HoldAnswer, "incident" | "at" | "origin"> }
  | { kind: "identity.read"; data: { carrier: string; recorded: string } }
  | { kind: "carrier.corrected"; data: { carrier: string } }
  | { kind: "lane.asked"; data: { from: string; units: string[] } }
  | { kind: "record.ended"; data: object });

/** Parts that were put on a car or a door, or taken off it, all in one piece of work. */
export interface PartChange { on: boolean; parent: string; parts: string[]; station: string; from: number; at: number; origin: Origin }
/** What Sindri answered when it was asked which cars an incident concerns. sure and maybe: cars whose parts were worked on. seen: cars that stood there. holding: cars that have a part which was made there. cleared: those of them that were found good. shipped: those that have left. spared: those of which Forseti said that the robot did not work on them. */
export interface HoldAnswer { incident: string; at: number; spared?: string[]; sure?: string[]; maybe?: string[]; seen?: string[]; holding?: string[]; cleared?: string[]; shipped?: string[]; origin: Origin }

/** One result of an inspection. conforms is what the record says; min and max are the limits that it was held to. */
export interface Finding { of: string; conforms: boolean; value?: number; uom?: string; min?: number; max?: number }
/** Work on a finished car: an inspection with its results, or a repair with what was repaired. */
export interface Check { unit: string; station: string; from: number; at: number; results?: Finding[]; repaired?: string[]; origin: Origin }
/** One coat of a layer. reason: why it was applied again. */
export interface Coat { unit: string; layer: string; colour: string; batches: string[]; reason?: string; station: string; from: number; at: number; origin: Origin }
/** What Sindri answered when it was asked what the paint of a body lacks. of: the layer or the characteristic. under: the layer below it. */
export interface PaintAnswer { unit: string; at: number; why: string; of?: string; under?: string; origin: Origin }
/** What Sindri answered when it was asked which bodies a batch of paint is on, or which cars another material went into. */
export interface BatchAnswer { batch: string; at: number; sure: string[]; maybe: string[]; origin: Origin }
/** What Sindri answered when it was asked what a body was made of: coils, lots, panels and parts. */
export interface OriginAnswer { unit: string; at: number; sure: string[]; maybe: string[]; origin: Origin }
/** What Sindri answered when it was asked where a coil, a lot or a panel went. */
export interface WentAnswer { thing: string; at: number; parts: string[]; sure: string[]; maybe: string[]; origin: Origin }
/** What Sindri answered when it was asked whether a car may leave. of: the characteristic, the layer or the incident. under: the layer below it. */
export interface ReleaseAnswer { unit: string; at: number; why: string; of?: string; under?: string; origin: Origin }

/** A body that was read on a skid on which Sindri knew another one. */
export interface Misread { unit: string; carrier: string; recorded: string; at: number; origin: Origin }
/** The gate asked which bodies were in a lane at any time of a period. */
export interface LaneAnswer { station: string; from: number; to: number; units: string[]; origin: Origin }

/** What a robot reported of one weld on a visit. */
export interface Weld { unit: string; visit: string; robot: string; program: string; ok: boolean; at: number; origin: Origin }
/** What the gate found when it compared the welds of a visit with the permits, by robot: as-permitted or another word. */
export interface Compare { unit: string; visit: string; robots: Record<string, string>; at: number; origin: Origin }

export interface Visit { id: string; unit: string; station: string; enter: number; leave: number | null; origin: Origin; left?: Origin }
export interface Command extends Proposal { id: string; sent: number; answers: (Answer & { at: number; origin: Origin })[] }
/** What the record says of one tag, each list in the order in which it became known. */
export interface Tag extends TagDefinition {
  readings: (TagReading & { at: number })[]; commands: (TagCommand & { at: number })[]; changes: (TagChange & { at: number; origin: Origin })[];
}
export interface State {
  visits: Map<string, Visit>;
  incidents: Map<string, (Revision & { known: number; origin: Origin })[]>;
  /** By incident, then by unit. */
  verdicts: Map<string, Map<string, Verdict & { origin: Origin }>>;
  /** Every verdict on a car, by incident and unit, in the order in which they arrived. The last one is the one in verdicts. */
  rulings: Map<string, (Verdict & { known: number; origin: Origin })[]>;
  /** By run. */
  judgings: Map<string, Judging & { at: number; origin: Origin }>;
  /** In the order in which they were sent. */
  commands: Map<string, Command>;
  permits: (Permit & { unit: string; at: number; origin: Origin })[];
  /** By unit. */
  bodies: Map<string, Body>;
  works: Work[];
  runs: Run[];
  /** By node id. */
  tags: Map<string, Tag>;
  /** In the order in which they arrived. given: what Forseti said of it, once it did. */
  tightenings: (Tightening & { id: string; at: number; origin: Origin; given?: Attribution & { origin: Origin } })[];
  /** Of the one tool that the record follows. readings: in the order in which they arrived. */
  signal: { readings: (Reading & { at: number; known: number; origin: Origin })[]; changes: (ReaderChange & { at: number })[] };
  traffic: { captured: Captured | null; seen: (Seen & { at: number; origin: Origin })[] };
  /** blocked: the lanes that are blocked, which the twin knows only once it read them. */
  twin: { expected: Expected | null; blocked: Set<string>; answers: (Compared & { at: number; origin: Origin })[] };
  hold: Hold;
  /** numbers: the part number of each part. changes and answers: in the order in which they were recorded. */
  fitting: { numbers: Map<string, string>; changes: PartChange[]; answers: HoldAnswer[] };
  /** At the end of the line, each list in the order in which it was recorded. shipped: by unit. */
  ending: { checks: Check[]; shipped: Map<string, { at: number; origin: Origin }>; answers: ReleaseAnswer[] };
  /** On the paint line, each list in the order in which it was recorded. */
  painting: { coats: Coat[]; answers: PaintAnswer[]; batches: BatchAnswer[] };
  /** In the body shop, each list in the order in which it was recorded. */
  making: { origins: OriginAnswer[]; went: WentAnswer[] };
  /** In the framing cell, each list in the order in which it was recorded. */
  welding: { welds: Weld[]; compared: Compare[] };
  /** In the crowded store, each list in the order in which it was recorded. corrected: the skid that a body was put on in the record. */
  skids: { misread: Misread[]; corrected: { unit: string; carrier: string; at: number; origin: Origin }[]; asked: LaneAnswer[] };
}

/** fraction is 0 in a visit. Between two visits it runs from 0 to 1, and the place is an estimate, not a record. */
export interface CarAt { unit: string; station: string; next: string | null; fraction: number }

const TYPE = /^yggdrasil\.(?:forseti\.(visit\.arrived|visit\.departed|incident\.revised|verdict\.recorded|run\.completed|tightening\.attributed|weld\.recorded)|muninn\.(tightening\.recorded|signal\.received)|sindri\.(visit\.arrived|visit\.departed|incident\.revised|work\.recorded|permit\.issued|body\.built|body\.painted|body\.coated|paint\.answered|batch\.answered|origin\.answered|went\.answered|part\.(?:received|installed|removed)|hold\.answered|unit\.(?:inspected|repaired|shipped)|release\.answered|identity\.read|carrier\.corrected)|resequence-twin-lab\.(visit\.arrived|visit\.departed|store\.expected|store\.compared)|hermod\.(attempt\.(?:sent|closed|late|resolved)|setpoint\.restored|step\.compensated)|bifrost\.(command\.proposed|command\.recorded|setpoint\.recorded|tag\.(?:defined|read|commanded|changed|judged))|integration\.(mixer\.read|gate\.did|saga\.read|robot\.ran|robots\.compared|reader\.changed|traffic\.captured|traffic\.seen|store\.changed|lane\.asked|record\.ended))\.v1$/;

/** The event numbered n, from 1. */
export function readEvent(record: object, n: number): ReplayEvent {
  const e = record as Record<string, string> & { sourceline: number; data: never };
  const kind = TYPE.exec(e.type!)?.slice(1).find(Boolean);
  const [at, known] = [Date.parse(e.time!), Date.parse(e.knownat!)];
  if (e.specversion !== "1.0" || !kind || !(at <= known)) throw new Error(`재생 기록 ${n}번째 줄을 읽을 수 없습니다.`);
  return { kind, subject: e.subject, at, known, origin: { file: e.sourcefile, line: e.sourceline }, data: e.data } as ReplayEvent;
}

export const parseEvents = (text: string): ReplayEvent[] => readEvents(text.split("\n").filter(Boolean).map((line) => JSON.parse(line) as object));

export function readEvents(records: object[]): ReplayEvent[] {
  const events = records.map((e, i) => readEvent(e, i + 1));
  if (!events.length || events.some((e, i) => i && e.known < events[i - 1]!.known)) throw new Error("재생 기록의 순서가 맞지 않습니다.");
  return events;
}

export const emptyState = (): State => ({ visits: new Map(), incidents: new Map(), verdicts: new Map(), rulings: new Map(), judgings: new Map(), commands: new Map(), permits: [], bodies: new Map(), works: [], runs: [], tags: new Map(), tightenings: [],
  signal: { readings: [], changes: [] }, traffic: { captured: null, seen: [] }, twin: { expected: null, blocked: new Set(), answers: [] },
  hold: { reads: [], steps: [], did: [], attempts: [], recorded: [], restored: [], compensated: [] }, fitting: { numbers: new Map(), changes: [], answers: [] },
  ending: { checks: [], shipped: new Map(), answers: [] },
  painting: { coats: [], answers: [], batches: [] }, making: { origins: [], went: [] }, welding: { welds: [], compared: [] }, skids: { misread: [], corrected: [], asked: [] } });

export const rulingKey = (incident: string, unit: string): string => `${incident} ${unit}`;

export function apply(state: State, e: ReplayEvent): void {
  if (e.kind === "visit.arrived") {
    state.visits.set(e.data.arrivalEventId, { id: e.data.arrivalEventId, unit: e.subject, station: e.data.station, enter: e.at, leave: null, origin: e.origin });
  } else if (e.kind === "visit.departed") {
    const visit = state.visits.get(e.data.arrivalEventId);
    if (!visit) throw new Error(`도착 기록이 없는 출발입니다: ${e.data.arrivalEventId}`);
    state.visits.set(visit.id, { ...visit, leave: e.at, left: e.origin });
  } else if (e.kind === "incident.revised") {
    state.incidents.set(e.subject, [...(state.incidents.get(e.subject) ?? []), { ...e.data, known: e.known, origin: e.origin }]);
  } else if (e.kind === "run.completed") {
    state.judgings.set(e.subject, { ...e.data, at: e.at, origin: e.origin });
  } else if (e.kind === "permit.issued") {
    state.permits = [...state.permits, { ...e.data, unit: e.subject, at: e.at, origin: e.origin }];
  } else if (e.kind === "command.proposed") {
    state.commands.set(e.subject, { ...e.data, id: e.subject, sent: e.at, answers: [] });
  } else if (e.kind === "command.recorded") {
    const command = state.commands.get(e.subject);
    if (!command) throw new Error(`보낸 기록이 없는 명령입니다: ${e.subject}`);
    state.commands.set(command.id, { ...command, answers: [...command.answers, { ...e.data, at: e.at, origin: e.origin }] });
  } else if (e.kind === "body.built" || e.kind === "body.painted") {
    state.bodies.set(e.subject, { ...state.bodies.get(e.subject), ...e.data });
  } else if (e.kind === "work.recorded") {
    const { startedAt, ...work } = e.data;
    state.works = [...state.works, { ...work, from: Date.parse(startedAt), to: e.at }];
  } else if (e.kind === "robot.ran") {
    state.runs = [...state.runs, { device: e.subject, from: Date.parse(e.data.startedAt), to: e.at }];
  } else if (e.kind === "tag.defined") {
    state.tags.set(e.subject, { ...e.data, readings: [], commands: [], changes: [] });
  } else if (e.kind === "tag.read" || e.kind === "tag.commanded" || e.kind === "tag.changed") {
    const tag = state.tags.get(e.subject);
    if (!tag) throw new Error(`정의가 없는 태그입니다: ${e.subject}`);
    const list = ({ "tag.read": "readings", "tag.commanded": "commands", "tag.changed": "changes" } as const)[e.kind];
    state.tags.set(e.subject, { ...tag, [list]: [...tag[list], { ...e.data, at: e.at, origin: e.origin }] });
  } else if (e.kind === "tag.judged") {
    const tag = state.tags.get(e.subject);
    if (!tag?.changes.some((c) => c.at === e.at)) throw new Error(`판정한 변경이 기록에 없습니다: ${e.subject}`);
    state.tags.set(e.subject, { ...tag, changes: tag.changes.map((c) => (c.at === e.at ? { ...c, ...e.data } : c)) });
  } else if (e.kind === "tightening.recorded") {
    state.tightenings = [...state.tightenings, { ...e.data, id: e.subject, at: e.at, origin: e.origin }];
  } else if (e.kind === "tightening.attributed") {
    if (!state.tightenings.some((t) => t.id === e.subject)) throw new Error(`기록에 없는 체결입니다: ${e.subject}`);
    state.tightenings = state.tightenings.map((t) => (t.id === e.subject ? { ...t, given: { ...e.data, origin: e.origin } } : t));
  } else if (e.kind === "signal.received") {
    state.signal = { ...state.signal, readings: [...state.signal.readings, { ...e.data, at: e.at, known: e.known, origin: e.origin }] };
  } else if (e.kind === "reader.changed") {
    state.signal = { ...state.signal, changes: [...state.signal.changes, { ...e.data, at: e.at }] };
  } else if (e.kind === "traffic.captured") {
    state.traffic = { ...state.traffic, captured: e.data };
  } else if (e.kind === "traffic.seen") {
    state.traffic = { ...state.traffic, seen: [...state.traffic.seen, { ...e.data, at: e.at, origin: e.origin }] };
  } else if (e.kind === "store.expected") {
    state.twin = { ...state.twin, expected: e.data };
  } else if (e.kind === "store.changed") {
    if (e.data.name !== "blocked") throw new Error(`이 재생기가 모르는 변경입니다: ${e.data.name}`);
    const others = [...state.twin.blocked].filter((id) => id !== e.subject);
    state.twin = { ...state.twin, blocked: new Set(e.data.value ? [...others, e.subject] : others) };
  } else if (e.kind === "store.compared") {
    state.twin = { ...state.twin, answers: [...state.twin.answers, { ...e.data, at: e.at, origin: e.origin }] };
  } else if (e.kind === "mixer.read" || e.kind === "gate.did" || e.kind === "saga.read" || e.kind === "setpoint.recorded" || e.kind === "setpoint.restored" || e.kind === "step.compensated" || e.kind === "attempt.sent") {
    const list = ({ "mixer.read": "reads", "gate.did": "did", "saga.read": "steps", "setpoint.recorded": "recorded", "setpoint.restored": "restored", "step.compensated": "compensated", "attempt.sent": "attempts" } as const)[e.kind];
    state.hold = { ...state.hold, [list]: [...state.hold[list], { ...e.data, ...(e.kind === "step.compensated" ? { step: e.subject } : { id: e.subject }), at: e.at, origin: e.origin }] };
  } else if (e.kind === "attempt.closed" || e.kind === "attempt.late" || e.kind === "attempt.resolved") {
    if (!state.hold.attempts.some((a) => a.id === e.subject)) throw new Error(`보낸 기록이 없는 명령입니다: ${e.subject}`);
    const part = e.kind.slice("attempt.".length);
    state.hold = { ...state.hold, attempts: state.hold.attempts.map((a) => (a.id === e.subject ? { ...a, [part]: { ...e.data, at: e.at, origin: e.origin } } : a)) };
  } else if (e.kind === "part.received") {
    state.fitting = { ...state.fitting, numbers: new Map([...state.fitting.numbers, ...e.data.parts.map((p) => [p, e.subject] as const)]) };
  } else if (e.kind === "part.installed" || e.kind === "part.removed") {
    const { startedAt, ...work } = e.data;
    for (const part of work.parts) if (!state.fitting.numbers.has(part)) throw new Error(`들어온 기록이 없는 부품입니다: ${part}`);
    state.fitting = { ...state.fitting, changes: [...state.fitting.changes, { ...work, on: e.kind === "part.installed", parent: e.subject, from: Date.parse(startedAt), at: e.at, origin: e.origin }] };
  } else if (e.kind === "hold.answered") {
    state.fitting = { ...state.fitting, answers: [...state.fitting.answers, { ...e.data, incident: e.subject, at: e.at, origin: e.origin }] };
  } else if (e.kind === "unit.inspected" || e.kind === "unit.repaired") {
    const { startedAt, ...work } = e.data;
    state.ending = { ...state.ending, checks: [...state.ending.checks, { ...work, unit: e.subject, from: Date.parse(startedAt), at: e.at, origin: e.origin }] };
  } else if (e.kind === "unit.shipped") {
    state.ending = { ...state.ending, shipped: new Map(state.ending.shipped).set(e.subject, { at: e.at, origin: e.origin }) };
  } else if (e.kind === "release.answered") {
    state.ending = { ...state.ending, answers: [...state.ending.answers, { ...e.data, unit: e.subject, at: e.at, origin: e.origin }] };
  } else if (e.kind === "body.coated") {
    const { startedAt, ...work } = e.data;
    state.painting = { ...state.painting, coats: [...state.painting.coats, { ...work, unit: e.subject, from: Date.parse(startedAt), at: e.at, origin: e.origin }] };
  } else if (e.kind === "paint.answered") {
    state.painting = { ...state.painting, answers: [...state.painting.answers, { ...e.data, unit: e.subject, at: e.at, origin: e.origin }] };
  } else if (e.kind === "batch.answered") {
    state.painting = { ...state.painting, batches: [...state.painting.batches, { ...e.data, batch: e.subject, at: e.at, origin: e.origin }] };
  } else if (e.kind === "origin.answered") {
    state.making = { ...state.making, origins: [...state.making.origins, { ...e.data, unit: e.subject, at: e.at, origin: e.origin }] };
  } else if (e.kind === "went.answered") {
    state.making = { ...state.making, went: [...state.making.went, { ...e.data, thing: e.subject, at: e.at, origin: e.origin }] };
  } else if (e.kind === "weld.recorded") {
    const { arrivalEventId: visit, ...weld } = e.data;
    state.welding = { ...state.welding, welds: [...state.welding.welds, { ...weld, visit, unit: e.subject, at: e.at, origin: e.origin }] };
  } else if (e.kind === "robots.compared") {
    state.welding = { ...state.welding, compared: [...state.welding.compared, { visit: e.data.arrivalEventId, robots: e.data.robots, unit: e.subject, at: e.at, origin: e.origin }] };
  } else if (e.kind === "identity.read") {
    state.skids = { ...state.skids, misread: [...state.skids.misread, { ...e.data, unit: e.subject, at: e.at, origin: e.origin }] };
  } else if (e.kind === "carrier.corrected") {
    state.skids = { ...state.skids, corrected: [...state.skids.corrected, { ...e.data, unit: e.subject, at: e.at, origin: e.origin }] };
  } else if (e.kind === "lane.asked") {
    state.skids = { ...state.skids, asked: [...state.skids.asked, { station: e.subject, from: Date.parse(e.data.from), to: e.at, units: e.data.units, origin: e.origin }] };
  } else if (e.kind === "record.ended") {
    // It only says how long the record goes on.
  } else {
    state.verdicts.set(e.data.incidentId, new Map(state.verdicts.get(e.data.incidentId)).set(e.subject, { ...e.data, origin: e.origin }));
    const key = rulingKey(e.data.incidentId, e.subject);
    state.rulings.set(key, [...(state.rulings.get(key) ?? []), { ...e.data, known: e.known, origin: e.origin }]);
  }
}

export function carsAt(visits: Iterable<Visit>, time: number, mode: Mode): CarAt[] {
  const units = new Map<string, Visit[]>();
  for (const v of visits) units.set(v.unit, [...(units.get(v.unit) ?? []), v]);
  const cars: CarAt[] = [];
  for (const [unit, own] of units) {
    own.sort((a, b) => a.enter - b.enter);
    const i = own.findLastIndex((v) => v.enter <= time);
    if (i < 0) continue;
    const [here, next] = [own[i]!, own[i + 1]];
    if (here.leave === null || time < here.leave) cars.push({ unit, station: here.station, next: null, fraction: 0 });
    // Only hindsight knows where a car that left will be seen again.
    else if (mode === "hindsight" && next) cars.push({ unit, station: here.station, next: next.station, fraction: (time - here.leave) / (next.enter - here.leave) });
  }
  return cars;
}

export const STEP = 1000;

/** The events up to a moment. Going forward applies the new ones only; going back starts again. */
class Track {
  private state = emptyState();
  applied = 0;

  constructor(private events: ReplayEvent[], private key: "known" | "at") {}

  upTo(time: number): State {
    if (this.applied && this.events[this.applied - 1]![this.key] > time) [this.state, this.applied] = [emptyState(), 0];
    for (let e; (e = this.events[this.applied]) && e[this.key] <= time; this.applied++) apply(this.state, e);
    return this.state;
  }
}

/** What comes later than this after it happened, such as all that was before the viewer opened, is no news. */
const LAG = 10_000;

/** The replay at a moment. A record that is still being written grows: its events are added as they come, and its end moves on. */
export class Replay {
  readonly from: number;
  to: number;
  readonly all = emptyState();
  private arrived: Track;
  private happened: Track;
  private late = new Map<number, number>();

  /** from: when the record begins, if its first event does not say so. */
  constructor(readonly events: ReplayEvent[], from?: number) {
    // Bodies are built and painted, parts come in, and tags defined and read, long before the first body is seen in the hall.
    const first = events.find((e) => !/^(body|tag|part)\./.test(e.kind)) ?? events[0]!;
    this.from = from ?? (first.kind === "work.recorded" ? Date.parse(first.data.startedAt) : first.at);
    // A whole number of slider steps, so that the slider reaches the last event.
    this.to = this.from + Math.ceil(Math.max(0, (events.at(-1)?.known ?? this.from) - this.from) / STEP) * STEP;
    for (const e of events) apply(this.all, e);
    this.arrived = new Track(events, "known");
    this.happened = new Track([...events].sort((a, b) => a.at - b.at), "at");
  }

  /** now: the time at which it came to the viewer, if it only happened. */
  add(e: ReplayEvent, now = e.at): void {
    if (e.known < (this.events.at(-1)?.known ?? 0)) throw new Error("재생 기록의 순서가 맞지 않습니다.");
    apply(this.all, e);
    this.events.push(e);
    if (now > e.at && now - e.at <= LAG) this.late.set(e.at, now);
    this.happened = new Track([...this.events].sort((a, b) => a.at - b.at), "at");
    this.extend(e.known);
  }

  /** When what happened at that time came to the viewer. In a record that is not written any more that is the same time. */
  cameAt(at: number): number {
    return this.late.get(at) ?? at;
  }

  extend(to: number): void {
    this.to = Math.max(this.to, to);
  }

  /** observed: what had arrived by then. hindsight: everything, with the cars where they were then. Of commands, tags and traffic, hindsight tells what had happened by then, and what was found out about it later. */
  at(time: number, mode: Mode): { state: State; cars: CarAt[]; version: string } {
    if (mode === "hindsight" && !this.all.tags.size && !this.all.traffic.captured && !this.all.signal.readings.length) return { state: this.all, cars: carsAt(this.all.visits.values(), time, mode), version: mode };
    const track = mode === "hindsight" ? this.happened : this.arrived;
    const { incidents, verdicts, rulings, judgings, visits } = this.all;
    const state = mode === "hindsight" ? { ...track.upTo(time), incidents, verdicts, rulings, judgings, visits } : track.upTo(time);
    return { state, cars: carsAt(state.visits.values(), time, mode), version: `${mode} ${track.applied}` };
  }
}

export const lastPart = (path: string): string => path.slice(path.lastIndexOf(":") + 1);
/** UNIT0000000000004 is car 004. */
export const shortName = (unit: string): string => `차량 ${unit.slice(-3)}`;
