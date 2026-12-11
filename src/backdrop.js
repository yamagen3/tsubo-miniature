import * as THREE from 'three';

// Stage backdrop: an abstract landscape in flat constructivist shapes. The diorama stands on a field
// whose rows run to a high horizon; beyond it lie hills, a geometric skyline, a lattice tower and a
// low ochre sun. Pure geometry: no emblems, no slogans, no text.
// The ground is shadow-only, so the field also lies under the diorama: it stays a whisper of the paper
// colour, and only the strip above the horizon carries real tone. The paper is the stage colour, so fog
// still fades the ground into it.

const PAPER = '#f4f1ec';
const SKY_LOW = '#f0e4d3';
const FURROW = '#f1eadf';
const HILL_FAR = '#e8dccb';
const HILL_NEAR = '#e0d0b9';
const CITY = '#d5c6b2';
const CITY_NEAR = '#b9a690';
const SMOKE = '#ece4d8';
const RED = '#c4553f';
const SUN = '#e2a65a';
const INK = '#3a332e';
/** Longest canvas side. The shapes are flat fills, so CSS pixels (capped here) are enough; no DPR. */
const MAX_SIDE = 1280;
/** Below this free width or height (canvas px) the landscape would be specks: plain paper instead. */
const MIN_FREE = 40;

/** @typedef {{ top: number, right: number, bottom: number, left: number }} Insets */

/**
 * @param {string} paper the stage colour; the landscape is printed on it
 * @returns {{
 *   texture: THREE.CanvasTexture,
 *   resize(width: number, height: number, insets: Insets): void,
 *   dispose(): void,
 * }}
 */
export function createBackdrop(paper = PAPER) {
  const canvas = document.createElement('canvas');
  // Plain paper until the first resize, so a zero-sized mount never shows a black background.
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, 1, 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  let drawnKey = '';
  let disposed = false;

  /**
   * Redraws at the viewport's aspect (a scene.background texture is stretched to fill the screen),
   * laid out in the part of the screen the title, panel or bottom sheet leave free.
   */
  function resize(width, height, insets) {
    if (disposed || width < 1 || height < 1 || !ctx) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const sx = w / width;
    const sy = h / height;
    const free = {
      x0: Math.min(w, insets.left * sx),
      x1: Math.max(0, w - insets.right * sx),
      y0: Math.min(h, insets.top * sy),
      y1: Math.max(0, h - insets.bottom * sy),
    };
    const plain = free.x1 - free.x0 < MIN_FREE || free.y1 - free.y0 < MIN_FREE;
    const key = plain
      ? `${w}|${h}|plain`
      : `${w}|${h}|${Math.round(free.x0)}|${Math.round(free.x1)}|${Math.round(free.y0)}|${Math.round(free.y1)}`;
    if (key === drawnKey) return;
    const sizeChanged = w !== canvas.width || h !== canvas.height;
    drawnKey = key;
    canvas.width = w;
    canvas.height = h;
    if (plain) {
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, w, h);
    } else {
      drawLandscape(ctx, w, h, free, paper);
    }
    // A canvas resize needs a fresh GPU texture; three.js re-allocates it on the next upload.
    if (sizeChanged) texture.dispose();
    texture.needsUpdate = true;
  }

  return {
    texture,
    resize,
    dispose() {
      disposed = true;
      texture.dispose();
      canvas.width = canvas.height = 0;
    },
  };
}

/**
 * @param {CanvasRenderingContext2D} g
 * @param {number} w
 * @param {number} h
 * @param {{ x0: number, x1: number, y0: number, y1: number }} free the area clear of the UI, in canvas pixels
 * @param {string} paper
 */
function drawLandscape(g, w, h, free, paper) {
  const fw = free.x1 - free.x0;
  const fh = free.y1 - free.y0;
  // Lengths go by the free area's short side, so the shapes keep their proportions from phone to desktop.
  const u = Math.min(fw, fh);
  /** x at a fraction across the free area */
  const at = (t) => free.x0 + t * fw;
  const horizon = free.y0 + fh * 0.3;
  // The city keeps its spacing in u: on a wide screen it spreads to at most 1.6u around its centre
  // instead of breaking into slivers. span >= u, so pieces that don't touch at span = u never touch.
  const span = Math.min(fw, 1.6 * u);
  /** x of a point in the city, given as a fraction across the free area at span = fw */
  const city = (t) => at(0.54) + (t - 0.54) * span;

  // Sky: paper at the top, warming toward the horizon.
  const sky = g.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, paper);
  sky.addColorStop(1, SKY_LOW);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, horizon);

  // Sun: a plain disc standing clear of the hills. No rays and not cut by the horizon: a red disc with
  // rays reads as a real flag, and a lone red disc as another, so the sun is ochre and red is kept for
  // one building.
  g.fillStyle = SUN;
  g.beginPath();
  g.arc(at(0.2), horizon - 0.16 * u, 0.05 * u, 0, Math.PI * 2);
  g.fill();

  // Far hills: a long low ridge in steps, as if cut from paper, across the whole width.
  ridge(g, horizon, HILL_FAR, [
    [0, 0.06], [0.12, 0.09], [0.2, 0.05], [0.38, 0.07], [0.5, 0.03], [0.66, 0.08], [0.8, 0.05], [1, 0.07],
  ].map(([x, y]) => [x * w, y * u]));

  // Skyline: plain blocks of differing height, two chimneys with round smoke, and a lattice tower,
  // all inside the free area so the panel never hides them.
  const blocks = [
    [0.38, 0.03, 0.07], [0.42, 0.02, 0.11], [0.45, 0.035, 0.05], [0.5, 0.018, 0.09],
    [0.57, 0.04, 0.06], [0.628, 0.022, 0.13], [0.655, 0.03, 0.04],
  ];
  g.fillStyle = CITY;
  for (const [x, bw, bh] of blocks) g.fillRect(city(x), horizon - bh * u, bw * u, bh * u);
  // One red block: the only warm accent in the city.
  g.fillStyle = RED;
  g.fillRect(city(0.612), horizon - 0.075 * u, 0.012 * u, 0.075 * u);
  for (const x of [0.53, 0.55]) {
    g.fillStyle = CITY_NEAR;
    g.fillRect(city(x), horizon - 0.15 * u, 0.008 * u, 0.15 * u);
    g.fillStyle = SMOKE;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.arc(city(x) + 0.004 * u + i * 0.022 * u, horizon - (0.17 + i * 0.025) * u, (0.012 + i * 0.006) * u, 0, Math.PI * 2);
      g.fill();
    }
  }
  latticeTower(g, city(0.8), horizon, 0.2 * u, 0.03 * u);

  // Near hill on the left, from the screen edge to the foot of the first blocks.
  ridge(g, horizon, HILL_NEAR, [
    [0, 0.035], [city(0.1), 0.045], [city(0.22), 0.02], [city(0.3), 0.012], [city(0.43), 0],
  ].map(([x, y]) => [x, y * u]));

  // The field: paper in level strips that crowd together toward the horizon, like rows of a field
  // seen far off. Level, not fanned: rays from one point would read as a sunburst.
  g.fillStyle = paper;
  g.fillRect(0, horizon, w, h - horizon);
  g.fillStyle = FURROW;
  const rows = 14;
  for (let k = 0; k < rows; k += 2) {
    const y0 = horizon + (h - horizon) * (k / rows) ** 2;
    const y1 = horizon + (h - horizon) * ((k + 1) / rows) ** 2;
    g.fillRect(0, y0, w, y1 - y0);
  }
  // An ink line along the horizon: the field itself stays free of strong strokes.
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1, 0.003 * u);
  g.beginPath();
  g.moveTo(0, horizon);
  g.lineTo(w, horizon);
  g.stroke();
}

/** A ridge standing on the horizon; `points` are [x, height] pairs in pixels. */
function ridge(g, horizon, color, points) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(points[0][0], horizon);
  for (const [x, y] of points) g.lineTo(x, horizon - y);
  g.lineTo(points[points.length - 1][0], horizon);
  g.closePath();
  g.fill();
}

/**
 * A hyperboloid lattice tower in ink lines, seen from the side: straight struts, each
 * running from the wide foot ring to the narrow top ring a third of a turn round, and rings on the
 * outline the struts trace, which narrows a little below the top like the real form.
 */
function latticeTower(g, x, base, height, foot) {
  const top = foot * 0.45;
  const twist = (2 * Math.PI) / 3;
  const struts = 8;
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1, foot * 0.04);
  g.beginPath();
  for (let i = 0; i < struts; i++) {
    const a = (i / struts) * Math.PI * 2;
    // Seen from the side, one family already shows struts leaning both ways; its mirror would retrace them.
    g.moveTo(x + foot * Math.cos(a), base);
    g.lineTo(x + top * Math.cos(a + twist), base - height);
  }
  for (const t of [0.25, 0.5, 0.75, 1]) {
    const r = Math.hypot((1 - t) * foot + t * top * Math.cos(twist), t * top * Math.sin(twist));
    g.moveTo(x - r, base - height * t);
    g.lineTo(x + r, base - height * t);
  }
  g.stroke();
}
