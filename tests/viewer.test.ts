// Real files throughout: the example scene and the reports check_binding wrote for it.

import { readFileSync } from "node:fs";
import { type Mesh, type MeshStandardMaterial, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { type Report, parseReport, sha256, viewOf } from "../src/report";
import { COLORS, findPrim, openScene, paint } from "../src/scene";

const file = (name: string) => new Uint8Array(readFileSync(new URL(`../public/examples/${name}`, import.meta.url)));
const text = (name: string) => new TextDecoder().decode(file(name));
const scene = file("line2.usda");
const hash = await sha256(scene);
const TOOL2 = "/World/Line2/Tools/Nutrunner2";

const report = (change: (r: Report) => void = () => {}, name = "revised.json") => {
  const r = JSON.parse(text(name)) as Report;
  change(r);
  return parseReport(JSON.stringify(r));
};
const checkedAt = new Date(report().head!.checkedAt);
const view = (r: Report, now = checkedAt, sceneHash = hash) => viewOf(r, sceneHash, now);
const marks = (r: Report) => Object.fromEntries(view(r).rows.map((row) => [row.equipment.equipmentInstanceId, row.mark]));
const colors = (prim: Object3D) => {
  const out = new Set<number>();
  prim.traverse((o) => { if ((o as Mesh).isMesh) out.add(((o as Mesh).material as MeshStandardMaterial).color.getHex()); });
  return [...out];
};

describe("the two examples", () => {
  it("paints only nutrunner2 as a problem after the revision", () => {
    const root = openScene(scene);
    const { placed, absent } = paint(root, view(report()).rows);
    expect(absent).toEqual([]);
    expect(placed.filter((p) => p.row.mark === "problem").map((p) => p.path)).toEqual([TOOL2]);
    expect(colors(findPrim(root, TOOL2)!)).toEqual([COLORS.problem]);
    for (const p of placed.filter((p) => p.path !== TOOL2)) expect(colors(p.prim)).toEqual([COLORS.match]);
    expect(placed).toHaveLength(5);
  });

  it("paints no problem when the release changed no definition", () => {
    const r = report(undefined, "republished.json");
    expect(view(r).withheld).toBeNull();
    expect(new Set(Object.values(marks(r)))).toEqual(new Set(["match"]));
  });

  it("leaves prims without an equipment id as they are", () => {
    const [root, untouched] = [openScene(scene), openScene(scene)];
    paint(root, view(report()).rows);
    expect(colors(findPrim(root, "/World/Building")!)).toEqual(colors(findPrim(untouched, "/World/Building")!));
  });
});

describe("when a report may be shown", () => {
  it("withholds it from a scene that differs by one byte", async () => {
    const other = await sha256(new Uint8Array([...scene, 10]));
    expect(view(report(), checkedAt, other).withheld).toBe("other-scene");
    expect(view(report((r) => { r.sceneSha256 = null; })).withheld).toBe("other-scene");
  });

  it("withholds it from the moment the trusted head expires", () => {
    const expires = Date.parse(report().head!.expires);
    expect(view(report(), new Date(expires - 1)).withheld).toBeNull();
    expect(view(report(), new Date(expires)).withheld).toBe("expired");
  });

  it("withholds it when no head was trusted", () => {
    const r = report((r) => { r.head = null; r.current = null; r.equipment = []; r.exitCode = 2;
      r.findings = [{ code: "usd-binding.head-expired", equipmentInstanceId: null, primPaths: [], detail: "expired" }]; });
    expect(view(r).withheld).toBe("not-judged");
    expect(view(r).general).toHaveLength(1);
  });
});

describe("marks", () => {
  it("never calls an equipment with a finding a match", () => {
    const r = report((r) => { r.findings.push({ code: "usd-binding.equipment-duplicate", equipmentInstanceId: "station1",
      primPaths: ["/a", "/b"], detail: "2 prims carry this id" }); });
    expect(marks(r).station1).toBe("problem");
  });

  it.each([["match", "match"], ["definition-changed", "problem"], ["missing", "problem"], ["unresolved", "problem"],
    ["unverifiable", "unknown"], ["no-definition", "none"]])("%s is shown as %s", (status, mark) => {
    expect(marks(report((r) => { r.equipment[0]!.status = status; })).nutrunner1).toBe(mark);
  });
});

describe("prims", () => {
  it("are found by full path, not by name alone", () => {
    const root = openScene(scene);
    expect(findPrim(root, TOOL2)?.name).toBe("Nutrunner2");
    for (const path of ["/Nutrunner2", "/World/Nutrunner2", `${TOOL2}/None`, "/", ""]) expect(findPrim(root, path)).toBeNull();
  });

  it("without an object to draw are listed", () => {
    const r = report((r) => { r.equipment[0]!.primPaths = ["/World/Gone"]; });
    expect(paint(openScene(scene), view(r).rows).absent).toEqual(["/World/Gone"]);
  });

  it("keep their own colour below another bound prim", () => {
    const r = report((r) => { r.equipment.find((e) => e.equipmentInstanceId === "station1")!.primPaths = ["/World/Line2/Tools"]; });
    const root = openScene(scene);
    paint(root, view(r).rows); // station1 is painted after nutrunner2
    expect(colors(findPrim(root, TOOL2)!)).toEqual([COLORS.problem]);
  });
});

describe("files that are not what they should be", () => {
  it.each<[string, (r: any) => void]>([
    ["kind", (r) => { r.kind = "other"; }], ["rule version", (r) => { r.ruleVersion = "2.0.0"; }],
    ["exit code", (r) => { r.exitCode = 3; }], ["a match with findings", (r) => { r.exitCode = 0; }],
    ["unknown status", (r) => { r.equipment[0].status = "fine"; }], ["prim paths", (r) => { r.equipment[0].primPaths = "/World"; }],
    ["definitions", (r) => { r.equipment[0].currentDefinitions = [{}]; }], ["head time", (r) => { r.head.expires = "soon"; }],
    ["findings", (r) => { r.findings = null; }], ["current", (r) => { delete r.current; }],
  ])("refuses a report with a wrong %s", (_, change) => {
    expect(() => report(change)).toThrow("판정 파일");
  });

  it("refuses text that is not JSON and bytes that are not .usda", () => {
    expect(() => parseReport("{")).toThrow("판정 파일");
    expect(() => openScene(new TextEncoder().encode("PXR-USDC"))).toThrow(".usda");
    expect(() => openScene(new Uint8Array([0x23, 0xff]))).toThrow();
  });
});
