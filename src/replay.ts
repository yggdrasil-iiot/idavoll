// Reads recorded station visits and says which cars were where at a moment. It draws nothing and judges nothing.

export interface Visit { unit: string; station: string; enter: number; leave: number }
export interface Replay { epoch: number; from: number; to: number; units: Map<string, Visit[]> }

/** fraction is 0 in a visit. Between two visits it runs from 0 to 1, and the place is an estimate, not a record. */
export interface CarAt { unit: string; station: string; next: string | null; fraction: number }

/** A scenario of the forseti repository. Times are milliseconds after its T0. */
export function parseReplay(text: string): Replay {
  const { scenarioVersion, T0, visits } = JSON.parse(text) as { scenarioVersion?: number; T0?: number; visits?: Visit[] };
  if (scenarioVersion !== 1 || !Number.isInteger(T0) || !visits?.length) throw new Error("방문 기록을 읽을 수 없습니다.");
  const units = new Map<string, Visit[]>();
  for (const v of [...visits].sort((a, b) => a.enter - b.enter)) {
    const before = units.get(v.unit) ?? [];
    const last = before.at(-1);
    if (!(v.enter < v.leave) || (last && v.enter < last.leave)) throw new Error("방문 기록의 시각이 서로 어긋납니다.");
    units.set(v.unit, [...before, v]);
  }
  return { epoch: T0!, from: Math.min(...visits.map((v) => v.enter)), to: Math.max(...visits.map((v) => v.leave)), units };
}

/** A car is absent before its first visit and after its last one: nothing says where it was. */
export function carsAt({ units }: Replay, time: number): CarAt[] {
  const cars: CarAt[] = [];
  for (const [unit, visits] of units) {
    const i = visits.findLastIndex((v) => v.enter <= time);
    if (i < 0) continue;
    const [here, next] = [visits[i]!, visits[i + 1]];
    if (time < here.leave) cars.push({ unit, station: here.station, next: null, fraction: 0 });
    else if (next) cars.push({ unit, station: here.station, next: next.station, fraction: (time - here.leave) / (next.enter - here.leave) });
  }
  return cars;
}

export const lastPart = (path: string): string => path.slice(path.lastIndexOf(":") + 1);
