// 部屋に散らばる: each figure goes to a room it is likely to be in and stands the way that room suggests.
// Pure data and geometry, no three.js. Coordinates are floor-local (data.js), in meters.

/**
 * @typedef {import('./fixtures.js').Rect} Rect
 * @typedef {import('./layout.js').Footprint} Footprint
 * @typedef {'together' | 'fixture' | 'door' | 'free'} Facing
 * together: face the others in the room (団らん). fixture: stand at the fixture and face it.
 * door: face the entry door (waiting at 玄関). free: any direction.
 * @typedef {{ who: Partial<Record<string, number>>, fixture?: import('./data.js').FixtureKind, facing: Facing }} RoomPattern
 * @typedef {{ floor: number, room: import('./data.js').Room, x: number, z: number, yaw: number }} ScatterSpot
 * yaw: rotation about y; 0 faces +z (toward the camera), as THREE's rotation.y.
 */

/**
 * Who is likely in each kind of room (relative weights; missing = never) and how they stand there.
 * A pattern with a fixture applies only to rooms that have one, so 洗面所 counts and 浴室 and トイレ don't.
 * @type {Partial<Record<import('./data.js').RoomKind, RoomPattern>>}
 */
export const ROOM_PATTERNS = {
  living: { who: { adult: 3, child: 3, baby: 3, dog: 3, cat: 2 }, facing: 'together' },
  kitchen: { who: { adult: 4, child: 1, cat: 0.5 }, fixture: 'kitchen', facing: 'fixture' },
  bed: { who: { adult: 1, child: 3, baby: 2, dog: 1, cat: 3 }, facing: 'free' },
  entry: { who: { adult: 0.5, child: 0.5, dog: 3 }, facing: 'door' },
  wet: { who: { adult: 0.6, cat: 0.4 }, fixture: 'basin', facing: 'fixture' },
};

/** How far in front of its fixture a figure stands at it. */
const AT_FIXTURE = 0.9;
/** Clearance from walls, fixtures, door leaves and other figures. */
const CLEAR = 0.08;
const TRIES = 60;

/** Small seeded PRNG (mulberry32), so one seed always gives the same layout. @param {number} seed */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {{ rooms: import('./data.js').Room[], fixtures?: import('./data.js').Fixture[], doors?: import('./data.js').Door[] }[]} floors
 * @param {Rect[][]} blocked per floor: fixture and door leaf footprints
 * @param {string[]} ids figure subject ids
 * @param {Footprint[]} list their footprints
 * @param {number} seed
 * @param {number} inset wall half-thickness: room rects shrink by it
 * @returns {(ScatterSpot | null)[]} null: no room had space; the caller stands it in front of the home
 */
export function scatterFigures(floors, blocked, ids, list, seed, inset) {
  const random = rng(seed);
  const rooms = floors.flatMap((floor, f) =>
    floor.rooms.flatMap((room) => {
      const pattern = ROOM_PATTERNS[room.kind];
      if (!pattern) return [];
      const inside = { minX: room.x + inset, maxX: room.x + room.w - inset, minZ: room.z + inset, maxZ: room.z + room.d - inset };
      const fixture = pattern.fixture ? (floor.fixtures ?? []).find((fx) => fx.kind === pattern.fixture && within(fx, inside)) : null;
      if (pattern.fixture && !fixture) return [];
      return [{ f, room, pattern, inside, fixture, door: entryDoor(floor, inside), taken: /** @type {Rect[]} */ ([]) }];
    }),
  );
  /** @type {(ScatterSpot | null)[]} */
  const spots = ids.map(() => null);
  ids.forEach((id, index) => {
    const fig = list[index];
    let options = rooms.filter((r) => (r.pattern.who[id] ?? 0) > 0);
    while (options.length) {
      const pick = weighted(options, (r) => r.pattern.who[id] ?? 0, random);
      const at = findSpot(pick, fig, blocked[pick.f], random);
      if (at) {
        pick.taken.push(box(at.x, at.z, fig, CLEAR));
        spots[index] = { floor: pick.f, room: pick.room, x: at.x, z: at.z, yaw: 0 };
        break;
      }
      options = options.filter((r) => r !== pick);
    }
  });
  // Facing once everyone stands, so a living room's group can turn toward its own middle.
  for (const r of rooms) {
    const mine = spots.filter((s) => s && s.room === r.room);
    if (!mine.length) continue;
    const mid = mine.reduce((m, s) => ({ x: m.x + s.x / mine.length, z: m.z + s.z / mine.length }), { x: 0, z: 0 });
    for (const s of mine) s.yaw = facing(r, s, mid, mine.length, random);
  }
  return spots;
}

/**
 * @param {{ pattern: RoomPattern, inside: Rect, fixture: import('./data.js').Fixture | null | undefined, door: { x: number, z: number } | null, taken: Rect[] }} r
 * @param {Footprint} fig
 * @param {Rect[]} blocked
 * @param {() => number} random
 */
function findSpot(r, fig, blocked, random) {
  const area = r.fixture ? clip(inFront(r.fixture), r.inside) : r.inside;
  if (!area) return null;
  const minX = area.minX + fig.w / 2 + CLEAR;
  const maxX = area.maxX - fig.w / 2 - CLEAR;
  const minZ = area.minZ + fig.d / 2 + CLEAR;
  const maxZ = area.maxZ - fig.d / 2 - CLEAR;
  if (minX > maxX || minZ > maxZ) return null;
  const walls = r.inside;
  for (let i = 0; i < TRIES; i++) {
    const x = minX + (maxX - minX) * random();
    const z = minZ + (maxZ - minZ) * random();
    const me = box(x, z, fig, 0);
    if (me.minX < walls.minX || me.maxX > walls.maxX || me.minZ < walls.minZ || me.maxZ > walls.maxZ) continue;
    if (blocked.some((o) => overlaps(o, box(x, z, fig, CLEAR)))) continue;
    if (r.taken.some((o) => overlaps(o, me))) continue;
    return { x, z };
  }
  return null;
}

/**
 * @param {{ pattern: RoomPattern, inside: Rect, fixture: import('./data.js').Fixture | null | undefined, door: { x: number, z: number } | null }} r
 * @param {{ x: number, z: number }} s
 * @param {{ x: number, z: number }} mid middle of the figures in this room
 * @param {number} count
 * @param {() => number} random
 */
function facing(r, s, mid, count, random) {
  const toward = (p) => (Math.hypot(p.x - s.x, p.z - s.z) < 1e-6 ? 0 : Math.atan2(p.x - s.x, p.z - s.z));
  switch (r.pattern.facing) {
    case 'fixture': {
      const face = r.fixture?.face;
      // The fixture's face is the side a person uses, so the person looks back across it.
      return face === '+z' ? Math.PI : face === '-z' ? 0 : face === '+x' ? -Math.PI / 2 : Math.PI / 2;
    }
    case 'door':
      return r.door ? toward(r.door) : 0;
    case 'together': {
      if (count > 1) return toward(mid);
      const room = { x: (r.inside.minX + r.inside.maxX) / 2, z: (r.inside.minZ + r.inside.maxZ) / 2 };
      return toward(room);
    }
    default:
      return (Math.floor(random() * 8) * Math.PI) / 4;
  }
}

/** The strip a person stands in to use a fixture. @param {import('./data.js').Fixture} fx */
function inFront(fx) {
  const r = { minX: fx.x, maxX: fx.x + fx.w, minZ: fx.z, maxZ: fx.z + fx.d };
  if (fx.face === '+z') return { ...r, minZ: r.maxZ, maxZ: r.maxZ + AT_FIXTURE };
  if (fx.face === '-z') return { ...r, maxZ: r.minZ, minZ: r.minZ - AT_FIXTURE };
  if (fx.face === '+x') return { ...r, minX: r.maxX, maxX: r.maxX + AT_FIXTURE };
  return { ...r, maxX: r.minX, minX: r.minX - AT_FIXTURE };
}

/**
 * Middle of the entry door on this room's walls, if any.
 * @param {{ doors?: import('./data.js').Door[] }} floor
 * @param {Rect} inside
 */
function entryDoor(floor, inside) {
  const near = 0.2;
  for (const d of floor.doors ?? []) {
    if (d.kind !== 'entry') continue;
    const mid = (d.from + d.to) / 2;
    const p = d.wall === 'h' ? { x: mid, z: d.at } : { x: d.at, z: mid };
    if (p.x >= inside.minX - near && p.x <= inside.maxX + near && p.z >= inside.minZ - near && p.z <= inside.maxZ + near) return p;
  }
  return null;
}

/** @template T @param {T[]} items @param {(t: T) => number} weight @param {() => number} random */
function weighted(items, weight, random) {
  const total = items.reduce((sum, t) => sum + weight(t), 0);
  let at = random() * total;
  for (const t of items) {
    at -= weight(t);
    if (at < 0) return t;
  }
  return items[items.length - 1];
}

/** @param {number} x @param {number} z @param {Footprint} fig @param {number} pad */
function box(x, z, fig, pad) {
  return { minX: x - fig.w / 2 - pad, maxX: x + fig.w / 2 + pad, minZ: z - fig.d / 2 - pad, maxZ: z + fig.d / 2 + pad };
}

/** @param {Rect} a @param {Rect} b */
function overlaps(a, b) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

/** @param {Rect} a @param {Rect} b */
function clip(a, b) {
  const r = { minX: Math.max(a.minX, b.minX), maxX: Math.min(a.maxX, b.maxX), minZ: Math.max(a.minZ, b.minZ), maxZ: Math.min(a.maxZ, b.maxZ) };
  return r.maxX > r.minX && r.maxZ > r.minZ ? r : null;
}

/** Fixture lies (mostly) inside the room. @param {import('./data.js').Fixture} fx @param {Rect} inside */
function within(fx, inside) {
  const cx = fx.x + fx.w / 2;
  const cz = fx.z + fx.d / 2;
  return cx > inside.minX && cx < inside.maxX && cz > inside.minZ && cz < inside.maxZ;
}
