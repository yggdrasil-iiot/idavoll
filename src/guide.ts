// The guide for a first visit: six events of one recorded run, ten seconds each. The times are those of the record, and what
// moves is the record played at real speed. It never leaves that run, so nothing looks connected that was not.

import { basisId } from "./object";
import { button, node } from "./panel";
import { type Mode, type State, rulingKey } from "./replay";
import { changesAlone } from "./tags";

/** How long a stop lasts, and how long before its event it begins. */
export const STAY = 10_000;
export const LEAD = 2000;

/** basis: the verdict whose basis the panel opens. */
export interface Stop { at: number; mode: Mode; view: string; title: string; text: string; basis?: string }

/** unit: the car that the run is about. */
export function stopsIn(all: State, unit: string): Stop[] {
  const answered = (outcome: string) => [...all.commands.values()].flatMap((c) => c.answers).find((a) => a.outcome === outcome)!.at;
  const [incident, revisions] = [...all.incidents][0]!;
  const rulings = all.rulings.get(rulingKey(incident, unit))!;
  const cited = rulings.find((r) => r.works)!;
  return [
    { at: answered("denied"), mode: "observed", view: "boundary", title: "Heimdall이 명령을 막습니다", text: "서명된 명령도 작업지시가 없거나 작업지시와 다르면 쓰기 경계에서 막혀 설비에 닿지 않습니다." },
    { at: answered("applied"), mode: "observed", view: "boundary", title: "허가와 같은 명령만 적용됩니다", text: "Sindri가 차량의 작업지시로 작업 허가를 냅니다. 허가와 내용이 같은 명령만 적용됩니다." },
    { at: changesAlone(all).at(-1)!.change.at, mode: "hindsight", view: "boundary", title: "Bifrost가 변경을 찾아냅니다", text: "정비 패널이 체결 프로그램을 바꿨습니다. 실행 뒤 태그 이력에서 원장에 없는 변경을 찾습니다." },
    { at: revisions[0]!.known, mode: "observed", view: "line", title: "Forseti가 영향 차량을 찾습니다", text: "체결기 점검이 불합격했습니다. 이 체결기로 작업한 차량을 찾아 영향 후보로 판정합니다." },
    { at: rulings.at(-1)!.known, mode: "observed", view: "line", title: "차량 001이 후보에서 빠집니다", text: "개정으로 의심 구간이 좁아져 차량 001이 빠집니다. 앞의 판정도 기록에 남습니다." },
    { at: rulings.at(-1)!.known, mode: "hindsight", view: "line", title: "판정 근거를 직접 확인합니다", text: "판정마다 쓴 작업 기록과 승인된 정의가 남아 있습니다. 이 패널에서 직접 따라가 볼 수 있습니다.", basis: basisId(incident, unit, cited.origin.line) },
  ];
}

/** play: whether the record plays at the stop. still: the reader's device asks for less motion, so nothing goes on by itself. */
export interface GuideOptions { go(stop: Stop, play: boolean): void; play(on: boolean): void; ended(): void; still: boolean }

export class Guide {
  private index = 0;
  private spent = 0;
  private last = 0;
  private on = false;
  private over = false;
  private count = node("span", "", "quiet");
  private title = node("h2");
  private text = node("p");
  private bar = node("i");
  private back = button("guide-back", () => this.show(this.index - 1), "이전");
  private hold = button("guide-hold", () => this.set(!this.on, true));
  private next = button("guide-next", () => this.show(this.index + 1), "다음");
  /** A reader who touches anything else wants to look, so the guide waits. */
  private away = (e: Event) => { if (this.on && !this.host.contains(e.target as Node)) this.set(false, false); };

  constructor(private host: HTMLElement, private stops: Stop[], private options: GuideOptions) {
    const head = node("p", "", "about");
    head.append(node("span", "60초 안내"), this.count);
    const words = node("div");
    words.setAttribute("aria-live", "polite");
    words.append(this.title, this.text);
    const progress = node("div", "", "progress");
    progress.append(this.bar);
    const moves = node("div", "", "moves");
    moves.append(this.back, this.hold, this.next, button("guide-end", () => this.end(), "끝내기"));
    host.replaceChildren(head, words, progress, moves);
    host.hidden = false;
    for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, this.away, true);
    this.on = !options.still;
    this.show(0);
    requestAnimationFrame((now) => { this.last = now; this.step(now); });
  }

  private show(index: number): void {
    const stop = this.stops[index]!;
    const focused = this.host.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    [this.index, this.spent] = [index, 0];
    this.count.textContent = `${index + 1} / ${this.stops.length}`;
    this.title.textContent = stop.title;
    this.text.textContent = stop.text;
    this.back.disabled = index === 0;
    this.next.disabled = index === this.stops.length - 1;
    this.options.go(stop, this.on);
    this.draw();
    // A button that is no longer of use gives the keyboard to the one beside it.
    if (focused) ((focused as HTMLButtonElement).disabled ? this.hold : focused).focus({ preventScroll: true });
  }

  /** told: the reader asked for it here, so the record stands still or goes on with the guide. */
  private set(on: boolean, told: boolean): void {
    if (on && this.spent >= STAY) return void ((this.on = true), this.show(0));
    this.on = on;
    if (told) this.options.play(on);
    this.draw();
  }

  private draw(): void {
    this.hold.textContent = this.on ? "멈춤" : this.spent >= STAY ? "처음부터" : "계속";
    this.bar.style.width = `${(100 * (this.index + Math.min(1, this.spent / STAY))) / this.stops.length}%`;
  }

  private step(now: number): void {
    if (this.over) return;
    if (this.on) {
      this.spent += Math.max(0, now - this.last);
      if (this.spent >= STAY) {
        if (this.index < this.stops.length - 1) this.show(this.index + 1);
        else this.set(false, true);
      }
      this.draw();
    }
    this.last = now;
    requestAnimationFrame((t) => this.step(t));
  }

  /** Another scene comes in its place, or the reader has seen enough. */
  close(): void {
    this.over = true;
    this.host.hidden = true;
    for (const type of ["pointerdown", "keydown"]) document.removeEventListener(type, this.away, true);
  }

  private end(): void {
    this.options.play(false);
    this.close();
    this.options.ended();
  }
}
