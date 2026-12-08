// 建具・設備 (DESIGN.md「見取り図に忠実な模型」): door leaves, windows, fixtures and stairs from a
// data.js Floor, added to a Batch in floor-local coordinates where y = 0 is the floor top of every
// room but 玄関, which sits `drop` lower.
import { STAIR_STEPS } from './data.js';
import { LEAF_T, doorSwing, openLeaf } from './doors.js';

/** Head height of every door but `open`. */
export const DOOR_H = 2.0;
const SLIDE_T = 0.035;
const FRAME = 0.04;
const FRAME_DEPTH = 0.12;
const PANE_T = 0.012;
/** Windows wider than this get a centre mullion, like a 引き違い窓. */
const MULLION_OVER = 1.2;
const HANDRAIL_H = 0.85;
const HANDRAIL_T = 0.04;

/**
 * @typedef {import('./data.js').Floor} Floor
 * @typedef {import('./data.js').Room} Room
 * @typedef {import('./data.js').Door} Door
 * @typedef {import('./data.js').Fixture} Fixture
 * @typedef {import('./parts.js').Batch} Batch
 * @typedef {{ minX: number, maxX: number, minZ: number, maxZ: number }} Rect
 * @typedef {{
 *   wallT: number, waist: number, drop: number, base: number, ceilingH: number,
 *   sideOf: (axis: 'h' | 'v', at: number) => string | null,
 * }} Frame
 * base: bottom of the floor slabs. sideOf: the exterior side a wall line lies on, or null.
 */

/** @param {Room} room */
export const roomFloorY = (room, frame) => (room?.kind === 'entry' ? -frame.drop : 0);

/** Room whose rectangle holds the point. @param {Room[]} rooms */
function roomAt(rooms, x, z) {
  return rooms.find((r) => x >= r.x - 1e-6 && x <= r.x + r.w + 1e-6 && z >= r.z - 1e-6 && z <= r.z + r.d + 1e-6) ?? null;
}

/**
 * Rooms on the low and the high side of an opening's wall line.
 * @param {Room[]} rooms
 * @param {{ wall: 'h' | 'v', at: number, from: number, to: number }} opening
 * @returns {[Room | null, Room | null]}
 */
export function roomsBeside(rooms, opening) {
  const mid = (opening.from + opening.to) / 2;
  const near = (a, b) => Math.abs(a - b) < 1e-3;
  let low = null;
  let high = null;
  for (const r of rooms) {
    const h = opening.wall === 'h';
    const [lo, hi] = h ? [r.x, r.x + r.w] : [r.z, r.z + r.d];
    if (mid < lo || mid > hi) continue;
    const [start, end] = h ? [r.z, r.z + r.d] : [r.x, r.x + r.w];
    if (near(end, opening.at)) low = r;
    if (near(start, opening.at)) high = r;
  }
  return [low, high];
}

/**
 * Each fixture's footprint, pulled inside the wall faces of its room.
 * @param {Floor} floor
 * @param {Frame} frame
 * @returns {{ fixture: Fixture, room: Room | null, rect: Rect }[]}
 */
function fixtureRects(floor, frame) {
  const inset = frame.wallT / 2;
  return floor.fixtures.map((fixture) => {
    const room = roomAt(floor.rooms, fixture.x + fixture.w / 2, fixture.z + fixture.d / 2);
    let rect = { minX: fixture.x, maxX: fixture.x + fixture.w, minZ: fixture.z, maxZ: fixture.z + fixture.d };
    if (room) {
      rect = {
        minX: Math.max(rect.minX, room.x + inset),
        maxX: Math.min(rect.maxX, room.x + room.w - inset),
        minZ: Math.max(rect.minZ, room.z + inset),
        maxZ: Math.min(rect.maxZ, room.z + room.d - inset),
      };
    }
    return { fixture, room, rect };
  });
}

/**
 * Fixtures, door leaves, windows and (above the ground floor) the stairwell.
 * @param {Batch} batch
 * @param {Floor} floor
 * @param {Floor | null} below floor under this one, for the stairwell
 * @param {Frame} frame
 * @returns {Rect[]} footprints that figures must keep clear of
 */
export function addFittings(batch, floor, below, frame) {
  const fixtures = fixtureRects(floor, frame);
  for (const { fixture, room, rect } of fixtures) {
    BUILDERS[fixture.kind](batch, place(rect, fixture.face), roomFloorY(room, frame), frame);
  }
  const blocked = fixtures.map((item) => item.rect);
  for (const [index, door] of floor.doors.entries()) {
    const leaf = addDoor(batch, floor, door, index, frame);
    if (leaf) blocked.push(leaf);
  }
  for (const win of floor.windows) addWindow(batch, win, frame);
  if (below) {
    for (const room of floor.rooms) {
      if (room.kind === 'stairs') addStairwell(batch, room, below, frame);
    }
  }
  return blocked;
}

/**
 * Box on a wall line: `s0..s1` along it, centred `n` across, `thick` thick. On an exterior side
 * the part above the waist goes to that side's bucket, which setCutaway hides.
 */
function onWall(batch, key, side, frame, axis, at, s0, s1, y0, y1, thick, n = at) {
  const put = (k, a, b) => {
    if (b - a <= 1e-4) return;
    if (axis === 'h') batch.box(k, (s0 + s1) / 2, n, s1 - s0, thick, a, b);
    else batch.box(k, n, (s0 + s1) / 2, thick, s1 - s0, a, b);
  };
  if (!side) return put(key, y0, y1);
  put(key, y0, Math.min(y1, frame.waist));
  put(`${side}/${key}`, Math.max(y0, frame.waist), y1);
}

/**
 * @param {Batch} batch
 * @param {Floor} floor
 * @param {Door} door
 * @param {number} index position in floor.doors: a hinged leaf's buckets end in `@index`, so
 * home.js can hide that one leaf (first person standing in its doorway)
 * @param {Frame} frame
 * @returns {Rect | null} the open leaf's footprint
 */
function addDoor(batch, floor, door, index, frame) {
  if (door.kind === 'open') return null;
  const [low, high] = roomsBeside(floor.rooms, door);
  // The opening reaches the lower floor; a leaf stands on the floor of the room it swings into.
  let y0 = Math.min(roomFloorY(low, frame), roomFloorY(high, frame));
  const side = frame.sideOf(door.wall, door.at);
  if (door.kind === 'sliding') {
    // Pushed back over the `from` half, so the door stands half open along the wall.
    const width = (door.to - door.from) / 2 + 0.03;
    onWall(batch, 'wood', side, frame, door.wall, door.at, door.from, door.from + width, y0, DOOR_H, SLIDE_T);
    return null;
  }
  const swing = doorSwing(floor, door);
  const leaf = openLeaf(door, swing, frame.wallT);
  y0 = roomFloorY((swing.side < 0 ? low : high) ?? low ?? high, frame);
  const key = `${door.kind === 'entry' ? 'entryDoor' : 'wood'}@${index}`;
  const rotY = Math.atan2(-leaf.dz, leaf.dx);
  const x = leaf.hx + (leaf.dx * leaf.width) / 2;
  const z = leaf.hz + (leaf.dz * leaf.width) / 2;
  const put = (k, a, b) => batch.box(k, x, z, leaf.width, LEAF_T, a, b, { rotY });
  if (side) {
    put(key, y0, frame.waist);
    put(`${side}/${key}`, frame.waist, DOOR_H);
  } else {
    put(key, y0, DOOR_H);
  }
  return leaf.rect;
}

/** Pale glass between sill and head in a thin white frame. @param {import('./data.js').Window} win */
function addWindow(batch, win, frame) {
  const side = frame.sideOf(win.wall, win.at);
  const put = (key, s0, s1, y0, y1, thick) => onWall(batch, key, side, frame, win.wall, win.at, s0, s1, y0, y1, thick);
  const { from, to, sill, head } = win;
  put('pane', from, to, sill, head, PANE_T);
  put('wall', from, to, head - FRAME, head, FRAME_DEPTH);
  put('wall', from, to, sill, sill + FRAME, FRAME_DEPTH);
  // Jambs and mullion stop at the rails so no two frame boxes share a face.
  put('wall', from, from + FRAME, sill + FRAME, head - FRAME, FRAME_DEPTH);
  put('wall', to - FRAME, to, sill + FRAME, head - FRAME, FRAME_DEPTH);
  if (to - from > MULLION_OVER) {
    const mid = (from + to) / 2;
    put('wall', mid - FRAME / 2, mid + FRAME / 2, sill + FRAME, head - FRAME, FRAME_DEPTH);
  }
}

/**
 * Open stairwell over the flight below: a dark well instead of a floor, and handrails at 0.85 m
 * along the sides parallel to the flight.
 */
function addStairwell(batch, room, below, frame) {
  batch.box('dark', room.x + room.w / 2, room.z + room.d / 2, room.w, room.d, frame.base, frame.base + 0.01);
  const flight = below.fixtures.find(
    (f) => f.kind === 'stairs' && f.x < room.x + room.w && f.x + f.w > room.x && f.z < room.z + room.d && f.z + f.d > room.z,
  );
  const alongZ = flight ? flight.face === '+z' || flight.face === '-z' : room.d >= room.w;
  const inset = frame.wallT / 2 + HANDRAIL_T;
  const y0 = HANDRAIL_H - HANDRAIL_T;
  if (alongZ) {
    for (const x of [room.x + inset, room.x + room.w - inset]) {
      batch.box('rail', x, room.z + room.d / 2, HANDRAIL_T, room.d - frame.wallT, y0, HANDRAIL_H);
    }
  } else {
    for (const z of [room.z + inset, room.z + room.d - inset]) {
      batch.box('rail', room.x + room.w / 2, z, room.w - frame.wallT, HANDRAIL_T, y0, HANDRAIL_H);
    }
  }
}

/**
 * Fixture-local frame: u runs across the face (width U), v from the back (0) to the side a
 * person uses (V). `at` turns a u/v box into a world-axis box.
 * @param {Rect} rect
 * @param {Fixture['face']} face
 */
function place(rect, face) {
  const alongZ = face === '+z' || face === '-z';
  const sign = face[0] === '+' ? 1 : -1;
  const U = alongZ ? rect.maxX - rect.minX : rect.maxZ - rect.minZ;
  const V = alongZ ? rect.maxZ - rect.minZ : rect.maxX - rect.minX;
  const uStart = alongZ ? rect.minX : rect.minZ;
  const back = alongZ ? (sign > 0 ? rect.minZ : rect.maxZ) : sign > 0 ? rect.minX : rect.maxX;
  return {
    U,
    V,
    face,
    at(u0, u1, v0, v1) {
      const u = uStart + (u0 + u1) / 2;
      const v = back + (sign * (v0 + v1)) / 2;
      return alongZ ? { x: u, z: v, w: u1 - u0, d: v1 - v0 } : { x: v, z: u, w: v1 - v0, d: u1 - u0 };
    },
  };
}

/** @typedef {ReturnType<typeof place>} Place */

function block(batch, key, box, y0, y1, rounded = true) {
  batch.box(key, box.x, box.z, box.w, box.d, y0, y1, { rounded });
}

function disc(batch, key, box, y0, y1) {
  batch.cylinder(key, box.x, box.z, box.w / 2, box.d / 2, y0, y1);
}

/** @type {Record<import('./data.js').FixtureKind, (batch: Batch, p: Place, y: number, frame: Frame) => void>} */
const BUILDERS = {
  bathtub(batch, p, y) {
    const rim = 0.05;
    const { U, V } = p;
    block(batch, 'fixture', p.at(0, U, 0, V), y, y + 0.2);
    block(batch, 'fixture', p.at(0, U, 0, rim), y + 0.2, y + 0.55);
    block(batch, 'fixture', p.at(0, U, V - rim, V), y + 0.2, y + 0.55);
    block(batch, 'fixture', p.at(0, rim, rim, V - rim), y + 0.2, y + 0.55);
    block(batch, 'fixture', p.at(U - rim, U, rim, V - rim), y + 0.2, y + 0.55);
    block(batch, 'water', p.at(rim, U - rim, rim, V - rim), y + 0.2, y + 0.45, false);
  },
  toilet(batch, p, y) {
    const { U, V } = p;
    const tank = Math.min(0.2, V * 0.35);
    block(batch, 'fixture', p.at(U * 0.08, U * 0.92, 0, tank), y, y + 0.8);
    disc(batch, 'fixture', p.at(U * 0.12, U * 0.88, tank - 0.04, V), y, y + 0.4);
  },
  basin(batch, p, y) {
    const { U, V } = p;
    block(batch, 'fixture', p.at(0, U, 0.03, V), y, y + 0.85);
    block(batch, 'water', p.at(U * 0.22, U * 0.78, V * 0.3, V * 0.82), y + 0.84, y + 0.86, false);
    block(batch, 'mirror', p.at(U * 0.06, U * 0.94, 0, 0.03), y + 0.86, y + 1.7);
  },
  washer(batch, p, y) {
    const { U, V } = p;
    block(batch, 'fixture', p.at(0.03, U - 0.03, 0.03, V - 0.03), y, y + 0.85);
    const r = Math.min(U, V) * 0.3;
    disc(batch, 'mirror', p.at(U / 2 - r, U / 2 + r, V / 2 - r, V / 2 + r), y + 0.85, y + 0.865);
  },
  kitchen(batch, p, y) {
    const { U, V } = p;
    block(batch, 'fixture', p.at(0, U, 0.02, V - 0.02), y, y + 0.82);
    block(batch, 'counter', p.at(0, U, 0, V), y + 0.82, y + 0.87);
    const sink = Math.min(0.75, U * 0.34);
    block(batch, 'mirror', p.at(U * 0.1, U * 0.1 + sink, V * 0.2, V * 0.78), y + 0.86, y + 0.875, false);
    const r = Math.min(0.1, V * 0.16);
    for (const u of [U * 0.68, U * 0.86]) {
      disc(batch, 'burner', p.at(u - r, u + r, V / 2 - r, V / 2 + r), y + 0.87, y + 0.882);
    }
  },
  shoebox(batch, p, y) {
    block(batch, 'wood', p.at(0, p.U, 0, p.V), y, y + 1.0);
  },
  // Rises toward `face`. The exploded model stops the flight at the ceiling, so the rise is the
  // ceiling height over the step count and the last of the 13 steps meets the wall.
  stairs(batch, p, y, frame) {
    const rise = frame.ceilingH / STAIR_STEPS;
    const tread = p.V / STAIR_STEPS;
    for (let i = 0; i < STAIR_STEPS; i++) {
      // v runs from the back, the foot of the flight, toward face.
      block(batch, 'wood', p.at(0, p.U, i * tread, (i + 1) * tread), y, y + (i + 1) * rise);
    }
  },
};
