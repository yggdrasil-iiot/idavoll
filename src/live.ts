// The connection to a line that runs on this computer. It only listens. What comes is what replay/live.py reads from the
// folder of the gate: the events of the replay, and every second whether the plant was heard.

import { clock } from "./player";
import type { Origins } from "./replay";

export interface Beat { now: number; heard: number | null; phase: "waiting" | "running" | "closing" | "closed" }
/** outcome: of the gate. Without a pass there are no events. */
export interface Whole { outcome: string; events: object[] }
/** after: how many events the server takes this viewer to have. */
export interface Hello { stream: string; began: string; after: number; origin: Origins }
export type Standing = "live" | "silent" | "closing" | "waiting" | "closed" | "lost";

/** A beat comes every second, and so does a sample of the tool. */
export const LATE = 3000;
const SILENT = 5000;

/** What the connection is worth. It is live only while it is open and the plant was heard a moment ago. since: the time since the last beat. */
export function standingOf(beat: Beat | null, since: number, open: boolean): Standing {
  if (beat?.phase === "closed") return "closed";
  if (!beat || !open || since > LATE) return "lost";
  if (beat.phase !== "running") return beat.phase;
  return beat.heard !== null && beat.now - beat.heard <= SILENT ? "live" : "silent";
}

export function wordsOf(standing: Standing, beat: Beat | null): { title: string; note: string } {
  const last = beat && clock(beat.now);
  switch (standing) {
    case "live": return { title: "실시간", note: "합성 설비에서 지금 오는 기록입니다. 품질 판정은 마감 뒤에 나옵니다." };
    case "silent": return { title: "설비 값 없음", note: beat!.heard === null ? "설비 값이 아직 오지 않았습니다." : `${clock(beat!.heard)} 뒤로 설비 값이 오지 않습니다.` };
    case "closing": return { title: "마감 중", note: "라인이 멈췄습니다. Forseti의 판정이 끝나면 결과가 나옵니다." };
    case "waiting": return { title: "실행 대기", note: "지금 도는 라인이 없습니다. 게이트 E25를 시작하면 이 화면에 나옵니다." };
    // A run that passed is shown as a whole record in place of this one.
    case "closed": return { title: "마감됨", note: "이 실행은 게이트 E25를 통과하지 못해 판정을 보여 주지 않습니다." };
    case "lost": return { title: "연결 끊김", note: last ? `${last}에 연결이 끊겨 그때까지 온 기록만 보여 줍니다. 다시 연결하는 중입니다.` : "실시간 서버에 연결하는 중입니다." };
  }
}

interface Listener { hello(h: Hello): void; record(e: object): void; closed(whole: Whole): void; failed(e: unknown): void }

export class Link {
  beat: Beat | null = null;
  private stream = "";
  private count = 0;
  private received = 0;
  private open = false;
  private over = false;
  private source: EventSource | null = null;

  constructor(private to: Listener) {
    this.connect();
  }

  get standing(): Standing {
    return standingOf(this.beat, performance.now() - this.received, this.open);
  }

  /** The time at the plant. It stands still when the connection is lost. */
  get now(): number | null {
    return this.beat && this.beat.now + (this.standing === "lost" ? 0 : performance.now() - this.received);
  }

  close(): void {
    this.over = true;
    this.source?.close();
  }

  private connect(): void {
    if (this.over) return;
    const source = (this.source = new EventSource(`live/events?after=${encodeURIComponent(`${this.stream}/${this.count}`)}`));
    const on = <T>(name: string, act: (data: T) => void) => source.addEventListener(name, (e) => {
      if (this.over) return;
      try {
        act(JSON.parse((e as MessageEvent<string>).data) as T);
      } catch (error) {
        this.close();
        this.to.failed(error);
      }
    });
    on<Hello>("hello", (h) => {
      if (h.stream === this.stream && h.after === this.count) return;
      [this.stream, this.count] = [h.stream, 0];
      this.to.hello(h);
    });
    on<object>("record", (e) => { this.count++; this.to.record(e); });
    on<Beat>("beat", (beat) => { [this.beat, this.received, this.open] = [beat, performance.now(), true]; });
    on<Whole>("closed", (whole) => { this.close(); this.to.closed(whole); });
    // The browser would only come back by itself in some cases, and then without the count.
    source.onerror = () => {
      source.close();
      this.open = false;
      setTimeout(() => this.connect(), 1000);
    };
  }
}
