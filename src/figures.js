import * as THREE from 'three';
import { subjectById } from './data.js';

const geos = new Map();
const mats = new Map();
const centers = new Map();

const SKIN = '#f2cfae';
const EYE = '#2a2522';
const SHOE = '#3b3633';
const UP = new THREE.Vector3(0, 1, 0);

const BIPED = {
  adult: {
    headR: 0.18,
    torsoR: 0.165,
    torsoH: 0.74,
    legR: 0.08,
    legX: 0.08,
    armR: 0.056,
    armLen: 0.46,
    armTilt: 0.04,
    handR: 0.058,
    shoe: [0.075, 0.05, 0.11],
    hair: '#4b3b33',
    pants: '#4f5a6e',
    face: { eye: 0.031, apart: 0.064, lift: -0.01, mouthR: 0.034, mouthDrop: 0.08 },
  },
  child: {
    headR: 0.14,
    torsoR: 0.12,
    torsoH: 0.47,
    legR: 0.058,
    legX: 0.058,
    armR: 0.044,
    armLen: 0.32,
    armTilt: 0.04,
    handR: 0.048,
    shoe: [0.055, 0.04, 0.085],
    hair: '#6b4a35',
    pants: '#6f86a6',
    face: { eye: 0.025, apart: 0.05, lift: -0.01, mouthR: 0.026, mouthDrop: 0.062 },
  },
};

// Sitting baby. Points are for the +X side; the other side mirrors.
const BABY = {
  headR: 0.13,
  headZ: 0.02,
  hair: '#8a6a52',
  tuft: { top: 0.028, radii: [0.045, 0.038, 0.06] },
  body: { pos: [0, 0.12, -0.02], radii: [0.13, 0.12, 0.12] },
  legR: 0.045,
  hip: [0.06, 0.045, 0.03],
  knee: [0.06, 0.045, 0.14],
  footR: 0.042,
  foot: [0.06, 0.045, 0.175],
  armR: 0.036,
  shoulder: [0.1, 0.17, -0.01],
  hand: [0.112, 0.085, 0.08],
  handR: 0.038,
  face: { eye: 0.026, apart: 0.048, lift: -0.012, mouthR: 0.024, mouthDrop: 0.058 },
};

const DOG = {
  body: { y: 0.27, z: -0.03, r: 0.11, len: 0.4 },
  legR: 0.044,
  legX: 0.062,
  legZ: 0.12,
  headR: 0.11,
  headZ: 0.15,
  muzzle: { color: '#f1e2cc', dy: -0.04, dz: 0.08, radii: [0.064, 0.05, 0.056] },
  noseR: 0.02,
  ear: { color: '#8f6c50', r: 0.032, len: 0.15, x: 0.098, dy: -0.03, dz: -0.02, tilt: 0.18 },
  tailR: 0.024,
  // [dy, dz] from the body center.
  tail: [[0.03, -0.18], [0.1, -0.23], [0.17, -0.23], [0.21, -0.19]],
  face: { eye: 0.024, apart: 0.045, lift: 0.032 },
};

const CAT = {
  body: { y: 0.13, z: -0.02, r: 0.062, len: 0.28 },
  legR: 0.024,
  legX: 0.034,
  legZ: 0.075,
  headR: 0.066,
  headY: 0.18,
  headZ: 0.135,
  muzzle: { color: '#d9d9d9', dy: -0.026, dz: 0.046, radii: [0.036, 0.026, 0.026] },
  nose: { color: '#e79a9a', r: 0.01, dy: -0.012, dz: 0.07 },
  ear: { r: 0.026, h: 0.05, angle: 0.55 },
  tailR: 0.014,
  // [dy, dz] from the body center; the last point rises to the figure's height.
  tail: [[0.02, -0.13], [0.04, -0.18], [0.09, -0.2], [0.13, -0.17]],
  tailTipDz: -0.19,
  face: { eye: 0.018, apart: 0.027, lift: 0.013 },
};

const TORSO_PROFILE = [
  [0, 0],
  [1.05, 0],
  [1.09, 0.03],
  [1.05, 0.14],
  [0.97, 0.38],
  [0.98, 0.62],
  [0.93, 0.8],
  [0.72, 0.93],
  [0.38, 0.99],
  [0, 1],
];

function material(color) {
  let mat = mats.get(color);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0 });
    mats.set(color, mat);
  }
  return mat;
}

function cached(key, build) {
  let geo = geos.get(key);
  if (!geo) {
    geo = build();
    geos.set(key, geo);
  }
  return geo;
}

const sphereGeo = (r, w = 20, h = 14) =>
  cached(`s:${r}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h));

const headGeo = (r) => sphereGeo(r, 32, 24);

function capsuleGeo(r, total) {
  if (total - r * 2 <= 0.001) throw new Error(`capsule too short: r=${r} total=${total}`);
  return cached(`c:${r}:${total}`, () => new THREE.CapsuleGeometry(r, total - r * 2, 6, 16));
}

const torsoGeo = (r, h) =>
  cached(`t:${r}:${h}`, () => {
    const points = TORSO_PROFILE.map(([pr, py]) => new THREE.Vector2(pr * r, py * h));
    return new THREE.LatheGeometry(points, 32);
  });

const hairCapGeo = (r) =>
  cached(`h:${r}`, () => new THREE.SphereGeometry(r, 32, 24, 0, Math.PI * 2, 0, 1.75).rotateX(-0.6));

const SMILE_ARC = Math.PI * 0.55;

const smileGeo = (r) =>
  cached(`m:${r}`, () =>
    new THREE.TorusGeometry(r, r * 0.2, 6, 20, SMILE_ARC)
      .rotateZ(-Math.PI / 2 - SMILE_ARC / 2)
      .translate(0, r, 0),
  );

const earConeGeo = (r, h) => cached(`e:${r}:${h}`, () => new THREE.ConeGeometry(r, h, 16));

function tailGeo(key, points, r) {
  return cached(`tail:${key}`, () => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return new THREE.TubeGeometry(curve, 24, r, 10);
  });
}

function add(group, geo, color, [x, y, z], { rot, scale } = {}) {
  const mesh = new THREE.Mesh(geo, material(color));
  mesh.position.set(x, y, z);
  if (rot) mesh.rotation.set(...rot);
  if (scale) mesh.scale.set(...scale);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

const addEllipsoid = (group, color, pos, radii) =>
  add(group, sphereGeo(1, 24, 16), color, pos, { scale: radii });

/** Capsule whose end-cap centers sit on `from` and `to`. */
function addSegment(group, r, color, from, to) {
  const start = new THREE.Vector3(...from);
  const dir = new THREE.Vector3(...to).sub(start);
  const length = dir.length();
  const mid = start.addScaledVector(dir, 0.5);
  const mesh = add(group, capsuleGeo(r, length + r * 2), color, mid.toArray());
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
}

/** Capsule lying along Z, centered on `pos`. */
const addLying = (group, r, len, color, [x, y, z]) =>
  addSegment(group, r, color, [x, y, z - len / 2 + r], [x, y, z + len / 2 - r]);

const mirror = ([x, y, z], side) => [x * side, y, z];

function addFace(group, head, { eye, apart, lift, mouthR, mouthDrop }) {
  const surfaceZ = (dx, dy) => head.z + Math.sqrt(Math.max(0, head.r ** 2 - dx ** 2 - dy ** 2));
  for (const side of [-1, 1]) {
    const x = side * apart;
    addEllipsoid(group, EYE, [x, head.y + lift, surfaceZ(x, lift) - eye * 0.2], [
      eye * 0.62,
      eye,
      eye * 0.45,
    ]);
  }
  if (!mouthR) return;
  add(group, smileGeo(mouthR), EYE, [0, head.y - mouthDrop, surfaceZ(0, mouthDrop) - mouthR * 0.05], {
    rot: [Math.asin(mouthDrop / head.r), 0, 0],
  });
}

function addTail(group, key, color, r, points) {
  add(group, tailGeo(key, points, r), color, [0, 0, 0]);
  add(group, sphereGeo(r), color, points.at(-1));
}

function buildBiped(subject) {
  const p = BIPED[subject.id];
  const group = new THREE.Group();
  const shirt = subject.color;

  const hairR = p.headR * 1.1;
  const head = { y: subject.height - hairR, z: 0, r: p.headR };
  add(group, headGeo(p.headR), SKIN, [0, head.y, 0]);
  add(group, hairCapGeo(hairR), p.hair, [0, head.y, 0]);
  addFace(group, head, p.face);

  const torsoTop = head.y - p.headR * 0.8;
  const torsoBottom = torsoTop - p.torsoH;
  add(group, torsoGeo(p.torsoR, p.torsoH), shirt, [0, torsoBottom, 0], { scale: [1, 1, 0.85] });

  const [shoeW, shoeH, shoeD] = p.shoe;
  const legBottom = shoeH * 0.8;
  const legTop = torsoBottom + p.legR * 1.5;
  for (const side of [-1, 1]) {
    const x = side * p.legX;
    addSegment(group, p.legR, p.pants, [x, legBottom + p.legR, 0], [x, legTop - p.legR, 0]);
    addEllipsoid(group, SHOE, [x, shoeH, shoeD * 0.3], [shoeW, shoeH, shoeD]);
  }

  const shoulderX = p.torsoR * 0.95 + p.armR * 0.5;
  const shoulderY = torsoBottom + p.torsoH * 0.8;
  const reach = p.armLen - p.armR * 2;
  for (const side of [-1, 1]) {
    const shoulder = [side * shoulderX, shoulderY, 0];
    const hand = [
      side * (shoulderX + Math.sin(p.armTilt) * reach),
      shoulderY - Math.cos(p.armTilt) * reach,
      0,
    ];
    addSegment(group, p.armR, shirt, shoulder, hand);
    add(group, sphereGeo(p.handR), SKIN, [hand[0], hand[1], 0.01]);
  }
  return group;
}

function buildBaby(subject) {
  const p = BABY;
  const group = new THREE.Group();
  const romper = subject.color;

  const head = { y: subject.height - p.headR - p.tuft.top, z: p.headZ, r: p.headR };
  add(group, headGeo(head.r), SKIN, [0, head.y, head.z]);
  add(group, sphereGeo(1, 24, 16), p.hair, [0, head.y + head.r - 0.016, head.z - 0.01], {
    rot: [-0.5, 0, 0],
    scale: p.tuft.radii,
  });
  addFace(group, head, p.face);

  addEllipsoid(group, romper, p.body.pos, p.body.radii);

  for (const side of [-1, 1]) {
    addSegment(group, p.legR, romper, mirror(p.hip, side), mirror(p.knee, side));
    add(group, sphereGeo(p.footR), SKIN, mirror(p.foot, side));
    addSegment(group, p.armR, romper, mirror(p.shoulder, side), mirror(p.hand, side));
    add(group, sphereGeo(p.handR), SKIN, mirror(p.hand, side));
  }
  return group;
}

function buildDog(subject) {
  const p = DOG;
  const group = new THREE.Group();
  const fur = subject.color;
  const { y: bodyY, z: bodyZ } = p.body;
  addLying(group, p.body.r, p.body.len, fur, [0, bodyY, bodyZ]);

  for (const x of [-p.legX, p.legX]) {
    for (const z of [bodyZ - p.legZ, bodyZ + p.legZ]) {
      add(group, capsuleGeo(p.legR, bodyY), fur, [x, bodyY / 2, z]);
    }
  }

  const head = { y: subject.height - p.headR, z: p.headZ, r: p.headR };
  add(group, headGeo(head.r), fur, [0, head.y, head.z]);
  const m = p.muzzle;
  addEllipsoid(group, m.color, [0, head.y + m.dy, head.z + m.dz], m.radii);
  const noseZ = head.z + m.dz + m.radii[2] - p.noseR * 0.4;
  add(group, sphereGeo(p.noseR), EYE, [0, head.y + m.dy + m.radii[1] * 0.5, noseZ]);
  addFace(group, head, p.face);

  const e = p.ear;
  for (const side of [-1, 1]) {
    add(group, capsuleGeo(e.r, e.len), e.color, [side * e.x, head.y + e.dy, head.z + e.dz], {
      rot: [0, 0, side * e.tilt],
    });
  }

  addTail(group, 'dog', fur, p.tailR, p.tail.map(([dy, dz]) => [0, bodyY + dy, bodyZ + dz]));
  return group;
}

function buildCat(subject) {
  const p = CAT;
  const group = new THREE.Group();
  const fur = subject.color;
  const { y: bodyY, z: bodyZ } = p.body;
  addLying(group, p.body.r, p.body.len, fur, [0, bodyY, bodyZ]);

  for (const x of [-p.legX, p.legX]) {
    for (const z of [bodyZ - p.legZ, bodyZ + p.legZ]) {
      add(group, capsuleGeo(p.legR, bodyY), fur, [x, bodyY / 2, z]);
    }
  }

  const head = { y: p.headY, z: p.headZ, r: p.headR };
  add(group, headGeo(head.r), fur, [0, head.y, head.z]);
  const m = p.muzzle;
  addEllipsoid(group, m.color, [0, head.y + m.dy, head.z + m.dz], m.radii);
  add(group, sphereGeo(p.nose.r), p.nose.color, [0, head.y + p.nose.dy, head.z + p.nose.dz]);
  addFace(group, head, p.face);

  const e = p.ear;
  for (const side of [-1, 1]) {
    const angle = side * e.angle;
    const dist = head.r * 0.82 + e.h / 2;
    add(group, earConeGeo(e.r, e.h), fur, [
      Math.sin(angle) * dist,
      head.y + Math.cos(angle) * dist,
      head.z - 0.01,
    ], { rot: [0, 0, -angle], scale: [1, 1, 0.45] });
  }

  const tail = p.tail.map(([dy, dz]) => [0, bodyY + dy, bodyZ + dz]);
  tail.push([0, subject.height - p.tailR, bodyZ + p.tailTipDz]);
  addTail(group, 'cat', fur, p.tailR, tail);
  return group;
}

const BUILDERS = {
  adult: buildBiped,
  child: buildBiped,
  baby: buildBaby,
  dog: buildDog,
  cat: buildCat,
};

function centerXZ(id, group) {
  let center = centers.get(id);
  if (!center) {
    center = new THREE.Box3().setFromObject(group, true).getCenter(new THREE.Vector3());
    centers.set(id, center);
  }
  for (const child of group.children) {
    child.position.x -= center.x;
    child.position.z -= center.z;
  }
}

/** @param {import('./data.js').SubjectId} id @returns {THREE.Group} */
export function createFigure(id) {
  const subject = subjectById(id);
  const build = BUILDERS[id];
  if (!subject || !build) throw new Error(`unknown subject: ${id}`);
  const group = build(subject);
  centerXZ(id, group);
  group.name = id;
  group.userData.subjectId = id;
  return group;
}
