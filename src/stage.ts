// The 3D view: camera, light, labels and picking. Draws only when something changed.

import { Box3, Box3Helper, Color, DirectionalLight, HemisphereLight, type Object3D, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3,
  WebGLRenderer } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import type { Placed } from "./scene";

export class Stage {
  onPick: (equipmentId: string) => void = () => {};
  private scene = new Scene();
  private camera = new PerspectiveCamera(40, 1, 0.1, 1000);
  private renderer = new WebGLRenderer({ antialias: true });
  private labels = new CSS2DRenderer();
  private controls: OrbitControls;
  private placed: Placed[] = [];
  private content: Object3D[] = [];
  private tags = new Map<string, HTMLElement[]>();
  private outlines = new Map<string, Box3Helper[]>();

  constructor(private host: HTMLElement) {
    this.scene.background = new Color(0xe9edef);
    this.scene.add(new HemisphereLight(0xffffff, 0x9aa5ab, 2.2));
    const sun = new DirectionalLight(0xffffff, 2);
    sun.position.set(6, 14, 10);
    this.scene.add(sun);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.labels.domElement.style.cssText = "position:absolute;inset:0;pointer-events:none";
    host.append(this.renderer.domElement, this.labels.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.addEventListener("change", () => this.draw());
    new ResizeObserver(() => this.resize()).observe(host);
    let down = new Vector2();
    this.renderer.domElement.addEventListener("pointerdown", (e) => { down = new Vector2(e.clientX, e.clientY); });
    this.renderer.domElement.addEventListener("click", (e) => {
      if (down.distanceTo(new Vector2(e.clientX, e.clientY)) < 4) this.pick(e.offsetX, e.offsetY);
    });
  }

  show(root: Object3D | null, placed: Placed[]): void {
    this.scene.remove(...this.content);
    this.labels.domElement.replaceChildren();
    this.tags.clear();
    this.outlines.clear();
    this.placed = placed;
    this.content = root ? [root] : [];
    if (root) {
      this.scene.add(root);
      root.updateMatrixWorld(true);
      for (const { row, meshes } of placed) {
        const box = new Box3();
        for (const mesh of meshes) box.expandByObject(mesh);
        const element = document.createElement("div");
        element.className = "tag";
        element.dataset.mark = row.mark;
        element.textContent = row.equipment.equipmentInstanceId;
        const tag = new CSS2DObject(element);
        // Above a tall machine, below what hangs from it, so the labels of the two stay apart.
        tag.position.set((box.min.x + box.max.x) / 2, box.min.y > 0.5 ? box.min.y - 0.35 : box.max.y + 0.35, (box.min.z + box.max.z) / 2);
        this.scene.add(tag);
        const outline = new Box3Helper(box, 0x1d2529);
        outline.visible = false;
        this.scene.add(outline);
        this.content.push(tag, outline);
        const id = row.equipment.equipmentInstanceId;
        this.outlines.set(id, [...(this.outlines.get(id) ?? []), outline]);
        this.tags.set(id, [...(this.tags.get(id) ?? []), element]);
      }
    }
    this.resize();
    if (root) this.frame(root);
  }

  select(equipmentId: string | null): void {
    for (const [id, elements] of this.tags) for (const e of elements) e.classList.toggle("selected", id === equipmentId);
    for (const [id, boxes] of this.outlines) for (const b of boxes) b.visible = id === equipmentId;
    this.draw();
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
    const hit = this.content[0] && ray.intersectObject(this.content[0], true)[0]?.object;
    const owner = this.placed.find((p) => (p.meshes as Object3D[]).includes(hit as Object3D));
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

  private draw(): void {
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }
}
