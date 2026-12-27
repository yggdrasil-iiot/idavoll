// Decides which name labels fit on the screen.

import type { Mark } from "./report";

/** busy: 1 for a machine at work, 2 for a car, while the whole plant is shown. x, y: the centre in pixels. depth: distance from the camera in metres. */
export interface Label { mark: Mark; selected: boolean; busy?: number; x: number; y: number; width: number; height: number; depth: number }

export const MOST_LABELS = 12;
const URGENT: Partial<Record<Mark, number>> = { problem: 1, unknown: 2 };
const rank = (l: Label) => (l.selected ? 0 : (URGENT[l.mark] ?? 5 - (l.busy ?? 0)));

/** The indices to show: what needs attention first, then what is busy, then the nearest, never two on top of each other. */
export function fitting(labels: Label[], width: number, height: number, most = MOST_LABELS): Set<number> {
  const shown = new Set<number>();
  const order = labels.map((label, i) => ({ label, i })).sort((a, b) => rank(a.label) - rank(b.label) || a.label.depth - b.label.depth);
  for (const { label: l, i } of order) {
    if (shown.size === most) break;
    if (l.depth <= 0 || l.x < 0 || l.y < 0 || l.x > width || l.y > height) continue;
    const covers = (o: Label) => Math.abs(o.x - l.x) < (o.width + l.width) / 2 + 4 && Math.abs(o.y - l.y) < (o.height + l.height) / 2 + 4;
    if (![...shown].some((j) => covers(labels[j]!))) shown.add(i);
  }
  return shown;
}
