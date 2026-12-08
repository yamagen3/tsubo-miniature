// 2D 間取り図 for the panel, drawn from the same Floor data as the 3D model.
// Pure: housing in, markup string out. x runs right, z runs down (corridor / north at the top).

import { JO_M2, ROOM_KINDS, STAIR_STEPS } from './data.js';
import { doorSwing, fixtureRect } from './doors.js';

/**
 * @typedef {import('./data.js').Housing} Housing
 * @typedef {import('./data.js').Floor} Floor
 * @typedef {import('./data.js').Room} Room
 * @typedef {import('./data.js').Door} Door
 * @typedef {import('./data.js').Fixture} Fixture
 * @typedef {{ x0: number, z0: number, x1: number, z1: number }} Rect meters, world axes
 */

const MAX_W = 268; // panel content width (320 − 2×16 padding − borders), less a classic scrollbar
const MAX_H = 380;
const MAX_SCALE = 36; // px per meter
const PAD = 4; // px around the drawing, holds the outer wall stroke
const FLOOR_GAP = 8; // px between 1F and 2F
const WALL_EXT = 4;
const WALL_INT = 2.4;
const EPS = 1e-6;

/** Floor tint per room kind: the 3D floor colours from DESIGN.md, mixed halfway to white. */
const ROOM_TINT = Object.fromEntries(
  Object.entries(ROOM_KINDS).map(([kind, spec]) => [kind, tint(spec.color)]),
);

const LABELLED = new Set(['living', 'kitchen', 'bed']);
/** The usual 間取り図 shorthand, used only when the full name cannot fit. */
const ABBR = { リビング: 'L', ダイニング: 'D', キッチン: 'K' };
const MINOR = new Set(['wet', 'entry', 'stairs']);

/** @param {number} n 0xRRGGBB */
function tint(n) {
  const mix = (c) => Math.round(c + (255 - c) * 0.5);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** @param {string} s */
function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** @param {number} v */
const r1 = (v) => Math.round(v * 10) / 10;

/** @param {Room} room */
const roomJo = (room) => (room.w * room.d) / JO_M2;

/** @param {Rect} a @param {Rect} b */
const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

// ---------------------------------------------------------------- walls

/**
 * Merge every room edge into wall lines, then cut doors and windows out.
 * @param {Floor} floor
 * @returns {{ wall: 'h' | 'v', at: number, from: number, to: number, ext: boolean }[]}
 */
function wallSegments(floor) {
  /** @type {Map<string, { wall: 'h' | 'v', at: number, spans: [number, number][] }>} */
  const lines = new Map();
  const add = (wall, at, from, to) => {
    const key = `${wall}:${Math.round(at * 1000)}`;
    if (!lines.has(key)) lines.set(key, { wall, at, spans: [] });
    lines.get(key).spans.push([from, to]);
  };
  for (const room of floor.rooms) {
    add('h', room.z, room.x, room.x + room.w);
    add('h', room.z + room.d, room.x, room.x + room.w);
    add('v', room.x, room.z, room.z + room.d);
    add('v', room.x + room.w, room.z, room.z + room.d);
  }
  const openings = [...floor.doors, ...floor.windows];
  const out = [];
  for (const line of lines.values()) {
    let spans = union(line.spans);
    for (const o of openings) {
      if (o.wall !== line.wall || Math.abs(o.at - line.at) > 1e-3) continue;
      spans = subtract(spans, o.from, o.to);
    }
    const limit = line.wall === 'h' ? floor.d : floor.w;
    const ext = Math.abs(line.at) < 1e-3 || Math.abs(line.at - limit) < 1e-3;
    for (const [from, to] of spans) out.push({ wall: line.wall, at: line.at, from, to, ext });
  }
  return out;
}

/** @param {[number, number][]} spans */
function union(spans) {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  /** @type {[number, number][]} */
  const merged = [];
  for (const [a, b] of sorted) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1] + 1e-3) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return merged;
}

/** @param {[number, number][]} spans @param {number} from @param {number} to */
function subtract(spans, from, to) {
  /** @type {[number, number][]} */
  const out = [];
  for (const [a, b] of spans) {
    if (to <= a || from >= b) {
      out.push([a, b]);
      continue;
    }
    if (from - a > 1e-3) out.push([a, from]);
    if (b - to > 1e-3) out.push([to, b]);
  }
  return out;
}

// ---------------------------------------------------------------- fixtures

/**
 * Local frame of a fixture: u runs across its front, v runs from its back toward `face`.
 * @param {Fixture} f
 */
function frame(f) {
  const alongZ = f.face === '+z' || f.face === '-z';
  const across = alongZ ? f.w : f.d;
  const depth = alongZ ? f.d : f.w;
  /** @param {number} u @param {number} v @returns {[number, number]} */
  const at = (u, v) => {
    switch (f.face) {
      case '+z': return [f.x + u, f.z + v];
      case '-z': return [f.x + u, f.z + f.d - v];
      case '+x': return [f.x + v, f.z + u];
      default: return [f.x + f.w - v, f.z + u];
    }
  };
  /** @returns {Rect} */
  const rect = (u0, v0, u1, v1) => {
    const [ax, az] = at(u0, v0);
    const [bx, bz] = at(u1, v1);
    return { x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz) };
  };
  return { across, depth, at, rect, alongZ };
}

// ---------------------------------------------------------------- labels

const FONT_MAIN = 10.5;
const FONT_SUB = 9.5;
const FONT_MINOR = 9;

/** Rough advance width: ASCII and digits about 0.6em, everything else 1em. */
function textWidth(text, size) {
  let w = 0;
  for (const ch of text) w += ch.charCodeAt(0) < 0x2000 ? 0.6 : 1;
  return w * size;
}

/**
 * @typedef {{ text: string, size: number, cls: string }} LabelLine
 * Label layouts to try in order. Labelled rooms always get one (at the centre if nothing fits);
 * small names are dropped when they cannot clear the fixtures, whose symbols name the room anyway.
 * @param {Room} room
 * @returns {{ variants: LabelLine[][], optional: boolean } | null}
 */
function labelFor(room) {
  if (LABELLED.has(room.kind)) {
    const jo = `${roomJo(room).toFixed(1)}帖`;
    return {
      optional: false,
      variants: [
        [{ text: room.name, size: FONT_MAIN, cls: 'plan__name' }, { text: jo, size: FONT_SUB, cls: 'plan__jo' }],
        [{ text: `${room.name} ${jo}`, size: FONT_MINOR + 0.5, cls: 'plan__name' }],
        [{ text: room.name, size: FONT_MINOR, cls: 'plan__name' }, { text: jo, size: FONT_MINOR, cls: 'plan__jo' }],
        ...(ABBR[room.name]
          ? [[{ text: ABBR[room.name], size: FONT_MAIN, cls: 'plan__name' }, { text: jo, size: FONT_SUB, cls: 'plan__jo' }]]
          : []),
      ],
    };
  }
  if (MINOR.has(room.kind)) {
    return { optional: true, variants: [[{ text: room.name, size: FONT_MINOR, cls: 'plan__minor' }]] };
  }
  if (room.kind === 'storage') {
    const text = room.name === 'クローゼット' ? 'CL' : '収';
    return { optional: true, variants: [[{ text, size: FONT_MINOR, cls: 'plan__minor' }]] };
  }
  return null;
}

// ---------------------------------------------------------------- drawing

/** @param {Floor} floor */
function floorBounds(floor) {
  let z0 = 0;
  let z1 = floor.d + (floor.balconyD ?? 0);
  let x0 = 0;
  let x1 = floor.w;
  for (const door of floor.doors) {
    if (door.kind !== 'door' && door.kind !== 'entry') continue;
    const { box } = doorSwing(floor, door);
    z0 = Math.min(z0, box.z0);
    z1 = Math.max(z1, box.z1);
    x0 = Math.min(x0, box.x0);
    x1 = Math.max(x1, box.x1);
  }
  return { x0, x1, z0, z1 };
}

/**
 * Flights arriving from the floor below: for each 階段 room without a stairs fixture of its own,
 * the stairs fixture below it (same x/z), whose face is the direction of ascent.
 * @param {Floor} floor
 * @param {Floor | null} below
 * @returns {Fixture[]}
 */
function stairwells(floor, below) {
  if (!below) return [];
  const own = floor.fixtures.filter((f) => f.kind === 'stairs').map(fixtureRect);
  const wells = [];
  for (const room of floor.rooms) {
    if (room.kind !== 'stairs') continue;
    const rect = { x0: room.x, z0: room.z, x1: room.x + room.w, z1: room.z + room.d };
    if (own.some((r) => overlaps(r, rect))) continue;
    const flight = below.fixtures.find((f) => f.kind === 'stairs' && overlaps(fixtureRect(f), rect));
    if (flight) wells.push(flight);
  }
  return wells;
}

/**
 * @param {Floor} floor
 * @param {Floor | null} below
 * @param {{ x0: number, x1: number, z0: number, z1: number }} bounds
 * @param {number} s px per meter
 */
function drawFloor(floor, below, bounds, s) {
  const X = (x) => r1((x - bounds.x0) * s + PAD);
  const Z = (z) => r1((z - bounds.z0) * s + PAD);
  const L = (m) => r1(m * s);
  const width = r1((bounds.x1 - bounds.x0) * s + PAD * 2);
  const height = r1((bounds.z1 - bounds.z0) * s + PAD * 2);
  const parts = [];
  const line = (ax, az, bx, bz, cls) =>
    `<line class="${cls}" x1="${X(ax)}" y1="${Z(az)}" x2="${X(bx)}" y2="${Z(bz)}"/>`;
  const rectEl = (r, cls, rx = 0) =>
    `<rect class="${cls}" x="${X(r.x0)}" y="${Z(r.z0)}" width="${L(r.x1 - r.x0)}" height="${L(r.z1 - r.z0)}"${rx ? ` rx="${r1(rx)}"` : ''}/>`;

  // Room floors.
  for (const room of floor.rooms) {
    parts.push(
      `<rect x="${X(room.x)}" y="${Z(room.z)}" width="${L(room.w)}" height="${L(room.d)}" fill="${ROOM_TINT[room.kind]}"/>`,
    );
  }

  // Balcony: dashed strip along the front edge.
  if (floor.balconyD) {
    const b = { x0: 0, z0: floor.d, x1: floor.w, z1: floor.d + floor.balconyD };
    parts.push(rectEl({ ...b, z0: b.z0 + 0.06 }, 'plan__balcony'));
    const label = 'バルコニー';
    if (textWidth(label, FONT_MINOR) < L(floor.w) - 8 && L(floor.balconyD) > FONT_MINOR + 4) {
      parts.push(
        `<text class="plan__minor" x="${X(floor.w / 2)}" y="${Z(b.z0 + floor.balconyD / 2 + 0.03)}" text-anchor="middle" dominant-baseline="central" font-size="${FONT_MINOR}">${label}</text>`,
      );
    }
  }

  // Fixtures, and the stairwell over a flight from below.
  for (const f of floor.fixtures) parts.push(drawFixture(f, { X, Z, L, line, rectEl, s }));
  const wells = stairwells(floor, below);
  for (const f of wells) parts.push(drawStairwell(f, { X, Z, L, line, rectEl, s }));

  // Door swings and sliding leaves.
  /** @type {Rect[]} */
  const swingBoxes = [];
  for (const door of floor.doors) {
    if (door.kind === 'open') continue;
    if (door.kind === 'sliding') {
      const mid = (door.from + door.to) / 2;
      const lap = Math.min(0.05, (door.to - door.from) / 8);
      const off = (WALL_INT * 0.32) / s;
      if (door.wall === 'h') {
        parts.push(line(door.from, door.at - off, mid + lap, door.at - off, 'plan__leaf'));
        parts.push(line(mid - lap, door.at + off, door.to, door.at + off, 'plan__leaf'));
      } else {
        parts.push(line(door.at - off, door.from, door.at - off, mid + lap, 'plan__leaf'));
        parts.push(line(door.at + off, mid - lap, door.at + off, door.to, 'plan__leaf'));
      }
      continue;
    }
    const swing = doorSwing(floor, door);
    swingBoxes.push(swing.box);
    const [hx, hz] = swing.hinge;
    const [lx, lz] = swing.leafEnd;
    const [jx, jz] = swing.jamb;
    const a0 = Math.atan2(lz - hz, lx - hx);
    const a1 = Math.atan2(jz - hz, jx - hx);
    let delta = a1 - a0;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    const sweep = delta > 0 ? 1 : 0;
    const rad = L(swing.width);
    parts.push(
      `<path class="plan__arc" d="M${X(lx)} ${Z(lz)}A${rad} ${rad} 0 0 ${sweep} ${X(jx)} ${Z(jz)}"/>`,
    );
    parts.push(line(hx, hz, lx, lz, door.kind === 'entry' ? 'plan__leaf plan__leaf--entry' : 'plan__leaf'));
  }

  // Walls, then windows in the gaps they leave.
  for (const seg of wallSegments(floor)) {
    const cls = seg.ext ? 'plan__wall plan__wall--ext' : 'plan__wall';
    parts.push(
      seg.wall === 'h'
        ? line(seg.from, seg.at, seg.to, seg.at, cls)
        : line(seg.at, seg.from, seg.at, seg.to, cls),
    );
  }
  for (const win of floor.windows) {
    const off = (WALL_EXT / 2 - 0.4) / s;
    for (const o of [-off, off]) {
      parts.push(
        win.wall === 'h'
          ? line(win.from, win.at + o, win.to, win.at + o, 'plan__window')
          : line(win.at + o, win.from, win.at + o, win.to, 'plan__window'),
      );
    }
  }

  // Room names, placed clear of fixtures, stairwells and door swings.
  const fixtures = [...floor.fixtures, ...wells].map(fixtureRect);
  for (const room of floor.rooms) {
    const label = labelFor(room);
    if (!label) continue;
    const spot = placeLabel(room, label.variants, [...fixtures, ...swingBoxes], fixtures, s);
    if (!spot && label.optional) continue;
    const lines = spot ? spot.lines : label.variants[0];
    const cx = spot ? spot.x : room.x + room.w / 2;
    const cz = spot ? spot.z : room.z + room.d / 2;
    const total = lines.reduce((sum, l) => sum + l.size * 1.15, 0);
    let y = Z(cz) - total / 2;
    for (const l of lines) {
      y += l.size * 1.15;
      parts.push(
        `<text class="${l.cls}" x="${X(cx)}" y="${r1(y - l.size * 0.22)}" text-anchor="middle" font-size="${l.size}">${esc(l.text)}</text>`,
      );
    }
  }

  return {
    width,
    height,
    svg: `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true" focusable="false">${parts.join('')}</svg>`,
  };
}

/**
 * Nearest spot to the room centre where a label layout clears the obstacles. Prefers clearing
 * door swings too, in any layout, before settling for clearing fixtures only.
 * @param {Room} room
 * @param {LabelLine[][]} variants
 * @param {Rect[]} strict
 * @param {Rect[]} loose
 * @param {number} s
 * @returns {{ x: number, z: number, lines: LabelLine[] } | null}
 */
function placeLabel(room, variants, strict, loose, s) {
  for (const obstacles of [strict, loose]) {
    for (const lines of variants) {
      const spot = freeSpot(room, lines, obstacles, s);
      if (spot) return { ...spot, lines };
    }
  }
  return null;
}

/** @param {Room} room @param {LabelLine[]} lines @param {Rect[]} obstacles @param {number} s */
function freeSpot(room, lines, obstacles, s) {
  const bw = (Math.max(...lines.map((l) => textWidth(l.text, l.size))) + 1) / s;
  const bh = (lines.reduce((sum, l) => sum + l.size * 1.15, 0) + 1) / s;
  const inset = (WALL_INT / 2 + 0.3) / s;
  const x0 = room.x + inset + bw / 2;
  const x1 = room.x + room.w - inset - bw / 2;
  const z0 = room.z + inset + bh / 2;
  const z1 = room.z + room.d - inset - bh / 2;
  if (x0 > x1 + EPS || z0 > z1 + EPS) return null;
  const cx = room.x + room.w / 2;
  const cz = room.z + room.d / 2;
  const n = 12;
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i <= n; i += 1) {
    for (let j = 0; j <= n; j += 1) {
      const x = x0 + ((x1 - x0) * i) / n;
      const z = z0 + ((z1 - z0) * j) / n;
      const box = { x0: x - bw / 2, z0: z - bh / 2, x1: x + bw / 2, z1: z + bh / 2 };
      if (obstacles.some((o) => overlaps(o, box))) continue;
      const d = Math.hypot(x - cx, z - cz);
      if (d < bestD) {
        bestD = d;
        best = { x, z };
      }
    }
  }
  return best;
}

/**
 * @param {Fixture} f
 * @param {{ X: (x: number) => number, Z: (z: number) => number, L: (m: number) => number,
 *   line: (ax: number, az: number, bx: number, bz: number, cls: string) => string,
 *   rectEl: (r: Rect, cls: string, rx?: number) => string, s: number }} d
 */
function drawFixture(f, d) {
  const { X, Z, L, line, rectEl, s } = d;
  const fr = frame(f);
  const outer = fixtureRect(f);
  const ellipse = (u, v, ru, rv, cls = 'plan__fixture') => {
    const [x, z] = fr.at(u, v);
    const rx = fr.alongZ ? ru : rv;
    const rz = fr.alongZ ? rv : ru;
    return `<ellipse class="${cls}" cx="${X(x)}" cy="${Z(z)}" rx="${L(rx)}" ry="${L(rz)}"/>`;
  };
  const out = [];
  switch (f.kind) {
    case 'bathtub': {
      out.push(rectEl(outer, 'plan__fixture', 0.08 * s));
      const i = 0.07;
      out.push(rectEl({ x0: outer.x0 + i, z0: outer.z0 + i, x1: outer.x1 - i, z1: outer.z1 - i }, 'plan__fixture plan__fixture--water', 0.14 * s));
      break;
    }
    case 'toilet': {
      const tank = Math.min(0.2, fr.depth * 0.3);
      out.push(rectEl(fr.rect(0.02, 0, fr.across - 0.02, tank), 'plan__fixture', 0.03 * s));
      const bowl = fr.depth - tank;
      out.push(ellipse(fr.across / 2, tank + bowl / 2, fr.across * 0.4, bowl / 2 - 0.01));
      break;
    }
    case 'basin': {
      out.push(rectEl(outer, 'plan__fixture', 0.03 * s));
      out.push(ellipse(fr.across / 2, fr.depth * 0.55, fr.across * 0.32, fr.depth * 0.3));
      break;
    }
    case 'washer': {
      out.push(rectEl(outer, 'plan__fixture', 0.04 * s));
      const r = Math.min(fr.across, fr.depth) * 0.36;
      out.push(ellipse(fr.across / 2, fr.depth / 2, r, r));
      break;
    }
    case 'kitchen': {
      out.push(rectEl(outer, 'plan__fixture plan__fixture--counter', 0.02 * s));
      const len = fr.across;
      const sinkW = Math.min(0.6, len * 0.3);
      const sinkD = fr.depth * 0.6;
      const v0 = (fr.depth - sinkD) / 2;
      out.push(rectEl(fr.rect(len * 0.22 - sinkW / 2, v0, len * 0.22 + sinkW / 2, v0 + sinkD), 'plan__fixture', 0.04 * s));
      const r = Math.min(0.09, fr.depth * 0.17);
      for (const k of [-1, 1]) out.push(ellipse(len * 0.75 + k * r * 1.4, fr.depth / 2, r, r));
      break;
    }
    case 'shoebox': {
      out.push(rectEl(outer, 'plan__fixture'));
      const step = 4 / s;
      const { x0, z0, x1, z1 } = outer;
      for (let c = z0 - x1 + step; c < z1 - x0; c += step) {
        const a = Math.max(x0, z0 - c);
        const b = Math.min(x1, z1 - c);
        if (b - a > EPS) out.push(line(a, a + c, b, b + c, 'plan__hatch'));
      }
      break;
    }
    case 'stairs': {
      out.push(rectEl(outer, 'plan__stairs'), treads(fr, line));
      const u = fr.across / 2;
      const start = fr.depth / STAIR_STEPS / 2;
      const end = fr.depth - 0.06;
      const [sx, sz] = fr.at(u, start);
      const [ex, ez] = fr.at(u, end);
      out.push(`<circle class="plan__arrow-dot" cx="${X(sx)}" cy="${Z(sz)}" r="1.8"/>`);
      out.push(line(sx, sz, ex, ez, 'plan__arrow'));
      const head = 5 / s;
      const [lx, lz] = fr.at(u - head * 0.7, end - head);
      const [rx, rz] = fr.at(u + head * 0.7, end - head);
      out.push(`<path class="plan__arrow-head" d="M${X(lx)} ${Z(lz)}L${X(ex)} ${Z(ez)}L${X(rx)} ${Z(rz)}"/>`);
      break;
    }
    default:
      out.push(rectEl(outer, 'plan__fixture'));
  }
  return out.join('');
}

/** Tread lines across a flight. @param {ReturnType<typeof frame>} fr */
function treads(fr, line) {
  const out = [];
  for (let k = 1; k < STAIR_STEPS; k += 1) {
    const v = (fr.depth * k) / STAIR_STEPS;
    const [ax, az] = fr.at(0, v);
    const [bx, bz] = fr.at(fr.across, v);
    out.push(line(ax, az, bx, bz, 'plan__tread'));
  }
  return out.join('');
}

/**
 * The flight seen from the floor above: treads, and 「下」 at its top with an arrow down to its
 * foot (against `face`, the direction of ascent).
 * @param {Fixture} f the stairs fixture on the floor below
 * @param {Parameters<typeof drawFixture>[1]} d
 */
function drawStairwell(f, d) {
  const { X, Z, line, rectEl, s } = d;
  const fr = frame(f);
  const out = [rectEl(fixtureRect(f), 'plan__stairs'), treads(fr, line)];
  const u = fr.across / 2;
  const size = Math.min(FONT_MINOR, fr.across * s * 0.8);
  const textV = fr.depth - (size * 0.8) / s;
  const start = textV - (size * 0.8) / s;
  const end = fr.depth / STAIR_STEPS / 2;
  if (start > end) {
    const [sx, sz] = fr.at(u, start);
    const [ex, ez] = fr.at(u, end);
    out.push(line(sx, sz, ex, ez, 'plan__arrow'));
    const head = 5 / s;
    const [lx, lz] = fr.at(u - head * 0.7, end + head);
    const [rx, rz] = fr.at(u + head * 0.7, end + head);
    out.push(`<path class="plan__arrow-head" d="M${X(lx)} ${Z(lz)}L${X(ex)} ${Z(ez)}L${X(rx)} ${Z(rz)}"/>`);
  }
  const [tx, tz] = fr.at(u, textV);
  out.push(
    `<text class="plan__down" x="${X(tx)}" y="${Z(tz)}" text-anchor="middle" dominant-baseline="central" font-size="${r1(size)}">下</text>`,
  );
  return out.join('');
}

// ---------------------------------------------------------------- public

/**
 * One-sentence summary for the plan's aria-label.
 * @param {Housing} housing
 */
export function planSummary(housing) {
  const multi = housing.floors.length > 1;
  const floors = housing.floors.map((floor, i) => {
    const main = floor.rooms
      .filter((room) => LABELLED.has(room.kind))
      .sort((a, b) => b.w * b.d - a.w * a.d)
      .map((room) => `${room.name} ${roomJo(room).toFixed(1)}帖`);
    const minor = [...new Set(floor.rooms.filter((room) => MINOR.has(room.kind)).map((room) => room.name))];
    const text = [...main, ...minor].join('、');
    return multi ? `${i + 1}F ${text}` : text;
  });
  const balcony = housing.floors.some((floor) => floor.balconyD) ? '、バルコニー' : '';
  return `${housing.label} の間取り図: ${floors.join(' / ')}${balcony}`;
}

/**
 * The 間取り図 for a housing: one SVG per floor at a shared scale, floors side by side.
 * @param {Housing} housing
 * @returns {string} markup for a role="img" container
 */
export function planMarkup(housing) {
  const all = housing.floors.map(floorBounds);
  const z0 = Math.min(...all.map((b) => b.z0));
  const z1 = Math.max(...all.map((b) => b.z1));
  const bounds = all.map((b) => ({ ...b, z0, z1 }));
  const n = housing.floors.length;
  const sumW = bounds.reduce((sum, b) => sum + (b.x1 - b.x0), 0);
  const s = Math.min(
    MAX_SCALE,
    (MAX_W - n * PAD * 2 - (n - 1) * FLOOR_GAP) / sumW,
    (MAX_H - PAD * 2) / (z1 - z0),
  );
  const figures = housing.floors.map((floor, i) => {
    const { svg } = drawFloor(floor, housing.floors[i - 1] ?? null, bounds[i], s);
    const caption = n > 1 ? `<figcaption class="plan__caption">${i + 1}F</figcaption>` : '';
    return `<figure class="plan__floor">${svg}${caption}</figure>`;
  });
  return `<div class="plan" role="img" aria-label="${esc(planSummary(housing))}">${figures.join('')}</div>`;
}
