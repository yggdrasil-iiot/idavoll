"""What the viewer is told while a run goes on, from the kept recording laid out as the gate lays out its live folder."""

import json
import shutil
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

import pytest

from replay import cell, joining, live
from replay.build import OUT
from replay.cell import SOURCES, ledger_of
from replay.collect import lines
from replay.tags import HISTORIES

PUBLISHED = lines(OUT / "cell.jsonl")
LATER = ("verdict.recorded", "run.completed", "tag.judged", "tightening.attributed")
LEDGER = ledger_of(json.loads((SOURCES / "recording.json").read_text(encoding="utf-8")))


@pytest.fixture
def run(tmp_path):
    """A run whose line has ended and which is not judged yet."""
    folder = tmp_path / "live"
    for name in (LEDGER, cell.VISITS, cell.INCIDENTS, joining.RESULTS, "stack-lock.json", "sindri/permits.jsonl", "sindri/genealogy.jsonl", *(f"commands/{n}.json" for n in cell.SENT)):
        (folder / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(SOURCES / name, folder / name)
    for name in HISTORIES:
        entries = lines(SOURCES / name / "history.jsonl")
        for e in entries:
            if e["type"].endswith(".change"):
                for k in ("verdict", "cmdId", "reason"):
                    e["data"].pop(k, None)
        (folder / name).mkdir()
        (folder / name / "history.jsonl").write_text("".join(json.dumps(e) + "\n" for e in entries), encoding="utf-8")
    steps = {k: v for k, v in json.loads((SOURCES / "steps.json").read_text(encoding="utf-8")).items() if k.endswith("Sent") or k in ("begun", "driven")}
    (folder / "steps.json").write_text(json.dumps(steps), encoding="utf-8")
    return tmp_path


def feed_of(run):
    feed = live.Feed(run)
    feed.poll()
    return feed


def told(feed, after="", clock=lambda: 10_000):
    """What one viewer gets at once, as (event, data)."""
    part = next(live.told(feed, after, clock)).decode()
    return [(m.split("\n")[0].removeprefix("event: "), json.loads(m.split("data: ", 1)[1])) for m in part.split("\n\n") if m]


def without_order(events):
    return sorted(({k: v for k, v in e.items() if k != "knownat"} for e in events), key=lambda e: e["id"])


def test_the_run_tells_the_published_events_without_the_verdicts(run):
    events = feed_of(run).events
    expected = [e for e in PUBLISHED if live.kind(e) not in LATER]
    assert without_order(events) == without_order(expected) and len(events) > 100
    assert sorted(e["knownat"] for e in events) == [e["knownat"] for e in events]
    assert {e["id"]: e["knownat"] for e in events} == {e["id"]: e["knownat"] for e in expected}


def test_a_growing_folder_tells_each_event_once(run):
    ledger, history = run / "live" / LEDGER, run / "live/history/history.jsonl"
    whole = {p: p.read_text(encoding="utf-8") for p in (ledger, history)}
    # The end of a line that is being written is not there yet.
    for p, text in whole.items():
        p.write_text(text[: len(text) // 2], encoding="utf-8")
    feed = feed_of(run)
    before = list(feed.events)
    assert 0 < len(before) < len([e for e in PUBLISHED if live.kind(e) not in LATER])
    for p, text in whole.items():
        p.write_text(text, encoding="utf-8")
    feed.poll()
    feed.poll()
    assert feed.events[: len(before)] == before
    assert without_order(feed.events) == without_order(e for e in PUBLISHED if live.kind(e) not in LATER)
    assert sorted(e["knownat"] for e in feed.events) == [e["knownat"] for e in feed.events]


def test_an_answer_waits_for_its_command(run):
    steps = run / "live/steps.json"
    whole = steps.read_text(encoding="utf-8")
    steps.write_text(json.dumps({k: v for k, v in json.loads(whole).items() if k != "orderedSent"}), encoding="utf-8")
    feed = feed_of(run)
    answered = {e["subject"] for e in feed.events if live.kind(e) == "command.recorded"}
    assert answered == {e["subject"] for e in feed.events if live.kind(e) == "command.proposed"} and len(answered) == 2
    steps.write_text(whole, encoding="utf-8")
    feed.poll()
    assert len({e["subject"] for e in feed.events if live.kind(e) == "command.recorded"}) == 3


def test_a_verdict_before_the_end_stops_the_server(run):
    shutil.copyfile(SOURCES / "history/history.jsonl", run / "live/history/history.jsonl")
    steps = run / "live/steps.json"
    steps.write_text(json.dumps(json.loads(steps.read_text(encoding="utf-8")) | {"ended": "2026-12-28T05:00:00.000Z"}), encoding="utf-8")
    with pytest.raises(SystemExit, match="tag.judged"):
        live.Feed(run).poll()


def test_a_viewer_that_comes_back_goes_on_where_it_was(run):
    feed = feed_of(run)
    first = told(feed)
    assert [k for k, _ in first] == ["hello", *["record"] * len(feed.events), "beat"]
    assert first[0][1]["after"] == 0 and set(first[0][1]["origin"]["commits"]) == set(live.PRODUCTS)
    again = told(feed, f"{first[0][1]['stream']}/{len(feed.events) - 2}")
    assert [k for k, _ in again] == ["hello", "record", "record", "beat"]
    assert [e for k, e in again if k == "record"] == feed.events[-2:]
    # A server that started again numbers anew, so everything is told again.
    other = feed_of(run)
    other.started += 1
    assert told(other, f"{first[0][1]['stream']}/5")[0][1]["after"] == 0


def test_another_run_begins_anew(run):
    feed = feed_of(run)
    steps = run / "live/steps.json"
    steps.write_text(json.dumps({"begun": "2026-12-28T09:00:00.000Z"}), encoding="utf-8")
    for name in ("history", "history-torque", "commands", "ledger", "capture", "joining"):
        shutil.rmtree(run / "live" / name)
    feed.poll()
    assert feed.run == "2026-12-28T09:00:00.000Z" and {live.kind(e) for e in feed.events} == {"body.built", "permit.issued"}


def test_the_beat_says_when_the_plant_was_heard(run):
    feed = feed_of(run)
    assert told(feed)[-1] == ("beat", {"now": 10_000, "heard": None, "phase": "closing"})
    (run / "live/samples").mkdir()
    (run / "live/samples/joining.messages.jsonl").write_text("{}\n", encoding="utf-8")
    feed.poll()
    assert feed.heard is not None
    assert told(live.Feed(run / "nothing"))[-1][1]["phase"] == "waiting"


@pytest.mark.parametrize(("outcome", "count"), [("PASS", len(PUBLISHED)), ("FAIL", 0)])
def test_the_verdicts_come_once_the_gate_has_passed(run, monkeypatch, outcome, count):
    monkeypatch.setattr(cell, "collect", lambda _, out, *__: shutil.copytree(SOURCES, out))
    feed = feed_of(run)
    (run / "report.json").write_text(json.dumps({"outcome": outcome}), encoding="utf-8")
    feed.poll()
    name, whole = told(feed)[-1]
    assert (name, whole["outcome"], len(whole["events"])) == ("closed", outcome, count)
    if count:
        assert whole["events"] == PUBLISHED


def test_only_this_computer_can_ask_and_only_to_read(run):
    server = ThreadingHTTPServer(("127.0.0.1", 0), live.handler(feed_of(run)))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/live/events"

    def ask(address, method="GET", **headers):
        try:
            with urllib.request.urlopen(urllib.request.Request(address, method=method, headers=headers), timeout=10) as r:
                return r.status, r.readline()
        except urllib.error.HTTPError as e:
            return e.code, b""

    try:
        assert ask(url) == (200, b"event: hello\n")
        assert ask(url, Host="line.example.com")[0] == 403
        assert ask(url.replace("events", "steps.json"))[0] == 404
        assert ask(url, method="POST")[0] == 501
    finally:
        server.shutdown()
        server.server_close()
