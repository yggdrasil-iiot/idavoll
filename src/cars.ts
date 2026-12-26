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

/** Bodies that move along the line on their skids. A unit keeps its colour. */
export class Fleet {
  readonly group = new Group();
  private parts: { mesh: InstancedMesh; height: number }[];

  constructor(car: Object3D, skid: Object3D, private units: string[], heights: { skid: number; body: number }) {
    const moving = (mesh: Mesh, height: number) => {
      const copy = new InstancedMesh(mesh.geometry, mesh.material, units.length);
      copy.count = 0;
      copy.frustumCulled = false;
      this.group.add(copy);
      return { mesh: copy, height };
    };
    this.group.name = "Fleet";
    this.parts = [...meshesIn(stateIn(car, "doors-off")!).map((m) => moving(m, heights.body)), ...meshesIn(skid).map((m) => moving(m, heights.skid))];
  }

  place(cars: { unit: string; x: number; z: number }[]): void {
    for (const { mesh, height } of this.parts) {
      mesh.count = cars.length;
      cars.forEach(({ unit, x, z }, i) => {
        mesh.setMatrixAt(i, new Matrix4().makeTranslation(x, height, z));
        if (isPaint(mesh)) mesh.setColorAt(i, new Color(...PAINTS[this.units.indexOf(unit) % PAINTS.length]!));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
