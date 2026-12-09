// 身近な広さ: everyday spaces from 1坪 to about 100坪, each with its real proportions and a top-down
// picture of its floor (tatami seams, parking lines, court lines, pool lanes...) that the 広さくらべ
// custom plate shows when the space is picked. Drawing is plain canvas 2D; plates.js turns it into a texture.
// Canvas x runs along w (scene x), canvas y along d (scene z); the top of the canvas is the far side.
import { TSUBO_SIDE } from './data.js';

/** Line colour for court and parking markings: off-white, so the bloom does not catch it. */
const LINE = '#f5f2eb';
const WALL = '#7d766c';

/**
 * Pixel-snapped drawing in metres.
 * @param {CanvasRenderingContext2D} ctx @param {number} s pixels per metre
 */
function pen(ctx, s) {
  const rect = (x, y, w, h, col) => {
    const x0 = Math.round(x * s);
    const y0 = Math.round(y * s);
    const x1 = Math.max(x0 + 1, Math.round((x + w) * s));
    const y1 = Math.max(y0 + 1, Math.round((y + h) * s));
    ctx.fillStyle = col;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  };
  /** Outline drawn strictly inside the box, at least 1 px thick. */
  const frame = (x, y, w, h, lw, col) => {
    const x0 = Math.round(x * s);
    const y0 = Math.round(y * s);
    const x1 = Math.round((x + w) * s);
    const y1 = Math.round((y + h) * s);
    const t = Math.max(1, Math.round(lw * s));
    ctx.fillStyle = col;
    ctx.fillRect(x0, y0, x1 - x0, t);
    ctx.fillRect(x0, y1 - t, x1 - x0, t);
    ctx.fillRect(x0, y0, t, y1 - y0);
    ctx.fillRect(x1 - t, y0, t, y1 - y0);
  };
  /** Thin seams every `step` metres across a box, along x (`dir` 'x') or along y. */
  const seams = (x, y, w, h, step, dir, col) => {
    if (dir === 'x') for (let v = y + step; v < y + h - 1e-6; v += step) rect(x, v, w, 1 / s, col);
    else for (let v = x + step; v < x + w - 1e-6; v += step) rect(v, y, 1 / s, h, col);
  };
  /** Deterministic speckle (asphalt grit, water glints). */
  const speckle = (x, y, w, h, count, size, col, seed = 7) => {
    let n = seed;
    const rnd = () => ((n = (n * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) rect(x + rnd() * w, y + rnd() * h, size, size, col);
  };
  return { rect, frame, seams, speckle };
}

/** One tatami mat: a woven face with its cloth edges (heri) along the long sides. */
function tatami(p, x, y, w, h) {
  const long = h >= w ? 'y' : 'x';
  p.rect(x, y, w, h, '#d3d29c');
  p.seams(x, y, w, h, 0.06, long === 'y' ? 'x' : 'y', '#c7c58e');
  p.frame(x, y, w, h, 0.012, '#a9a774');
  const heri = 0.035;
  if (long === 'y') {
    p.rect(x, y, heri, h, '#5d6942');
    p.rect(x + w - heri, y, heri, h, '#5d6942');
  } else {
    p.rect(x, y, w, heri, '#5d6942');
    p.rect(x, y + h - heri, w, heri, '#5d6942');
  }
}

/** Six mats in 祝儀敷き (no four corners meet), 3.6 × 2.7 m from (x, y). */
function tatami6(p, x, y) {
  for (const [mx, my, mw, mh] of [[0, 0, 1.8, 0.9], [1.8, 0, 0.9, 1.8], [2.7, 0, 0.9, 1.8], [0, 0.9, 0.9, 1.8], [0.9, 0.9, 0.9, 1.8], [1.8, 1.8, 1.8, 0.9]]) {
    tatami(p, x + mx, y + my, mw, mh);
  }
}

/** Wood flooring with board seams along x. */
function flooring(p, x, y, w, h, col = '#d8c3a5') {
  p.rect(x, y, w, h, col);
  p.seams(x, y, w, h, 0.15, 'x', '#cbb393');
}

/** A room outlined with walls. */
function room(p, x, y, w, h, fill) {
  fill(x, y, w, h);
  p.frame(x, y, w, h, 0.08, WALL);
}

/**
 * @typedef {{ id: string, label: string, w: number, d: number, m2: number, fill: string,
 *   draw: (p: ReturnType<typeof pen>, w: number, d: number) => void }} AreaExample
 */

/** @type {AreaExample[]} */
export const AREA_EXAMPLES = [
  {
    id: 'tatami2', label: '畳2枚', w: TSUBO_SIDE, d: TSUBO_SIDE, fill: '#d3d29c',
    draw: (p, w, d) => {
      tatami(p, 0, 0, w / 2, d);
      tatami(p, w / 2, 0, w / 2, d);
    },
  },
  {
    id: 'room6', label: '6畳間', w: 3.6, d: 2.7, fill: '#d3d29c',
    draw: (p) => tatami6(p, 0, 0),
  },
  {
    // Open toward the viewer's right; the back line and wheel stops on the left.
    id: 'parking', label: '駐車場1台', w: 5, d: 2.5, fill: '#8f8e8a',
    draw: (p, w, d) => {
      p.rect(0, 0, w, d, '#8f8e8a');
      p.speckle(0, 0, w, d, 260, 0.03, '#9d9c97');
      p.speckle(0, 0, w, d, 160, 0.03, '#83827e', 11);
      p.rect(0, 0, w, 0.15, LINE);
      p.rect(0, d - 0.15, w, 0.15, LINE);
      p.rect(0, 0, 0.15, d, LINE);
      for (const y of [0.55, 1.95]) p.rect(0.75, y - 0.3, 0.15, 0.6, '#cfcabe');
    },
  },
  {
    // 1R: one open room with a unit bath, entrance and kitchen counter along the left and front walls.
    id: 'oneroom', label: 'ワンルーム', w: 6.25, d: 4, fill: '#d8c3a5',
    draw: (p, w, d) => {
      flooring(p, 0, 0, w, d);
      room(p, 0, 0, 1.7, 1.8, (x, y, rw, rh) => {
        p.rect(x, y, rw, rh, '#eef0f0');
        p.rect(x + 0.15, y + 0.15, 0.75, 1.35, '#d9e6ea');
      });
      p.rect(0, 2.9, 1.1, 1.1, '#cfcac0');
      p.frame(0, 2.9, 1.1, 1.1, 0.03, '#b5afa3');
      p.rect(1.3, d - 0.65, 1.8, 0.65, '#e7e3dc');
      p.rect(1.45, d - 0.55, 0.5, 0.4, '#c9cfd2');
      for (const x of [2.35, 2.75]) p.frame(x, d - 0.5, 0.3, 0.3, 0.04, '#6f6a62');
      p.frame(0, 0, w, d, 0.1, WALL);
      p.rect(w - 0.1, 0.6, 0.1, 2.8, '#cfe3ec');
    },
  },
  {
    // A standard classroom (about 7×9 m): blackboard on the far wall, a platform, 6×6 desks with chairs.
    id: 'classroom', label: '学校の教室', w: 9, d: 7, fill: '#d4bd97',
    draw: (p, w, d) => {
      flooring(p, 0, 0, w, d, '#d4bd97');
      p.frame(0, 0, w, d, 0.1, WALL);
      p.rect(1.5, 0.1, 6, 0.12, '#3f5a4a');
      p.rect(1, 0.22, 7, 0.9, '#c9ad82');
      p.frame(1, 0.22, 7, 0.9, 0.03, '#a88b62');
      p.rect(3.9, 0.45, 1.2, 0.45, '#9c7a55');
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          const x = 1.3 + c * 1.28 - 0.325;
          const y = 1.6 + r * 0.88;
          p.rect(x, y, 0.65, 0.45, '#b8946a');
          p.rect(x + 0.13, y + 0.5, 0.4, 0.3, '#8f8a82');
        }
      }
    },
  },
  {
    // 延床 100㎡ as one floor plan: LDK, a 6畳 和室, two 洋室, bath, washroom, toilet, entrance, hall, stairs.
    id: 'house', label: '一戸建て（延床）', w: 10, d: 10, fill: '#d8c3a5',
    draw: (p, w, d) => {
      const wood = (x, y, rw, rh) => flooring(p, x, y, rw, rh);
      const tile = (x, y, rw, rh) => {
        p.rect(x, y, rw, rh, '#e9eef0');
        p.seams(x, y, rw, rh, 0.3, 'x', '#d5dcdf');
        p.seams(x, y, rw, rh, 0.3, 'y', '#d5dcdf');
      };
      wood(0, 0, w, d);
      room(p, 0, 0, 3.6, 3.6, wood);
      room(p, 3.6, 0, 3.4, 3.6, wood);
      room(p, 7, 0, 3, 1.8, (x, y, rw, rh) => {
        tile(x, y, rw, rh);
        p.rect(x + 0.2, y + 0.2, 1.4, 0.8, '#d9e6ea');
      });
      room(p, 7, 1.8, 3, 1.6, tile);
      room(p, 7, 3.4, 1.4, 1.6, tile);
      room(p, 8.4, 3.4, 1.6, 1.6, (x, y, rw, rh) => p.rect(x, y, rw, rh, '#cfcac0'));
      room(p, 0, 5, 6.4, 5, wood);
      room(p, 6.4, 7.3, 3.6, 2.7, (x, y) => tatami6(p, x, y));
      room(p, 6.4, 5, 3.6, 2.3, (x, y, rw, rh) => {
        p.rect(x, y, rw, rh, '#cdb08a');
        p.seams(x, y, rw, rh, 0.25, 'y', '#a98d67');
      });
      p.frame(0, 0, w, d, 0.12, WALL);
    },
  },
  {
    id: 'volleyball', label: 'バレーボールコート', w: 18, d: 9, fill: '#d8a47a',
    draw: (p, w, d) => {
      p.rect(0, 0, w, d, '#d8a47a');
      p.frame(0, 0, w, d, 0.05, LINE);
      for (const x of [6, 12]) p.rect(x - 0.025, 0, 0.05, d, LINE);
      p.rect(w / 2 - 0.05, 0, 0.1, d, LINE);
      p.rect(w / 2 - 0.015, 0, 0.03, d, '#4a4744');
    },
  },
  {
    // Doubles court with singles sidelines, service boxes and the net.
    id: 'tennis', label: 'テニスコート', w: 23.77, d: 10.97, fill: '#7f9f86',
    draw: (p, w, d) => {
      const lw = 0.05;
      p.rect(0, 0, w, d, '#7f9f86');
      p.frame(0, 0, w, d, lw, LINE);
      for (const y of [1.37, d - 1.37 - lw]) p.rect(0, y, w, lw, LINE);
      for (const x of [w / 2 - 6.4, w / 2 + 6.4 - lw]) p.rect(x, 1.37, lw, d - 2.74, LINE);
      p.rect(w / 2 - 6.4, d / 2 - lw / 2, 12.8, lw, LINE);
      for (const x of [0, w - 0.1]) p.rect(x, d / 2 - lw / 2, 0.1, lw, LINE);
      p.rect(w / 2 - 0.04, 0, 0.08, d, '#3d3b38');
    },
  },
  {
    // 6 lanes of 2 m with lane ropes, black lane lines with T ends on the bottom, and a pale deck edge.
    id: 'pool', label: '25mプール', w: 25, d: 13, fill: '#8fc4d4',
    draw: (p, w, d) => {
      p.rect(0, 0, w, d, '#8fc4d4');
      p.speckle(0.3, 0.3, w - 0.6, d - 0.6, 420, 0.12, '#a6d2de', 3);
      for (let k = 0; k < 6; k++) {
        const y = 0.5 + 1 + 2 * k;
        p.rect(2, y - 0.1, w - 4, 0.2, '#4f8399');
        for (const x of [2, w - 2.2]) p.rect(x, y - 0.5, 0.2, 1, '#4f8399');
      }
      for (let k = 1; k < 6; k++) {
        const y = 0.5 + 2 * k;
        for (let x = 0.25, i = 0; x < w - 0.25; x += 0.5, i++) p.rect(x, y - 0.05, 0.5, 0.1, i % 2 ? '#d9765f' : LINE);
      }
      p.frame(0, 0, w, d, 0.25, '#e9e6df');
    },
  },
].map((example) => ({ ...example, m2: example.w * example.d }));

/** @param {string | null} id */
export const exampleById = (id) => AREA_EXAMPLES.find((example) => example.id === id) ?? null;

/**
 * Draws an example onto a new canvas: about 48 px per metre for small spaces, fewer for big ones so the
 * longest side stays within 1024 px.
 * @param {AreaExample} example
 */
export function drawExample(example) {
  const s = Math.min(48, Math.floor(1024 / Math.max(example.w, example.d)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(example.w * s);
  canvas.height = Math.round(example.d * s);
  const ctx = canvas.getContext('2d');
  example.draw(pen(ctx, s), example.w, example.d);
  return canvas;
}
