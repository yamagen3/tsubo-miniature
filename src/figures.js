// Figures: hand-drawn pixel-art 獣人 standing in the 3D diorama ("HD-2D 風").
// Every figure is a yaw-only billboard plane (front / back / side sprite picked from the camera's angle
// against the figure's facing), lit by the scene and casting an alpha-tested shadow, with a soft contact decal.
// All sprites live in ONE module-level atlas that all figures share (one texture, one material, never disposed).
import * as THREE from 'three';
import { subjectById } from './data.js';
import { spriteArt, variantCount } from './sprite-art.js';

const ATLAS = 2048;
const canvas = document.createElement('canvas');
canvas.width = canvas.height = ATLAS;
const ctx = canvas.getContext('2d', { willReadFrequently: false });
const texture = new THREE.CanvasTexture(canvas);
texture.colorSpace = THREE.SRGBColorSpace;
texture.magFilter = THREE.NearestFilter;
texture.minFilter = THREE.NearestFilter;
texture.generateMipmaps = false;

const material = new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.5, side: THREE.DoubleSide });
const depthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: texture, alphaTest: 0.5 });

// Soft oval contact shadow shared by every figure.
const decalMaterial = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(48,32,20,0.5)');
  gr.addColorStop(0.55, 'rgba(48,32,20,0.28)');
  gr.addColorStop(1, 'rgba(48,32,20,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
})();
const decalGeometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

// ---- baking --------------------------------------------------------------------------------------

const hexRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const shade = (rgb, k) => rgb.map((v) => Math.min(255, Math.round(v * k)));
const lift = (rgb, t) => rgb.map((v) => Math.round(v + (255 - v) * t));

/**
 * Rows of palette letters -> RGBA pixels with the finishing pass: a 1px dark outline (lighter where the
 * sprite faces the light: on top, and the same on left and right), a rim light under a top outline, a darker lower edge.
 * The result is padded to w x h and centred; the outline adds 1px left, right and top.
 */
function bake(rows, pal, w, h) {
  const cw = Math.max(...rows.map((r) => r.length));
  const ch = rows.length;
  const px = new Array(w * h).fill(null);
  const ox = Math.floor((w - cw) / 2);
  const oy = h - ch; // feet on the bottom row
  const at = (x, y) => px[y * w + x];
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const c = rows[y][x];
      if (c !== '.' && pal[c]) px[(oy + y) * w + ox + x] = hexRgb(pal[c]);
    }
  }
  const filled = (x, y) => x >= 0 && y >= 0 && x < w && y < h && at(x, y) !== null;
  const out = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (at(x, y)) continue;
      // [dx, dy, darkening]: lightest on top (facing the light), the same on both sides (so a mirrored frame
      // matches), darkest underneath
      for (const [dx, dy, k] of [[0, 1, 0.58], [1, 0, 0.44], [-1, 0, 0.44], [0, -1, 0.34]]) {
        if (filled(x + dx, y + dy)) {
          out.push([x, y, shade(at(x + dx, y + dy), k)]);
          break;
        }
      }
    }
  }
  const rim = [];
  const low = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!at(x, y)) continue;
      if (!filled(x, y - 1)) rim.push([x, y]);
      else if (y + 1 < h && !filled(x, y + 1)) low.push([x, y]);
    }
  }
  for (const [x, y] of rim) px[y * w + x] = lift(at(x, y), 0.14);
  for (const [x, y] of low) px[y * w + x] = shade(at(x, y), 0.86);
  for (const [x, y, c] of out) px[y * w + x] = c;
  return px;
}

let cursor = { x: 1, y: 1, rowH: 0 };
function place(px, w, h) {
  if (cursor.x + w + 1 > ATLAS) cursor = { x: 1, y: cursor.y + cursor.rowH + 1, rowH: 0 };
  if (cursor.y + h + 1 > ATLAS) throw new Error('sprite atlas is full');
  const img = new ImageData(w, h);
  px.forEach((c, i) => {
    if (!c) return;
    img.data[i * 4] = c[0];
    img.data[i * 4 + 1] = c[1];
    img.data[i * 4 + 2] = c[2];
    img.data[i * 4 + 3] = 255;
  });
  ctx.putImageData(img, cursor.x, cursor.y);
  const tile = { x: cursor.x, y: cursor.y, w, h };
  cursor.x += w + 1;
  cursor.rowH = Math.max(cursor.rowH, h);
  return tile;
}

/** @type {Map<string, { w: number, h: number, tiles: Record<string, { x: number, y: number, w: number, h: number }> }>} */
const baked = new Map();
/** Time spent baking sprites into the atlas (each is baked once, on first use). */
export const bakeStats = { ms: 0, sprites: 0 };

function bakeSubject(subject, variant) {
  const key = `${subject.id}:${variant}`;
  let entry = baked.get(key);
  if (entry) return entry;
  const started = performance.now();
  const { pal, views } = spriteArt(subject.id, variant);
  const widest = Math.max(...Object.values(views).flatMap((rows) => rows.map((r) => r.length)));
  const rows = views.front.length;
  const w = widest + 2;
  const h = rows + 1;
  const tiles = {};
  for (const [name, view] of Object.entries(views)) tiles[name] = place(bake(view, pal, w, h), w, h);
  entry = { w, h, tiles };
  baked.set(key, entry);
  texture.needsUpdate = true;
  bakeStats.ms += performance.now() - started;
  bakeStats.sprites += 1;
  return entry;
}

// ---- live figures ---------------------------------------------------------------------------------

/** @typedef {{ group: THREE.Group, plane: THREE.Mesh, geometry: THREE.BufferGeometry, uv: THREE.BufferAttribute, tiles: Record<string, {x:number,y:number,w:number,h:number}>, phase: number, key: number, view: number }} Live */
/** @type {Set<Live>} */
const live = new Set();
const _dir = new THREE.Vector3();
const TAU = Math.PI * 2;
/** Five drawn views in 45° steps off the figure's facing; the turned ones are mirrored for the other side. */
const VIEW_NAMES = ['front', 'q', 'side', 'bq', 'back'];
const BLINK_NAMES = { front: 'frontBlink', q: 'qBlink', side: 'sideBlink' };
const STEP = Math.PI / 4;
const HYSTERESIS = 0.055; // of a step (≈2.5°)
const BLINK_EVERY = 3.6;
const BLINK_FOR = 0.16;

function setFrame(entry, view, mirror) {
  const t = entry.tiles[view];
  const e = 0.02;
  const u0 = (t.x + e) / ATLAS;
  const u1 = (t.x + t.w - e) / ATLAS;
  const vb = 1 - (t.y + t.h - e) / ATLAS;
  const vt = 1 - (t.y + e) / ATLAS;
  const uv = entry.uv;
  const [a, b] = mirror ? [u1, u0] : [u0, u1];
  uv.setXY(0, a, vb);
  uv.setXY(1, b, vb);
  uv.setXY(2, b, vt);
  uv.setXY(3, a, vt);
  uv.needsUpdate = true;
}

/**
 * Once per frame, before rendering: turns every standee to the camera's view direction (so none skews at
 * the edge of the picture) and picks its sprite from the camera's angle around the figure's facing
 * (the group's world yaw, 0 = +Z). One pass over a Set, no allocations. Removed figures are released here
 * or by pruneFigures().
 * @param {THREE.Camera} camera
 * @param {number} time seconds
 * @param {boolean} still true for prefers-reduced-motion: no blinking
 */
export function updateFigures(camera, time, still) {
  camera.getWorldDirection(_dir);
  const yaw = Math.atan2(-_dir.x, -_dir.z);
  for (const f of live) {
    if (!f.group.parent) {
      f.geometry.dispose();
      live.delete(f);
      continue;
    }
    // The figure's world facing (matrixWorld's +Z axis, so a rotated parent counts too; 0 = +Z). The plane sits in the
    // group, so it turns by the difference: its world yaw is the camera's whatever way the figure faces.
    f.group.updateWorldMatrix(true, false);
    const m = f.group.matrixWorld.elements;
    const facing = Math.atan2(m[8], m[10]);
    f.plane.rotation.y = yaw - facing;
    let rel = (yaw - facing) % TAU;
    if (rel > Math.PI) rel -= TAU;
    else if (rel < -Math.PI) rel += TAU;
    // nearest 45° view, but keep the current one until the angle is ~2.5° past the boundary (no flicker)
    const pos = Math.abs(rel) / STEP;
    const view = f.view >= 0 && Math.abs(pos - f.view) < 0.5 + HYSTERESIS ? f.view : Math.min(4, Math.round(pos));
    f.view = view;
    const name = VIEW_NAMES[view];
    const shut = !still && BLINK_NAMES[name] && (time + f.phase) % BLINK_EVERY < BLINK_FOR ? 1 : 0;
    // A figure faces +Z; seen from its +X side it looks to screen-left, so mirror the right-facing turned sprites.
    const mirror = view > 0 && view < 4 && rel > 0 ? 1 : 0;
    const key = view * 4 + shut * 2 + mirror;
    if (key === f.key) continue;
    f.key = key;
    setFrame(f, shut ? BLINK_NAMES[name] : name, mirror === 1);
  }
}

/** Releases the geometry of every figure that has left the scene (the stage calls this when it clears or disposes). */
export function pruneFigures() {
  for (const f of live) {
    if (f.group.parent) continue;
    f.geometry.dispose();
    live.delete(f);
  }
}

/** @param {import("./data.js").SubjectId} id @param {number} [variant] which model of that kind (see cast-models.js CAST_MODELS) @returns {THREE.Group} */
export function createFigure(id, variant = 0) {
  const subject = subjectById(id);
  if (!subject) throw new Error(`unknown subject: ${id}`);
  const entry = bakeSubject(subject, variant % variantCount(id));
  const texel = subject.height / entry.h;
  const w = entry.w * texel;
  const h = entry.h * texel;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, 0, w / 2, 0, 0, w / 2, h, 0, -w / 2, h, 0], 3));
  // Normals lean toward the viewer and up, so the sun and the room lamp light every angle alike.
  const ny = 0.7;
  const nz = Math.sqrt(1 - ny * ny);
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, ny, nz, 0, ny, nz, 0, ny, nz, 0, ny, nz], 3));
  const uv = new THREE.Float32BufferAttribute(8, 2);
  geometry.setAttribute('uv', uv);
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const plane = new THREE.Mesh(geometry, material);
  plane.customDepthMaterial = depthMaterial;
  plane.castShadow = true;
  plane.receiveShadow = true;

  const { w: fw, d: fd } = subject.footprint;
  const round = id === 'dog' || id === 'cat' || id === 'baby';
  const decal = new THREE.Mesh(decalGeometry, decalMaterial);
  decal.userData.fixedShadow = true;
  decal.scale.set(round ? Math.max(fw, fd) * 0.62 : fw * 0.9, 1, round ? Math.max(fw, fd) * 0.5 : fd * 0.85);
  decal.position.y = 0.006;
  decal.renderOrder = 1;

  const group = new THREE.Group();
  group.add(decal, plane);
  group.name = id;
  group.userData.subjectId = id;

  /** @type {Live} */
  const record = { group, plane, geometry, uv, tiles: entry.tiles, phase: (id.length * 1.37 + live.size * 0.73) % BLINK_EVERY, key: -1, view: -1 };
  setFrame(record, 'front', false);
  record.key = 0;
  live.add(record);
  return group;
}

/** The shared sprite atlas, for debugging. */
export const atlasCanvas = canvas;
