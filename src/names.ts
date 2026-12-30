// What a reader calls a machine. The id of the record stays in the panel.

const NAMES: [RegExp, string][] = [
  [/^nutrunner(\d+)$/, "체결기"], [/^station(\d+)$/, "스테이션"], [/^weld-robot(\d+)$/, "용접 로봇"], [/^press(\d+)$/, "프레스"],
  [/^pbs-lane(\d+)$/, "레인"], [/^pbs-lift(\d+)$/, "리프트"],
  [/^weld-cell$/, "용접 셀"], [/^press-cell$/, "프레스 셀"], [/^paint-booth$/, "도장 부스"], [/^paint-oven$/, "건조로"], [/^pbs$/, "도장 차체 보관장"],
  [/^trim-doors-off$/, "문 떼기"], [/^glass-cell$/, "앞유리 셀"], [/^marriage$/, "차체·구동계 결합"], [/^wheel-station$/, "바퀴 장착"], [/^fluid-fill$/, "오일·냉각수 주입"], [/^doors-on$/, "문 달기"],
  [/^door-station(\d+)$/, "문 스테이션"],
  [/^eol-align$/, "휠 얼라인먼트"], [/^eol-roll$/, "롤·제동 시험"], [/^eol-final$/, "최종 검사"], [/^eol-rework$/, "재작업"],
];

/** A machine without a name here keeps its id. */
export function nameOf(id: string): string {
  for (const [form, name] of NAMES) {
    const found = form.exec(id);
    if (found) return [name, found[1]].filter(Boolean).join(" ");
  }
  return id;
}
