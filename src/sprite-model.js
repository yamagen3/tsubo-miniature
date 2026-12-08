// Pixel-art sprites rendered from a small hand-built 3D model of ellipsoids, so every view of a figure
// (front, 3/4, side, 3/4 back, back) comes from one model and keeps its size, proportions and markings.
// Parts are coloured in their own local space (markings turn with the body) and shaded in three flat tones
// from a light straight above and in front (left-right symmetric, so a mirrored frame is lit the same).
// A despeckle pass removes lone pixels, then pixel "stamps" draw eyes and noses, which keep their
// hand-picked pixel shapes at every angle. Pure data; no three.js.
import { Cv, lite, dark } from './pixel-canvas.js';

/**
 * @typedef {{ q: number[], p: number[] }} Hit q: the hit point in the part's unit sphere; p: in model space
 * @typedef {{ c: number[], r: number[], rot?: number[], col: string | ((hit: Hit) => string | null) }} Part
 *   An ellipsoid: centre and radii in model pixels, optional XYZ Euler rotation, and a colour or a colour
 *   function (null leaves that point out, so a part can be cut into any shape).
 * @typedef {{ at: number[], n: number[], minNz?: number, inset?: number, depthTol?: number, draw: (c: Cv, x: number, y: number, side: number, blink: boolean) => void }} Stamp
 *   A feature drawn in pixels where its anchor shows: at/n in model space; side is -1/1 for the screen
 *   direction the feature turns to once it is strongly foreshortened (0 while it faces out). minNz: how far
 *   it may turn away and still show (noses on a snout tip stay visible in profile).
 * @typedef {{ parts: Part[], stamps?: Stamp[] }} Model
 */

/** The figure faces +Z, y is up, feet at y = 0; one unit is one sprite pixel before fitting. */
const LIGHT = norm([0, 0.8, 0.6]); // view space: above and toward the viewer, no left/right bias

function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Rotation matrix (rows) for XYZ Euler angles. */
function rotation([ax = 0, ay = 0, az = 0] = []) {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay), Math.cos(az), Math.sin(az)];
  return [
    [cy * cz, -cy * sz, sy],
    [sx * sy * cz + cx * sz, -sx * sy * sz + cx * cz, -sx * cy],
    [-cx * sy * cz + sx * sz, cx * sy * sz + sx * cz, cx * cy],
  ];
}
const mul = (m, v) => [0, 1, 2].map((i) => m[i][0] * v[0] + m[i][1] * v[1] + m[i][2] * v[2]);
const mulT = (m, v) => [0, 1, 2].map((i) => m[0][i] * v[0] + m[1][i] * v[1] + m[2][i] * v[2]);

/** Model -> view for a camera at `yaw` around the figure: the figure's +Z turns to screen right at 90°. */
const toView = (v, s, c) => [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
const toModel = (v, s, c) => [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c];

/** Vertical half-extent of a (rotated) ellipsoid. */
const halfY = (m, r) => Math.hypot(m[1][0] * r[0], m[1][1] * r[1], m[1][2] * r[2]);

/**
 * Fits the model to `rows` and prepares it for rendering: scale, rotation matrices and the canvas width that
 * holds every view (the widest horizontal reach of any part, so all views share one centre column).
 * @param {Model} model
 * @param {number} rows
 */
export function prepareModel(model, rows) {
  let top = 0;
  let reach = 0;
  const raw = model.parts.map((part) => {
    const m = rotation(part.rot);
    top = Math.max(top, part.c[1] + halfY(m, part.r));
    reach = Math.max(reach, Math.hypot(part.c[0], part.c[2]) + Math.max(...part.r));
    return { part, m };
  });
  const k = rows / top;
  const parts = raw.map(({ part, m }) => {
    const cs = part.c.map((v) => v * k);
    const rs = part.r.map((v) => v * k);
    const ey = halfY(m, rs);
    return { col: part.col, m, cs, rs, y0: cs[1] - ey, y1: cs[1] + ey };
  });
  return { model, rows, k, parts, W: Math.ceil(reach * k) * 2 + 4 };
}

/**
 * Renders the prepared model seen from `yaw` (0 = front; π/2 = its left side, the figure facing screen right).
 * Returns the shaded, despeckled body plus what the stamps need; `finish` then draws the face.
 */
export function renderBody(prep, yaw) {
  const { rows, k, parts, W } = prep;
  const s = Math.sin(yaw);
  const co = Math.cos(yaw);
  const cv = new Cv(W, rows);
  const depth = new Float32Array(W * rows).fill(-Infinity);
  const dirM = toModel([0, 0, 1], s, co); // the ray runs toward the viewer
  // per part, the ray direction in its unit sphere does not depend on the pixel
  const dls = parts.map((part) => mulT(part.m, dirM).map((v, a) => v / part.rs[a]));
  const hit = { q: [0, 0, 0], p: [0, 0, 0] };

  for (let j = 0; j < rows; j++) {
    const vy = rows - j - 0.5;
    for (let i = 0; i < W; i++) {
      const vx = i + 0.5 - W / 2;
      const ox = vx * co;
      const oz = vx * s;
      let bestT = -Infinity;
      let best = -1;
      let bestCol = null;
      let bq0 = 0;
      let bq1 = 0;
      let bq2 = 0;
      for (let n = 0; n < parts.length; n++) {
        const part = parts[n];
        if (vy < part.y0 || vy > part.y1) continue;
        const m = part.m;
        const dx = ox - part.cs[0];
        const dy = vy - part.cs[1];
        const dz = oz - part.cs[2];
        const l0 = (m[0][0] * dx + m[1][0] * dy + m[2][0] * dz) / part.rs[0];
        const l1 = (m[0][1] * dx + m[1][1] * dy + m[2][1] * dz) / part.rs[1];
        const l2 = (m[0][2] * dx + m[1][2] * dy + m[2][2] * dz) / part.rs[2];
        const dl = dls[n];
        const A = dl[0] * dl[0] + dl[1] * dl[1] + dl[2] * dl[2];
        const B = 2 * (l0 * dl[0] + l1 * dl[1] + l2 * dl[2]);
        const C = l0 * l0 + l1 * l1 + l2 * l2 - 1;
        const disc = B * B - 4 * A * C;
        if (disc < 0) continue;
        const sq = Math.sqrt(disc);
        // the nearer root first; a hit there hides the far one, a cut-out (null colour) lets it through
        for (let r = 0; r < 2; r++) {
          const t = (-B + (r ? -sq : sq)) / (2 * A);
          if (t <= bestT) break;
          const q0 = l0 + t * dl[0];
          const q1 = l1 + t * dl[1];
          const q2 = l2 + t * dl[2];
          let col = part.col;
          if (typeof col === 'function') {
            hit.q[0] = q0; hit.q[1] = q1; hit.q[2] = q2;
            hit.p[0] = (ox + t * dirM[0]) / k; hit.p[1] = (vy + t * dirM[1]) / k; hit.p[2] = (oz + t * dirM[2]) / k;
            col = col(hit);
          }
          if (!col) continue;
          bestT = t; best = n; bestCol = col; bq0 = q0; bq1 = q1; bq2 = q2;
          break;
        }
      }
      if (best < 0) continue;
      const part = parts[best];
      const nM = norm(mul(part.m, [bq0 / part.rs[0], bq1 / part.rs[1], bq2 / part.rs[2]]));
      const nv = toView(nM, s, co);
      const d = nv[0] * LIGHT[0] + nv[1] * LIGHT[1] + nv[2] * LIGHT[2];
      cv.px(i, j, d > 0.58 ? lite(bestCol, 0.16) : d > -0.15 ? bestCol : dark(bestCol, 0.76));
      depth[j * W + i] = bestT;
    }
  }
  despeckle(cv);
  return { prep, cv, depth, s, co };
}

/** A lone pixel (no 4-neighbour of its colour, 3+ of one other filled colour) takes that colour. */
function despeckle(cv) {
  const fix = [];
  for (let y = 0; y < cv.h; y++) {
    for (let x = 0; x < cv.w; x++) {
      const c = cv.get(x, y);
      if (!c) continue;
      const ns = [cv.get(x - 1, y), cv.get(x + 1, y), cv.get(x, y - 1), cv.get(x, y + 1)];
      if (ns.includes(c)) continue;
      const counts = new Map();
      for (const v of ns) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
      for (const [v, count] of counts) if (count >= 3) fix.push([x, y, v]);
    }
  }
  for (const [x, y, v] of fix) cv.px(x, y, v);
}

/** Copies the body and draws the stamps on it (open or shut eyes). */
export function finish(body, blink) {
  const { prep, depth, s, co } = body;
  const { rows, k, W, model } = prep;
  const cv = new Cv(body.cv.w, body.cv.h);
  cv.a = body.cv.a.slice();
  for (const stamp of model.stamps ?? []) {
    const nV = toView(norm(stamp.n), s, co);
    if (nV[2] < (stamp.minNz ?? 0.18)) continue; // turned away
    const a = toView(stamp.at.map((v) => v * k), s, co);
    let x = Math.floor(a[0] + W / 2);
    const y = Math.floor(rows - a[1]);
    let surface = depth[y * W + x];
    // a nose seen in profile sits on the very tip: if its anchor floors just past the contour, step inward
    if (!(surface > -Infinity) && Math.abs(nV[0]) > 0.5 && !stamp.inset) {
      const sx = Math.sign(nV[0]);
      if (depth[y * W + x - sx] > -Infinity) {
        x -= sx;
        surface = depth[y * W + x];
      }
    }
    // hidden behind a nearer part (a tip stamp on the centre line lies a snout's half-width behind its own surface)
    if (!(surface > -Infinity) || a[2] < surface - (stamp.depthTol ?? 2)) continue;
    const side = Math.abs(nV[0]) > 0.72 ? Math.sign(nV[0]) : 0;
    // eyes keep a pixel of fur between them and the outline (the far eye in a 3/4 view sits on the rim)
    if (stamp.inset) {
      if (!body.cv.get(x + 1, y)) x -= 1;
      else if (!body.cv.get(x - stamp.inset, y)) x += 1;
    }
    stamp.draw(cv, x, y, side, Boolean(blink));
  }
  return cv;
}

/** Crops columns symmetrically around the centre to the widest of several frames, so all keep one axis. */
export function cropTogether(canvases) {
  const W = canvases[0].w;
  let half = 1;
  for (const cv of canvases) {
    for (let y = 0; y < cv.h; y++) {
      for (let x = 0; x < cv.w; x++) if (cv.get(x, y)) half = Math.max(half, Math.abs(x + 0.5 - W / 2) + 0.5);
    }
  }
  const w = Math.ceil(half) * 2;
  const x0 = W / 2 - w / 2;
  return canvases.map((cv) => {
    const out = new Cv(w, cv.h);
    for (let y = 0; y < cv.h; y++) for (let x = 0; x < w; x++) out.px(x, y, cv.get(x + x0, y));
    return out;
  });
}

// ---- stamps ------------------------------------------------------------------------------------------

/**
 * A dark eye with a 1px catch-light; `size` 1 or 2 pixels. Strongly foreshortened (side), a 2px eye narrows
 * to 1px. Shut, it is a line of `lid` (darker fur) the width of the open eye.
 */
export function eyeStamp(at, n, { iris = '#1e1612', size = 2, shine = '#f1e7d6', lid = '#3e2e22', minNz } = {}) {
  return {
    at,
    n,
    minNz,
    inset: size > 1 ? 2 : 1,
    draw(c, x, y, side, blink) {
      const w = size > 1 && !side ? 2 : 1;
      const x0 = side > 0 ? x : x - (w - 1);
      if (blink) {
        c.rect(x0, y + (size > 1 ? 1 : 0), w, 1, lid);
        return;
      }
      c.rect(x0, y, w, size, iris);
      if (size > 1) c.px(side > 0 ? x0 + w - 1 : x0, y, shine);
    },
  };
}

/** A nose: a small dark block with a lighter top pixel; w x h pixels; it shows in profile at the snout tip. */
export function noseStamp(at, n, { col = '#211714', w = 3, h = 2 } = {}) {
  return {
    at,
    n,
    minNz: -0.05,
    depthTol: 8,
    draw(c, x, y, side) {
      const ww = side ? Math.max(1, w - 1) : w;
      const x0 = side > 0 ? x - ww + 1 : side < 0 ? x : x - Math.floor(ww / 2);
      c.rect(x0, y, ww, h, col);
      if (ww > 1 || h > 1) c.px(x0 + (side > 0 ? ww - 1 : 0), y, lite(col, 0.35));
    },
  };
}

/** Any fixed little pattern: `pix` rows of colour keys from `pal`, anchored at its centre; mirrored when side < 0. */
export function patternStamp(at, n, pix, pal, minNz, inset) {
  return {
    at,
    n,
    minNz,
    inset,
    depthTol: minNz !== undefined && minNz < 0 ? 6 : 2,
    draw(c, x, y, side) {
      const h = pix.length;
      const w = pix[0].length;
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const ch = pix[j][side < 0 ? w - 1 - i : i];
          if (ch !== '.') c.px(x - Math.floor(w / 2) + i, y - Math.floor(h / 2) + j, pal[ch]);
        }
    },
  };
}
