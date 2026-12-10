/**
 * The interviewer and office, built entirely from three.js shapes (no downloaded models or textures).
 * Units: the head is 2 tall. Loaded with a dynamic import so three stays out of the main bundle.
 */
import * as THREE from "three";

export type Mood = "idle" | "speaking" | "listening";

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bump = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);

// ----- head shape, shared by the skin mesh and everything that sits on it -----
const RX = 0.76;
const RY = 1.0;
const RZ = 0.84;
const narrow = (v: number) => 1 - 0.23 * smooth(0, 1, -v) ** 1.5;
const depth = (v: number) => 1 - 0.1 * smooth(0.2, 1, -v);

/** Nose, eye sockets and cheeks, as forward offsets on the front of the head. */
const relief = (x: number, y: number) =>
  0.1 * bump(x, y, 0, -0.23, 0.085, 0.085) +
  0.065 * bump(x, y, 0, -0.08, 0.055, 0.17) +
  0.035 * (bump(x, y, 0.085, -0.255, 0.05, 0.045) + bump(x, y, -0.085, -0.255, 0.05, 0.045)) -
  0.065 * (bump(x, y, 0.28, 0.04, 0.15, 0.1) + bump(x, y, -0.28, 0.04, 0.15, 0.1)) +
  0.025 * bump(x, y, 0, 0.2, 0.5, 0.08) +
  0.035 * bump(x, y, 0, -0.78, 0.2, 0.13);

function front(x: number, y: number): number {
  const v = y / RY;
  const u = x / (RX * narrow(v));
  const w = Math.sqrt(Math.max(0, 1 - u * u - v * v));
  return RZ * w * depth(v) + relief(x, y) * smooth(0, 0.4, w);
}

function headGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 160, 128);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i);
    const v = p.getY(i);
    const w = p.getZ(i);
    const x = u * RX * narrow(v);
    const y = v * RY;
    p.setXYZ(i, x, y, w * RZ * depth(v) + (w > 0 ? relief(x, y) * smooth(0, 0.4, w) : 0));
  }
  g.computeVertexNormals();
  return g;
}

function hairGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 192, 144);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i);
    const v = p.getY(i);
    const w = p.getZ(i);
    // Where the hair stops: high on the forehead, over the ears at the sides, low at the nape.
    const line = w > 0 ? -0.02 + 0.66 * smooth(0.25, 0.8, w) + 0.04 * u : -0.02 + 0.5 * w;
    const cover = smooth(-0.07, 0.09, v - line);
    const sweep = 0.09 * bump(u, v, -0.18, 0.9, 0.6, 0.35) * smooth(-0.2, 0.5, w);
    const s = 0.955 + cover * (0.095 + sweep + 0.006 * Math.sin(u * 38 + v * 9) * smooth(0.3, 0.8, v));
    p.setXYZ(i, u * RX * narrow(v) * s, v * RY * s + sweep * cover * 0.5, w * RZ * depth(v) * s);
  }
  g.computeVertexNormals();
  return g;
}

// ----- torso shape: a rounded jacket, wider than deep -----
const PROFILE: [number, number][] = [[-4.4, 1.34], [-3.3, 1.3], [-2.6, 1.36], [-2.05, 1.56], [-1.72, 1.5], [-1.48, 1.18], [-1.3, 0.7], [-1.16, 0.4], [-1.1, 0.33]];
const FLAT = 0.5;

// The same points make the jacket and place the cloth on it, so nothing pokes through.
const OUTLINE = new THREE.SplineCurve(PROFILE.map(([y, r]) => new THREE.Vector2(r, y))).getPoints(80);

function radius(y: number): number {
  const i = OUTLINE.findIndex((p) => p.y >= y);
  if (i <= 0) return OUTLINE.at(i)!.x;
  const a = OUTLINE[i - 1]!;
  const b = OUTLINE[i]!;
  return a.x + (b.x - a.x) * ((y - a.y) / (b.y - a.y || 1));
}
const chest = (x: number, y: number) => FLAT * Math.sqrt(Math.max(0.0025, radius(y) ** 2 - x * x));

/** A piece of cloth lying on the chest between two edges. */
function patch(left: (y: number) => number, right: (y: number) => number, y0: number, y1: number, lift: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 16, 48);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const y = y0 + (p.getY(i) + 0.5) * (y1 - y0);
    const x = left(y) + (p.getX(i) + 0.5) * (right(y) - left(y));
    p.setXYZ(i, x, y, chest(x, y) + lift);
  }
  g.computeVertexNormals();
  return g;
}

export function mountInterviewer(host: HTMLElement, mood: () => Mood, reducedMotion: boolean): () => void {
  const renderer = new THREE.WebGLRenderer({ antialias: true }); // throws without WebGL
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  Object.assign(renderer.domElement.style, { width: "100%", height: "100%", display: "block" });
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#c9cdd3");
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);

  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string, roughness = 0.7) => {
    const key = color + roughness;
    let m = materials.get(key);
    if (!m) materials.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide })));
    return m;
  };
  const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const ball = (parent: THREE.Object3D, material: THREE.Material, [x, y, z]: number[], [sx, sy, sz]: number[]) => {
    const mesh = add(parent, new THREE.SphereGeometry(1, 32, 24), material, x, y, z);
    mesh.scale.set(sx!, sy!, sz!);
    mesh.castShadow = false;
    return mesh;
  };
  /** A rounded line following the face, thinner at both ends. */
  const stroke = (parent: THREE.Object3D, material: THREE.Material, points: [number, number][], thick: number, lift = 0.004) => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, front(x, y) + lift)));
    const g = new THREE.TubeGeometry(curve, 40, thick, 12);
    const p = g.attributes.position!;
    const centre = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const t = Math.floor(i / 13) / 40;
      curve.getPointAt(t, centre);
      const s = 0.25 + 0.75 * Math.sin(Math.PI * (0.08 + 0.84 * t));
      p.setXYZ(i, centre.x + (p.getX(i) - centre.x) * s, centre.y + (p.getY(i) - centre.y) * s, centre.z + (p.getZ(i) - centre.z) * s);
    }
    const mesh = add(parent, g, material);
    mesh.castShadow = false;
    return mesh;
  };
  const limb = (parent: THREE.Object3D, material: THREE.Material, a: number[], b: number[], r: number) => {
    const from = new THREE.Vector3(...(a as [number, number, number]));
    const to = new THREE.Vector3(...(b as [number, number, number]));
    const dir = to.clone().sub(from);
    const mesh = add(parent, new THREE.CapsuleGeometry(r, dir.length(), 12, 32), material);
    mesh.position.copy(from).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return mesh;
  };

  const skin = mat("#c98f6e", 0.62);
  const hair = mat("#2c1e17", 0.55);
  const jacket = mat("#27334a", 0.82);
  const lapel = mat("#2f3d58", 0.7);

  // ----- head -----
  const head = new THREE.Group();
  head.position.set(0, 0.02, 0.06);
  add(head, headGeometry(), skin);
  add(head, hairGeometry(), hair);
  for (const side of [-1, 1]) {
    ball(head, skin, [side * 0.74, -0.08, -0.04], [0.09, 0.19, 0.13]);
    ball(head, mat("#b0745a"), [side * 0.805, -0.08, -0.01], [0.035, 0.11, 0.065]);
  }

  const eyes: THREE.Group[] = [];
  const lids: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const x = side * 0.275;
    const y = 0.04;
    const z = front(x, y);
    const eye = new THREE.Group();
    eye.position.set(x, y, z - 0.012);
    ball(eye, mat("#e9e5e0", 0.35), [0, 0, 0], [0.115, 0.058, 0.035]);
    ball(eye, mat("#4a3022", 0.25), [-side * 0.008, 0, 0.026], [0.05, 0.05, 0.02]);
    ball(eye, mat("#0d0a09", 0.2), [-side * 0.008, 0, 0.041], [0.024, 0.024, 0.008]);
    ball(eye, new THREE.MeshStandardMaterial({ emissive: "#ffffff", emissiveIntensity: 0.9 }), [-side * 0.008 + 0.018, 0.017, 0.049], [0.009, 0.009, 0.004]);
    head.add(eye);
    eyes.push(eye);
    stroke(head, mat("#3a241b"), [[x - 0.125, y + 0.002], [x - 0.06, y + 0.055], [x + 0.03, y + 0.062], [x + 0.125, y + 0.008]], 0.016, 0.026);
    stroke(head, mat("#a96e55"), [[x - 0.11, y - 0.035], [x, y - 0.063], [x + 0.11, y - 0.03]], 0.007, 0.012);
    lids.push(stroke(head, mat("#3a241b"), [[x - 0.12, y], [x, y - 0.022], [x + 0.12, y + 0.004]], 0.014, 0.03));
    stroke(head, hair, [[side * 0.12, 0.185], [side * 0.27, 0.235], [side * 0.44, 0.19]], 0.028, 0.006);
    ball(head, mat("#9a604b"), [side * 0.05, -0.287, front(side * 0.05, -0.287) - 0.006], [0.025, 0.012, 0.014]);
  }

  const lip = mat("#a4584d", 0.45);
  const MY = -0.46;
  const inside = ball(head, mat("#3b1714", 0.9), [0, MY, front(0, MY) - 0.022], [0.15, 0.001, 0.03]);
  const teeth = ball(head, mat("#e6e0d8", 0.4), [0, MY, front(0, MY) - 0.012], [0.11, 0.001, 0.026]);
  stroke(head, lip, [[-0.2, MY + 0.012], [-0.09, MY + 0.027], [0, MY + 0.016], [0.09, MY + 0.027], [0.2, MY + 0.012]], 0.025, 0.002);
  const lower = stroke(head, lip, [[-0.185, MY + 0.004], [-0.09, MY - 0.032], [0, MY - 0.04], [0.09, MY - 0.032], [0.185, MY + 0.004]], 0.031, 0.002);

  // ----- body -----
  const body = new THREE.Group();
  add(body, new THREE.CylinderGeometry(0.34, 0.39, 0.9, 48, 1, true), mat("#bd8465", 0.65), 0, -0.98, -0.04);
  const torso = add(body, new THREE.LatheGeometry(OUTLINE, 128), jacket);
  torso.scale.z = FLAT;

  const vee = (y: number) => 0.4 * smooth(-3.0, -1.12, y) ** 0.8 + 0.01;
  add(body, patch((y) => -vee(y), vee, -2.95, -1.12, 0.012), mat("#eef0f3", 0.6));
  add(body, patch((y) => -0.055 - 0.085 * smooth(-1.5, -2.7, y), (y) => 0.055 + 0.085 * smooth(-1.5, -2.7, y), -2.9, -1.42, 0.03), mat("#7b2f3a", 0.45));
  ball(body, mat("#8a3642", 0.45), [0, -1.42, chest(0, -1.42) + 0.025], [0.1, 0.08, 0.055]);
  const collarFlap = mat("#f6f7f9", 0.55);
  for (const side of [-1, 1]) {
    const edge = (a: (y: number) => number, b: (y: number) => number) => (side > 0 ? [a, b] : [(y: number) => -b(y), (y: number) => -a(y)]) as [(y: number) => number, (y: number) => number];
    const wide = (y: number) => vee(y) + 0.03 + 0.27 * smooth(-3.0, -1.7, y) - 0.16 * smooth(-1.68, -1.6, y) + 0.04 * smooth(-1.5, -1.2, y);
    add(body, patch(...edge(vee, wide), -3.0, -1.2, 0.04), lapel);
    add(body, patch(...edge((y) => 0.02 + 0.2 * smooth(-1.46, -1.15, y), (y) => 0.17 + 0.2 * smooth(-1.4, -1.15, y)), -1.46, -1.13, 0.065), collarFlap);
    ball(body, jacket, [side * 1.3, -1.93, -0.04], [0.34, 0.42, 0.4]);
    limb(body, jacket, [side * 1.38, -1.95, -0.02], [side * 1.55, -3.15, 0.25], 0.3);
    limb(body, jacket, [side * 1.55, -3.15, 0.25], [side * 0.45, -3.42, 1.25], 0.23);
    limb(body, mat("#eef0f3"), [side * 0.47, -3.415, 1.235], [side * 0.36, -3.44, 1.33], 0.175);
    ball(body, skin, [side * 0.17, -3.46, 1.43], [0.23, 0.13, 0.2]);
    limb(body, skin, [side * 0.12, -3.4 - (side > 0 ? 0.03 : 0), 1.55], [-side * 0.12, -3.45, 1.58], 0.055);
  }
  ball(body, mat("#1a2233"), [0.2, -3.02, chest(0.2, -3.02) + 0.04], [0.05, 0.05, 0.03]);
  scene.add(body, head);

  // ----- office -----
  const room = new THREE.Group();
  const wall = add(room, new THREE.PlaneGeometry(30, 20), mat("#c3c7cd", 0.95), 0, 0, -3.6);
  wall.castShadow = wall.receiveShadow = false;
  const box = (w: number, h: number, d: number, color: string, x: number, y: number, z: number, rough = 0.7) => add(room, new THREE.BoxGeometry(w, h, d), mat(color, rough), x, y, z);
  // window
  box(2.9, 3.6, 0.08, "#f4f4f2", -3.35, 0.35, -3.54);
  add(room, new THREE.PlaneGeometry(2.62, 3.32), new THREE.MeshBasicMaterial({ color: "#cfe4f7" }), -3.35, 0.35, -3.49);
  for (let i = 0; i < 12; i++) box(2.62, 0.05, 0.03, "#eceae5", -3.35, 1.9 - i * 0.2, -3.44);
  box(0.07, 3.32, 0.05, "#f4f4f2", -3.35, 0.35, -3.43);
  box(3.1, 0.12, 0.3, "#e8e6e1", -3.35, -1.48, -3.42);
  // shelves with books
  const colours = ["#6f8396", "#b9a27f", "#8c5a50", "#5f7a68", "#d6d0c4", "#43506b"];
  for (const [row, y] of [1.15, -0.15, -1.45].entries()) {
    box(2.6, 0.09, 0.55, "#8b6b4f", 3.35, y, -3.3);
    let x = 2.2;
    for (let i = 0; x < 4.4; i++) {
      const w = 0.12 + ((i * 7 + row * 3) % 5) * 0.025;
      const h = 0.6 + ((i * 5 + row) % 4) * 0.09;
      if ((i + row * 2) % 7 !== 5) box(w, h, 0.34, colours[(i + row * 2) % colours.length]!, x + w / 2, y + 0.045 + h / 2, -3.3);
      x += w + 0.025;
    }
  }
  // plant
  add(room, new THREE.CylinderGeometry(0.34, 0.25, 0.7, 32), mat("#d9d4cc", 0.5), -2.75, -2.9, -1.7);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const leaf = ball(room, mat(i % 3 ? "#4d7355" : "#628a66", 0.6), [-2.75 + Math.cos(a) * (0.16 + (i % 4) * 0.08), -2.4 + (i % 9) * 0.14, -1.7 + Math.sin(a) * 0.25], [0.12, 0.3, 0.035]);
    leaf.rotation.set(Math.sin(a) * 0.4, a, -Math.cos(a) * 0.8);
  }
  box(1.1, 1.5, 0.9, "#8b6b4f", -2.75, -4.0, -1.7);
  // desk, notebook, mug
  box(9, 0.18, 2.2, "#9a7556", 0, -3.69, 1.25, 0.45);
  box(9, 1.6, 0.1, "#7d5d44", 0, -4.55, 2.25, 0.55);
  box(0.9, 0.05, 0.62, "#e9e7e2", -1.2, -3.575, 1.75).rotation.y = 0.2;
  box(0.62, 0.025, 0.035, "#2b3a55", -1.1, -3.535, 1.72, 0.3).rotation.y = 0.7;
  add(room, new THREE.CylinderGeometry(0.17, 0.15, 0.36, 32), mat("#e4e1db", 0.3), 1.75, -3.42, 1.4);
  scene.add(room);

  // ----- light -----
  scene.add(new THREE.HemisphereLight("#f3f6ff", "#8a7b6c", 1.35));
  const key = new THREE.DirectionalLight("#fff2e2", 1.7);
  key.position.set(2.5, 3, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 6;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 5, bottom: -6 });
  const fill = new THREE.DirectionalLight("#dce8ff", 0.55);
  fill.position.set(-5, 1, 4);
  const rim = new THREE.DirectionalLight("#cfe0ff", 1.1);
  rim.position.set(-3, 2.5, -2);
  scene.add(key, fill, rim);

  const resize = () => {
    const width = host.clientWidth || 480;
    const height = host.clientHeight || 360;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Keep the head and hands in view on narrow screens too.
    const distance = 11.9 * Math.max(1, 1.05 / camera.aspect);
    camera.position.set(0, -0.6, distance);
    camera.lookAt(0, -1.3, 0);
    camera.updateProjectionMatrix();
  };
  const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(resize);
  observer?.observe(host);
  resize();

  const motion = reducedMotion ? 0 : 1;
  let open = 0;
  let nextBlink = 2;
  let frame = 0;
  const started = performance.now();
  const draw = () => {
    frame = requestAnimationFrame(draw);
    const t = (performance.now() - started) / 1000;
    const state = mood();

    const breath = Math.sin(t * 1.5) * motion;
    body.scale.set(1 + breath * 0.003, 1 + breath * 0.0025, 1 + breath * 0.008);
    const nod = state === "listening" ? Math.max(0, Math.sin(t * 1.7)) ** 3 * Math.max(0, Math.sin(t * 7)) * 0.07 : 0;
    head.position.y = 0.02 + breath * 0.008;
    head.rotation.set((Math.sin(t * 0.7) * 0.015 + nod + (state === "speaking" ? Math.sin(t * 3.1) * 0.014 : 0)) * motion, Math.sin(t * 0.43) * 0.045 * motion, Math.sin(t * 0.31) * 0.018 * motion);

    if (t > nextBlink + 0.14) nextBlink = t + 2 + Math.random() * 3;
    const shut = t > nextBlink;
    for (const eye of eyes) eye.visible = !shut;
    for (const lid of lids) lid.visible = shut;

    const target = state === "speaking" ? Math.abs(Math.sin(t * 9.3) * 0.6 + Math.sin(t * 5.1) * 0.4) : 0;
    open += (target - open) * 0.35;
    inside.scale.y = 0.001 + open * 0.052;
    inside.position.y = MY - open * 0.03;
    teeth.scale.y = 0.001 + open * 0.013;
    teeth.position.y = MY - 0.002;
    teeth.visible = open > 0.15;
    lower.position.y = -open * 0.075;

    renderer.render(scene, camera);
  };
  draw();

  return () => {
    cancelAnimationFrame(frame);
    observer?.disconnect();
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    });
    key.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
}
