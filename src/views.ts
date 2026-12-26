// Fixed places to look from in the hall, in scene metres. A link can name one: #view=station1

import type { Vector3Tuple } from "three";

export interface View { from: Vector3Tuple; to: Vector3Tuple }

export const VIEWS: Record<string, View> = {
  line: { from: [-13.5, 5.4, 11.4], to: [0.5, 1.1, -1.2] },
  station1: { from: [-10.4, 2.7, 4.7], to: [-6.2, 1.7, -0.3] },
  tools: { from: [-8.9, 2.55, 2.9], to: [-6.3, 2.45, -0.2] },
  aisle: { from: [-24, 1.7, 6.3], to: [4, 1.6, 0.5] },
  end: { from: [27, 3.6, 7.5], to: [2, 1, -1] },
  storage: { from: [-14.5, 5, 9.6], to: [-28, 0.8, -4] },
};

export const viewNamed = (hash: string): View => VIEWS[new URLSearchParams(hash.slice(1)).get("view") ?? ""] ?? VIEWS.line!;
