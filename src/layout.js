// Pure shelf packer. No three.js.
// Rectangle origin is the min corner. +X is width, +Z faces the camera.
// Spot x/z are footprint centers.

export const FIGURE_GAP = 0.06;

/**
 * @typedef {{ w: number, d: number, h: number }} Footprint
 * @typedef {{ index: number, x: number, z: number }} Spot
 */

/**
 * One row centered on centerX. Each back edge sits `gap` past frontZ.
 * @param {readonly { w: number, d: number }[]} items
 * @param {number} centerX
 * @param {number} frontZ
 * @param {number} [gap]
 * @returns {{ x: number, z: number }[]}
 */
export function rowInFront(items, centerX, frontZ, gap = FIGURE_GAP) {
  if (items.length === 0) return [];
  let total = 0;
  for (let i = 0; i < items.length; i++) total += items[i].w + (i ? gap : 0);
  let cursor = centerX - total / 2;
  return items.map((item) => {
    const spot = { x: cursor + item.w / 2, z: frontZ + gap + item.d / 2 };
    cursor += item.w + gap;
    return spot;
  });
}

/**
 * Centers of widths laid on X, the row itself centered on 0.
 * @param {readonly number[]} widths
 * @param {number} gap
 * @returns {number[]}
 */
export function rowCenters(widths, gap) {
  let total = 0;
  for (let i = 0; i < widths.length; i++) total += widths[i] + (i ? gap : 0);
  let cursor = -total / 2;
  return widths.map((width) => {
    const center = cursor + width / 2;
    cursor += width + gap;
    return center;
  });
}

/**
 * Shelf-pack tallest first so shorter figures end up toward +Z.
 * A figure that does not fit stays in `overflow`, in one row past the rectangle.
 * @param {readonly Footprint[]} figures
 * @param {{ w: number, d: number }} rect
 * @param {number} [gap]
 * @returns {{ placed: Spot[], overflow: Spot[] }}
 */
export function packFigures(figures, rect, gap = FIGURE_GAP) {
  const eps = 1e-6;
  const order = figures.map((fig, index) => ({ w: fig.w, d: fig.d, h: fig.h, index }));
  order.sort((a, b) => b.h - a.h || a.index - b.index);

  /** @type {Spot[]} */
  const placed = [];
  /** @type {typeof order} */
  const spilled = [];
  const open = rect.w > eps && rect.d > eps;
  let x = 0;
  let z = 0;
  let rowDepth = 0;

  for (const fig of order) {
    if (!open || fig.w > rect.w + eps || fig.d > rect.d + eps) {
      spilled.push(fig);
      continue;
    }

    let placeX = x;
    let placeZ = z;
    let nextDepth = Math.max(rowDepth, fig.d);
    if (x > eps && x + fig.w > rect.w + eps) {
      const nextZ = z + rowDepth + gap;
      if (nextZ + fig.d > rect.d + eps) {
        spilled.push(fig);
        continue;
      }
      placeX = 0;
      placeZ = nextZ;
      nextDepth = fig.d;
    }
    if (placeZ + fig.d > rect.d + eps) {
      spilled.push(fig);
      continue;
    }

    placed.push({
      index: fig.index,
      x: placeX + fig.w / 2,
      z: placeZ + fig.d / 2,
    });
    x = placeX + fig.w + gap;
    z = placeZ;
    rowDepth = nextDepth;
  }

  centerInRect(placed, figures, rect);
  const row = rowInFront(spilled, rect.w / 2, rect.d, gap);
  const overflow = spilled.map((fig, i) => ({
    index: fig.index,
    x: row[i].x,
    z: row[i].z,
  }));
  return { placed, overflow };
}

function centerInRect(placed, figures, rect) {
  if (placed.length === 0) return;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const spot of placed) {
    const fig = figures[spot.index];
    minX = Math.min(minX, spot.x - fig.w / 2);
    maxX = Math.max(maxX, spot.x + fig.w / 2);
    minZ = Math.min(minZ, spot.z - fig.d / 2);
    maxZ = Math.max(maxZ, spot.z + fig.d / 2);
  }
  const dx = (rect.w - (maxX - minX)) / 2 - minX;
  const dz = (rect.d - (maxZ - minZ)) / 2 - minZ;
  for (const spot of placed) {
    spot.x += dx;
    spot.z += dz;
  }
}
