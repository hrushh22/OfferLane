/** Moves the interviewer's skeleton and face: seated pose, hand gestures, breathing, blinking, lips and head. */
import * as THREE from "three";
import type { Mood } from "./scene";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

interface Hand {
  wrist: THREE.Vector3;
  fingers: THREE.Vector3;
  palm: THREE.Vector3;
  curl: number;
}
// Written for the hand on the +x side; the other hand is the mirror image.
const hand = (wrist: number[], fingers: number[], palm: number[], curl: number): Hand => ({
  wrist: V(...wrist),
  fingers: V(...fingers).normalize(),
  palm: V(...palm).normalize(),
  curl,
});
const REST = hand([0.52, -3.36, 1.3], [-0.85, -0.04, 0.55], [0, -1, 0], 0.3);
const GESTURES = {
  open: hand([1.15, -2.55, 1.5], [0.15, 0.2, 1], [-0.35, 0.9, -0.1], 0.18),
  wide: hand([1.8, -2.4, 1.15], [0.55, 0.15, 0.8], [-0.2, 0.95, 0], 0.1),
  explain: hand([1, -2.25, 1.45], [-0.3, 0.55, 0.8], [-1, 0.1, -0.1], 0.28),
  raise: hand([1.1, -1.8, 1.25], [-0.1, 0.9, 0.45], [-0.5, 0, 0.85], 0.2),
  point: hand([0.85, -2.5, 1.75], [-0.15, 0.35, 0.95], [-0.9, -0.3, 0], 0.6),
};
type Name = keyof typeof GESTURES;
// [+x hand, -x hand]; null stays on the desk.
const PHRASES: [Name | null, Name | null][] = [
  ["open", "open"],
  ["explain", "explain"],
  ["wide", "wide"],
  [null, "open"],
  ["open", null],
  [null, "raise"],
  [null, "explain"],
  ["point", null],
  [null, null],
];

interface Arm {
  side: number;
  upper: THREE.Object3D;
  fore: THREE.Object3D;
  hand: THREE.Object3D;
  /** The hand's finger direction and palm facing, in its own space. */
  frame: THREE.Quaternion;
  fingers: { bone: THREE.Object3D; axis: THREE.Vector3; rest: THREE.Quaternion; amount: number }[];
  now: Hand;
  velocity: THREE.Vector3;
}

const basis = (f: THREE.Vector3, p: THREE.Vector3) => {
  const x = f.clone().normalize();
  const y = p.clone().addScaledVector(x, -p.dot(x)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y)));
};
const at = (o: THREE.Object3D) => o.getWorldPosition(V());
const turn = (o: THREE.Object3D) => o.getWorldQuaternion(new THREE.Quaternion());

export function createRig(model: THREE.Object3D, still: boolean) {
  model.updateMatrixWorld(true);
  // The loader turns the spaces in bone names into underscores.
  const bone = (name: string) => {
    const found = model.getObjectByName(`Bip01_${name}`);
    if (!found) throw new Error(`Missing bone ${name}`);
    return found;
  };
  const faces: THREE.Mesh[] = [];
  model.traverse((o) => o instanceof THREE.Mesh && o.morphTargetDictionary && faces.push(o));
  const face = (name: string, value: number) => {
    for (const mesh of faces) {
      const i = mesh.morphTargetDictionary![name];
      if (i !== undefined) mesh.morphTargetInfluences![i] = value;
    }
  };

  /** A bone that is turned about world-aligned axes from its starting pose. */
  const turner = (name: string) => {
    const b = bone(name);
    const parent = turn(b.parent!);
    const inverse = parent.clone().invert();
    const rest = b.quaternion.clone();
    const delta = new THREE.Quaternion();
    const euler = new THREE.Euler();
    return (x: number, y = 0, z = 0) => {
      delta.setFromEuler(euler.set(x, y, z));
      b.quaternion.copy(inverse).multiply(delta).multiply(parent).multiply(rest);
    };
  };
  const spine = turner("Spine1");
  const chest = turner("Spine2");
  const neck = turner("Neck");
  const head = turner("Head");
  const eyes = [turner("REye"), turner("LEye")];

  const arms: Arm[] = ["L", "R"].map((letter) => {
    const part = (n: string) => bone(`${letter}_${n}`);
    const h = part("Hand");
    const side = Math.sign(at(h).x);
    const fingers = at(part("Finger2")).sub(at(h)).normalize();
    const palm = V().crossVectors(at(part("Finger1")).sub(at(h)), at(part("Finger4")).sub(at(h))).normalize();
    if (palm.y > 0) palm.negate();
    const inverse = turn(h).invert();
    const curlAxis = V().crossVectors(fingers, palm).normalize();
    const joints: Arm["fingers"] = [];
    for (let f = 0; f < 5; f++)
      for (const j of ["", "1", "2"]) {
        const b = part(`Finger${f}${j}`);
        joints.push({ bone: b, axis: curlAxis.clone().applyQuaternion(turn(b).invert()), rest: b.quaternion.clone(), amount: f === 0 ? 0.25 : j === "" ? 0.7 + f * 0.08 : 1 });
      }
    return {
      side,
      upper: part("UpperArm"),
      fore: part("Forearm"),
      hand: h,
      frame: basis(fingers.applyQuaternion(inverse), palm.applyQuaternion(inverse)),
      fingers: joints,
      now: { wrist: REST.wrist.clone(), fingers: REST.fingers.clone(), palm: REST.palm.clone(), curl: REST.curl },
      velocity: V(),
    };
  });

  /** Turns a bone so that its child lies in the given world direction. */
  const aim = (b: THREE.Object3D, child: THREE.Object3D, direction: THREE.Vector3) => {
    const current = child.position.clone().applyQuaternion(turn(b)).normalize();
    const world = new THREE.Quaternion().setFromUnitVectors(current, direction.clone().normalize()).multiply(turn(b));
    b.quaternion.copy(turn(b.parent!).invert().multiply(world));
    b.updateMatrixWorld(true);
  };

  /** Two-bone reach: place the wrist, with the elbow out and a little back. */
  const reach = (arm: Arm) => {
    const target = arm.now.wrist.clone();
    target.x *= arm.side;
    arm.upper.updateWorldMatrix(true, true);
    const shoulder = at(arm.upper);
    const a = shoulder.distanceTo(at(arm.fore));
    const b = at(arm.fore).distanceTo(at(arm.hand));
    const line = target.sub(shoulder);
    const d = THREE.MathUtils.clamp(line.length(), Math.abs(a - b) + 0.01, a + b - 0.01);
    line.normalize();
    const pole = V(arm.side * 0.55, -1, -0.35);
    pole.addScaledVector(line, -pole.dot(line)).normalize();
    const cos = (a * a + d * d - b * b) / (2 * a * d);
    const elbow = line.clone().multiplyScalar(a * cos).addScaledVector(pole, a * Math.sqrt(1 - cos * cos));
    aim(arm.upper, arm.fore, elbow);
    aim(arm.fore, arm.hand, line.multiplyScalar(d).sub(elbow));

    const mirror = (v: THREE.Vector3) => V(v.x * arm.side, v.y, v.z);
    const world = basis(mirror(arm.now.fingers), mirror(arm.now.palm)).multiply(arm.frame.clone().invert());
    // Share some of the wrist's roll with the forearm so the sleeve does not pinch.
    const roll = world.clone().multiply(turn(arm.hand).invert());
    const along = at(arm.hand).sub(at(arm.fore)).normalize();
    let angle = 2 * Math.atan2(V(roll.x, roll.y, roll.z).dot(along), roll.w);
    angle = Math.atan2(Math.sin(angle), Math.cos(angle));
    const twisted = new THREE.Quaternion().setFromAxisAngle(along, angle * 0.55).multiply(turn(arm.fore));
    arm.fore.quaternion.copy(turn(arm.fore.parent!).invert().multiply(twisted));
    arm.fore.updateMatrixWorld(true);
    arm.hand.quaternion.copy(turn(arm.hand.parent!).invert().multiply(world));
    for (const f of arm.fingers) f.bone.quaternion.copy(f.rest).multiply(new THREE.Quaternion().setFromAxisAngle(f.axis, f.amount * arm.now.curl));
  };

  let phrase: [Name | null, Name | null] = [null, null];
  let nextPhrase = 0;
  let nextBlink = 1.5;
  let nextGlance = 1;
  const glance = V();
  const look = V();
  const mouth: Record<string, number> = { aa: 0, e: 0, o: 0, u: 0, pp: 0, ff: 0 };
  const VOWELS = ["aa", "aa", "e", "e", "o", "u", "pp", "ff"];
  let viseme = "aa";
  let strength = 0;
  let nextSound = 0;
  let speak = 0;
  let listen = 0;
  let last: Mood = "idle";

  return (t: number, dt: number, mood: Mood) => {
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    const motion = still ? 0 : 1;
    if (mood !== last) {
      last = mood;
      nextPhrase = mood === "speaking" ? t + 0.25 : t;
      if (mood !== "speaking") phrase = [null, null];
    }
    speak += ((mood === "speaking" ? 1 : 0) - speak) * ease(4);
    listen += ((mood === "listening" ? 1 : 0) - listen) * ease(3);

    // Breathing, posture and weight shifts.
    const breath = Math.sin(t * 1.6) * motion;
    spine(listen * 0.05 + breath * 0.004, Math.sin(t * 0.23) * 0.025 * motion, Math.sin(t * 0.31) * 0.012 * motion);
    chest(-breath * 0.014, Math.sin(t * 0.9) * 0.025 * speak * motion, 0);

    // Head: slow drift, emphasis while talking, nods and a tilt while listening.
    const nod = Math.max(0, Math.sin(t * 1.3)) ** 4 * Math.sin(t * 7.5) * 0.09 * listen;
    const stress = (Math.sin(t * 2.9) * 0.035 + Math.sin(t * 1.7) * 0.02) * speak;
    const turnY = (Math.sin(t * 0.47) * 0.04 + Math.sin(t * 1.1) * 0.05 * speak) * motion;
    const tilt = (Math.sin(t * 0.37) * 0.02 + listen * 0.07) * motion;
    neck((nod * 0.4 + stress * 0.4 - listen * 0.02) * motion, turnY * 0.4, tilt * 0.4);
    head((nod * 0.6 + stress * 0.6 + 0.02) * motion, turnY * 0.6, tilt * 0.6);

    // Eyes hold the camera, with small darts away.
    if (t > nextGlance) {
      nextGlance = t + 0.8 + Math.random() * 2.2;
      const away = Math.random() < (mood === "speaking" ? 0.35 : 0.15);
      look.set((Math.random() - 0.5) * (away ? 0.09 : 0.02), (Math.random() - 0.5) * (away ? 0.22 : 0.03), 0);
    }
    glance.lerp(look, ease(25));
    for (const eye of eyes) eye(glance.x * motion, (glance.y - turnY * 0.7) * motion, 0);

    // Blinking.
    if (t > nextBlink + 0.18) nextBlink = t + (Math.random() < 0.15 ? 0.1 : 1.8 + Math.random() * 3.5);
    const blink = t > nextBlink ? Math.sin(((t - nextBlink) / 0.18) * Math.PI) : 0;
    face("blinkL", Math.max(0, blink));
    face("blinkR", Math.max(0, blink));

    // Lips: a new mouth shape every syllable, with short pauses between phrases.
    if (t > nextSound) {
      nextSound = t + 0.09 + Math.random() * 0.1;
      viseme = VOWELS[Math.floor(Math.random() * VOWELS.length)]!;
      strength = Math.random() < 0.1 ? 0 : 0.5 + Math.random() * 0.5;
    }
    for (const key in mouth) {
      mouth[key]! += ((mood === "speaking" && key === viseme ? strength : 0) - mouth[key]!) * ease(22);
      face(key, mouth[key]!);
    }
    const smile = 0.12 + listen * 0.12;
    face("smileL", smile);
    face("smileR", smile);
    face("brow", (Math.max(0, Math.sin(t * 1.9)) ** 3 * 0.35 * speak + listen * 0.15) * motion);

    // Hands.
    if (mood === "speaking" && t > nextPhrase) {
      nextPhrase = t + 1.1 + Math.random() * 1.5;
      const choices = PHRASES.filter((p) => p !== phrase);
      phrase = choices[Math.floor(Math.random() * choices.length)]!;
    }
    for (const [i, arm] of arms.entries()) {
      const name = still ? null : phrase[arm.side > 0 ? 0 : 1];
      const goal = name ? GESTURES[name] : REST;
      const wrist = goal.wrist.clone();
      if (name) {
        // Small beats in time with the talking.
        wrist.y += Math.sin(t * 6.3 + i) * 0.09;
        wrist.z += Math.sin(t * 3.7 + i * 2) * 0.07;
      } else if (arm.side < 0) wrist.add(V(0.06, 0.07, 0.03)); // one hand lies over the other
      // A damped spring, so hands speed up and settle like real ones.
      arm.velocity.addScaledVector(wrist.sub(arm.now.wrist), 38 * dt).multiplyScalar(Math.exp(-11 * dt));
      arm.now.wrist.addScaledVector(arm.velocity, dt);
      arm.now.fingers.lerp(goal.fingers, ease(6)).normalize();
      arm.now.palm.lerp(goal.palm, ease(6)).normalize();
      arm.now.curl += (goal.curl - arm.now.curl) * ease(7);
      reach(arm);
    }
  };
}
