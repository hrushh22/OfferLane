/**
 * The interviewer in an office. The character is a rigged model in public/avatar (see LICENCE.txt there);
 * the room is built from three.js shapes. Units: a head is 2 tall. Loaded with a dynamic import so three
 * stays out of the main bundle.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createRig } from "./sceneRig";
import { buildOffice } from "./sceneRoom";

export type Mood = "idle" | "speaking" | "listening";

const EYE_Y = 0.05;
const HEAD_Z = 0.05;

async function loadPerson(maxAnisotropy: number): Promise<THREE.Object3D> {
  const base = `${import.meta.env.BASE_URL}avatar/`;
  const loader = new THREE.TextureLoader();
  const texture = async (file: string, colour: boolean) => {
    const map = await loader.loadAsync(base + file);
    map.flipY = false;
    map.anisotropy = maxAnisotropy;
    if (colour) map.colorSpace = THREE.SRGBColorSpace;
    return map;
  };
  const [gltf, head, headNormal, body, bodyNormal, hair] = await Promise.all([
    new GLTFLoader().loadAsync(`${base}interviewer.glb`),
    texture("head.jpg", true),
    texture("head-normal.jpg", false),
    texture("body.jpg", true),
    texture("body-normal.jpg", false),
    texture("hair.png", true),
  ]);
  const bumps = new THREE.Vector2(0.6, -0.6);
  const materials: Record<string, THREE.Material> = {
    f014_head: new THREE.MeshStandardMaterial({ map: head, normalMap: headNormal, normalScale: bumps, roughness: 0.65 }),
    f014_body: new THREE.MeshStandardMaterial({ map: body, normalMap: bodyNormal, normalScale: bumps, roughness: 0.85 }),
    f014_opacity: new THREE.MeshStandardMaterial({ map: hair, roughness: 0.8, alphaTest: 0.3, side: THREE.DoubleSide }),
  };
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const loaded = o.material as THREE.Material;
    o.material = materials[loaded.name] ?? loaded;
    if (o.material !== loaded) loaded.dispose();
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false; // its bounds do not follow the pose
  });
  return gltf.scene;
}

/** Scales the model to the room and puts the eyes where the camera looks. */
function place(model: THREE.Object3D) {
  model.updateMatrixWorld(true);
  const point = (name: string) => model.getObjectByName(`Bip01_${name}`)!.getWorldPosition(new THREE.Vector3());
  // Face the camera, whichever way the file was exported.
  const forward = point("L_Toe0").sub(point("L_Foot"));
  model.rotation.y -= Math.atan2(forward.x, forward.z);
  model.updateMatrixWorld(true);
  const eye = point("LEye").add(point("REye")).multiplyScalar(0.5);
  const floor = point("L_Toe0").y;
  // Eyes stand about 1.58 m above the toes; a metre is 8.5 units.
  const scale = (8.5 * 1.58) / (eye.y - floor);
  model.scale.multiplyScalar(scale);
  model.position.set(-eye.x * scale, EYE_Y - eye.y * scale, HEAD_Z - eye.z * scale);
  model.updateMatrixWorld(true);
}

function release(root: THREE.Object3D) {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const material = object.material as THREE.MeshStandardMaterial;
    material.map?.dispose();
    material.normalMap?.dispose();
    material.dispose();
    if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose();
  });
}

export function mountInterviewer(host: HTMLElement, mood: () => Mood, reducedMotion: boolean, onFail: () => void): () => void {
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
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 80);
  scene.add(buildOffice());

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
    // Head to desk when wide; on narrow screens step back far enough to keep both shoulders and hands in.
    const tall = Math.max(6.2, 5.4 / camera.aspect);
    const centre = 1.75 - 6.2 / 2 - (tall - 6.2) * 0.08;
    camera.position.set(0, centre + 0.5, tall / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.lookAt(0, centre, 0);
    camera.updateProjectionMatrix();
  };
  const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(resize);
  observer?.observe(host);
  resize();

  let move: ReturnType<typeof createRig> | undefined;
  let gone = false;
  loadPerson(renderer.capabilities.getMaxAnisotropy())
    .then((model) => {
      if (gone) return release(model);
      place(model);
      scene.add(model);
      move = createRig(model, reducedMotion);
    })
    .catch(() => !gone && onFail());

  let frame = 0;
  const started = performance.now();
  let before = started;
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    const dt = Math.min(0.05, Math.max(0, (now - before) / 1000));
    before = now;
    move?.((now - started) / 1000, dt, mood());
    renderer.render(scene, camera);
  };
  frame = requestAnimationFrame(draw);

  return () => {
    gone = true;
    cancelAnimationFrame(frame);
    observer?.disconnect();
    release(scene);
    key.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
}
