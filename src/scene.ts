// Opens a .usda layer with three.js and finds and paints objects by USD prim path.

import type { Material, Mesh, MeshStandardMaterial, Object3D } from "three";
import { USDLoader } from "three/addons/loaders/USDLoader.js";
import type { Mark, Row } from "./report";

/** Only what needs attention is coloured. Everything else keeps the material the scene gave it. */
export const COLORS: Partial<Record<Mark, number>> = { problem: 0xe8590c, unknown: 0x8d6cc7 };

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
  return (prim as Mesh).isMesh ? [prim as Mesh, ...below] : below;
}

/** A tinted copy: roughness, maps and the rest stay, and other users of the material are not touched. */
function tinted<M extends Material | Material[]>(material: M, color: number): M {
  if (Array.isArray(material)) return material.map((m) => tinted(m, color)) as M;
  const copy = material.clone() as MeshStandardMaterial;
  copy.color?.set(color);
  return copy as unknown as M;
}

export interface Placed { row: Row; path: string; prim: Object3D; meshes: Mesh[] }

/** Finds each judged prim and tints those that need attention. Returns what was placed and the paths the renderer has no object for. */
export function paint(root: Object3D, rows: Row[], find = findPrim): { placed: Placed[]; absent: string[] } {
  const found = rows.flatMap((row) => row.equipment.primPaths.map((path) => ({ row, path, prim: find(root, path) })));
  const bound = new Set(found.flatMap(({ prim }) => (prim ? [prim] : [])));
  const placed: Placed[] = [];
  const absent: string[] = [];
  for (const { row, path, prim } of found) {
    const meshes = prim ? meshesOf(prim, bound) : [];
    if (!prim || meshes.length === 0) {
      absent.push(path);
      continue;
    }
    const color = COLORS[row.mark];
    if (color !== undefined) for (const mesh of meshes) mesh.material = tinted(mesh.material, color);
    placed.push({ row, path, prim, meshes });
  }
  return { placed, absent };
}
