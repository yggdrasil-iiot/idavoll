"""Records the video of a scene from the running viewer.

    npm run dev -- --port 5178
    python video/record.py http://localhost:5178 OUT.mp4 --scene write [--frames N ...]

Needs Chrome, and the Python packages playwright and imageio-ffmpeg. The page runs on a clock that this script moves by one frame at a
time, so the video has no dropped frame on any computer. What the video shows and says is in src/scenes.json, the table that the
viewer reads too. A step stands at a second of the video ("at"), at an event of the scene's record ("on"), or at the end ("end").
The end is the last event of the record, or the one that the scene names ("until"), and as many seconds more as it says ("hold").
"""

import argparse
import json
import math
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path

FPS, WORKERS = 30, 4
SHORTEST, LONGEST = 25, 35
ROOT = Path(__file__).resolve().parent.parent
RECORDS = {"write": "cell", "communication": "traffic", "drift": "drift"}
CLOCK = """(() => {
  let now = 0, id = 0, queue = new Map();
  performance.now = () => now;
  window.requestAnimationFrame = (f) => (queue.set(++id, f), id);
  window.cancelAnimationFrame = (i) => queue.delete(i);
  window.tick = (ms) => { now += ms; const due = queue; queue = new Map(); for (const f of due.values()) f(now); };
})()"""
STYLE = """
#top, #menu, #stops, #flow, #replay, aside > :is(#scene, #binding) { display: none !important; }
#caption { position: absolute; left: 32px; right: 32px; bottom: 28px; z-index: 2000; padding: 16px 22px; background: #1d2529; color: #fff;
  font-size: 25px; line-height: 1.4; font-weight: 600; word-break: keep-all; }
#caption small { display: block; margin-top: 4px; font-size: 16px; font-weight: 400; color: #c9d1d5; }
"""


def script(scene: str) -> tuple[float, list[dict]]:
    """The length in seconds, and the steps in order, each with the second at which it stands."""
    video = json.loads((ROOT / "src" / "scenes.json").read_text(encoding="utf-8"))[scene]["video"]
    if scene in RECORDS:
        events = [json.loads(line) for line in (ROOT / "public" / "replay" / f"{RECORDS[scene]}.jsonl").read_text(encoding="utf-8").splitlines()]
        begin = datetime.fromisoformat(next(e for e in events if ".body." not in e["type"] and ".tag." not in e["type"])["time"])
        at = lambda e: video["intro"] + (datetime.fromisoformat(e["knownat"]) - begin).total_seconds()

        def on(step: str) -> float:
            kind, n = step.split("#")
            return at([e for e in events if e["type"].endswith(f".{kind}.v1")][int(n)])

        end = video["intro"] + math.ceil((on(video["until"]) if "until" in video else at(events[-1])) - video["intro"]) + video.get("hold", 0)
        length = end + video["outro"]

    def when(step: dict) -> float:
        if "at" in step:
            return step["at"]
        if "end" in step:
            return end
        return on(step["on"])

    length = length if scene in RECORDS else video["length"]
    steps = [{**step, "second": when(step)} for step in video["steps"]]
    if not SHORTEST <= length <= LONGEST:
        raise SystemExit(f"{scene}: {length} s, not {SHORTEST} to {LONGEST}")
    if [s["second"] for s in steps] != sorted(s["second"] for s in steps) or steps[-1]["second"] >= length:
        raise SystemExit(f"{scene}: the steps are not in order")
    return length, steps


def frames(url: str, scene: str, folder: Path, wanted: list[int]) -> None:
    from playwright.sync_api import sync_playwright

    _, steps = script(scene)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])
        page = browser.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=1.5, locale="ko-KR", timezone_id="Asia/Seoul")
        page.add_init_script(CLOCK)
        page.goto(f"{url}/?scene={scene}#view={steps[0]['view']}")
        page.wait_for_selector("#equipment button", state="attached")
        page.wait_for_load_state("networkidle")  # models and buildings come after the first picture
        page.wait_for_timeout(2000)
        page.add_style_tag(content=STYLE)
        page.evaluate("const c = document.createElement('div'); c.id = 'caption'; document.getElementById('stage').append(c); for (let i = 0; i < 60; i++) tick(33)")
        # A scene opens at its main event. A video that follows the record starts from its beginning.
        if scene in RECORDS:
            page.evaluate("const s = document.querySelector('#replay input'); if (s && !document.getElementById('replay').hidden) { s.value = s.min; s.dispatchEvent(new Event('input')); }")
        waiting = list(steps)
        for n in range(max(wanted) + 1):
            while waiting and waiting[0]["second"] <= n / FPS:
                step = waiting.pop(0)
                if "title" in step:
                    page.evaluate("([a, b]) => { const s = document.createElement('small'); s.textContent = b; document.getElementById('caption').replaceChildren(a, s); }", [step["title"], step["text"]])
                if "view" in step and n:
                    page.evaluate("(v) => { location.hash = 'view=' + v; }", step["view"])
                if "click" in step:
                    page.locator(step["click"]).evaluate("(e) => e.click()")
                page.wait_for_timeout(100)
            page.evaluate("(ms) => tick(ms)", 1000 / FPS)
            if n in wanted:
                page.screenshot(path=folder / f"{n:04d}.png")
        browser.close()


def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument("url")
    a.add_argument("out", type=Path)
    a.add_argument("--scene", required=True, help="a scene of src/scenes.json that has a video")
    a.add_argument("--frames", type=int, nargs="+", help="only these frames, as pictures in the folder OUT")
    a.add_argument("--part", type=int, help=argparse.SUPPRESS)
    o = a.parse_args()
    total = round(script(o.scene)[0] * FPS)
    if o.frames or o.part is not None:
        o.out.mkdir(parents=True, exist_ok=True)
        share = -(-total // WORKERS)
        return frames(o.url, o.scene, o.out, o.frames or list(range(o.part * share, min(total, (o.part + 1) * share))))
    import imageio_ffmpeg

    with tempfile.TemporaryDirectory() as folder:
        parts = [subprocess.Popen([sys.executable, __file__, o.url, folder, "--scene", o.scene, "--part", str(i)]) for i in range(WORKERS)]
        if any([p.wait() for p in parts]) or len(list(Path(folder).glob("*.png"))) != total:
            raise SystemExit("not every frame was drawn")
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", f"{folder}/%04d.png",
                        "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(o.out)], check=True)
    print(o.out, f"{total / FPS:.1f} s, {o.out.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
