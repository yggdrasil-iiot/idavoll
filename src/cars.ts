// Draws car bodies. One instanced mesh per state and material draws every body in that state.

import { Color, Group, InstancedMesh, Matrix4, type Mesh, type MeshStandardMaterial, type Object3D, type Vector3Tuple } from "three";
import type { Body } from "./hall";

const meshesIn = (root: Object3D): Mesh[] => {
  const found: Mesh[] = [];
  root.traverse((o) => { if ((o as Mesh).isMesh) found.push(o as Mesh); });
  return found;
};
const isPaint = (mesh: Mesh) => (mesh.material as MeshStandardMaterial).name === "Paint";
const stateIn = (car: Object3D, state: string) => car.children.find((c) => c.userData.state === state);

/** Bodies that stand still, as the scene lists them. */
export function placeBodies(car: Object3D, bodies: Body[]): Group {
  const group = new Group();
  group.name = "Bodies";
  for (const state of new Set(bodies.map((b) => b.state))) {
    const here = bodies.filter((b) => b.state === state);
    for (const { geometry, material } of meshesIn(stateIn(car, state)!)) {
      const mesh = new InstancedMesh(geometry, material, here.length);
      here.forEach((body, i) => {
        mesh.setMatrixAt(i, new Matrix4().makeTranslation(...body.position));
        if (isPaint(mesh)) mesh.setColorAt(i, new Color(...body.color));
      });
      group.add(mesh);
    }
  }
  return group;
}

const PAINTS: Vector3Tuple[] = [[0.62, 0.63, 0.62], [0.035, 0.1, 0.075], [0.3, 0.32, 0.33], [0.21, 0.018, 0.022], [0.42, 0.38, 0.3], [0.022, 0.024, 0.027]];
/** Recorded colours. The blue is dark, to keep it apart from the blue of a match. */
const COLOURS: Record<string, Vector3Tuple> = { white: [0.8, 0.81, 0.8], red: [0.21, 0.018, 0.022], blue: [0.016, 0.04, 0.12] };

/** state: how far the body is assembled. colour: the recorded one; without it a unit gets one of its own. */
export interface CarPlace { unit: string; x: number; z: number; lift?: number; model?: string; state?: "painted" | "doors-off"; colour?: string }

/** Bodies that move on their skids. A car whose model is not loaded yet is an empty skid. */
export class Fleet {
  readonly group = new Group();
  /** Changes when a model was added. */
  version = 0;
  private parts: { mesh: InstancedMesh; height: number; wears: (car: CarPlace) => boolean }[] = [];

  constructor(private skid: Object3D, private units: string[], skidHeight: number) {
    this.group.name = "Fleet";
    this.move(skid, skidHeight, () => true);
  }

  /** height: where the wheels of a body on its skid would touch the ground. */
  add(model: string, car: Object3D, height: number): void {
    for (const state of ["painted", "doors-off"]) {
      this.move(stateIn(car, state)!, height, (c) => (c.model ?? "sedan") === model && (c.state ?? "doors-off") === state);
    }
    this.version++;
  }

  private move(root: Object3D, height: number, wears: (car: CarPlace) => boolean): void {
    for (const { geometry, material } of meshesIn(root)) {
      const mesh = new InstancedMesh(geometry, material, this.units.length);
      mesh.visible = false;
      mesh.receiveShadow = true;
      // The shell has nearly the whole shadow of a car, and each caster costs a draw call.
      mesh.castShadow = isPaint(mesh) || root === this.skid;
      this.group.add(mesh);
      this.parts.push({ mesh, height, wears });
    }
  }

  place(cars: CarPlace[]): void {
    for (const { mesh, height, wears } of this.parts) {
      const here = cars.filter(wears);
      mesh.count = here.length;
      mesh.visible = here.length > 0;
      here.forEach(({ unit, x, z, lift = 0, colour }, i) => {
        mesh.setMatrixAt(i, new Matrix4().makeTranslation(x, height + lift, z));
        if (isPaint(mesh)) mesh.setColorAt(i, new Color(...(COLOURS[colour ?? ""] ?? PAINTS[this.units.indexOf(unit) % PAINTS.length]!)));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
