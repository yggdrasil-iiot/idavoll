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
  storage: { from: [-9.4, 4.5, 8.6], to: [-23.5, 0.7, -2.8] },
};

/** The stops that have a button. */
export const STOPS: Record<string, string> = { line: "라인 전체", station1: "스테이션 1", boundary: "쓰기 경계", storage: "도장 차체 보관" };

export const nameIn = (hash: string): string => {
  const name = new URLSearchParams(hash.slice(1)).get("view") ?? "";
  return Object.hasOwn(VIEWS, name) ? name : "line";
};
export const viewNamed = (hash: string): View => VIEWS[nameIn(hash)]!;
