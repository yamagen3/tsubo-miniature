// Room label layout: picks an anchor spot per room label so the pills stay apart and on screen.
import * as THREE from 'three';

/** Clear space kept around each label, per side. */
const LABEL_GAP_PX = 2;
/** Candidate spots the backtracking search may try before settling for least overlap. */
const SEARCH_BUDGET = 5000;

/**
 * @typedef {{ left: number, top: number, right: number, bottom: number }} Rect
 * @typedef {{ spot: THREE.Vector3, center: THREE.Vector2, rect: Rect, base: number }} Candidate
 */

/**
 * Moves each room label (a CSS2DObject with userData.spots) to one of its candidate spots,
 * as seen from `camera`. A label may also list userData.centers, pill anchorings to try at each
 * spot (CSS2DObject.center). Labels without spots (area labels) stay put and act as obstacles.
 *
 * Labels go in priority order: normal before minor, larger rooms first. A backtracking search
 * takes the first layout, in that order and each label's spot order, where no two visible
 * pills overlap and every pill stays inside `bounds`. When no such layout turns up within
 * the budget, labels settle greedily and then relax toward the least total overlap.
 *
 * @param {THREE.Object3D} root world matrices must be current
 * @param {HTMLElement} labelRoot CSS2DRenderer element the label pills live in
 * @param {THREE.Camera} camera pose to lay out for, matrices current
 * @param {{ width: number, height: number }} view stage size in px
 * @param {Rect} bounds visible stage area in px, outside any UI insets
 */
export function arrangeLabels(root, labelRoot, camera, view, bounds) {
  /** @type {import('three/addons/renderers/CSS2DRenderer.js').CSS2DObject[]} */
  const fixed = [];
  /** @type {import('three/addons/renderers/CSS2DRenderer.js').CSS2DObject[]} */
  const movable = [];
  root.traverse((obj) => {
    if (obj.isCSS2DObject) (obj.userData.spots ? movable : fixed).push(obj);
  });

  // Write first, then read, so measuring costs one layout.
  for (const obj of [...fixed, ...movable]) {
    if (obj.element.parentNode !== labelRoot) labelRoot.append(obj.element);
    obj.element.style.display = '';
  }
  const sizes = new Map();
  for (const obj of [...fixed, ...movable]) {
    sizes.set(obj, { w: obj.element.offsetWidth, h: obj.element.offsetHeight });
  }

  const point = new THREE.Vector3();
  const rectAt = (obj, local, center = obj.center) => {
    const size = sizes.get(obj);
    point.copy(local).applyMatrix4(obj.parent.matrixWorld).project(camera);
    const x = (point.x * 0.5 + 0.5) * view.width;
    const y = (-point.y * 0.5 + 0.5) * view.height;
    // CSS2DObject.center is where the anchor falls on the pill, as a fraction of its size.
    const left = x - size.w * center.x - LABEL_GAP_PX;
    const top = y - size.h * center.y - LABEL_GAP_PX;
    return { left, right: left + size.w + LABEL_GAP_PX * 2, top, bottom: top + size.h + LABEL_GAP_PX * 2 };
  };

  // A width of 0 means CSS hides the label at this stage size.
  const obstacles = fixed.filter((obj) => sizes.get(obj).w > 0).map((obj) => rectAt(obj, obj.position));
  const labels = movable
    .filter((obj) => sizes.get(obj).w > 0)
    .sort((a, b) => Number(a.userData.minor) - Number(b.userData.minor) || b.userData.area - a.userData.area);
  /** @type {Candidate[][]} */
  const candidates = labels.map((obj) =>
    obj.userData.spots.flatMap((spot) =>
      (obj.userData.centers ?? [obj.center]).map((center) => {
        const rect = rectAt(obj, spot, center);
        let base = outsideArea(rect, bounds);
        for (const other of obstacles) base += overlapArea(rect, other);
        return { spot, center, rect, base };
      }),
    ),
  );

  const chosen = searchClear(candidates) ?? leastOverlap(candidates);
  labels.forEach((obj, i) => {
    const pick = candidates[i][chosen[i]];
    obj.position.copy(pick.spot);
    obj.center.copy(pick.center);
  });
}

/**
 * Depth-first search for spots where every label is clear of the obstacles, the bounds and
 * each other. Returns spot indices, or null when none is found within the budget.
 * @param {Candidate[][]} candidates
 */
function searchClear(candidates) {
  const chosen = new Array(candidates.length).fill(-1);
  let budget = SEARCH_BUDGET;
  const place = (i) => {
    if (i === candidates.length) return true;
    for (let s = 0; s < candidates[i].length; s++) {
      if (--budget < 0) return false;
      const { rect, base } = candidates[i][s];
      if (base > 0) continue;
      let clear = true;
      for (let j = 0; j < i && clear; j++) clear = overlapArea(rect, candidates[j][chosen[j]].rect) === 0;
      if (!clear) continue;
      chosen[i] = s;
      if (place(i + 1)) return true;
    }
    chosen[i] = -1;
    return false;
  };
  return place(0) ? chosen : null;
}

/**
 * Greedy placement, then passes that move any label to a spot with strictly less overlap
 * until nothing improves. Each move lowers the total overlap, so the passes end.
 * @param {Candidate[][]} candidates
 */
function leastOverlap(candidates) {
  const chosen = new Array(candidates.length).fill(-1);
  const cost = (i, s) => {
    const { rect, base } = candidates[i][s];
    let total = base;
    for (let j = 0; j < candidates.length; j++) {
      if (j !== i && chosen[j] !== -1) total += overlapArea(rect, candidates[j][chosen[j]].rect);
    }
    return total;
  };
  const bestSpot = (i) => {
    let best = chosen[i] === -1 ? 0 : chosen[i];
    let bestCost = cost(i, best);
    for (let s = 0; s < candidates[i].length && bestCost > 0; s++) {
      const c = cost(i, s);
      if (c < bestCost) {
        best = s;
        bestCost = c;
      }
    }
    return best;
  };
  for (let i = 0; i < candidates.length; i++) chosen[i] = bestSpot(i);
  for (let pass = 0; pass < 20; pass++) {
    let moved = false;
    for (let i = 0; i < candidates.length; i++) {
      const next = bestSpot(i);
      if (next !== chosen[i]) {
        chosen[i] = next;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return chosen;
}

/** @param {Rect} a @param {Rect} b */
function overlapArea(a, b) {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Area of `rect` that lies outside `bounds`. @param {Rect} rect @param {Rect} bounds */
function outsideArea(rect, bounds) {
  return (rect.right - rect.left) * (rect.bottom - rect.top) - overlapArea(rect, bounds);
}
