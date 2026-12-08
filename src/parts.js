// Building blocks shared by the compare plates (scene.js) and the home model (home.js).
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createFigure } from './figures.js';
import { formatArea, subjectById } from './data.js';

export const PLATE_H = 0.08;
export const PLATE_Y = PLATE_H / 2;
export const PLATE_TOP = PLATE_H;

/** @typedef {{ id: string, group: THREE.Group }} Slot */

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

export function roundedPlate(side) {
  const visual = Math.max(side, 0.02);
  return roundedBox(visual, PLATE_H, visual);
}

export function roundedBox(width, height, depth) {
  const radius = Math.min(0.03, width / 2 - 0.001, height / 2 - 0.001, depth / 2 - 0.001);
  return new RoundedBoxGeometry(width, height, depth, 3, Math.max(radius, 0.001));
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
 */
export function syncSlots(prev, parent, ids, spots, onRemove) {
  /** @type {Map<string, Slot[]>} */
  const pool = new Map();
  for (const slot of prev) {
    const list = pool.get(slot.id) ?? [];
    list.push(slot);
    pool.set(slot.id, list);
  }
  /** @type {Slot[]} */
  const slots = [];
  /** @type {THREE.Object3D[]} */
  const born = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const spot = spots[i];
    const existing = pool.get(id)?.shift();
    if (existing) {
      existing.group.position.set(spot.x, spot.y, spot.z);
      slots.push(existing);
      continue;
    }
    const group = createFigure(id);
    group.userData.figure = true;
    group.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    group.position.set(spot.x, spot.y, spot.z);
    parent.add(group);
    slots.push({ id, group });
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
