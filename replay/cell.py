"""Writes the replay of one run of the line, from the commands to the verdicts: what yggdrasil-integration recorded in its gate E25.

    python -m replay.cell [REPORT]     # REPORT: reports/<run-id> of run-e25.sh; without it, the kept files are used

Forseti names what it judged with by digest. Each digest is followed here to the file or the line that has it, and the build
stops at the first one that leads nowhere or to other bytes. So every link the viewer shows was written by a product.
The commands and the history of the tool's tags come from Heimdall, Sindri and Bifrost, in the same run. The raw messages are
too large to keep: basis.jsonl has the lines of the work records that a verdict cites, joining/ the tightening results, and arrivals.json the time at which the
last message of each cut had arrived.
"""

import json
import shutil
import sys
from hashlib import sha256
from pathlib import Path

from .build import OUT, ROOT, stamp
from .collect import lines
from . import joining
from .command import bodies, commands, millis, permits, verified, write
from .tags import HISTORIES, check, tags

SOURCES = ROOT / "replay" / "sources-cell"
FORSETI = "https://github.com/yggdrasil-iiot/forseti"
AFFECTED, RECORDS = "judged/journals/forseti.affected/0.jsonl", "judged/journals/forseti.work-records/0.jsonl"
VISITS, INCIDENTS = "capture/mfg.occupancy/0.jsonl", "capture/quality.incidents/1.jsonl"
SENT = ("refused", "mismatched", "ordered")
KEPT = (AFFECTED, VISITS, INCIDENTS, "capture/manifest.json", joining.GIVEN, "joining-intake.json", "judged/run.json", "lineage.jsonl", "steps.json", "sindri/permits.jsonl", "sindri/genealogy.jsonl",
        *(f"commands/{name}.json" for name in SENT), *(f"{name}/{file}" for name in HISTORIES for file in ("history.jsonl", "manifest.json")))


def digest(path: Path) -> str:
    return sha256(path.read_bytes()).hexdigest()


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def body_digest(body: dict) -> str:
    return sha256(json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


def event(kind: str, subject: str, time: int, known: int, file: str, line: int, data: dict) -> dict:
    return {
        "specversion": "1.0", "id": f"{file}:{line}", "source": FORSETI, "type": f"yggdrasil.forseti.{kind}.v1", "subject": subject,
        "time": stamp(time), "knownat": stamp(known), "sourcefile": file, "sourceline": line, "datacontenttype": "application/json", "data": data,
    }


def must(ok: bool, what: str) -> None:
    if not ok:
        raise SystemExit(what)


# -- what is kept ---------------------------------------------------------------------------------------

def arrivals(recording: Path) -> dict[str, int]:
    """For each cut, when the last message that it covers had arrived."""
    times = {}
    out = {}
    for batch in load(recording / "capture/manifest.json")["batches"]:
        last = []
        for topic, through in batch["throughOffsets"].items():
            for partition, offset in through.items():
                if offset < 0:
                    continue
                file = recording / f"capture/{topic}/{partition}.jsonl"
                if file not in times:
                    times[file] = [m["timestamp"] for m in lines(file)]
                last.append(max(times[file][:offset + 1]))
        out[str(batch["cutId"])] = max(last)
    return out


def ledger_of(recorded: dict) -> str:
    """The one segment of Heimdall's ledger."""
    [name] = [n for n in recorded["files"] if n.startswith("ledger/") and n.endswith(".jsonl")]
    return name


def keep(report: Path, out: Path, always: tuple[str, ...], made, summary: str, versions: str) -> None:
    """Copies what the replay is made from. made: writes what is taken out of files that are too large to keep, and names it."""
    recording, recorded = report / "recording", load(report / "recording/recording.json")
    gate = recorded["id"]
    must(load(report / summary)["outcome"] == "PASS", f"{gate} did not pass on this recording")
    pins = lines(recording / "lineage.jsonl")[-1]["run"]["facets"]["forseti_pins"]
    head = pins["head"]
    release = f"registry/mappings/releases/{head['releaseId']}/{head['version']}"
    recipes = [f"definitions/recipe/{ref}/{version}/{name}" for ref, version in sorted({(d["templateRef"], d["version"]) for d in pins["definitions"].values()})
               for name in ("manifest.json", "recipe-setpoints.yaml")]
    kept = (*always, *recipes, f"registry/mappings/heads/{head['stream']}.json", f"registry/mappings/head-attestations/{head['stream']}.dsse.json",
            f"{release}/release.json", f"{release}/payload/attribution-rules/0.json", f"{release}/payload/impact-rules/0.json")
    if out.exists():
        shutil.rmtree(out)
    for name in kept:
        must(digest(recording / name) == recorded["files"][name], f"{name} is not the file that {gate} recorded")
        (out / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(recording / name, out / name)
    must(digest(recording / RECORDS) == recorded["files"][RECORDS], f"{RECORDS} is not the file that {gate} recorded")
    cited = {b["bodyDigest"] for line in lines(recording / AFFECTED) if line["key"] for b in line["value"]["body"]["basis"]}
    rows = [{"line": n, "row": line} for n, line in enumerate(lines(recording / RECORDS), 1) if line["key"] and line["value"].get("bodyDigest") in cited]
    (out / "basis.jsonl").write_text("".join(json.dumps(r, separators=(",", ":")) + "\n" for r in rows), encoding="utf-8", newline="\n")
    (out / "arrivals.json").write_text(json.dumps(arrivals(recording), indent=1) + "\n", encoding="utf-8", newline="\n")
    files = {name: digest(out / name) for name in (*kept, "basis.jsonl", "arrivals.json", made(recording, out))}
    (out / "recording.json").write_text(json.dumps(recorded | {"files": files}, indent=2) + "\n", encoding="utf-8", newline="\n")
    shutil.copyfile(report / versions, out / "stack-lock.json")


def collect(report: Path, out: Path = SOURCES, summary: str = "summary.json", versions: str = "versions.json") -> None:
    keep(report, out, (*KEPT, ledger_of(load(report / "recording/recording.json"))), joining.collect, summary, versions)


# -- what is told ---------------------------------------------------------------------------------------

def visits(sources: Path):
    for n, line in enumerate(lines(sources / VISITS), 1):
        v = line["value"]
        kind = {"arriving": "visit.arrived", "departing": "visit.departed"}[v["bizStep"].rsplit(":", 1)[1]]
        yield event(kind, v["unitId"], v["eventTime"], line["timestamp"], VISITS, n, {"station": v["readPoint"], "arrivalEventId": v.get("arrivalEventId", v["eventId"])})


def incidents(sources: Path):
    for n, line in enumerate(lines(sources / INCIDENTS), 1):
        v = line["value"]
        data = {k: v[k] for k in ("revision", "kind", "status", "stationRef", "equipmentRef", "detectedAt", "suspectFrom", "suspectTo")}
        yield event("incident.revised", v["incidentId"], v["revisionEventTime"], line["timestamp"], INCIDENTS, n, data)


def cited(sources: Path) -> dict[str, tuple[int, dict]]:
    found = {}
    for kept in lines(sources / "basis.jsonl"):
        value = kept["row"]["value"]
        must(body_digest(value["body"]) == value["bodyDigest"], f"{RECORDS}:{kept['line']} does not have the digest it names")
        found[value["bodyDigest"]] = (kept["line"], value)
    return found


def verdicts(sources: Path, run: dict):
    """Every verdict with the work records it cites. A cut's rows come before the progress record that names the cut."""
    records, received, waiting = cited(sources), load(sources / "arrivals.json"), []
    for n, line in enumerate(lines(sources / AFFECTED), 1):
        value = line["value"]
        if line["key"] is None:
            for number, key, v in waiting:
                body, envelope = v["body"], v["envelope"]
                must(envelope["pins"] == run["pins"], f"{AFFECTED}:{number} was judged with other pins than the run")
                works = []
                for basis, named in zip(body["basis"], envelope["basisRevisions"], strict=True):
                    must(basis["bodyDigest"] in records, f"{AFFECTED}:{number} cites a work record that is not there: {basis['bodyDigest']}")
                    at, record = records[basis["bodyDigest"]]
                    w = record["body"]
                    must((w["unitId"], record["envelope"]["revision"]) == (key["unitId"], named["revision"]), f"{RECORDS}:{at} is another record than {AFFECTED}:{number} cites")
                    works.append({
                        "visit": basis["visitRef"]["arrivalEventId"], "revision": named["revision"], "status": w["status"], "sha256": basis["bodyDigest"], "file": RECORDS, "line": at,
                        **({"lacks": w["insufficiencyReasons"]} if w["insufficiencyReasons"] else {}),
                        "ran": [{"equipment": e["equipmentPath"], "intervals": e["activityIntervals"], "observed": e["coverage"]["observedPeriods"], "missing": e["coverage"]["missingPeriods"]}
                                for e in w["equipmentEvidence"]],
                    })
                data = {"incidentId": key["incidentId"], "revision": body["incident"]["revision"], "status": body["status"], "reason": body["reason"],
                        "basis": [b["visitRef"]["arrivalEventId"] for b in body["basis"]], "cutId": value["cutId"], "runId": run["runId"], "ordinal": envelope["revision"], "works": works}
                yield event("verdict.recorded", key["unitId"], envelope["eventTimeAt"], max(envelope["eventTimeAt"], received[str(value["cutId"])]), AFFECTED, number, data)
            waiting = []
        else:
            must("body" in value, f"{AFFECTED}:{n}: this kind of record is not supported")
            waiting.append((n, line["key"], value))
    must(not waiting, f"{AFFECTED}: records after the last cut")


def judged(sources: Path, run: dict):
    """The run that computed the verdicts, as its lineage describes it. Every digest in it is looked for in the kept files."""
    events = lines(sources / "lineage.jsonl")
    must([e["eventType"] for e in events] == ["START", "COMPLETE"], "the lineage is not that of one complete run")
    end = events[1]
    pins = end["run"]["facets"]["forseti_pins"]
    must(end["run"]["runId"] == run["runId"], "the lineage is that of another run")
    must({k: pins[k] for k in run["pins"]} == run["pins"], "the lineage names other pins than the run")
    outputs = {o["name"]: o["outputFacets"]["forseti_journal"]["files"] for o in end["outputs"]}
    must(outputs["forseti.affected"]["0.jsonl"] == digest(sources / AFFECTED), "the lineage names other verdicts")
    must(pins["recordingManifestSha256"] == digest(sources / "capture/manifest.json"), "the lineage names another capture")
    captured = load(sources / "capture/manifest.json")["digests"]
    for file in (VISITS, INCIDENTS):
        must(captured[file.removeprefix("capture/")] == digest(sources / file), f"{file} is not what was captured")

    definitions = []
    for device, d in pins["definitions"].items():
        file = f"definitions/recipe/{d['templateRef']}/{d['version']}/recipe-setpoints.yaml"
        must(digest(sources / file) == d["sha256"] == load(sources / file.replace("recipe-setpoints.yaml", "manifest.json"))["contentSha256"], f"{file} is not the definition of {device}")
        definitions.append({"equipment": device, "id": d["templateRef"], "version": d["version"], "sha256": d["sha256"], "file": file})
    head = pins["head"]
    folder = f"registry/mappings/releases/{head['releaseId']}/{head['version']}"
    files = {"head": f"registry/mappings/heads/{head['stream']}.json", "attestation": f"registry/mappings/head-attestations/{head['stream']}.dsse.json", "release": f"{folder}/release.json"}
    for name, file in files.items():
        must(digest(sources / file) == head[f"{name}Sha256"], f"{file} is not the {name} that the lineage names")
    rules = []
    for name, rule in pins["rules"].items():
        file = f"{folder}/payload/{name}-rules/0.json"
        must(digest(sources / file) == rule["sha256"] and load(sources / file)["id"] == rule["id"], f"{file} is not the {name} rule that the lineage names")
        rules.append({**rule, "file": file})
    ranges = {i["name"]: sum(to - since for since, to in i["inputFacets"]["forseti_offsets"]["ranges"].values()) for i in end["inputs"] if i["namespace"].startswith("kafka://")}
    data = {
        "engine": f"{run['engine']} {run['engineVersion']}", "definitions": definitions, "rules": rules,
        "release": {"id": head["releaseId"], "version": head["version"], "sha256": head["releaseSha256"], "file": files["release"]},
        "head": {"stream": head["stream"], "version": head["headVersion"], "sha256": head["headSha256"], "file": files["attestation"],
                 "signers": [s["keyid"] for s in load(sources / files["attestation"])["signatures"]]},
        "captured": {"messages": ranges, "sha256": pins["recordingManifestSha256"], "file": "capture/manifest.json"},
    }
    at = millis(end["eventTime"])
    yield event("run.completed", run["runId"], at, at, "lineage.jsonl", 2, data)


def build(sources: Path = SOURCES, out: Path = OUT) -> dict:
    recording, run = verified(sources), load(sources / "judged/run.json")
    ledger = ledger_of(recording)
    check(sources, ledger)
    joining.check(sources)
    line = [*commands(sources, SENT, ledger), *bodies(sources, "sindri/genealogy.jsonl"), *permits(sources, "sindri/permits.jsonl"), *tags(sources), *joining.results(sources), *joining.given(sources)]
    events = [*line, *visits(sources), *incidents(sources), *verdicts(sources, run), *judged(sources, run)]
    return write(events, "cell", {"gate": recording["id"]}, ("bifrost", "forseti", "muninn", "sindri"), sources, out)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        collect(Path(sys.argv[1]))
    print(build()["events"])
