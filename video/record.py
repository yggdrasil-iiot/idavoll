"""Records the video of the two refused commands from the running viewer.

    npm run dev -- --port 5178
    python video/record.py http://localhost:5178 OUT.mp4 [--frames N ...]

Needs Chrome, and the Python packages playwright and imageio-ffmpeg. The page runs on a clock that this script moves by one frame at a
time, so the video has no dropped frame on any computer. The texts follow the times in public/replay/command.jsonl.
"""

import argparse
import json
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

FPS, INTRO, OUTRO, WORKERS = 30, 3.0, 3.0, 4
PUBLIC = Path(__file__).resolve().parent.parent / "public" / "replay"
CLOCK = """(() => {
  let now = 0, id = 0, queue = new Map();
  performance.now = () => now;
  window.requestAnimationFrame = (f) => (queue.set(++id, f), id);
  window.cancelAnimationFrame = (i) => queue.delete(i);
  window.tick = (ms) => { now += ms; const due = queue; queue = new Map(); for (const f of due.values()) f(now); };
})()"""
STYLE = """
aside > :not(#commands), #stops, #replay { display: none !important; }
#caption { position: absolute; left: 32px; right: 32px; bottom: 28px; z-index: 2000; padding: 16px 22px; background: #1d2529; color: #fff;
  font-size: 25px; line-height: 1.4; font-weight: 600; word-break: keep-all; }
#caption small { display: block; margin-top: 4px; font-size: 16px; font-weight: 400; color: #c9d1d5; }
"""


def script() -> tuple[float, list[tuple[float, str, str]]]:
    """The length in seconds, and from when each text stands. The times are those of the record."""
    events = [json.loads(line) for line in (PUBLIC / "command.jsonl").read_text(encoding="utf-8").splitlines()]
    commits = json.loads((PUBLIC / "command.manifest.json").read_text(encoding="utf-8"))["origin"]["commits"]
    begin = datetime.fromisoformat(next(e for e in events if ".body." not in e["type"])["time"])
    at = lambda e: INTRO + (datetime.fromisoformat(e["knownat"]) - begin).total_seconds()
    of = lambda kind: [e for e in events if e["type"].endswith(f".{kind}.v1")]
    sent, other, again = of("command.proposed")
    denied, mismatched = (e for e in of("command.recorded") if e["data"]["outcome"] == "denied")
    applied, = (e for e in of("command.recorded") if e["data"]["outcome"] == "applied")
    permit, = of("permit.issued")
    value, before = sent["data"]["value"], of("tool.read")[0]["data"]["selected"]
    end = INTRO + int(-(-(at(events[-1]) - INTRO) // 1))
    return end + OUTRO, [
        (0, "작업지시에 없는 명령은 설비에 닿지 않습니다", "합성 조립 라인 2, 스테이션 1"),
        (INTRO, "차량 001이 스테이션 1에 섰습니다", f"체결기에는 {before}이 선택돼 있습니다"),
        (at(sent), f"{value}로 바꾸라는 명령이 출발합니다", "라인 제어기와 사람 승인자가 서명했습니다"),
        (at(denied), "작업지시가 없어 쓰기 경계에서 막힙니다", f"체결기는 {before}으로 계속 돕니다"),
        (at(permit), f"Sindri가 작업지시 {permit['data']['orderId']}의 작업 허가를 냅니다", f"이 차량은 SUV이고 체결 프로그램은 {value}입니다"),
        (at(other), f"같은 허가로 {other['data']['value']}을 고르는 명령이 출발합니다", "다른 차종의 체결 프로그램입니다"),
        (at(mismatched), "작업지시와 다른 프로그램이라 쓰기 경계에서 막힙니다", "Sindri도 이 명령에는 서명하지 않았습니다"),
        (at(again), f"작업지시대로 {value}을 고르는 명령이 출발합니다", "라인 제어기와 Sindri가 서명했습니다"),
        (at(applied), f"경계를 통과해 {value}이 적용됩니다", "선택은 한 번만 바뀝니다"),
        (end, "막힌 이유와 결과는 Heimdall 원장에 적힌 그대로입니다", f"실제 실행 기록: Bifrost {commits['bifrost'][:7]}, Sindri {commits['sindri'][:7]}"),
    ]


def frames(url: str, folder: Path, wanted: list[int]) -> None:
    _, texts = script()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])
        page = browser.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=1.5, locale="ko-KR", timezone_id="Asia/Seoul")
        page.add_init_script(CLOCK)
        page.goto(url + "/#view=line")
        page.wait_for_selector("#equipment button", state="attached")
        page.select_option("#example", "command")
        page.wait_for_selector("#commands:not([hidden]) h2", state="attached")
        page.evaluate("location.hash = 'view=line'")
        page.wait_for_load_state("networkidle")  # the car model comes after the first picture
        page.wait_for_timeout(1000)
        page.add_style_tag(content=STYLE)
        page.evaluate("const c = document.createElement('div'); c.id = 'caption'; document.getElementById('stage').append(c); for (let i = 0; i < 60; i++) tick(33)")
        shown = None
        for n in range(max(wanted) + 1):
            now = n / FPS
            text = [t for t in texts if t[0] <= now][-1]
            if text != shown:
                page.evaluate("([a, b]) => { const s = document.createElement('small'); s.textContent = b; document.getElementById('caption').replaceChildren(a, s); }", text[1:])
                shown = text
            if n == round(1.5 * FPS):
                page.evaluate("location.hash = 'view=boundary'")
                page.wait_for_timeout(50)
            if n == round(INTRO * FPS):
                page.evaluate("document.querySelector('.play').click()")
            page.evaluate("(ms) => tick(ms)", 1000 / FPS)
            if n in wanted:
                page.screenshot(path=folder / f"{n:04d}.png")
        browser.close()


def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument("url")
    a.add_argument("out", type=Path)
    a.add_argument("--frames", type=int, nargs="+", help="only these frames, as pictures in the folder OUT")
    a.add_argument("--part", type=int, help=argparse.SUPPRESS)
    o = a.parse_args()
    total = round(script()[0] * FPS)
    if o.frames or o.part is not None:
        o.out.mkdir(parents=True, exist_ok=True)
        share = -(-total // WORKERS)
        return frames(o.url, o.out, o.frames or list(range(o.part * share, min(total, (o.part + 1) * share))))
    with tempfile.TemporaryDirectory() as folder:
        parts = [subprocess.Popen([sys.executable, __file__, o.url, folder, "--part", str(i)]) for i in range(WORKERS)]
        if any([p.wait() for p in parts]) or len(list(Path(folder).glob("*.png"))) != total:
            raise SystemExit("not every frame was drawn")
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", f"{folder}/%04d.png",
                        "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(o.out)], check=True)
    print(o.out, f"{total / FPS:.1f} s, {o.out.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
