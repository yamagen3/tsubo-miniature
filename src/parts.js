// Building blocks shared by the compare plates (scene.js) and the home model (home.js).
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createFigure } from './figures.js';
import { pickVariant } from './sprite-art.js';
import { formatArea, subjectById } from './data.js';

export const PLATE_H = 0.08;
export const PLATE_Y = PLATE_H / 2;
export const PLATE_TOP = PLATE_H;

/** @typedef {{ id: string, variant: number, group: THREE.Group }} Slot */

export function makeLabel(html) {
  const el = document.createElement('div');
  el.className = 'stage-label';
  el.innerHTML = html;
  return new CSS2DObject(el);
}

export function makeTextLabel(text, minor = false) {
  const el = document.createElement('div');
  el.className = minor ? 'stage-label stage-label--minor' : 'stage-label';
  el.textContent = text;
  return new CSS2DObject(el);
}

export function metricLabel(prefix, m2) {
  return `${prefix} ${boldTsubo(formatArea(m2))}`;
}

export function boldTsubo(formatted) {
  return formatted.replace(/([0-9]+(?:\.[0-9]+)?)坪$/, '<b class="stage-label__tsubo">$1</b>坪');
}

/** A plate side × side, or w × d. */
export function roundedPlate(w, d = w) {
  return roundedBox(Math.max(w, 0.02), PLATE_H, Math.max(d, 0.02));
}

export function roundedBox(width, height, depth) {
  const radius = Math.min(0.03, width / 2 - 0.001, height / 2 - 0.001, depth / 2 - 0.001);
  return new RoundedBoxGeometry(width, height, depth, 3, Math.max(radius, 0.001));
}

/** Source pieces for batches, shared by every home and never rendered themselves. */
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYLINDER = new THREE.CylinderGeometry(1, 1, 1, 28);
/** @type {Map<string, THREE.BufferGeometry>} */
const roundedCache = new Map();

function sharedRoundedBox(w, h, d) {
  const key = `${Math.round(w * 1000)}|${Math.round(h * 1000)}|${Math.round(d * 1000)}`;
  let geometry = roundedCache.get(key);
  if (!geometry) {
    geometry = roundedBox(w, h, d);
    roundedCache.set(key, geometry);
  }
  return geometry;
}

/**
 * @typedef {{
 *   box(key: string, x: number, z: number, w: number, d: number, y0: number, y1: number,
 *       options?: { rounded?: boolean, rotY?: number }): void,
 *   cylinder(key: string, x: number, z: number, rx: number, rz: number, y0: number, y1: number): void,
 *   merge(): Map<string, THREE.BufferGeometry>,
 * }} Batch
 */

/**
 * Gathers boxes and vertical cylinders under bucket keys and merges each bucket into one
 * geometry, so a whole floor costs one draw call per material.
 * @returns {Batch}
 */
export function createBatch() {
  /** @type {Map<string, THREE.BufferGeometry[]>} */
  const buckets = new Map();
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const push = (key, source) => {
    const piece = source.index ? source.toNonIndexed() : source.clone();
    piece.applyMatrix4(matrix);
    const list = buckets.get(key) ?? [];
    list.push(piece);
    buckets.set(key, list);
  };
  return {
    // Box of w (x) by d (z) centred on x, z, from y0 to y1, turned rotY about +Y.
    box(key, x, z, w, d, y0, y1, { rounded = false, rotY = 0 } = {}) {
      const h = y1 - y0;
      if (w <= 1e-4 || h <= 1e-4 || d <= 1e-4) return;
      position.set(x, (y0 + y1) / 2, z);
      turn.setFromAxisAngle(up, rotY);
      if (rounded) scale.set(1, 1, 1);
      else scale.set(w, h, d);
      matrix.compose(position, turn, scale);
      push(key, rounded ? sharedRoundedBox(w, h, d) : UNIT_BOX);
    },
    // Upright cylinder with radii rx (x) and rz (z), so ellipses too.
    cylinder(key, x, z, rx, rz, y0, y1) {
      position.set(x, (y0 + y1) / 2, z);
      turn.identity();
      scale.set(rx, y1 - y0, rz);
      matrix.compose(position, turn, scale);
      push(key, UNIT_CYLINDER);
    },
    merge() {
      /** @type {Map<string, THREE.BufferGeometry>} */
      const merged = new Map();
      for (const [key, pieces] of buckets) {
        merged.set(key, mergeGeometries(pieces, false));
        for (const piece of pieces) piece.dispose();
      }
      buckets.clear();
      return merged;
    },
  };
}

export function footprints(ids) {
  return ids.map((id) => {
    const subject = subjectById(id);
    if (!subject) throw new Error(`Unknown figure: ${id}`);
    return { w: subject.footprint.w, d: subject.footprint.d, h: subject.height };
  });
}

/**
 * Reuses figures already standing for the same id, creates the missing ones, removes the rest.
 * @param {Slot[]} prev
 * @param {THREE.Object3D} parent
 * @param {string[]} ids
 * @param {{ x: number, y: number, z: number }[]} spots
 * @param {(group: THREE.Object3D) => void} onRemove
 * @param {number} [dress] 小物パターン for the adults
 */
export function syncSlots(prev, parent, ids, spots, onRemove, dress = 0) {
  /** @type {Map<string, Slot[]>} */
  const pool = new Map();
  for (const slot of prev) {
    const key = `${slot.id}:${slot.variant}`;
    const list = pool.get(key) ?? [];
    list.push(slot);
    pool.set(key, list);
  }
  // Figures of one kind take its models in turn by their order in the list (大人: くま, ライオン, きつね, たぬき).
  /** @type {Map<string, number>} */
  const seen = new Map();
  /** @type {Slot[]} */
  const slots = [];
  /** @type {THREE.Object3D[]} */
  const born = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const spot = spots[i];
    const nth = seen.get(id) ?? 0;
    seen.set(id, nth + 1);
    const variant = pickVariant(id, nth, dress);
    const existing = pool.get(`${id}:${variant}`)?.shift();
    if (existing) {
      existing.group.position.set(spot.x, spot.y, spot.z);
      slots.push(existing);
      continue;
    }
    const group = createFigure(id, variant);
    group.userData.figure = true;
    group.traverse((obj) => {
      if (obj.isMesh && !obj.userData.fixedShadow) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    group.position.set(spot.x, spot.y, spot.z);
    parent.add(group);
    slots.push({ id, variant, group });
    born.push(group);
  }
  for (const list of pool.values()) {
    for (const slot of list) {
      onRemove(slot.group);
      slot.group.removeFromParent();
    }
  }
  return { slots, born };
}

/** Disposes geometries and label elements under root, skipping figures (they own theirs). */
export function disposeOwned(root) {
  /** @type {Set<THREE.BufferGeometry>} */
  const geometries = new Set();
  const walk = (obj) => {
    if (obj !== root && obj.userData.figure) return;
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.element?.remove) obj.element.remove();
    for (const child of obj.children) walk(child);
  };
  walk(root);
  for (const geometry of geometries) geometry.dispose();
}
