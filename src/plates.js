// 広さくらべ: the three plates, their labels, and where the figures stand on them. The custom plate is a
// square of the chosen area, or, for a 身近な広さ (area-examples.js), that space's real w × d with a
// top-down picture of its floor laid on top.
import * as THREE from 'three';
import { packFigures, rowCenters, rowInFront } from './layout.js';
import { TSUBO_M2, TSUBO_SIDE, describeArea, formatArea } from './data.js';
import { PLATE_TOP, PLATE_Y, boldTsubo, makeLabel, roundedPlate } from './parts.js';
import { drawExample } from './area-examples.js';

const PLATE_GAP = 0.6;
/** RoundedBoxGeometry's bevel: the plate's flat top is this much smaller than the plate on each axis. */
const BEVEL = 0.06;
/** The custom plate's own colour (lavender), when it shows no example. */
export const CUSTOM_COLOR = 0xdcd6ea;

/** @typedef {{ w: number, d: number }} Size */

/** @type {Map<string, THREE.CanvasTexture>} one texture per example, kept for the page's life */
const textures = new Map();

/** @param {import('./area-examples.js').AreaExample} example */
function exampleTexture(example) {
  let texture = textures.get(example.id);
  if (!texture) {
    texture = new THREE.CanvasTexture(drawExample(example));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 4;
    textures.set(example.id, texture);
  }
  return texture;
}

export function buildPlates(content, mats) {
  const plates = [
    { kind: 'm2', area: 1, material: mats.m2 },
    { kind: 'tsubo', area: TSUBO_M2, material: mats.tsubo },
    { kind: 'custom', area: 0, material: mats.custom },
  ].map((spec) => {
    const mesh = new THREE.Mesh(roundedPlate(1), spec.material);
    mesh.position.y = PLATE_Y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const label = makeLabel('');
    content.add(mesh, label);
    mesh.userData.visualW = 1;
    mesh.userData.visualD = 1;
    return { kind: spec.kind, area: spec.area, w: 1, d: 1, mesh, label, slots: [], overlay: null };
  });
  // The custom plate's floor picture: a unit plane on the flat top, scaled to it, under the figures' decals.
  const overlay = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mats.pattern);
  overlay.position.y = PLATE_TOP + 0.001;
  overlay.receiveShadow = true;
  overlay.visible = false;
  content.add(overlay);
  plates[2].overlay = overlay;
  return plates;
}

/**
 * Shows an example's floor picture on the custom plate (or none) and tints the plate to match.
 * @param {{ overlay: THREE.Mesh, mesh: THREE.Mesh }} plate the custom plate
 * @param {import('./area-examples.js').AreaExample | null} example
 */
export function setPlateExample(plate, example) {
  const material = /** @type {THREE.MeshStandardMaterial} */ (plate.overlay.material);
  /** @type {THREE.MeshStandardMaterial} */ (plate.mesh.material).color.set(example ? example.fill : CUSTOM_COLOR);
  plate.overlay.visible = Boolean(example);
  if (!example) return;
  const texture = exampleTexture(example);
  if (material.map !== texture) {
    material.map = texture;
    material.needsUpdate = true;
  }
}

/** Fits the floor picture to the plate's flat top. */
export function fitOverlay(overlay, x, size) {
  overlay.position.x = x;
  overlay.scale.set(Math.max(size.w - BEVEL, 0.01), 1, Math.max(size.d - BEVEL, 0.01));
}

/** @param {string} kind @param {number} m2 @param {string | null} [name] the example shown on the custom plate */
export function compareLabel(kind, m2, name = null) {
  const area = describeArea(m2);
  if (kind === 'm2') return `1㎡ · <b class="stage-label__tsubo">${area.tsubo.toFixed(2)}</b>坪`;
  if (kind === 'tsubo') return `<b class="stage-label__tsubo">1</b>坪 · ${area.m2.toFixed(2)}㎡`;
  if (name) return `<span class="stage-label__name">${name}</span>${boldTsubo(formatArea(m2))}`;
  return `指定 · ${boldTsubo(formatArea(m2))}`;
}

/**
 * The custom plate's size: the example's real w × d, else a square of the area.
 * @param {number} areaM2 @param {{ w: number, d: number } | null} example @returns {Size}
 */
export function sizeOf(areaM2, example) {
  if (example) return { w: example.w, d: example.d };
  const side = Number.isFinite(areaM2) && areaM2 > 0 ? Math.sqrt(areaM2) : 0;
  return { w: side, d: side };
}

/** @param {Size} custom */
export function plateSpecs(custom) {
  const sizes = [{ w: 1, d: 1 }, { w: TSUBO_SIDE, d: TSUBO_SIDE }, { w: Math.max(custom.w, 0), d: Math.max(custom.d, 0) }];
  const xs = rowCenters(sizes.map((size) => size.w), PLATE_GAP);
  return ['m2', 'tsubo', 'custom'].map((kind, i) => ({ kind, w: sizes[i].w, d: sizes[i].d, x: xs[i] }));
}

/** @param {Size} custom */
export function spotsForSize(custom, list) {
  const specs = plateSpecs(custom);
  /** @type {{ minX: number, maxX: number, minZ: number, maxZ: number }[]} */
  const blocked = specs.map((spec) => ({
    minX: spec.x - spec.w / 2,
    maxX: spec.x + spec.w / 2,
    minZ: -spec.d / 2,
    maxZ: spec.d / 2,
  }));
  return specs.map((spec) => {
    const packed = packFigures(list, { w: spec.w, d: spec.d });
    const originX = spec.x - spec.w / 2;
    const originZ = -spec.d / 2;
    const spots = new Array(list.length);
    for (const spot of packed.placed) {
      spots[spot.index] = { x: originX + spot.x, y: PLATE_TOP, z: originZ + spot.z };
    }
    if (packed.overflow.length) {
      const items = packed.overflow.map((spot) => list[spot.index]);
      let front = spec.d / 2;
      let row = rowInFront(items, spec.x, front);
      for (let attempt = 0; attempt < 8; attempt++) {
        const boxes = row.map((spot, index) => footprintBox(spot, items[index]));
        const hits = blocked.filter((box) => boxes.some((item) => overlaps(item, box)));
        if (hits.length === 0) break;
        front = Math.max(...hits.map((box) => box.maxZ));
        row = rowInFront(items, spec.x, front);
      }
      blocked.push(...row.map((spot, index) => footprintBox(spot, items[index])));
      packed.overflow.forEach((spot, index) => {
        spots[spot.index] = { x: row[index].x, y: 0, z: row[index].z };
      });
    }
    return spots;
  });
}

function footprintBox(spot, item) {
  return {
    minX: spot.x - item.w / 2,
    maxX: spot.x + item.w / 2,
    minZ: spot.z - item.d / 2,
    maxZ: spot.z + item.d / 2,
  };
}

function overlaps(a, b) {
  const pad = 0.001;
  return a.minX < b.maxX - pad && a.maxX > b.minX + pad && a.minZ < b.maxZ - pad && a.maxZ > b.minZ + pad;
}

export function moveSlots(slots, spots) {
  for (let i = 0; i < slots.length; i++) {
    const spot = spots[i];
    slots[i].group.position.set(spot.x, spot.y, spot.z);
  }
}

/** @param {THREE.Mesh} mesh @param {Size} size */
export function resizePlate(mesh, size) {
  const w = Math.max(size.w, 0.02);
  const d = Math.max(size.d, 0.02);
  if (Math.abs((mesh.userData.visualW ?? 0) - w) < 1e-4 && Math.abs((mesh.userData.visualD ?? 0) - d) < 1e-4) return;
  mesh.geometry.dispose();
  mesh.geometry = roundedPlate(w, d);
  mesh.userData.visualW = w;
  mesh.userData.visualD = d;
}
