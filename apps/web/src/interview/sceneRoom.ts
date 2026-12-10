/** The office behind the interviewer and the desk in front, built from three.js shapes. Units: a head is 2 tall. */
import * as THREE from "three";

export function buildOffice(): THREE.Group {
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string, roughness = 0.7) => {
    const key = color + roughness;
    let m = materials.get(key);
    if (!m) materials.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness })));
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
  // desk, notebook, mug (the desk starts just in front of the interviewer)
  box(9, 0.18, 2, "#9a7556", 0, -3.69, 1.9, 0.45);
  box(9, 7, 0.1, "#7d5d44", 0, -7.25, 2.85, 0.55);
  box(0.9, 0.05, 0.62, "#e9e7e2", -2.1, -3.575, 2.1).rotation.y = 0.2;
  box(0.62, 0.025, 0.035, "#2b3a55", -2, -3.535, 2.07, 0.3).rotation.y = 0.7;
  add(room, new THREE.CylinderGeometry(0.17, 0.15, 0.36, 32), mat("#e4e1db", 0.3), 2.2, -3.42, 1.9);
  return room;
}
