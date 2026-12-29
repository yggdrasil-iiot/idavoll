// The time controls of the replay: play, a slider with the arrivals of incidents, and the choice of what to know.

import { type CarAt, type Mode, type Replay, STEP, type State, shortName } from "./replay";

/** modes: whether the reader chooses what to know. Without that choice it is mode, or only what had arrived. note: said in place of the usual text. events: the moments that the reader can step through. live: the record is still being written; the function says what time it is there, and what the connection is worth. */
export interface PlayerOptions { start: number; speed: number; modes: boolean; mode?: Mode; note?: string; events?: number[] | (() => number[]); jump?: Jump; live?: () => Line }
/** A button of the scene's own in place of the one for the next event. after: whether there is anything to go to. */
export interface Jump { text: string; after: (time: number, mode: Mode) => boolean; go: () => void }
/** on: the connection is live. heard: when the plant was last heard. */
export interface Line { now: number; title: string; note: string; on: boolean; heard: number | null }
export const clock = (ms: number): string => new Date(ms).toLocaleTimeString("ko-KR", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });

export interface Moment { time: number; mode: Mode; state: State; cars: CarAt[]; version: string }
const MODES: Record<Mode, string> = { observed: "당시 관측", hindsight: "사후 분석" };

export class Player {
  mode: Mode;
  private time: number;
  private last = 0;
  private text = "";
  private playing = false;
  private line: Line | null = null;
  /** Of a live record: whether the reader stays at its end. */
  private atEnd = false;
  private over = false;
  private seen = "";
  private button = document.createElement("button");
  private slider = document.createElement("input");
  private track = document.createElement("div");
  private marks = document.createElement("div");
  private output = document.createElement("output");
  private note = document.createElement("p");
  private modes = document.createElement("div");
  private known = document.createElement("span");
  private next = document.createElement("button");
  private banded = false;
  private said: { time: number; text: string } | null = null;

  constructor(host: HTMLElement, private replay: Replay, private options: PlayerOptions, private onMoment: (moment: Moment) => void) {
    this.time = options.start;
    this.mode = options.mode ?? (options.modes ? "hindsight" : "observed");
    this.modes.hidden = !options.modes;
    this.known.hidden = options.modes;
    this.known.className = "known";
    this.known.textContent = MODES[this.mode];
    this.button.type = "button";
    this.button.className = "play";
    Object.assign(this.slider, { type: "range", min: String(replay.from), max: String(replay.to), step: String(STEP) });
    this.slider.setAttribute("aria-label", "기록 시각");
    this.track.className = "track";
    this.marks.className = "marks";
    this.track.append(this.marks, this.slider);
    this.modes.className = "modes";
    this.modes.setAttribute("role", "group");
    this.modes.setAttribute("aria-label", "보여 줄 정보");
    for (const [mode, text] of Object.entries(MODES)) {
      const b = document.createElement("button");
      Object.assign(b, { type: "button", textContent: text });
      b.dataset.mode = mode;
      b.addEventListener("click", () => this.show(this.time, mode as Mode));
      this.modes.append(b);
    }
    this.button.addEventListener("click", () => (this.playing || this.atEnd ? this.pause() : this.play()));
    this.slider.addEventListener("input", () => { if (options.live) this.pause(); this.show(+this.slider.value); });
    const again = Object.assign(document.createElement("button"), { type: "button", className: "again", textContent: "처음부터 재생" });
    again.addEventListener("click", () => { this.show(this.replay.from); this.play(); });
    Object.assign(this.next, { type: "button", className: "next", textContent: options.jump?.text ?? "다음 사건" });
    this.next.addEventListener("click", () => { this.pause(); if (options.jump) options.jump.go(); else this.show(this.following()!); });
    const jumps = document.createElement("div");
    jumps.className = "jumps";
    jumps.append(...(options.live ? [] : [again]), ...(options.live || options.jump || this.events.length ? [this.next] : []));
    host.replaceChildren(this.button, this.track, this.output, this.modes, this.known, jumps, this.note);
    this.pause();
    this.show(options.start);
    if (options.live) this.play();
    if (options.live) this.follow();
  }

  private get events(): number[] {
    const { events } = this.options;
    return typeof events === "function" ? events() : (events ?? []);
  }

  /** Moves the end of a live record on, and the reader with it unless they went back. */
  private follow(): void {
    if (this.over) return;
    this.line = this.options.live!();
    this.replay.extend(this.line.now);
    this.slider.max = String(this.replay.to);
    const seen = `${this.line.title} ${this.line.note} ${this.replay.events.length} ${Math.floor(this.replay.to / STEP)}`;
    if (this.atEnd) this.show(this.replay.to);
    else if (seen !== this.seen) this.refresh();
    this.seen = seen;
    requestAnimationFrame(() => this.follow());
  }

  /** Another scene comes in its place. */
  close(): void {
    this.pause();
    this.over = true;
  }

  private following(): number | undefined {
    return this.events.filter((t) => t > this.time).sort((a, b) => a - b)[0];
  }

  /** Says something in place of the note for as long as the clock stands still. */
  tell(text: string): void {
    this.said = { time: this.time, text };
    this.refresh();
  }

  show(time: number, mode = this.mode): void {
    this.time = Math.min(this.replay.to, Math.max(this.replay.from, time));
    this.mode = mode;
    this.slider.value = String(this.time);
    this.output.textContent = clock(this.time);
    this.slider.setAttribute("aria-valuetext", this.output.textContent);
    for (const b of this.modes.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    const moment = { time: this.time, mode, ...this.replay.at(this.time, mode) };
    const between = moment.cars.filter((c) => c.next).map((c) => shortName(c.unit));
    const known = mode === "hindsight" ? "모든 기록이 도착한 뒤의 판정입니다." : "이 시각까지 도착한 기록만 보여 줍니다.";
    const place = between.length ? `스테이션 사이의 위치는 추정입니다(${between.join(", ")}).` : moment.cars.length ? "" : "이 시각에는 스테이션에 있는 차량 기록이 없습니다.";
    this.text = `합성 기록 ${this.options.speed === 1 ? "실제 속도" : `${this.options.speed}배속`}. ${this.options.note ?? `${known} ${place}`}`;
    if (this.line) {
      this.text = this.atEnd ? this.line.note : `${known} ${this.line.on ? "라인은 계속 돌고 있습니다." : this.line.note}`;
      this.known.textContent = this.atEnd ? this.line.title : MODES.observed;
      this.known.toggleAttribute("data-live", this.atEnd && this.line.on);
    }
    if (this.said?.time !== this.time) this.said = null;
    this.next.disabled = this.options.jump ? !this.options.jump.after(this.time, mode) : this.following() === undefined;
    this.onMoment(moment);
    // Drawing the moment says whether there is a period to mark.
    this.note.textContent = this.said?.text ?? `${this.text}${this.banded ? " 분홍 띠는 의심 구간입니다." : ""}`;
  }

  get now(): number {
    return this.time;
  }

  refresh(): void {
    this.show(this.time);
  }

  /** Draws when each revision arrived, and the period under suspicion. */
  mark(revisions: { known: number; label: string; chosen: boolean }[], period: [number, number] | null): void {
    const at = (time: number) => `${(100 * (Math.min(this.replay.to, Math.max(this.replay.from, time)) - this.replay.from)) / (this.replay.to - this.replay.from)}%`;
    // The chosen incident comes last, on top of others that arrived at the same time.
    const order = [...revisions].sort((a, b) => Number(a.chosen) - Number(b.chosen));
    this.marks.replaceChildren(...order.map(({ known, label, chosen }) => {
      const mark = document.createElement("i");
      mark.style.left = at(known);
      mark.title = label;
      mark.toggleAttribute("data-chosen", chosen);
      return mark;
    }));
    this.banded = Boolean(period);
    if (period) {
      const band = document.createElement("b");
      band.style.left = at(period[0]);
      band.style.right = `calc(100% - ${at(period[1])})`;
      this.marks.prepend(band);
    }
  }

  play(): void {
    if (this.options.live) {
      this.atEnd = true;
      this.button.textContent = "일시 정지";
      return;
    }
    if (this.playing) return;
    if (this.time >= this.replay.to) this.show(this.replay.from);
    this.playing = true;
    this.last = performance.now();
    this.button.textContent = "일시 정지";
    const step = (now: number) => {
      if (!this.playing) return;
      this.show(this.time + Math.max(0, now - this.last) * this.options.speed);
      this.last = now;
      if (this.time >= this.replay.to) this.pause();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  pause(): void {
    this.playing = this.atEnd = false;
    this.button.textContent = this.options.live ? "지금으로" : "재생";
  }
}
