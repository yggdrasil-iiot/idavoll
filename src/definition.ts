// What changed between two approved definitions, as replay/definition.py read it from the releases.

const node = (tag: string, text = "", className = "") => Object.assign(document.createElement(tag), { textContent: text, className });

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

export function drawDefinition(host: HTMLElement, { releases, changed }: Change): void {
  host.replaceChildren(node("h2", "바뀐 정의"), ...changed.flatMap((c) => [
    node("p", `${c.definition} ${c.versions.join(" → ")}`),
    ...c.changes.map((d) => node("p", `${nameOf(MEMBER, d.member)} ${nameOf(FIELD, d.field)}: ${d.before ?? "없음"} → ${d.after ?? "없음"} ${d.unit ?? ""}`, "finding")),
    ...Object.entries(c.ranges).map(([member, ranges]) => bars(c.versions, ranges, c.changes.find((d) => d.member === member)?.unit ?? "")),
    node("p", `이 정의를 쓰는 설비: ${c.equipment}`),
  ]), node("p", `${releases.map((r) => `${r.id} ${r.version}`).join("과 ")}에서 읽은 값입니다. 측정한 토크가 아니라 정의에 적힌 범위입니다.`, "quiet"));
}
