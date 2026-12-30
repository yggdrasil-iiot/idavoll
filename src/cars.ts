// Draws car bodies. One instanced mesh per state and material draws every body in that state.

import { Box3, Color, Group, InstancedMesh, type Material, Matrix4, type Mesh, type MeshStandardMaterial, type Object3D, Vector3, type Vector3Tuple } from "three";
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
/** Recorded colours, and those of the layers under them. The blue is dark, to keep it apart from the blue of a match. */
const COLOURS: Record<string, Vector3Tuple> = { white: [0.8, 0.81, 0.8], red: [0.21, 0.018, 0.022], blue: [0.016, 0.04, 0.12], "e-coat": [0.135, 0.15, 0.125], primer: [0.42, 0.43, 0.43] };

/** state: how far the body is assembled. label: height of its name. side: how far the name stands before the middle of the car. colour: the recorded one; without it a unit gets one of its own. grounded: it stands on the floor, and so does the frame around it. */
export interface CarPlace { unit: string; x: number; z: number; lift?: number; label?: number; side?: number; model?: string; state?: "welded" | "painted" | "doors-off"; colour?: string; grounded?: boolean }
/** What the stage moves. version changes when a model was added. */
export interface Moving { version: number; place: (cars: CarPlace[]) => void }

/** Bodies that move on their skids. A car whose model is not loaded yet is an empty skid. */
export class Fleet implements Moving {
  readonly group = new Group();
  /** Changes when a model was added. */
  version = 0;
  private steel: Material | null = null;
  private parts: { mesh: InstancedMesh; height: number; wears: (car: CarPlace) => boolean }[] = [];

  /** room: for how many cars at a time. */
  constructor(private skid: Object3D, private units: string[], skidHeight: number, private room = units.length) {
    this.group.name = "Fleet";
    this.move(skid, skidHeight, () => true);
  }

  /** height: where the wheels of a body on its skid would touch the ground. A model without a welded state wears the steel of the first one. */
  add(model: string, car: Object3D, height: number): void {
    const welded = stateIn(car, "welded");
    if (welded) this.steel ??= meshesIn(welded)[0]!.material as Material;
    const states: [string, Object3D | undefined, Material?][] = [["painted", stateIn(car, "painted")], ["doors-off", stateIn(car, "doors-off")],
      welded ? ["welded", welded] : ["welded", this.steel ? stateIn(car, "painted") : undefined, this.steel ?? undefined]];
    for (const [state, root, steel] of states) {
      if (root) this.move(root, height, (c) => (c.model ?? "sedan") === model && (c.state ?? "doors-off") === state, steel);
    }
    this.version++;
  }

  /** Something that holds a body while it is lifted. Its foot is that of the skid. */
  hang(root: Object3D, height: number): void {
    this.move(root, height, (c) => (c.lift ?? 0) > 0.02);
  }

  private move(root: Object3D, height: number, wears: (car: CarPlace) => boolean, steel?: Material): void {
    for (const { geometry, material: own } of meshesIn(root)) {
      const material = steel ?? own;
      const mesh = new InstancedMesh(geometry, material, this.room);
      mesh.visible = false;
      mesh.receiveShadow = true;
      // The shell has nearly the whole shadow of a car, and each caster costs a draw call.
      mesh.castShadow = isPaint(mesh) || root === this.skid || material === this.steel;
      this.group.add(mesh);
      this.parts.push({ mesh, height, wears });
    }
  }

  place(cars: CarPlace[]): void {
    // A live record names a car when it comes. It keeps the colour of its place in the list.
    for (const { unit } of cars) if (!this.units.includes(unit)) this.units.push(unit);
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

/** A piece that is off its car, with the middle of it at this place. turn: about the vertical, in radians. lie: about the length of the car, in radians. */
export interface Loose { unit: string; pieces: string[]; at: Vector3Tuple; turn: number; lie?: number; carried: boolean }

/** Cars in the pieces that a record of assembly names. Each car shows the pieces that are on it. A door that is off keeps the colour of its car. */
export class Pieces implements Moving {
  readonly group = new Group();
  version = 0;
  /** The pieces on each car, and the ones that are off. Set before place(). */
  worn = new Map<string, string[]>();
  loose: Loose[] = [];
  /** The recorded colour of each unit. Without one a unit gets one of its own. */
  colours = new Map<string, string>();
  private parts: { mesh: InstancedMesh; matrices: (cars: CarPlace[]) => [string, Matrix4][] }[] = [];
  private boxes = new Map<string, Box3>();
  private heights = new Map<string, number>();

  /** models: the car model of each unit. spare: how many pieces of a kind can be off at a time without a car to go to. */
  constructor(skid: Object3D, skidHeight: number, carrier: Object3D | null, private models: Map<string, string>, private spare = 0) {
    this.group.name = "Fleet";
    this.draw(skid, models.size, true, (cars) => cars.map((c) => [c.unit, new Matrix4().makeTranslation(c.x, skidHeight, c.z)]));
    if (carrier) this.draw(carrier, 2 * models.size, true, () => this.loose.filter((l) => l.carried).map((l) => [l.unit, new Matrix4().makeTranslation(l.at[0], 0, l.at[2])]));
  }

  add(model: string, car: Object3D, height: number): void {
    this.heights.set(model, height);
    const units = [...this.models].filter(([, m]) => m === model).length + this.spare;
    for (const piece of car.children) {
      const name = piece.userData.state as string;
      this.boxes.set(`${model} ${name}`, new Box3().setFromObject(piece));
      const mine = (unit: string) => this.models.get(unit) === model;
      this.draw(piece, units, false, (cars) => [
        ...cars.filter((c) => mine(c.unit) && this.worn.get(c.unit)?.includes(name)).map((c): [string, Matrix4] => [c.unit, new Matrix4().makeTranslation(c.x, height, c.z)]),
        ...this.loose.filter((l) => mine(l.unit) && l.pieces.includes(name)).map((l): [string, Matrix4] => {
          // Every piece turns with the first one, so the glass stays in its door.
          const { x, y, z } = this.boxes.get(`${model} ${l.pieces[0]}`)!.getCenter(new Vector3());
          return [l.unit, new Matrix4().makeTranslation(...l.at).multiply(new Matrix4().makeRotationY(l.turn)).multiply(new Matrix4().makeRotationX(l.lie ?? 0)).multiply(new Matrix4().makeTranslation(-x, -y, -z))];
        }),
      ]);
    }
    this.version++;
  }

  /** Where the middle of a piece is on a car that stands at x. Null while the model is not there. */
  middleOf(unit: string, piece: string, x: number, z: number): Vector3Tuple | null {
    const model = this.models.get(unit) ?? "";
    const middle = this.boxes.get(`${model} ${piece}`)?.getCenter(new Vector3());
    return middle ? [middle.x + x, middle.y + this.heights.get(model)!, middle.z + z] : null;
  }

  /** The middle, the height and the width of a piece on a car that stands at the origin. */
  sizeOf(unit: string, piece: string): { middle: Vector3Tuple; tall: number; wide: number } | null {
    const box = this.boxes.get(`${this.models.get(unit) ?? ""} ${piece}`);
    if (!box) return null;
    const { y, z } = box.getSize(new Vector3());
    return { middle: this.middleOf(unit, piece, 0, 0)!, tall: y, wide: z };
  }

  private draw(root: Object3D, room: number, casts: boolean, matrices: (cars: CarPlace[]) => [string, Matrix4][]): void {
    for (const { geometry, material } of meshesIn(root)) {
      const mesh = new InstancedMesh(geometry, material, room);
      mesh.visible = false;
      mesh.receiveShadow = true;
      mesh.castShadow = casts || isPaint(mesh) || (material as MeshStandardMaterial).name === "Steel";
      this.group.add(mesh);
      this.parts.push({ mesh, matrices });
    }
  }

  place(cars: CarPlace[]): void {
    const units = [...this.models.keys()];
    for (const { mesh, matrices } of this.parts) {
      const here = matrices(cars);
      mesh.count = here.length;
      mesh.visible = here.length > 0;
      here.forEach(([unit, matrix], i) => {
        mesh.setMatrixAt(i, matrix);
        if (isPaint(mesh)) mesh.setColorAt(i, new Color(...(COLOURS[this.colours.get(unit) ?? ""] ?? PAINTS[units.indexOf(unit) % PAINTS.length]!)));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}

/** Finished cars on their own wheels. Each stands and turns as its place says. */
export class Whole implements Moving {
  readonly group = new Group();
  version = 0;
  /** By unit, about the vertical, in radians. Set before place(). */
  turned = new Map<string, number>();
  /** The recorded colour of each unit. Without one a unit gets one of its own. */
  colours = new Map<string, string>();
  private parts: { mesh: InstancedMesh; model: string }[] = [];

  /** models: the car model of each unit. */
  constructor(private models: Map<string, string>) {
    this.group.name = "Fleet";
  }

  /** car: the model in pieces. A finished car has them all. */
  add(model: string, car: Object3D): void {
    const units = [...this.models.values()].filter((m) => m === model).length;
    for (const { geometry, material } of meshesIn(car)) {
      const mesh = new InstancedMesh(geometry, material, units);
      mesh.visible = false;
      mesh.receiveShadow = true;
      mesh.castShadow = isPaint(mesh);
      this.group.add(mesh);
      this.parts.push({ mesh, model });
    }
    this.version++;
  }

  place(cars: CarPlace[]): void {
    const units = [...this.models.keys()];
    for (const { mesh, model } of this.parts) {
      const here = cars.filter((c) => this.models.get(c.unit) === model);
      mesh.count = here.length;
      mesh.visible = here.length > 0;
      here.forEach(({ unit, x, z }, i) => {
        mesh.setMatrixAt(i, new Matrix4().makeRotationY(this.turned.get(unit) ?? 0).setPosition(x, 0, z));
        if (isPaint(mesh)) mesh.setColorAt(i, new Color(...(COLOURS[this.colours.get(unit) ?? ""] ?? PAINTS[units.indexOf(unit) % PAINTS.length]!)));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
