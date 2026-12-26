// Opens a .usda layer with three.js and finds and paints objects by USD prim path.

import { Mesh, MeshStandardMaterial, type Object3D } from "three";
import { USDLoader } from "three/addons/loaders/USDLoader.js";
import type { Mark, Row } from "./report";

export const COLORS: Record<Mark, number> = { match: 0x2f7dc1, problem: 0xe8590c, unknown: 0x8d6cc7, none: 0x7d8790 };

export function openScene(bytes: Uint8Array): Object3D {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (!text.startsWith("#usda ")) throw new Error("장면이 .usda 텍스트 파일이 아닙니다.");
  return new USDLoader().parse(text);
}

/**
 * USDLoader drops custom attributes but keeps prim names and nesting, so a path can be walked by name.
 * That holds because the checker accepts only scenes without references, payloads or variants.
 */
export function findPrim(root: Object3D, path: string): Object3D | null {
  let current: Object3D | null = root;
  for (const name of path.split("/").slice(1)) current = current?.children.find((c) => c.name === name) ?? null;
  return current === root ? null : current;
}

/** The prim's own meshes, leaving out those below another bound prim. */
function meshesOf(prim: Object3D, bound: Set<Object3D>): Mesh[] {
  const below = prim.children.filter((c) => !bound.has(c)).flatMap((c) => meshesOf(c, bound));
  return prim instanceof Mesh ? [prim, ...below] : below;
}

export interface Placed { row: Row; path: string; prim: Object3D; meshes: Mesh[] }

/** Paints each judged prim. Returns what was placed and the paths the renderer has no object for. */
export function paint(root: Object3D, rows: Row[]): { placed: Placed[]; absent: string[] } {
  const found = rows.flatMap((row) => row.equipment.primPaths.map((path) => ({ row, path, prim: findPrim(root, path) })));
  const bound = new Set(found.flatMap(({ prim }) => (prim ? [prim] : [])));
  const placed: Placed[] = [];
  const absent: string[] = [];
  for (const { row, path, prim } of found) {
    const meshes = prim ? meshesOf(prim, bound) : [];
    if (!prim || meshes.length === 0) {
      absent.push(path);
      continue;
    }
    const material = new MeshStandardMaterial({ color: COLORS[row.mark], roughness: 0.7 });
    for (const mesh of meshes) mesh.material = material;
    placed.push({ row, path, prim, meshes });
  }
  return { placed, absent };
}
