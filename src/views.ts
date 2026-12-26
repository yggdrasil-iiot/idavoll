// Fixed places to look from in the hall, in scene metres. A link can name one: #view=station1

import type { Vector3Tuple } from "three";

export interface View { from: Vector3Tuple; to: Vector3Tuple }

export const VIEWS: Record<string, View> = {
  line: { from: [-13.5, 5.4, 11.4], to: [0.5, 1.1, -1.2] },
  station1: { from: [-10.6, 2.5, 5.6], to: [-6.3, 1.4, 0] },
  tools: { from: [-3.4, 1.9, 3.4], to: [-6.2, 1.7, 0] },
  aisle: { from: [-24, 1.7, 6.3], to: [4, 1.6, 0.5] },
  end: { from: [27, 3.6, 7.5], to: [2, 1, -1] },
  storage: { from: [-17, 4.2, 10.4], to: [-31, 1.4, -4] },
};

export const viewNamed = (hash: string): View => VIEWS[new URLSearchParams(hash.slice(1)).get("view") ?? ""] ?? VIEWS.line!;
