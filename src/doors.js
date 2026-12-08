// Door swing rule shared by the 3D model (fixtures.js) and the 2D 間取り図 (plan2d.js).
// Pure: Floor data in, hinge and swing side out. No three.js, so plan2d stays light.

const EPS = 1e-6;
/** Doors swing away from these rooms when the other side is an ordinary room. */
const SWING_AWAY = new Set(['wet', 'storage']);

/**
 * @typedef {import('./data.js').Floor} Floor
 * @typedef {import('./data.js').Room} Room
 * @typedef {import('./data.js').Door} Door
 * @typedef {{ x0: number, z0: number, x1: number, z1: number }} Rect meters, world axes
 * A hinged door drawn fully open: hinge on the wall line, leaf perpendicular into the swing side.
 * side: -1 swings toward the low side of the wall line (smaller x / z), +1 toward the high side.
 * atFrom: the hinge is at door.from (else door.to).
 * @typedef {{
 *   side: 1 | -1, atFrom: boolean, hinge: [number, number], leafEnd: [number, number],
 *   jamb: [number, number], width: number, box: Rect,
 * }} Swing
 */

/** @param {Room} room @param {number} x @param {number} z */
const contains = (room, x, z) =>
  x > room.x + EPS && x < room.x + room.w - EPS && z > room.z + EPS && z < room.z + room.d - EPS;

/** @param {Floor} floor @param {number} x @param {number} z */
export const roomAt = (floor, x, z) => floor.rooms.find((room) => contains(room, x, z)) ?? null;

/** @param {import('./data.js').Fixture} f @returns {Rect} */
export const fixtureRect = (f) => ({ x0: f.x, z0: f.z, x1: f.x + f.w, z1: f.z + f.d });

/** @param {Rect} r @param {number} x @param {number} z */
const inside = (r, x, z) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

/**
 * Pick the swing side and hinge end. The data has neither, so: entry doors open outward;
 * other doors open away from wet rooms and storage, else into the larger room; the hinge sits
 * at the end nearer that room's corner. Among those, the first option whose swing misses every
 * fixture wins.
 * @param {Floor} floor @param {Door} door @returns {Swing}
 */
export function doorSwing(floor, door) {
  const h = door.wall === 'h';
  const mid = (door.from + door.to) / 2;
  const probe = (side) => (h ? roomAt(floor, mid, door.at + side * 0.02) : roomAt(floor, door.at + side * 0.02, mid));
  const neg = probe(-1);
  const pos = probe(1);

  /** @type {(1 | -1)[]} */
  let sides;
  if (!neg || !pos) {
    sides = [neg ? 1 : -1];
  } else {
    const negAway = SWING_AWAY.has(neg.kind);
    const posAway = SWING_AWAY.has(pos.kind);
    let first;
    if (negAway !== posAway) first = negAway ? 1 : -1;
    else first = neg.w * neg.d >= pos.w * pos.d ? -1 : 1;
    sides = [first, /** @type {1 | -1} */ (-first)];
  }

  const width = door.to - door.from;
  /** @type {Swing[]} */
  const options = [];
  for (const side of sides) {
    const room = side < 0 ? neg : pos;
    const ref = room ?? neg ?? pos;
    const start = ref ? (h ? ref.x : ref.z) : 0;
    const end = ref ? (h ? ref.x + ref.w : ref.z + ref.d) : 0;
    const hingeAtFrom = door.from - start <= end - door.to;
    for (const atFrom of [hingeAtFrom, !hingeAtFrom]) {
      const along = atFrom ? door.from : door.to;
      const other = atFrom ? door.to : door.from;
      const out = door.at + side * width;
      /** @type {[number, number]} */
      const hinge = h ? [along, door.at] : [door.at, along];
      /** @type {[number, number]} */
      const leafEnd = h ? [along, out] : [out, along];
      /** @type {[number, number]} */
      const jamb = h ? [other, door.at] : [door.at, other];
      const xs = [hinge[0], leafEnd[0], jamb[0]];
      const zs = [hinge[1], leafEnd[1], jamb[1]];
      const box = { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
      options.push({ side, atFrom, hinge, leafEnd, jamb, width, box });
    }
  }
  const fixtures = floor.fixtures.map(fixtureRect);
  return options.find((option) => !swingHits(option, fixtures)) ?? options[0];
}

/** @param {Swing} swing @param {Rect[]} rects */
function swingHits(swing, rects) {
  const [hx, hz] = swing.hinge;
  const n = 8;
  for (let i = 0; i <= n; i += 1) {
    for (let j = 0; j <= n; j += 1) {
      const x = swing.box.x0 + ((swing.box.x1 - swing.box.x0) * i) / n;
      const z = swing.box.z0 + ((swing.box.z1 - swing.box.z0) * j) / n;
      if (Math.hypot(x - hx, z - hz) > swing.width) continue;
      if (rects.some((r) => inside(r, x, z))) return true;
    }
  }
  return false;
}

/** How far a hinged leaf stands open in the 3D model (the 2D plan draws it at 90°). */
const LEAF_ANGLE = Math.PI / 6;
export const LEAF_T = 0.04;

/**
 * The resolved swing's leaf opened to LEAF_ANGLE, as the 3D model builds it: hinge on the swing
 * side of the wall's thickness, the leaf folding back toward the jamb-side wall.
 * @param {Door} door
 * @param {Swing} swing
 * @param {number} wallT
 * @returns {{ hx: number, hz: number, dx: number, dz: number, width: number, rect: { minX: number, maxX: number, minZ: number, maxZ: number } }}
 */
export function openLeaf(door, swing, wallT) {
  const h = door.wall === 'h';
  const width = swing.width - 0.01;
  const hingeS = swing.atFrom ? door.from + 0.005 : door.to - 0.005;
  const hingeN = door.at + (swing.side * wallT) / 2;
  const ds = (swing.atFrom ? 1 : -1) * Math.cos(LEAF_ANGLE);
  const dn = swing.side * Math.sin(LEAF_ANGLE);
  const hx = h ? hingeS : hingeN;
  const hz = h ? hingeN : hingeS;
  const dx = h ? ds : dn;
  const dz = h ? dn : ds;
  const half = LEAF_T / 2;
  const ex = hx + dx * width;
  const ez = hz + dz * width;
  const rect = {
    minX: Math.min(hx, ex) - half,
    maxX: Math.max(hx, ex) + half,
    minZ: Math.min(hz, ez) - half,
    maxZ: Math.max(hz, ez) + half,
  };
  return { hx, hz, dx, dz, width, rect };
}
