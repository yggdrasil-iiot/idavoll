// Opens the exported hall: a GLB drawn from the layered USD scene, tied by hashes to the layer that was judged.

import type { Object3D, Vector3Tuple } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { placeBodies } from "./cars";
import { sha256 } from "./report";

/** A car body: its state of assembly, where its wheels would touch the ground, and its paint as linear RGB. */
export interface Body { state: string; position: Vector3Tuple; color: Vector3Tuple }

export interface HallIndex {
  bindingLayerSha256: string;
  glbSha256: string;
  carSha256: string;
  bodies: Body[];
  equipment: { equipmentInstanceId: string; primPath: string }[];
}

type Bytes = Uint8Array<ArrayBuffer>;

/** Refuses a GLB that is not the one exported from exactly this binding layer. */
export async function checkHall(indexText: string, binding: Bytes, glb: Bytes, car: Bytes): Promise<HallIndex> {
  const index = JSON.parse(indexText) as HallIndex & { kind?: string; formatVersion?: number };
  if (index.kind !== "idavoll-scene" || index.formatVersion !== 1) throw new Error("장면 색인을 읽을 수 없습니다.");
  if (await sha256(binding) !== index.bindingLayerSha256) throw new Error("3D 형상이 지금의 결속 레이어에서 만들어지지 않았습니다.");
  if (await sha256(glb) !== index.glbSha256 || await sha256(car) !== index.carSha256) throw new Error("3D 형상 파일이 색인에 적힌 파일과 다릅니다.");
  return index;
}

const parse = async (glb: Bytes) => (await new GLTFLoader().parseAsync(glb.buffer, "")).scene;

export const openHall = (glb: Bytes): Promise<Object3D> => parse(glb);

export const openBodies = async (car: Bytes, bodies: Body[]): Promise<Object3D> => placeBodies(await parse(car), bodies);

/** GLTFLoader renames nodes, so a prim is found by the path the exporter wrote on its node. */
export function findExported(root: Object3D, path: string): Object3D | null {
  return root.children.find((c) => c.userData.primPath === path) ?? null;
}
