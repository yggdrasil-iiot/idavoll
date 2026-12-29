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

/** The stops that have a button. */
export const STOPS: Record<string, string> = { line: "라인 전체", station1: "스테이션 1", boundary: "쓰기 경계", storage: "도장 차체 보관" };

export const nameIn = (hash: string, views = VIEWS): string => {
  const name = new URLSearchParams(hash.slice(1)).get("view") ?? "";
  return Object.hasOwn(views, name) ? name : "line";
};
export const viewNamed = (hash: string): View => VIEWS[nameIn(hash)]!;
