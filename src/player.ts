// The controls of the replay: play, pause, and a slider over the recorded time.

import { type CarAt, type Replay, carsAt, lastPart } from "./replay";

export const SPEED = 30;

export class Player {
  private time: number;
  private last = 0;
  private playing = false;
  private button = document.createElement("button");
  private slider = document.createElement("input");
  private clock = document.createElement("output");
  private note = document.createElement("p");

  constructor(host: HTMLElement, private replay: Replay, start: number, private onCars: (cars: CarAt[]) => void) {
    this.time = start;
    this.button.type = "button";
    Object.assign(this.slider, { type: "range", min: String(replay.from), max: String(replay.to), step: "1000" });
    this.slider.setAttribute("aria-label", "기록 시각");
    this.button.addEventListener("click", () => (this.playing ? this.pause() : this.play()));
    this.slider.addEventListener("input", () => this.seek(+this.slider.value));
    host.replaceChildren(this.button, this.slider, this.clock, this.note);
    this.pause();
    this.seek(start);
  }

  seek(time: number): void {
    this.time = Math.min(this.replay.to, Math.max(this.replay.from, time));
    this.slider.value = String(this.time);
    this.clock.textContent = new Date(this.replay.epoch + this.time).toLocaleTimeString("ko-KR", { hour12: false });
    this.slider.setAttribute("aria-valuetext", this.clock.textContent);
    const cars = carsAt(this.replay, this.time);
    const between = cars.filter((c) => c.next);
    this.note.textContent = `합성 기록 ${SPEED}배속. ` + (between.length
      ? `스테이션 사이의 위치는 앞뒤 기록으로 추정합니다(${between.map((c) => shortName(c.unit)).join(", ")}).`
      : "차량은 기록된 스테이션에 있습니다.");
    this.onCars(cars);
  }

  play(): void {
    if (this.time >= this.replay.to) this.seek(this.replay.from);
    this.playing = true;
    this.last = performance.now();
    this.button.textContent = "일시 정지";
    const step = (now: number) => {
      if (!this.playing) return;
      this.seek(this.time + Math.max(0, now - this.last) * SPEED);
      this.last = now;
      if (this.time >= this.replay.to) this.pause();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  pause(): void {
    this.playing = false;
    this.button.textContent = "재생";
  }
}

/** UNIT0000000000004 is car 004. */
export const shortName = (unit: string): string => `차량 ${lastPart(unit).slice(-3)}`;
