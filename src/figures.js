import * as THREE from 'three';
import { subjectById } from './data.js';

const geos = new Map();
const mats = new Map();
const EYE = '#141414';
const ALONG_Z = Math.PI / 2;

const BIPED = {
  adult: {
    headR: 0.115,
    torsoR: 0.116,
    torsoTotal: 0.66,
    neckOverlap: 0.034,
    hipOverlap: 0.055,
    legR: 0.05,
    legX: 0.075,
    armR: 0.038,
    armGap: 0.01,
    handDrop: 0.04,
    eyeR: 0.014,
    eyeApart: 0.038,
  },
  child: {
    headR: 0.098,
    torsoR: 0.084,
    torsoTotal: 0.46,
    neckOverlap: 0.03,
    hipOverlap: 0.048,
    legR: 0.033,
    legX: 0.048,
    armR: 0.025,
    armGap: 0.007,
    handDrop: 0.03,
    eyeR: 0.012,
    eyeApart: 0.028,
  },
};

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

function sphereGeo(r, w = 18, h = 14) {
  return cached(`s:${r}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h));
}

function capsuleGeo(r, length) {
  return cached(`c:${r}:${length}`, () => new THREE.CapsuleGeometry(r, length, 5, 14));
}

function cylinderGeo(radiusTop, radiusBottom, height) {
  return cached(
    `y:${radiusTop}:${radiusBottom}:${height}`,
    () => new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 10),
  );
}

function add(group, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  group.add(mesh);
}

function addCapsule(group, mat, r, total, x, y, z, rx = 0, ry = 0, rz = 0) {
  const length = total - r * 2;
  if (length <= 0.001) throw new Error(`capsule caps exceed length (r=${r}, total=${total})`);
  add(group, capsuleGeo(r, length), mat, x, y, z, rx, ry, rz);
}

function addEyes(group, y, z, apart, r) {
  const geo = sphereGeo(r, 10, 8);
  const mat = material(EYE);
  add(group, geo, mat, -apart, y, z);
  add(group, geo, mat, apart, y, z);
}

function addEyesOnHead(group, headY, headZ, headR, yLift, apart, r) {
  const dy = headR * yLift;
  const reach = Math.sqrt(Math.max(headR * headR - dy * dy, 0));
  addEyes(group, headY + dy, headZ + reach - r * 0.3, apart, r);
}

function buildBiped(subject) {
  const p = BIPED[subject.id];
  const group = new THREE.Group();
  const skin = material(subject.color);
  const headY = subject.height - p.headR;
  add(group, sphereGeo(p.headR), skin, 0, headY, 0);

  const torsoTop = headY - p.headR + p.neckOverlap;
  const torsoY = torsoTop - p.torsoTotal / 2;
  addCapsule(group, skin, p.torsoR, p.torsoTotal, 0, torsoY, 0);

  const torsoBottom = torsoY - p.torsoTotal / 2;
  const legTotal = torsoBottom + p.hipOverlap;
  addCapsule(group, skin, p.legR, legTotal, -p.legX, legTotal / 2, 0);
  addCapsule(group, skin, p.legR, legTotal, p.legX, legTotal / 2, 0);

  const shoulderY = torsoTop - p.torsoR * 0.22;
  const armBottom = torsoBottom - p.handDrop;
  const armTotal = shoulderY - armBottom;
  const armX = p.torsoR + p.armR + p.armGap;
  addCapsule(group, skin, p.armR, armTotal, -armX, (shoulderY + armBottom) / 2, 0.012);
  addCapsule(group, skin, p.armR, armTotal, armX, (shoulderY + armBottom) / 2, 0.012);

  addEyes(group, headY + p.headR * 0.14, p.headR - p.eyeR * 0.45, p.eyeApart, p.eyeR);
  return group;
}

function buildBaby(subject) {
  const h = subject.height;
  const group = new THREE.Group();
  const skin = material(subject.color);

  const headR = 0.1;
  const headY = h - headR;
  const headZ = -0.02;
  add(group, sphereGeo(headR), skin, 0, headY, headZ);

  const torsoR = 0.074;
  const torsoY = 0.205;
  const torsoZ = -0.04;
  add(group, sphereGeo(torsoR), skin, 0, torsoY, torsoZ);

  const hipR = 0.082;
  const hipZ = -0.075;
  add(group, sphereGeo(hipR), skin, 0, hipR, hipZ);

  const legR = 0.024;
  const legTotal = 0.16;
  const legZ = 0.055;
  const legX = 0.04;
  const legY = legR + 0.016;
  addCapsule(group, skin, legR, legTotal, -legX, legY, legZ, ALONG_Z);
  addCapsule(group, skin, legR, legTotal, legX, legY, legZ, ALONG_Z);

  const footR = 0.03;
  const footZ = legZ + legTotal / 2 - footR * 0.35;
  add(group, sphereGeo(footR), skin, -legX, footR, footZ);
  add(group, sphereGeo(footR), skin, legX, footR, footZ);

  const armR = 0.02;
  const armTotal = 0.1;
  const armX = torsoR + armR + 0.006;
  addCapsule(group, skin, armR, armTotal, -armX, 0.2, -0.01, 0.65);
  addCapsule(group, skin, armR, armTotal, armX, 0.2, -0.01, 0.65);

  addEyes(group, headY + headR * 0.12, headZ + headR - 0.011 * 0.4, 0.028, 0.011);
  return group;
}

function addFloppyEar(group, skin, side, headY, headZ) {
  const r = 0.016;
  const total = 0.096;
  const theta = -side * 2.45;
  const dx = -Math.sin(theta);
  const dy = Math.cos(theta);
  const along = total * 0.34;
  addCapsule(
    group,
    skin,
    r,
    total,
    side * 0.06 + dx * along,
    headY + dy * along,
    headZ - 0.01,
    0,
    0,
    theta,
  );
}

function addShortTail(group, skin, attachY, rearZ) {
  const r = 0.018;
  const total = 0.07;
  const tilt = Math.PI + 0.28;
  const dirY = -Math.sin(tilt);
  const dirZ = Math.cos(tilt);
  const along = total * 0.28;
  addCapsule(group, skin, r, total, 0, attachY + dirY * along, rearZ + dirZ * along, tilt);
}

function buildDog(subject) {
  const group = new THREE.Group();
  const skin = material(subject.color);

  const bodyR = 0.102;
  const bodyMid = 0.26;
  const bodyTotal = bodyMid + bodyR * 2;
  const legTotal = 0.2;
  const bodyY = legTotal - 0.016 + bodyR;
  const bodyZ = -0.05;
  addCapsule(group, skin, bodyR, bodyTotal, 0, bodyY, bodyZ, ALONG_Z);

  const legR = 0.025;
  const legX = 0.048;
  const legSpan = 0.09;
  for (const x of [-legX, legX]) {
    for (const z of [bodyZ - legSpan, bodyZ + legSpan]) {
      addCapsule(group, skin, legR, legTotal, x, legTotal / 2, z);
    }
  }

  const headR = 0.086;
  const headY = subject.height - headR;
  const headZ = bodyZ + bodyTotal / 2 + headR * 0.12;
  add(group, sphereGeo(headR), skin, 0, headY, headZ);
  add(group, sphereGeo(0.05), skin, 0, bodyY + bodyR * 0.62, bodyZ + bodyTotal / 2 - 0.01);

  const snoutR = 0.034;
  const snoutY = headY - headR * 0.32;
  const snoutZ = headZ + headR * 0.92;
  add(group, sphereGeo(snoutR), skin, 0, snoutY, snoutZ);

  addEyesOnHead(group, headY, headZ, headR, 0.2, 0.03, 0.011);
  addFloppyEar(group, skin, -1, headY, headZ);
  addFloppyEar(group, skin, 1, headY, headZ);
  addShortTail(group, skin, bodyY + bodyR * 0.45, bodyZ - bodyTotal / 2);
  return group;
}

function addPointedEar(group, skin, side, headY, headZ, headR) {
  const height = 0.096;
  const tilt = side * 0.34;
  add(
    group,
    cylinderGeo(0.001, 0.013, height),
    skin,
    side * headR * 0.48,
    headY + headR * 0.62,
    headZ - headR * 0.12,
    0,
    0,
    tilt,
  );
}

function buildCat(subject) {
  const h = subject.height;
  const group = new THREE.Group();
  const skin = material(subject.color);

  const bodyR = 0.05;
  const bodyMid = 0.18;
  const bodyTotal = bodyMid + bodyR * 2;
  const legTotal = 0.09;
  const bodyY = legTotal - 0.012 + bodyR;
  const bodyZ = -0.04;
  addCapsule(group, skin, bodyR, bodyTotal, 0, bodyY, bodyZ, ALONG_Z);

  const legR = 0.012;
  const legX = 0.026;
  const legSpan = 0.07;
  for (const x of [-legX, legX]) {
    for (const z of [bodyZ - legSpan, bodyZ + legSpan]) {
      addCapsule(group, skin, legR, legTotal, x, legTotal / 2, z);
    }
  }

  const headR = 0.046;
  const headY = bodyY + bodyR + headR * 0.35;
  const headZ = bodyZ + bodyTotal / 2 + headR * 0.15;
  add(group, sphereGeo(headR), skin, 0, headY, headZ);
  addPointedEar(group, skin, -1, headY, headZ, headR);
  addPointedEar(group, skin, 1, headY, headZ, headR);

  const tailR = 0.008;
  const tailBottom = bodyY + bodyR * 0.15;
  const tailTotal = h - tailBottom;
  addCapsule(
    group,
    skin,
    tailR,
    tailTotal,
    0,
    (h + tailBottom) / 2,
    bodyZ - bodyMid / 2 - bodyR * 0.3,
  );

  addEyesOnHead(group, headY, headZ, headR, 0.14, 0.016, 0.0065);
  return group;
}

const BUILDERS = {
  adult: buildBiped,
  child: buildBiped,
  baby: buildBaby,
  dog: buildDog,
  cat: buildCat,
};

/** @param {import('./data.js').SubjectId} id @returns {THREE.Group} */
export function createFigure(id) {
  const subject = subjectById(id);
  const build = BUILDERS[id];
  if (!subject || !build) throw new Error(`unknown subject: ${id}`);
  const group = build(subject);
  group.name = id;
  group.userData.subjectId = id;
  return group;
}
