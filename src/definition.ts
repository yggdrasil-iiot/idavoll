// What changed between two approved definitions, as replay/definition.py read it from the releases.

import type { Report } from "./report";
import { type Result, node, redraw } from "./panel";

export interface Change {
  sceneSha256: string;
  releases: { id: string; version: string; publishedAt: string }[];
  changed: {
    equipment: string; definition: string; versions: string[];
    ranges: Record<string, { low: string; high: string }[]>;
    changes: { member: string; field: string; before: string | null; after: string | null; unit: string | null }[];
  }[];
}

const MEMBER: Record<string, string> = { torque: "토크" };
const FIELD: Record<string, string> = { "range.high": "상한", "range.low": "하한" };
const nameOf = (names: Record<string, string>, id: string) => names[id] ?? id;

/** Each range as a bar on one scale, the older one first. */
function bars(versions: string[], ranges: { low: string; high: string }[], unit: string): HTMLElement {
  const [least, most] = [Math.min(...ranges.map((r) => +r.low)), Math.max(...ranges.map((r) => +r.high))];
  const share = (v: number) => (100 * (v - least)) / (most - least);
  const list = node("ul", "", "ranges");
  list.append(...ranges.map(({ low, high }, i) => {
    const item = node("li");
    const bar = node("b");
    const fill = node("i");
    Object.assign(fill.style, { left: `${share(+low)}%`, right: `${100 - share(+high)}%` });
    bar.append(fill);
    item.append(node("span", versions[i]), bar, node("span", `${low}~${high} ${unit}`));
    return item;
  }));
  return list;
}

const PARTICLE: Record<string, string> = { "range.high": "이", "range.low": "이" };

export function definitionResult({ releases, changed }: Change): Result {
  const [c] = changed;
  const [d] = c!.changes;
  const what = `${nameOf(MEMBER, d!.member)} ${nameOf(FIELD, d!.field)}${PARTICLE[d!.field] ?? " 값이"}`;
  return {
    subject: `${c!.definition} ${c!.versions.join(" → ")}`, by: "Bifrost 릴리스", tone: "stop", title: `${what} 바뀌어 설비 ${changed.length}대가 옛 정의에 맞춰져 있습니다`,
    facts: [
      { term: "바뀐 값", value: `${d!.before ?? "없음"} → ${d!.after ?? "없음"} ${d!.unit ?? ""}`, note: `${nameOf(MEMBER, d!.member)} ${nameOf(FIELD, d!.field)}` },
      { term: "옛 정의에 맞춰진 설비", value: changed.map((x) => x.equipment).join(", "), tone: "stop" },
      { term: "비교한 릴리스", value: releases.map((r) => r.version).join(" → "), note: releases.at(-1)!.id },
    ],
  };
}

/** A release that came after the one the scene was made against. null when the check found something, or when it is the same one. */
export function releaseResult({ authoredAgainst: before, current: now, equipment, exitCode }: Report): Result | null {
  if (exitCode !== 0 || !before || !now || before.sha256 === now.sha256) return null;
  const same = equipment.filter((e) => e.status === "match").map((e) => e.equipmentInstanceId);
  return {
    subject: `${now.id} ${before.version} → ${now.version}`, by: "Idavoll 검사기", tone: "pass", title: "새 릴리스에서도 정의는 그대로입니다", text: "장면을 다시 맞출 설비가 없습니다.",
    facts: [
      { term: "장면 작성 기준", value: before.version, note: before.id },
      { term: "검사 당시 릴리스", value: now.version, note: now.id },
      { term: "정의가 같은 설비", value: `${same.length}대`, note: same.length > 3 ? undefined : same.join(", ") },
    ],
  };
}

export function drawDefinition(host: HTMLElement, { changed }: Change): void {
  redraw(host, node("h3", "정의에 적힌 범위"), ...changed.flatMap((c) =>
    Object.entries(c.ranges).map(([member, ranges]) => bars(c.versions, ranges, c.changes.find((d) => d.member === member)?.unit ?? ""))),
  node("p", "두 릴리스에서 읽은 값입니다. 측정한 토크가 아닙니다.", "quiet"));
}
