// Opens the exported hall: a GLB drawn from the layered USD scene, tied by hashes to the layers that were judged.

import type { Object3D, Vector3Tuple } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { sha256 } from "./report";

/** A car body: its state of assembly, where its wheels would touch the ground, and its paint as linear RGB. */
export interface Body { state: string; position: Vector3Tuple; color: Vector3Tuple }

/** One judged layer of the scene and the machines it binds. */
export interface Binding { sceneId: string; layerSha256: string; equipment: { equipmentInstanceId: string; primPath: string }[] }

export interface HallIndex {
  bindings: Binding[];
  glbSha256: string;
  carSha256: string;
  /** The second car model, which is fetched only when a record has one. */
  suvSha256: string;
  bodies: Body[];
  /** Of a skid on the rollers, and of the wheels of each car model on it. */
  lineHeights: { skid: number; body: number; suv: number };
  /** Of the assembly building: the files of the cars in pieces. */
  carParts?: Record<"sedan" | "suv", string>;
  bodyParts?: Record<"sedan" | "suv", string>;
}

type Bytes = Uint8Array<ArrayBuffer>;

/** Refuses a GLB that is not the one exported from exactly these binding layers, given by scene id. The shops have no car model of their own. */
export async function checkHall(indexText: string, layers: Record<string, Bytes>, glb: Bytes, car?: Bytes): Promise<HallIndex> {
  const index = JSON.parse(indexText) as HallIndex & { kind?: string; formatVersion?: number };
  if (index.kind !== "idavoll-scene" || index.formatVersion !== 2) throw new Error("장면 색인을 읽을 수 없습니다.");
  const hashes = Object.fromEntries(await Promise.all(Object.entries(layers).map(async ([id, bytes]) => [id, await sha256(bytes)])));
  const same = index.bindings.length === Object.keys(layers).length && index.bindings.every((b) => hashes[b.sceneId] === b.layerSha256);
  if (!same) throw new Error("3D 형상이 지금의 결속 레이어에서 만들어지지 않았습니다.");
  if (await sha256(glb) !== index.glbSha256 || (car && await sha256(car) !== index.carSha256)) throw new Error("3D 형상 파일이 색인에 적힌 파일과 다릅니다.");
  return index;
}

const parse = async (glb: Bytes) => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;

export const openHall = (glb: Bytes): Promise<Object3D> => parse(glb);

/** GLTFLoader renames nodes, so a prim is found by the path the exporter wrote on its node. */
export function findExported(root: Object3D, path: string): Object3D | null {
  return root.children.find((c) => c.userData.primPath === path) ?? null;
}
