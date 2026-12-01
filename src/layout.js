// Pure shelf packer. No three.js.
// Rectangle origin is the min corner. +X is width, +Z faces the camera.
// Spot x/z are footprint centers.

export const FIGURE_GAP = 0.06;

/**
 * @typedef {{ w: number, d: number, h: number }} Footprint
 * @typedef {{ w: number, d: number, h: number, index: number }} Indexed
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
 * @param {readonly Footprint[]} figures
 * @param {(a: Indexed, b: Indexed) => number} cmp
 * @returns {Indexed[]}
 */
function orderBy(figures, cmp) {
  const order = figures.map((fig, index) => ({ w: fig.w, d: fig.d, h: fig.h, index }));
  order.sort(cmp);
  return order;
}

/**
 * Shelf pack. Rows run along +X. The next row starts after the row depth plus gap.
 * @param {readonly Indexed[]} order
 * @param {{ w: number, d: number }} rect
 * @param {number} gap
 */
function packShelf(order, rect, gap) {
  const eps = 1e-6;
  /** @type {Spot[]} */
  const placed = [];
  /** @type {Indexed[]} */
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
  return { placed, spilled };
}

/**
 * @param {number} x
 * @param {number} z
 * @param {number} w
 * @param {number} d
 * @param {readonly { x: number, z: number, w: number, d: number }[]} bodies
 * @param {number} gap
 */
function hitsBody(x, z, w, d, bodies, gap) {
  const eps = 1e-6;
  for (const body of bodies) {
    const sepX = x + w + gap <= body.x + eps || body.x + body.w + gap <= x + eps;
    const sepZ = z + d + gap <= body.z + eps || body.z + body.d + gap <= z + eps;
    if (!sepX && !sepZ) return true;
  }
  return false;
}

/**
 * Contact length against the rectangle and already placed bodies. Higher is tighter.
 * @param {number} x
 * @param {number} z
 * @param {number} w
 * @param {number} d
 * @param {readonly { x: number, z: number, w: number, d: number }[]} bodies
 * @param {{ w: number, d: number }} rect
 * @param {number} gap
 */
function contactLength(x, z, w, d, bodies, rect, gap) {
  const eps = 1e-4;
  let touch = 0;
  if (x <= eps) touch += d;
  if (z <= eps) touch += w;
  if (Math.abs(x + w - rect.w) <= eps) touch += d;
  if (Math.abs(z + d - rect.d) <= eps) touch += w;
  for (const body of bodies) {
    if (Math.abs(body.x + body.w + gap - x) <= eps || Math.abs(x + w + gap - body.x) <= eps) {
      const z0 = Math.max(z, body.z);
      const z1 = Math.min(z + d, body.z + body.d);
      if (z1 > z0) touch += z1 - z0;
    }
    if (Math.abs(body.z + body.d + gap - z) <= eps || Math.abs(z + d + gap - body.z) <= eps) {
      const x0 = Math.max(x, body.x);
      const x1 = Math.min(x + w, body.x + body.w);
      if (x1 > x0) touch += x1 - x0;
    }
  }
  return touch;
}

/**
 * Place each figure on the min corner that touches the most existing edge.
 * No rotation. w stays on X and d stays on Z.
 * @param {readonly Indexed[]} order
 * @param {{ w: number, d: number }} rect
 * @param {number} gap
 */
function packContact(order, rect, gap) {
  const eps = 1e-6;
  /** @type {Spot[]} */
  const placed = [];
  /** @type {Indexed[]} */
  const spilled = [];
  /** @type {{ x: number, z: number, w: number, d: number }[]} */
  const bodies = [];
  const open = rect.w > eps && rect.d > eps;

  for (const fig of order) {
    if (!open || fig.w > rect.w + eps || fig.d > rect.d + eps) {
      spilled.push(fig);
      continue;
    }
    const xs = [0, rect.w - fig.w];
    const zs = [0, rect.d - fig.d];
    for (const body of bodies) {
      xs.push(body.x, body.x + body.w + gap, body.x - gap - fig.w);
      zs.push(body.z, body.z + body.d + gap, body.z - gap - fig.d);
    }
    /** @type {{ x: number, z: number } | null} */
    let best = null;
    /** @type {number[] | null} */
    let bestScore = null;
    for (const x of xs) {
      for (const z of zs) {
        if (x < -eps || z < -eps || x + fig.w > rect.w + eps || z + fig.d > rect.d + eps) continue;
        if (hitsBody(x, z, fig.w, fig.d, bodies, gap)) continue;
        const score = [-contactLength(x, z, fig.w, fig.d, bodies, rect, gap), z, x];
        if (!bestScore || score[0] < bestScore[0] || (score[0] === bestScore[0] && (score[1] < bestScore[1] || (score[1] === bestScore[1] && score[2] < bestScore[2])))) {
          best = { x, z };
          bestScore = score;
        }
      }
    }
    if (!best) {
      spilled.push(fig);
      continue;
    }
    bodies.push({ x: best.x, z: best.z, w: fig.w, d: fig.d });
    placed.push({ index: fig.index, x: best.x + fig.w / 2, z: best.z + fig.d / 2 });
  }
  return { placed, spilled };
}

/**
 * @param {number[]} a
 * @param {number[]} b
 */
function betterKey(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
}

/**
 * Pack footprints into a rectangle. Tries a shelf and a contact placement,
 * each in height, depth, and width order. Keeps the fewest figures in front
 * of the rectangle. Ties keep height order, and a shelf over a contact pack.
 * Figures are not rotated.
 * @param {readonly Footprint[]} figures
 * @param {{ w: number, d: number }} rect
 * @param {number} [gap]
 * @returns {{ placed: Spot[], overflow: Spot[] }}
 */
export function packFigures(figures, rect, gap = FIGURE_GAP) {
  const height = orderBy(figures, (a, b) => b.h - a.h || a.index - b.index);
  const depth = orderBy(figures, (a, b) => b.d - a.d || a.index - b.index);
  const width = orderBy(figures, (a, b) => b.w - a.w || a.index - b.index);
  const runs = [
    { key: [0, 0], order: height, pack: packShelf },
    { key: [1, 0], order: depth, pack: packShelf },
    { key: [2, 0], order: width, pack: packShelf },
    { key: [0, 1], order: height, pack: packContact },
    { key: [1, 1], order: depth, pack: packContact },
    { key: [2, 1], order: width, pack: packContact },
  ];
  /** @type {{ placed: Spot[], spilled: Indexed[] } | null} */
  let best = null;
  /** @type {number[] | null} */
  let bestKey = null;
  for (const run of runs) {
    const result = run.pack(run.order, rect, gap);
    const key = [result.spilled.length, run.key[0], run.key[1]];
    if (!bestKey || betterKey(key, bestKey)) {
      best = result;
      bestKey = key;
    }
    if (bestKey[0] === 0 && bestKey[1] === 0 && bestKey[2] === 0) break;
  }
  const chosen = best ?? { placed: [], spilled: [] };
  centerInRect(chosen.placed, figures, rect);
  const row = rowInFront(chosen.spilled, rect.w / 2, rect.d, gap);
  const overflow = chosen.spilled.map((fig, i) => ({
    index: fig.index,
    x: row[i].x,
    z: row[i].z,
  }));
  return { placed: chosen.placed, overflow };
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
