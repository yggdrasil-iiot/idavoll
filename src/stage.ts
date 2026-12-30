// The 3D view: camera, light, labels and picking. Draws only when something changed.

import { Box3, Box3Helper, BoxGeometry, Color, DirectionalLight, HemisphereLight, type Material, Mesh, MeshBasicMaterial, NeutralToneMapping, type Object3D, PCFShadowMap, Path, PerspectiveCamera,
  PMREMGenerator, Raycaster, Scene, Shape, ShapeGeometry, Vector2, Vector3, type Vector3Tuple, WebGLRenderer } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import type { CarPlace, Moving } from "./cars";
import type { Flight } from "./commands";
import { verdictText } from "./incidents";
import { fitting } from "./labels";
import { nameOf } from "./names";
import type { Mark } from "./report";
import { Route } from "./route";
import type { Placed } from "./scene";
import type { View } from "./views";

/** Parts above the light: a roof that shaded the hall would leave it dark. */
const OVERHEAD = /^(Roof|Truss|Purlin|Luminaire|BackWall|EndWall|Duct|CableTray)/;
/** Storage behind the line. Its shadows fall away from every view, and it has a large share of the triangles. */
const BEHIND = /^Pallet/;

/** About how wide a label will be, for one that is not on the screen. */
const widthOf = (text: string) => [...text].reduce((sum, c) => sum + (c > "\u1100" ? 13 : 8), 18);

function carFrame(): Mesh {
  const [x, z, border] = [2.25, 1.12, 0.13];
  const corners = (a: number, b: number) => [new Vector2(-a, -b), new Vector2(a, -b), new Vector2(a, b), new Vector2(-a, b)];
  const shape = new Shape(corners(x, z));
  shape.holes.push(new Path(corners(x - border, z - border)));
  const frame = new Mesh(new ShapeGeometry(shape).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0xc2185b, toneMapped: false }));
  return frame;
}

export class Stage {
  onPick: (equipmentId: string) => void = () => {};
  onPickCar: (unit: string) => void = () => {};
  private scene = new Scene();
  private camera = new PerspectiveCamera(40, 1, 0.1, 1000);
  private renderer = new WebGLRenderer({ antialias: true });
  private sun = new DirectionalLight(0xfff4e4, 2.6);
  private labels = new CSS2DRenderer();
  private controls: OrbitControls;
  private placed: Placed[] = [];
  private content: Object3D[] = [];
  private tags: { id: string; mark: Mark; object: CSS2DObject; element: HTMLElement }[] = [];
  private carTags = new Map<string, CSS2DObject>();
  /** Names of what moves without being a car. */
  private flags = new Map<string, CSS2DObject>();
  private carPlaces = "";
  /** The room that each car takes, by unit. */
  private carBoxes = new Map<string, Box3>();
  /** Marks on the floor of the conveyor around cars that may be affected. */
  private frames = Array.from({ length: 3 }, () => carFrame());
  private selected: string | null = null;
  private flight = 0;
  private outlines = new Map<string, Box3Helper[]>();
  private route: Route | null = null;
  private bars: Mesh[] = [];
  /** Machines at work and the cars, while annotate() is used. */
  private busy = new Set<string>();
  private followed: string | null = null;

  constructor(private host: HTMLElement) {
    this.scene.background = new Color(0xe9edef);
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    const environment = new PMREMGenerator(this.renderer);
    this.scene.environment = environment.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.5;
    environment.dispose();
    this.scene.add(new HemisphereLight(0xffffff, 0xa9aeb0, 0.35), this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.radius = 4;
    this.sun.shadow.normalBias = 0.03;
    // Shadows are drawn once, and again when a car moves.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.labels.domElement.style.cssText = "position:absolute;inset:0;pointer-events:none";
    host.append(this.renderer.domElement, this.labels.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.addEventListener("change", () => this.draw());
    this.controls.addEventListener("start", () => cancelAnimationFrame(this.flight));
    new ResizeObserver(() => this.resize()).observe(host);
    let down = new Vector2();
    this.renderer.domElement.addEventListener("pointerdown", (e) => { down = new Vector2(e.clientX, e.clientY); });
    this.renderer.domElement.addEventListener("click", (e) => {
      if (down.distanceTo(new Vector2(e.clientX, e.clientY)) < 4) this.pick(e.offsetX, e.offsetY);
    });
  }

  /** view: where to stand; without one the whole scene is brought into view. */
  show(root: Object3D | null, placed: Placed[], view?: View): void {
    this.scene.remove(...this.content);
    this.labels.domElement.replaceChildren();
    this.tags = [];
    this.carTags.clear();
    this.flags.clear();
    this.carBoxes.clear();
    this.carPlaces = "";
    this.route = null;
    this.bars = [];
    this.busy.clear();
    this.followed = null;
    this.selected = null;
    cancelAnimationFrame(this.flight);
    this.outlines.clear();
    this.placed = placed;
    this.content = root ? [root] : [];
    if (root) {
      this.scene.add(root, ...this.frames);
      for (const frame of this.frames) frame.visible = false;
      root.updateMatrixWorld(true);
      for (const { row, meshes } of placed) {
        const box = new Box3();
        for (const mesh of meshes) box.expandByObject(mesh);
        const element = document.createElement("div");
        element.className = "tag";
        element.dataset.mark = row.mark;
        element.textContent = nameOf(row.equipment.equipmentInstanceId);
        element.title = row.equipment.equipmentInstanceId;
        element.addEventListener("click", () => this.onPick(row.equipment.equipmentInstanceId));
        const tag = new CSS2DObject(element);
        // Above a tall machine, at the lower end of what hangs from it, so the labels of the two stay apart and off the car below.
        tag.position.set((box.min.x + box.max.x) / 2, box.min.y > 0.5 ? box.min.y + 0.05 : box.max.y + 0.35, (box.min.z + box.max.z) / 2);
        this.scene.add(tag);
        const outline = new Box3Helper(box, 0x1d2529);
        outline.visible = false;
        this.scene.add(outline);
        this.content.push(tag, outline);
        const id = row.equipment.equipmentInstanceId;
        this.outlines.set(id, [...(this.outlines.get(id) ?? []), outline]);
        this.tags.push({ id, mark: row.mark, object: tag, element });
      }
    }
    if (root) this.light(root, placed);
    this.resize();
    if (view) this.look(view);
    else if (root) this.frame(root);
  }

  /** Puts the cars where the replay has them. An estimated place is marked on the label. framed: marked on the floor as a car that may be affected. others: changes when something else moved. */
  showCars(fleet: Moving, cars: (CarPlace & { name: string; verdict: string | null; framed?: boolean; estimated: boolean })[], others = ""): void {
    const framed = (c: { verdict: string | null; framed?: boolean }) => c.framed ?? c.verdict === "affected-candidate";
    fleet.place(cars);
    this.carBoxes = new Map(cars.map(({ unit, x, z, lift = 0 }) => [unit, new Box3(new Vector3(x - 2.1, 0.5 + lift, z - 0.9), new Vector3(x + 2.1, 2.1 + lift, z + 0.9))]));
    for (const [unit, tag] of this.carTags) {
      if (cars.some((c) => c.unit === unit)) continue;
      tag.removeFromParent();
      this.carTags.delete(unit);
      this.tags = this.tags.filter((t) => t.object !== tag);
    }
    this.frames.forEach((frame, i) => {
      const car = cars.filter(framed)[i];
      frame.visible = Boolean(car);
      if (car) frame.position.set(car.x, car.grounded ? 0.05 : 0.66, car.z);
    });
    for (const car of cars) {
      const { unit, name, verdict, estimated, x, z, lift = 0, label = 2.35, side = 0 } = car;
      let tag = this.carTags.get(unit);
      if (!tag) {
        const element = document.createElement("div");
        element.className = "tag car";
        element.textContent = name;
        element.addEventListener("click", () => this.onPickCar(unit));
        tag = new CSS2DObject(element);
        this.carTags.set(unit, tag);
        this.tags.push({ id: unit, mark: "none", object: tag, element });
        this.scene.add(tag);
        this.content.push(tag);
      }
      tag.position.set(x, label + lift, z + side);
      tag.element.classList.toggle("estimated", estimated);
      tag.element.dataset.verdict = framed(car) ? "affected-candidate" : verdict ?? "";
      tag.element.textContent = [name, verdict && verdict !== "not-affected-within-scope" ? verdictText(verdict) : "", estimated ? "위치 추정" : ""].filter(Boolean).join(" · ");
      // Only for the order in which labels get room.
      this.tags.find((t) => t.object === tag)!.mark = framed(car) ? "problem" : "none";
    }
    // Shadows cost about as much as the picture, so they are drawn again only when a car moved.
    const places = [fleet.version, others, ...cars.map((c) => `${c.unit} ${c.state} ${c.x} ${c.z} ${c.lift}`)].join();
    if (places !== this.carPlaces) this.renderer.shadowMap.needsUpdate = true;
    this.carPlaces = places;
    this.draw();
  }

  /** Names what moves without being a car, where it is. The next showCars() draws it. */
  showFlags(flags: { id: string; text: string; at: Vector3Tuple; estimated: boolean }[]): void {
    for (const [id, tag] of this.flags) {
      if (flags.some((f) => f.id === id)) continue;
      tag.removeFromParent();
      this.flags.delete(id);
      this.tags = this.tags.filter((t) => t.object !== tag);
    }
    for (const { id, text, at, estimated } of flags) {
      let tag = this.flags.get(id);
      if (!tag) {
        const element = document.createElement("div");
        element.className = "tag car";
        tag = new CSS2DObject(element);
        this.flags.set(id, tag);
        this.tags.push({ id, mark: "none", object: tag, element });
        this.scene.add(tag);
        this.content.push(tag);
      }
      tag.position.set(...at);
      tag.element.textContent = estimated ? `${text} · 위치 추정` : text;
      tag.element.classList.toggle("estimated", estimated);
    }
  }

  /** Draws a command on its way to a piece of equipment. The way is drawn with the first call. open: there is also a way past the boundary. */
  showCommand(equipmentId: string, flight: Flight | null, open = false): void {
    if (!this.route) {
      const box = this.outlines.get(equipmentId)![0]!.box;
      this.route = new Route(new Vector3((box.min.x + box.max.x) / 2, box.min.y + 0.75, box.max.z - 0.9), open);
      this.scene.add(this.route.group);
      this.content.push(this.route.group);
    }
    this.route.show(flight);
    this.draw();
  }

  /** Bars across the ends of the lanes that are blocked. */
  block(ids: string[]): void {
    if (ids.join() === this.bars.map((b) => b.name).join()) return;
    for (const bar of this.bars) bar.removeFromParent();
    this.bars = ids.map((id) => {
      const { min, max } = this.outlines.get(id)![0]!.box;
      const bar = new Mesh(new BoxGeometry(0.16, 0.3, max.z - min.z), new MeshBasicMaterial({ color: 0x1d2529, toneMapped: false }));
      bar.name = id;
      bar.position.set(max.x - 0.1, 1.15, (min.z + max.z) / 2);
      return bar;
    });
    this.scene.add(...this.bars);
    this.content.push(...this.bars);
    this.draw();
  }

  /** Marks the machines of which a twin said that they are not as it expects. */
  differ(ids: Set<string>): void {
    for (const { id, element } of this.tags) element.classList.toggle("differs", ids.has(id));
    this.draw();
  }

  /** Says next to a machine what it was doing, and marks the car that is followed. */
  annotate(notes: Map<string, string>, followed: string | null): void {
    const busy = new Set([...notes.keys(), ...this.carTags.keys(), ...this.flags.keys()]);
    let changed = [...busy].join() !== [...this.busy].join() || followed !== this.followed;
    this.followed = followed;
    this.busy = busy;
    for (const { id, element } of this.tags) {
      element.classList.toggle("followed", id === followed);
      if (this.carTags.has(id) || this.flags.has(id)) continue;
      const note = notes.get(id);
      const text = note ? `${nameOf(id)} · ${note}` : nameOf(id);
      if (element.textContent !== text) [element.textContent, changed] = [text, true];
      element.classList.toggle("busy", note !== undefined);
    }
    if (changed) this.draw();
  }

  select(equipmentId: string | null): void {
    this.selected = equipmentId;
    for (const { id, element } of this.tags) element.classList.toggle("selected", id === equipmentId);
    for (const [id, boxes] of this.outlines) for (const b of boxes) b.visible = id === equipmentId;
    this.draw();
  }

  /** Goes to a view, in one step for people who asked their system for less motion. */
  fly({ from, to }: View): void {
    cancelAnimationFrame(this.flight);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return this.look({ from, to });
    const [fromHere, toHere] = [this.camera.position.clone(), this.controls.target.clone()];
    const begin = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - begin) / 1100));
      const eased = t * t * (3 - 2 * t);
      this.look({
        from: fromHere.clone().lerp(new Vector3(...from), eased).toArray(),
        to: toHere.clone().lerp(new Vector3(...to), eased).toArray(),
      });
      if (t < 1) this.flight = requestAnimationFrame(step);
    };
    this.flight = requestAnimationFrame(step);
  }

  look({ from, to }: View): void {
    this.camera.near = 0.1;
    this.camera.far = 200;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(...from);
    this.controls.target.set(...to);
    this.controls.update();
    this.draw();
  }

  private light(root: Object3D, placed: Placed[]): void {
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.receiveShadow = true;
      let part: Object3D = o;
      while (part.parent && part.parent !== root) part = part.parent;
      if (part.name === "Fleet") return; // it says itself what casts a shadow
      const glass = !Array.isArray(o.material) && (o.material as Material).transparent;
      o.castShadow = !glass && !OVERHEAD.test(part.name) && !BEHIND.test(part.name);
    });
    // Shadows are drawn around the machines; the rest of the hall is too far away to need them.
    const box = new Box3();
    for (const { meshes } of placed) for (const mesh of meshes) box.expandByObject(mesh);
    if (box.isEmpty()) box.setFromObject(root);
    const center = box.getCenter(new Vector3());
    const reach = Math.max(box.getSize(new Vector3()).length() / 2 + 6, 1);
    const { shadow } = this.sun;
    Object.assign(shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 4 });
    shadow.camera.updateProjectionMatrix();
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(new Vector3(0.28, 1, 0.42).normalize(), reach * 2);
    this.renderer.shadowMap.needsUpdate = true;
  }

  private frame(root: Object3D): void {
    const box = new Box3().setFromObject(root);
    if (box.isEmpty()) return;
    const center = box.getCenter(new Vector3());
    // Far enough for the bounding sphere to fit the narrower side of the view.
    const radius = box.getSize(new Vector3()).length() / 2;
    const half = Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * Math.min(1, this.camera.aspect));
    const distance = radius / Math.sin(half);
    this.camera.near = distance / 100;
    this.camera.far = distance * 20;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(center).addScaledVector(new Vector3(-0.2, 0.4, 0.9).normalize(), distance);
    this.controls.target.copy(center);
    this.controls.update();
  }

  private pick(x: number, y: number): void {
    const { clientWidth, clientHeight } = this.host;
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2((x / clientWidth) * 2 - 1, 1 - (y / clientHeight) * 2), this.camera);
    const first = this.content[0] && ray.intersectObject(this.content[0], true)[0];
    const owner = this.placed.find((p) => (p.meshes as Object3D[]).includes(first?.object as Object3D));
    // A car is one of many instances, so the room that it takes tells which one was meant.
    const car = first && !owner && [...this.carBoxes].find(([, box]) => box.clone().expandByScalar(0.05).containsPoint(first.point));
    if (car) this.onPickCar(car[0]);
    if (owner) this.onPick(owner.row.equipment.equipmentInstanceId);
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.host;
    if (!clientWidth || !clientHeight) return;
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(clientWidth, clientHeight);
    this.labels.setSize(clientWidth, clientHeight);
    this.draw();
  }

  private fitLabels(): void {
    const { clientWidth, clientHeight } = this.host;
    this.camera.updateMatrixWorld();
    const labels = this.tags.map(({ id, mark, object, element }) => {
      const at = object.position.clone().applyMatrix4(this.camera.matrixWorldInverse);
      const depth = -at.z;
      at.applyMatrix4(this.camera.projectionMatrix);
      // An element has no size until it was shown once.
      const [width, height] = [element.offsetWidth || widthOf(element.textContent), element.offsetHeight || 24];
      return { mark, selected: id === this.selected || id === this.followed, busy: !this.busy.has(id) ? 0 : this.carTags.has(id) || this.flags.has(id) ? 2 : 1, depth, width, height, x: ((at.x + 1) / 2) * clientWidth, y: ((1 - at.y) / 2) * clientHeight };
    });
    const shown = fitting(labels, clientWidth, clientHeight);
    this.tags.forEach(({ object }, i) => { object.visible = shown.has(i); });
  }

  private draw(): void {
    this.fitLabels();
    this.renderer.render(this.scene, this.camera);
    this.host.dataset.drawCalls = String(this.renderer.info.render.calls);
    this.labels.render(this.scene, this.camera);
  }
}
