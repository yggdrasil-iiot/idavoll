// The way of a command in the hall: from the controller through Heimdall's write boundary to the tool.

import { BoxGeometry, CatmullRomCurve3, Group, Mesh, MeshBasicMaterial, OctahedronGeometry, Shape, ShapeGeometry, Path, TubeGeometry, Vector2, Vector3 } from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import type { Flight, Mark } from "./commands";

/** Where the other way comes from: the cable tray over the line. */
const NETWORK = new Vector3(-9.2, 3.5, -2.6);
/** The top of the control cabinet behind station 1, in scene metres. */
const CONTROLLER = new Vector3(-4.75, 2.05, -3.6);
const COLOR: Record<Mark, number> = { sent: 0x1d2529, denied: 0xc2410c, applied: 0x2f7dc1, unrecorded: 0xc2185b };

const label = (text: string, className: string, at: Vector3) => {
  const element = document.createElement("div");
  element.className = `tag ${className}`;
  element.textContent = text;
  const tag = new CSS2DObject(element);
  tag.position.copy(at);
  return tag;
};
const flat = (color: number) => new MeshBasicMaterial({ color, toneMapped: false });

export class Route {
  readonly group = new Group();
  /** One curve up to the boundary, one from there to the tool. */
  private ways: [CatmullRomCurve3, CatmullRomCurve3];
  private direct: CatmullRomCurve3;
  private token = new Mesh(new OctahedronGeometry(0.15), flat(COLOR.sent));
  private bar = new Mesh(new BoxGeometry(0.9, 0.07, 0.05), flat(COLOR.denied));
  private frame: Mesh<ShapeGeometry, MeshBasicMaterial>;
  private name = label("", "command", new Vector3());

  /** open: draws a second way that does not go through the boundary. */
  constructor(tool: Vector3, open = false) {
    const boundary = new Vector3(tool.x, 2.85, -1.8);
    const way = (...points: Vector3[]) => new CatmullRomCurve3(points, false, "catmullrom", 0.15);
    this.ways = [
      way(CONTROLLER, new Vector3(CONTROLLER.x, 2.85, -3.3), new Vector3(tool.x + 0.3, 2.85, -3.3), new Vector3(tool.x, 2.85, -3), boundary),
      way(boundary, new Vector3(tool.x, 2.85, tool.z - 0.2), tool),
    ];
    this.direct = way(NETWORK, new Vector3(-9.2, 2.6, -1.6), new Vector3(tool.x - 0.9, 2.35, -0.6), tool.clone().add(new Vector3(-0.12, 0, 0)));
    if (open) this.group.add(new Mesh(new TubeGeometry(this.direct, 60, 0.022, 6), flat(0x1d2529)), label("라인 네트워크", "boundary", NETWORK.clone().add(new Vector3(0, 0.3, 0))));
    const corners = (a: number) => [new Vector2(-a, -a), new Vector2(a, -a), new Vector2(a, a), new Vector2(-a, a)];
    const shape = new Shape(corners(0.5));
    shape.holes.push(new Path(corners(0.44)));
    this.frame = new Mesh(new ShapeGeometry(shape), flat(COLOR.sent));
    this.frame.material.side = 2;
    this.frame.position.copy(boundary);
    this.bar.position.copy(boundary);
    this.group.add(...this.ways.map((w) => new Mesh(new TubeGeometry(w, 60, 0.022, 6), flat(0x1d2529))), this.frame, this.bar, this.token, this.name, label("쓰기 경계", "boundary", boundary.clone().add(new Vector3(0, 0.72, 0))));
    this.show(null);
  }

  private at = (along: number, direct = false) => (direct ? this.direct.getPointAt(along) : along < 0.5 ? this.ways[0].getPointAt(along * 2) : this.ways[1].getPointAt(along * 2 - 1));

  show(flight: Flight | null): void {
    this.token.visible = this.name.visible = flight !== null;
    this.bar.visible = flight?.mark === "denied";
    this.frame.material.color.set(flight && flight.along === 0.5 ? COLOR[flight.mark] : COLOR.sent);
    if (!flight) return;
    // A refused command stands in front of the boundary, not in it.
    const at = this.at(flight.mark === "denied" ? 0.47 : flight.along, flight.direct);
    this.token.position.copy(at);
    this.token.material.color.set(COLOR[flight.mark]);
    // Over the tool, whose own name is at its lower end.
    this.name.position.copy(at).y += flight.along > 0.75 && !flight.direct ? 0.42 : -0.42;
    this.name.element.dataset.mark = flight.mark;
    this.name.element.textContent = flight.text;
  }
}
