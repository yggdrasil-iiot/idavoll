// Puts car bodies into the hall. One instanced mesh per state and material draws every body in that state.

import { Color, Group, InstancedMesh, Matrix4, type Mesh, type MeshStandardMaterial, type Object3D } from "three";
import type { Body } from "./hall";

/** Moves the bodies to where the list says; calling it again replaces them. */
export function placeBodies(car: Object3D, bodies: Body[]): Group {
  const group = new Group();
  group.name = "Bodies";
  for (const state of car.children) {
    const here = bodies.filter((b) => b.state === state.userData.state);
    if (!here.length) continue;
    state.traverse((o) => {
      if (!(o as Mesh).isMesh) return;
      const { geometry, material } = o as Mesh;
      const mesh = new InstancedMesh(geometry, material, here.length);
      const painted = (material as MeshStandardMaterial).name === "Paint";
      here.forEach((body, i) => {
        mesh.setMatrixAt(i, new Matrix4().makeTranslation(...body.position));
        if (painted) mesh.setColorAt(i, new Color(...body.color));
      });
      group.add(mesh);
    });
  }
  return group;
}
