// Fixed places to look from in the hall, in scene metres. A link can name one: #view=station1

import type { Vector3Tuple } from "three";

export interface View { from: Vector3Tuple; to: Vector3Tuple }

export const VIEWS: Record<string, View> = {
  line: { from: [-13.5, 5.4, 11.4], to: [0.5, 1.1, -1.2] },
  station1: { from: [-10.4, 2.7, 4.7], to: [-6.2, 1.7, -0.3] },
  boundary: { from: [-12.6, 3.0, 2.3], to: [-6.9, 2.35, -1.5] },
  tools: { from: [-8.9, 2.55, 2.9], to: [-6.3, 2.45, -0.2] },
  aisle: { from: [-24, 1.7, 6.3], to: [4, 1.6, 0.5] },
  end: { from: [27, 3.6, 7.5], to: [2, 1, -1] },
  network: { from: [-13.6, 3.6, 4.6], to: [-7.4, 2.35, -1.3] },
  tool2: { from: [-8.4, 2.9, 4.9], to: [-4.7, 2.2, -0.6] },
  lanes: { from: [-20.6, 5.7, 8.6], to: [-26.6, 0.6, -2.2] },
  storage: { from: [-9.4, 4.5, 8.6], to: [-23.5, 0.7, -2.8] },
  assembly: { from: [-37, 6.4, 13.5], to: [-6, 0.6, -2.4] },
  "doors-off": { from: [-33.4, 4.6, 8.2], to: [-27.2, 1.4, -1.6] },
  "door-line": { from: [-4.4, 5.2, -2.2], to: [0.5, 1.2, -7.8] },
  glass: { from: [-5.6, 3.8, 6.6], to: [0.4, 1.3, -0.6] },
  marriage: { from: [2.2, 4.9, 7.6], to: [7.2, 1.4, -0.5] },
  wheels: { from: [8.8, 3.1, 6.4], to: [14.4, 0.9, -0.2] },
  "doors-on": { from: [22.4, 4.4, 7.6], to: [28.2, 1.3, -1.8] },
  making: { from: [-33.0, 8.4, 13.4], to: [-6.0, -0.6, -2.6] },
  blank: { from: [-34.4, 4.6, -2.0], to: [-27.6, 1.2, -8.8] },
  stamp: { from: [-24.4, 5.6, 0.2], to: [-15.6, 2.8, -8.8] },
  sides: { from: [-7.8, 4.4, -0.6], to: [1.4, 1.0, -8.8] },
  floor: { from: [-28.4, 4.0, 11.6], to: [-21.6, 0.9, 3.6] },
  framing: { from: [-12.8, 4.2, 11.8], to: [-5.6, 1.1, 3.6] },
  closures: { from: [2.6, 4.2, 11.6], to: [9.2, 1.0, 3.4] },
  bodycheck: { from: [16.6, 3.6, 11.4], to: [23.2, 1.0, 3.6] },
  coating: { from: [-35.0, 9.0, 15.2], to: [-6.0, -0.4, -2.4] },
  dip: { from: [-31.4, 5.2, 12.0], to: [-21.4, 2.0, 3.6] },
  "dip-oven": { from: [-9.6, 4.4, 12.4], to: [1.4, 1.4, 3.6] },
  sealer: { from: [11.6, 3.4, 11.2], to: [17.8, 1.2, 3.8] },
  primer: { from: [28.4, 3.4, -1.4], to: [21.6, 1.3, -8.2] },
  base: { from: [18.6, 3.2, -1.6], to: [12.6, 1.3, -8.2] },
  clear: { from: [9.6, 3.2, -1.6], to: [3.6, 1.3, -8.2] },
  bake: { from: [-1.4, 3.8, -0.8], to: [-11.0, 1.2, -8.4] },
  check: { from: [-21.2, 3.0, -2.4], to: [-27.8, 1.2, -8.2] },
  ending: { from: [-25.5, 6.5, 12.6], to: [2.0, -0.6, -5.6] },
  align: { from: [-20.2, 3.6, 5.6], to: [-13.6, 0.8, -0.3] },
  roll: { from: [-9.6, 3.1, 5.6], to: [-3.6, 0.6, -0.3] },
  final: { from: [0.6, 3.6, 7.6], to: [7.6, 1.2, -0.4] },
  rework: { from: [4.6, 4.4, -2.2], to: [-2.2, 1.0, -9.0] },
  crowded: { from: [14.6, 6.4, 13.6], to: [-10.5, -1.2, -0.6] },
  "lanes-in": { from: [-33.6, 5.0, 10.6], to: [-24.4, 0.8, 1.2] },
  "lane-full": { from: [-1.0, 4.2, 12.4], to: [-9.6, 0.9, 4.0] },
  "to-lift": { from: [25.6, 5.4, 8.8], to: [13.4, 0.8, -0.6] },
  yard: { from: [16.6, 5.0, 11.6], to: [25.0, 0.3, 0.4] },
};

/** Views of the whole plant. Storage and assembly are closer here than in the other examples. */
export const SHOP_VIEWS: Record<string, View> = {
  press: { from: [-11.6, 6.4, 12.2], to: [0.4, 3.9, -0.6] },
  weld: { from: [-6.4, 4.3, 7.6], to: [0.4, 1.1, -0.4] },
  paint: { from: [-16.8, 5.4, 9.4], to: [-3.6, 2.5, -0.4] },
  storage: { from: [-16.2, 5.2, 7.4], to: [-24.6, 0.6, -2.2] },
  line: { from: [-11.4, 4.7, 9.4], to: [-2.0, 0.9, -0.4] },
};
export const SHOP_STOPS: Record<string, string> = { press: "프레스", weld: "차체", paint: "도장", storage: "보관", line: "조립" };

/** The stops of the longer assembly line, in the order of the work. */
export const ASSEMBLY_STOPS: Record<string, string> = { assembly: "라인 전체", "doors-off": "문 떼기", "door-line": "문 라인", glass: "앞유리", marriage: "구동계 결합", wheels: "바퀴", "doors-on": "문 달기" };

/** The stops of the press line and the body line, from the coil to the body. */
export const BODY_STOPS: Record<string, string> = { making: "라인 전체", blank: "블랭킹", stamp: "프레스", sides: "사이드 용접", floor: "언더바디", framing: "프레이밍", closures: "도어·후드", bodycheck: "차체 검사" };

/** The stops of the paint line, in the order of the layers. */
export const PAINT_STOPS: Record<string, string> = { coating: "라인 전체", dip: "전처리·전착", "dip-oven": "전착 건조로", sealer: "실러", primer: "중도", base: "베이스", clear: "클리어", bake: "건조로", check: "도장 검사" };

/** The stops at the end of the line, in the order in which a car comes to them. */
export const ENDING_STOPS: Record<string, string> = { ending: "라인 전체", align: "휠 얼라인먼트", roll: "롤·제동 시험", final: "최종 검사", rework: "재작업", yard: "출하 대기" };

/** The stops of the larger body store. */
export const CROWDED_STOPS: Record<string, string> = { crowded: "보관장 전체", "lanes-in": "입구", "lane-full": "가득 찬 레인", "to-lift": "이송과 리프트" };

/** The stops that have a button. */
export const STOPS: Record<string, string> = { line: "라인 전체", station1: "스테이션 1", boundary: "쓰기 경계", storage: "도장 차체 보관" };

export const nameIn = (hash: string, views = VIEWS): string => {
  const name = new URLSearchParams(hash.slice(1)).get("view") ?? "";
  return Object.hasOwn(views, name) ? name : "line";
};
export const viewNamed = (hash: string): View => VIEWS[nameIn(hash)]!;
