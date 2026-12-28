// Reads a usd-binding-report and decides what of it may be shown on a scene.
// It judges nothing itself: the report is written by checker/check_binding.py.

export interface Definition { id: string; version: string; sha256: string }

export interface Finding { code: string; equipmentInstanceId: string | null; primPaths: string[]; detail: string }

export interface Equipment {
  equipmentInstanceId: string;
  primPaths: string[];
  status: string;
  /** Where the approved table puts this equipment, and whether the scene has it there. */
  approvedPrimPath: string | null;
  primStatus: string;
  authoredDefinitions: Definition[] | null;
  currentDefinitions: Definition[];
}

export interface Report {
  sceneSha256: string | null;
  current: Definition | null;
  authoredAgainst: Definition | null;
  head: { headVersion: number; expires: string; checkedAt: string } | null;
  exitCode: 0 | 1 | 2;
  findings: Finding[];
  equipment: Equipment[];
}

/** problem: a finding names it. unknown: it could not be judged. none: it has no definition to compare. */
export type Mark = "match" | "problem" | "unknown" | "none";

export interface Row { equipment: Equipment; mark: Mark; findings: Finding[] }

export interface View {
  /** Why the report must not be drawn on this scene; null when it may be. */
  withheld: "other-scene" | "expired" | "not-judged" | null;
  rows: Row[];
  /** Findings about the scene or the registry as a whole. */
  general: Finding[];
}

const PRIM_STATUSES = ["match", "elsewhere", "not-approved", "missing", "unverifiable"];
const STATUSES = ["match", "definition-changed", "missing", "unresolved", "unverifiable", "no-definition"];

function check(condition: boolean, what: string): asserts condition {
  if (!condition) throw new Error(`판정 파일을 읽을 수 없습니다: ${what}`);
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === "string");
const isDefinition = (v: unknown): v is Definition =>
  isObject(v) && [v.id, v.version, v.sha256].every((s) => typeof s === "string");
const isInstant = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

export function parseReport(text: string): Report {
  let r: unknown;
  try {
    r = JSON.parse(text);
  } catch {
    r = null;
  }
  check(isObject(r) && r.kind === "usd-binding-report", "usd-binding-report 형식이 아님");
  check(r.ruleVersion === "2.1.0", `모르는 규칙 버전 ${String(r.ruleVersion)}`);
  check(r.sceneSha256 === null || typeof r.sceneSha256 === "string", "sceneSha256");
  check(r.current === null || isDefinition(r.current), "current");
  check(r.authoredAgainst === null || isDefinition(r.authoredAgainst), "authoredAgainst");
  check(r.head === null || (isObject(r.head) && typeof r.head.headVersion === "number"
    && isInstant(r.head.expires) && isInstant(r.head.checkedAt)), "head");
  check(r.exitCode === 0 || r.exitCode === 1 || r.exitCode === 2, "exitCode");
  check(Array.isArray(r.findings) && r.findings.every((f) => isObject(f) && typeof f.code === "string"
    && (f.equipmentInstanceId === null || typeof f.equipmentInstanceId === "string")
    && isStrings(f.primPaths) && typeof f.detail === "string"), "findings");
  check(Array.isArray(r.equipment) && r.equipment.every((e) => isObject(e) && typeof e.equipmentInstanceId === "string"
    && isStrings(e.primPaths) && STATUSES.includes(e.status as string) && PRIM_STATUSES.includes(e.primStatus as string)
    && (e.approvedPrimPath === null || typeof e.approvedPrimPath === "string")
    && (e.authoredDefinitions === null || (Array.isArray(e.authoredDefinitions) && e.authoredDefinitions.every(isDefinition)))
    && Array.isArray(e.currentDefinitions) && e.currentDefinitions.every(isDefinition)), "equipment");
  check(r.exitCode !== 0 || r.findings.length === 0, "일치 판정에 지적 사항이 있음");
  return r as unknown as Report;
}

function markOf(equipment: Equipment, findings: Finding[]): Mark {
  if (findings.length > 0) return "problem";
  if (equipment.primStatus === "unverifiable") return "unknown";
  if (equipment.primStatus !== "match") return "problem";
  if (equipment.status === "match") return "match";
  if (equipment.status === "no-definition") return "none";
  return equipment.status === "unverifiable" ? "unknown" : "problem";
}

/** The checker trusts a head only until it expires, so its judgement is not shown after that either. */
export function viewOf(report: Report, sceneSha256: string, now: Date): View {
  const rows = report.equipment.map((equipment) => {
    const findings = report.findings.filter((f) => f.equipmentInstanceId === equipment.equipmentInstanceId);
    return { equipment, findings, mark: markOf(equipment, findings) };
  });
  const withheld = report.sceneSha256 !== sceneSha256 ? "other-scene"
    : report.head === null ? "not-judged"
    : now.getTime() >= Date.parse(report.head.expires) ? "expired"
    : null;
  return { withheld, rows, general: report.findings.filter((f) => f.equipmentInstanceId === null) };
}

/** What the page says first. A passed check is not called a full match when part of the scene could not be drawn. */
export function headline(report: Report, view: View, absent: number): [Mark, string] {
  const problems = view.rows.filter((r) => r.mark === "problem").length;
  if (report.exitCode === 1) return ["problem", problems ? `설비 ${problems}대가 승인된 내용과 다릅니다` : "장면이 승인된 내용과 다릅니다"];
  if (report.exitCode === 2) return ["unknown", "일부를 확인하지 못했습니다"];
  return absent ? ["unknown", "표시 미완료: 검사는 통과했지만 그리지 못한 설비가 있습니다"] : ["match", "비교한 설비가 모두 승인된 내용과 일치합니다"];
}

/** What the page says about several layers of one scene: the worst first, and only once what they have in common. */
export function together(headlines: [Mark, string][]): [Mark, string[]] {
  const order: Mark[] = ["problem", "unknown", "match", "none"];
  const sorted = [...headlines].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  const mark = sorted[0]![0];
  return [mark, [...new Set(sorted.filter(([m]) => mark === "match" || m !== "match").map(([, title]) => title))]];
}

export async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}
