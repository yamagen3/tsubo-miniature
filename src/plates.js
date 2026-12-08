// 広さくらべ: the three plates, their labels, and where the figures stand on them.
import * as THREE from 'three';
import { packFigures, rowCenters, rowInFront } from './layout.js';
import { TSUBO_M2, TSUBO_SIDE, describeArea, formatArea } from './data.js';
import { PLATE_TOP, PLATE_Y, boldTsubo, makeLabel, roundedPlate } from './parts.js';

const PLATE_GAP = 0.6;

export function buildPlates(content, mats) {
  return [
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
    mesh.userData.visualSide = 1;
    return { kind: spec.kind, area: spec.area, side: 1, mesh, label, slots: [] };
  });
}

export function compareLabel(kind, m2) {
  const area = describeArea(m2);
  if (kind === 'm2') return `1㎡ · <b class="stage-label__tsubo">${area.tsubo.toFixed(2)}</b>坪`;
  if (kind === 'tsubo') return `<b class="stage-label__tsubo">1</b>坪 · ${area.m2.toFixed(2)}㎡`;
  return `指定 · ${boldTsubo(formatArea(m2))}`;
}

export function sideOf(areaM2) {
  if (!Number.isFinite(areaM2) || areaM2 <= 0) return 0;
  return Math.sqrt(areaM2);
}

export function plateSpecs(customSide) {
  const sides = [1, TSUBO_SIDE, Math.max(customSide, 0)];
  const xs = rowCenters(sides, PLATE_GAP);
  return [
    { kind: 'm2', side: sides[0], x: xs[0] },
    { kind: 'tsubo', side: sides[1], x: xs[1] },
    { kind: 'custom', side: sides[2], x: xs[2] },
  ];
}

export function spotsForSide(side, list) {
  const specs = plateSpecs(side);
  /** @type {{ minX: number, maxX: number, minZ: number, maxZ: number }[]} */
  const blocked = specs.map((spec) => ({
    minX: spec.x - spec.side / 2,
    maxX: spec.x + spec.side / 2,
    minZ: -spec.side / 2,
    maxZ: spec.side / 2,
  }));
  return specs.map((spec) => {
    const packed = packFigures(list, { w: spec.side, d: spec.side });
    const originX = spec.x - spec.side / 2;
    const originZ = -spec.side / 2;
    const spots = new Array(list.length);
    for (const spot of packed.placed) {
      spots[spot.index] = { x: originX + spot.x, y: PLATE_TOP, z: originZ + spot.z };
    }
    if (packed.overflow.length) {
      const items = packed.overflow.map((spot) => list[spot.index]);
      let front = spec.side / 2;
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

export function resizePlate(mesh, side) {
  const visual = Math.max(side, 0.02);
  const current = mesh.userData.visualSide ?? 0;
  if (Math.abs(current - visual) < 1e-4) return;
  mesh.geometry.dispose();
  mesh.geometry = roundedPlate(side);
  mesh.userData.visualSide = visual;
}
