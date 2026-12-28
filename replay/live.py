"""Tells the viewer what a run of gate E25 says while it runs.

    python -m replay.live RUN [--port 5180]     # RUN: work/e25 of yggdrasil-integration

The gate keeps a folder RUN/live that only grows. It is read here with the code that reads the kept recording, so a live event
is the event that the replay will have. Only one that is read after a later one gets the knownat of that one, for a viewer
takes them in that order. Nothing is written, nothing is sent back, and only this computer can ask: the viewer's own server
passes /live on to the port (vite.config.ts).

The answer to GET /live/events?after=<stream>/<number> is a stream of server-sent events:

    hello     the stream, when the run began, the products in it, and the number of the last event that the viewer has
    record    one event of the replay. A viewer that comes back asks for what is after the last one
    beat      every second: the time, when the plant was last heard, and whether the run is going on
    closed    the run is over; with it comes the whole record as `replay.cell` makes it, with the verdicts

There is no verdict before `closed`. The gate does not write one into the folder, and one that is found there stops the server.
"""

import argparse
import json
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from . import cell, joining
from .build import stamp
from .command import GATE, bodies, commands, permits
from .tags import tags

#: The kinds of event that a run tells before it is over.
TOLD = ("body.built", "body.painted", "visit.arrived", "visit.departed", "incident.revised", "permit.issued", "command.proposed", "command.recorded",
        "tag.defined", "tag.read", "tag.commanded", "tag.changed", "tightening.recorded")
PRODUCTS = ("bifrost", "forseti", "muninn", "sindri")
ENDS = (("report.json", "live/stack-lock.json"), ("summary.json", "versions.json"))


def kind(event: dict) -> str:
    return event["type"].split(".", 2)[2].removesuffix(".v1")


class Feed:
    """What one run has told so far. poll reads the folder again; whoever asks waits on `news`."""

    def __init__(self, run: Path):
        self.folder, self.live, self.news = run, run / "live", threading.Condition()
        self.started = round(time.time() * 1000)
        self.forget(None)

    def forget(self, run: str | None) -> None:
        self.run, self.events, self.seen, self.last, self.closed, self.heard, self.phase = run, [], set(), 0, None, None, "waiting"

    @property
    def stream(self) -> str:
        """Another run, or this program started again, numbers its events anew."""
        return f"{self.run}~{self.started}"

    def poll(self) -> None:
        steps = self.read("steps.json")
        with self.news:
            if not steps:
                if self.run and not self.live.exists():
                    self.forget(None)
                return
            if steps["begun"] != self.run:
                self.forget(steps["begun"])
            if self.closed:
                return
            found = self.found(steps)
            sent = {e["subject"] for e in found if kind(e) == "command.proposed"}
            fresh = [e for e in found if e["id"] not in self.seen and (kind(e) != "command.recorded" or e["subject"] in sent)]
            unknown = {kind(e) for e in fresh} - set(TOLD)
            if unknown:
                raise SystemExit(f"{self.live} has {', '.join(sorted(unknown))}, which no run tells before it is over")
            order = {k: i for i, k in enumerate(TOLD)}
            # Within one look, what depends on another event comes after it.
            for e in sorted(fresh, key=lambda e: (e["knownat"], order[kind(e)], e["sourceline"])):
                self.last = max(self.last, cell.millis(e["knownat"]))
                self.seen.add(e["id"])
                self.events.append(e | {"knownat": stamp(self.last)})
            self.heard = max((round(p.stat().st_mtime * 1000) for p in self.live.glob("samples*/*.jsonl")), default=None)
            self.phase = "closing" if "driven" in steps else "running"
            self.news.notify_all()
        ended = next((x for x in ENDS if (self.folder / x[0]).exists()), None)
        if ended:
            # This takes seconds, and whoever listens is to hear the beat meanwhile.
            closed = self.whole(*ended)
            with self.news:
                self.closed, self.phase = closed, "closed"
                self.news.notify_all()

    def read(self, name: str) -> dict | None:
        try:
            return json.loads((self.live / name).read_text(encoding="utf-8"))
        except (FileNotFoundError, PermissionError, json.JSONDecodeError):
            return None

    def found(self, steps: dict) -> list[dict]:
        ledger = next(iter(sorted(self.live.glob("ledger/**/*.jsonl"))), None)
        names = tuple(n for n in cell.SENT if f"{n}Sent" in steps and (self.live / f"commands/{n}.json").exists())
        told = []
        for source in (lambda: commands(self.live, names, ledger.relative_to(self.live).as_posix() if ledger else None), lambda: bodies(self.live, "sindri/genealogy.jsonl"),
                       lambda: permits(self.live, "sindri/permits.jsonl"), lambda: tags(self.live), lambda: joining.results(self.live), lambda: cell.visits(self.live), lambda: cell.incidents(self.live)):
            try:
                told += list(source())
            except (FileNotFoundError, json.JSONDecodeError):
                pass  # Not written yet, or not to the end of a line.
        return told

    def origin(self) -> dict:
        repos = (self.read("stack-lock.json") or {"repos": {}})["repos"]
        return {"repository": GATE, "gate": "E25", "commits": {n: repos[n]["commit"] for n in PRODUCTS if n in repos}, "synthetic": True}

    def whole(self, summary: str, versions: str) -> dict:
        """The record as it is published, once the gate has passed on it."""
        outcome = json.loads((self.folder / summary).read_text(encoding="utf-8"))["outcome"]
        if outcome != "PASS":
            return {"outcome": outcome, "events": []}
        with tempfile.TemporaryDirectory() as kept:
            sources, out = Path(kept) / "sources", Path(kept) / "out"
            cell.collect(self.folder, sources, summary, versions)
            cell.build(sources, out)
            return {"outcome": outcome, "events": cell.lines(out / "cell.jsonl")}


def message(event: str, data: dict) -> bytes:
    return f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n".encode()


def told(feed: Feed, after: str, clock=lambda: round(time.time() * 1000)):
    """The messages for one viewer. after: the stream and the number of the last event that it has."""
    stream, _, number = after.rpartition("/")
    at, greeted, beaten = int(number) if number.isdigit() else 0, None, 0
    while True:
        out = []
        with feed.news:
            if feed.run and feed.stream != greeted:
                at = at if feed.stream == stream and at <= len(feed.events) else 0
                stream = greeted = feed.stream
                out.append(message("hello", {"stream": stream, "began": feed.run, "after": at, "origin": feed.origin()}))
            if feed.run:
                out += [message("record", e) for e in feed.events[at:]]
                at = len(feed.events)
            now = clock()
            if now - beaten >= 1000 or out:
                out.append(message("beat", {"now": now, "heard": feed.heard, "phase": feed.phase}))
                beaten = now
            if feed.closed:
                out.append(message("closed", feed.closed))
        if out:
            yield b"".join(out)
        if feed.closed:
            return
        with feed.news:
            feed.news.wait(0.25)


def handler(feed: Feed):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            # A page of another site can make a browser ask here under a name of its own.
            if self.headers.get("Host", "").rsplit(":", 1)[0] not in ("localhost", "127.0.0.1"):
                return self.send_error(403)
            url = urlsplit(self.path)
            if url.path != "/live/events":
                return self.send_error(404)
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            try:
                for part in told(feed, parse_qs(url.query).get("after", [""])[0]):
                    self.wfile.write(part)
                    self.wfile.flush()
            except OSError:
                pass  # The viewer has gone.

        def log_message(self, *_):
            pass

    return Handler


def main() -> None:
    a = argparse.ArgumentParser(description="Tells the viewer what a run of gate E25 says while it runs.")
    a.add_argument("run", type=Path, help="work/e25 of yggdrasil-integration, before, while or after it runs")
    a.add_argument("--port", type=int, default=5180)
    o = a.parse_args()
    feed = Feed(o.run)
    server = ThreadingHTTPServer(("127.0.0.1", o.port), handler(feed))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print(f"http://127.0.0.1:{o.port}/live/events tells {o.run}", flush=True)
    while True:
        feed.poll()
        time.sleep(0.25)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
