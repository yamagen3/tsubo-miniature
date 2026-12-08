// First person, home side (DESIGN.md「一人称視点」): where the eye stands in a room, the interior
// look of the model, and where the figures stand once they are brought into the eye's room.
import * as THREE from 'three';
import { FIGURE_GAP } from './layout.js';
import { roomFloorY } from './fixtures.js';
import { footprints } from './parts.js';
import { doorSwing, openLeaf, roomAt } from './doors.js';
import { ENTRY_DROP, FLOOR_TOP, ROOM_INSET, clearRects, packBest } from './home.js';

/** @typedef {import('./home.js').Home} Home */
/** @typedef {import('./fixtures.js').Rect} Rect */

/** First person (DESIGN.md「一人称視点」): eye and look-at heights above the room floor. */
const EYE_H = 1.5;
const LOOK_H = 1.2;
/** Small rooms (トイレ, 浴室, 洗面所, 玄関) look at their fixtures: the eye aims at about this height. */
const SMALL_LOOK_H = 0.8;
const SMALL_KINDS = new Set(['wet', 'entry']);
/** Small rooms are seen from the threshold of their main door, a little wider than the usual lens. */
const DOORWAY_FOV = 76;
/** Eye offsets from the door's wall plane into the room, deepest first; the first clear one stands. */
const DOORWAY_OFFSETS = [0.15, 0.1, 0.05, 0, -0.05];
const DOORWAY_LOOK_H = 1.0;
const DOORWAY_PITCH_MIN = THREE.MathUtils.degToRad(-30);
const DOORWAY_PITCH_MAX = THREE.MathUtils.degToRad(-5);
/** The eye keeps this clear of fixtures and of the other doors' leaves. */
const DOORWAY_CLEAR = 0.1;
/** Rooms whose doors make a poor way in: a door into one is not the main door of the room beside it. */
const PRIVATE_KINDS = new Set(['wet', 'storage']);
/** The eye stands this far in from the inner corner, along both walls. */
const EYE_INSET = 0.6;
/** Half a standing body: the eye keeps this clear of fixtures and door leaves. */
const EYE_CLEAR = 0.25;
/** Clearances tried, widest first, in a room too small for a whole body beside its fixtures (トイレ, 洗面所). */
const EYE_CLEAR_STEPS = [EYE_CLEAR, 0.18, 0.12, 0.06];
const EYE_NUDGE = 0.05;
/** In first person the figures stand at least this far from the eye, falling back to the far half of the room. */
const EYE_FIGURE_MIN = 1.8;
/** Even in the far half, no figure comes within this of the eye along both axes. */
const EYE_KEEP_OUT = 1.2;
/** Space between figures in first person, so the ones behind still show; FIGURE_GAP when that is too wide. */
const EYE_FIGURE_GAP = 0.3;

/**
 * First person: moves the figures placeHomeFigures stood up into the eye's room, at least
 * EYE_FIGURE_MIN from the eye on the side it looks toward, clear of fixtures and door leaves,
 * turned to face the eye. In their own dollhouse room, when not all fit, the far half of the room
 * may hold more. Another room where none fits that far off (玄関, キッチン) leaves them where they
 * are. placeHomeFigures puts them back.
 * @param {Home} home
 * @param {import('./data.js').Eye} eye
 * @returns {THREE.Object3D[]} figures that found no spot in the eye's room: hide them
 */
export function placeEyeFigures(home, eye) {
  if (home.slots.length === 0) return [];
  const list = footprints(home.slots.map((slot) => slot.id));
  const { level, rect: inside, spot, far, floorY } = eyeStance(home, eye);
  // A gap's width off the walls, door sills and fixtures, as between figures.
  const pad = (r, by) => ({ minX: r.minX - by, maxX: r.maxX + by, minZ: r.minZ - by, maxZ: r.maxZ + by });
  const rect = pad(inside, -FIGURE_GAP);
  const sx = Math.sign(far.x - spot.x) || 1;
  const sz = Math.sign(far.z - spot.z) || 1;
  /** The part of the room past x0 and z0, seen from the eye. */
  const past = (x0, z0) => ({
    minX: sx > 0 ? Math.max(rect.minX, x0) : rect.minX,
    maxX: sx > 0 ? rect.maxX : Math.min(rect.maxX, x0),
    minZ: sz > 0 ? Math.max(rect.minZ, z0) : rect.minZ,
    maxZ: sz > 0 ? rect.maxZ : Math.min(rect.maxZ, z0),
  });
  const reach = EYE_FIGURE_MIN;
  const diag = reach / Math.SQRT2;
  const anyX = spot.x - sx * Infinity;
  const anyZ = spot.z - sz * Infinity;
  const tiers = [
    // Every point of these is at least `reach` from the eye; the first lies along the view.
    [past(spot.x + sx * diag, spot.z + sz * diag)],
    [past(spot.x + sx * reach, anyZ), past(anyX, spot.z + sz * reach)],
    // Only in the figures' own room, which has to hold them somewhere.
    [past((rect.minX + rect.maxX) / 2, anyZ), past(anyX, (rect.minZ + rect.maxZ) / 2)],
  ];
  const keepOut = pad({ minX: spot.x, maxX: spot.x, minZ: spot.z, maxZ: spot.z }, EYE_KEEP_OUT);
  const blocked = [...level.blocked.map((r) => pad(r, FIGURE_GAP)), keepOut];
  const overlaps = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
  const own = eye.floor === 0 && inside.minX === home.figureRoom.minX && inside.minZ === home.figureRoom.minZ;
  let best = null;
  for (const [index, tier] of tiers.entries()) {
    if (index === 2 && !own) break;
    const rects = tier
      .filter((r) => r.maxX - r.minX > 0.05 && r.maxZ - r.minZ > 0.05)
      // clearRects hands back the rect itself when nothing beside the obstacles is left.
      .flatMap((r) => clearRects(r, blocked))
      .filter((r) => !blocked.some((o) => overlaps(o, r)));
    for (const gap of [EYE_FIGURE_GAP, FIGURE_GAP]) {
      const found = packBest(list, rects, gap);
      if (found && (!best || found.packed.placed.length > best.packed.placed.length)) best = found;
      if (best?.packed.placed.length === list.length) break;
    }
    if (best?.packed.placed.length === list.length) break;
  }
  if (!best || best.packed.placed.length === 0) return [];

  const { rect: area, packed } = best;
  // Centred by packFigures; slide the group half its slack toward the corner the eye faces.
  let lo = { x: Infinity, z: Infinity };
  let hi = { x: -Infinity, z: -Infinity };
  for (const p of packed.placed) {
    const fig = list[p.index];
    lo = { x: Math.min(lo.x, p.x - fig.w / 2), z: Math.min(lo.z, p.z - fig.d / 2) };
    hi = { x: Math.max(hi.x, p.x + fig.w / 2), z: Math.max(hi.z, p.z + fig.d / 2) };
  }
  const shiftX = (sx > 0 ? area.maxX - area.minX - hi.x : -lo.x) / 2;
  const shiftZ = (sz > 0 ? area.maxZ - area.minZ - hi.z : -lo.z) / 2;
  const origin = level.group.position;
  const placed = new Set();
  for (const p of packed.placed) {
    const group = home.slots[p.index].group;
    group.position.set(origin.x + area.minX + p.x + shiftX, origin.y + floorY, origin.z + area.minZ + p.z + shiftZ);
    // Turn each figure to face the eye (front view whichever way the eye looks).
    group.rotation.y = Math.atan2(origin.x + spot.x - group.position.x, origin.z + spot.z - group.position.z);
    placed.add(p.index);
  }
  return home.slots.filter((_, index) => !placed.has(index)).map((slot) => slot.group);
}

/**
 * First person (DESIGN.md「一人称視点」): every wall full height and opaque, a ceiling on every
 * floor, no ceiling marker or tsubo grid. Turned off, the dollhouse comes back; the next
 * setCutaway cuts it for the camera again.
 * @param {Home} home
 * @param {boolean} on
 * @param {{ wall: THREE.Material, glass: THREE.Material }} mats
 */
export function setInterior(home, on, mats) {
  if (home.interior === on) return;
  home.interior = on;
  for (const wall of home.exterior) {
    wall.upper.visible = true;
    wall.outline.visible = false;
  }
  home.cut = -1;
  home.marker.visible = !on;
  for (const floor of home.floors) {
    for (const mesh of floor.glass) mesh.material = on ? mats.wall : mats.glass;
    floor.ceiling.visible = on;
    if (floor.grid) floor.grid.visible = !on;
  }
}

/**
 * Where a person standing in a room looks from: 1.5 m above its floor, 0.6 m in from the inner
 * corner farthest from the room's largest window (no window: the back corner farther from the
 * middle of the floor), facing the opposite corner at 1.2 m. Nudged along that diagonal while a
 * fixture or door leaf stands there.
 * Small rooms (wet rooms and the 玄関) are seen like a real-estate photo: the eye stands in the
 * doorway of the room's main door (the widest one that does not lead into another wet room or a
 * closet; never the front door), on its centre line, 0.15 m inside the wall plane or, when
 * something stands there, a little closer, and looks straight across the room at the middle of
 * the opposite wall at 1.0 m (pitch clamped to -30°..-5°) through a 76° lens. That door's leaf,
 * and the leaf of any other door of the room that swings into it, are reported in `leaves` to be
 * hidden (they would stand diagonally in the picture). A room with no such door falls back to the free spot
 * farthest from its fixtures, aimed at their middle at 0.8 m (or at its farthest corner).
 * @param {Home} home
 * @param {import('./data.js').Eye} eye
 * @returns {{ position: THREE.Vector3, target: THREE.Vector3, center: THREE.Vector3, fov: number | null,
 * leaves: THREE.Object3D[] }} world coordinates; center is the middle of the room just under the
 * ceiling. fov: the lens to use, or null for the default. leaves: door leaf meshes the caller
 * hides while the eye stands in that doorway.
 */
export function eyePose(home, eye) {
  const { level, spot, far, floorY, rect, lookH, fov, leaves } = eyeStance(home, eye);
  level.group.updateWorldMatrix(true, false);
  const world = (x, y, z) => level.group.localToWorld(new THREE.Vector3(x, y, z));
  return {
    position: world(spot.x, floorY + EYE_H, spot.z),
    target: world(far.x, floorY + lookH, far.z),
    center: world((rect.minX + rect.maxX) / 2, FLOOR_TOP + home.ceilingH - 0.35, (rect.minZ + rect.maxZ) / 2),
    fov,
    leaves: leaves.flatMap((i) => level.leaves.get(i) ?? []),
  };
}

/**
 * The eye's floor, room (inside its walls) and spot, floor-local; far is the point it faces, at
 * lookH above the floor.
 * @param {Home} home
 * @param {import('./data.js').Eye} eye
 */
function eyeStance(home, eye) {
  const level = home.floors[eye.floor];
  const room = level?.floor.rooms[eye.room];
  if (!room) throw new Error(`No room ${eye.room} on floor ${eye.floor}`);
  const floor = level.floor;
  const minX = room.x + ROOM_INSET;
  const maxX = room.x + room.w - ROOM_INSET;
  const minZ = room.z + ROOM_INSET;
  const maxZ = room.z + room.d - ROOM_INSET;
  if (SMALL_KINDS.has(room.kind)) {
    const stance = doorwayStance(level, room, { minX, maxX, minZ, maxZ });
    if (stance) return stance;
  }
  const corners = [
    { x: minX, z: minZ },
    { x: maxX, z: minZ },
    { x: minX, z: maxZ },
    { x: maxX, z: maxZ },
  ];
  const midRoomX = (minX + maxX) / 2;
  const midRoomZ = (minZ + maxZ) / 2;
  const blocked = (p, clear = EYE_CLEAR) =>
    level.blocked.some(
      (r) => p.x >= r.minX - clear && p.x <= r.maxX + clear && p.z >= r.minZ - clear && p.z <= r.maxZ + clear,
    );
  /** The spot 0.6 m in from a corner, toward the room's middle. @param {{ x: number, z: number }} c */
  const inFrom = (c) => ({
    x: c.x + Math.sign(midRoomX - c.x) * Math.min(EYE_INSET, (maxX - minX) / 2),
    z: c.z + Math.sign(midRoomZ - c.z) * Math.min(EYE_INSET, (maxZ - minZ) / 2),
  });
  const win = largestWindow(floor, room);
  const midX = floor.w / 2;
  // Ties go to the corner farther from the middle of the floor, so the view crosses the home.
  // Without a window either back corner will do, so a free one beats one taken by a fixture.
  /** @param {{ x: number, z: number }} c */
  const score = win
    ? (c) => Math.hypot(c.x - win.x, c.z - win.z) * 1000 + Math.abs(c.x - midX)
    : (c) => (c.z === minZ ? 1e6 : 0) + (blocked(inFrom(c)) ? 0 : 1e3) + Math.abs(c.x - midX);
  const corner = corners.reduce((best, c) => (score(c) > score(best) + 1e-6 ? c : best));
  let far = { x: minX + maxX - corner.x, z: minZ + maxZ - corner.z };
  const sx = Math.sign(far.x - corner.x);
  const sz = Math.sign(far.z - corner.z);
  const spot = inFrom(corner);
  const len = Math.hypot(far.x - corner.x, far.z - corner.z);
  const step = { x: ((far.x - corner.x) / len) * EYE_NUDGE, z: ((far.z - corner.z) / len) * EYE_NUDGE };
  // Up to the middle of the room at most: past it the corner would no longer be the far one.
  const start = { ...spot };
  while (blocked(spot) && (spot.x - midRoomX) * sx < 0 && (spot.z - midRoomZ) * sz < 0) {
    spot.x += step.x;
    spot.z += step.z;
  }
  // A narrow room (a 玄関 beside its shoebox) may have no free spot on the diagonal: take the
  // free spot nearest the corner's.
  // A 0.8 m wide トイレ with its fixture takes a smaller clearance from fixtures, leaves and walls.
  for (const clear of blocked(spot) ? EYE_CLEAR_STEPS : []) {
    let best = null;
    let bestD = Infinity;
    for (let x = minX + clear; x <= maxX - clear + 1e-6; x += EYE_NUDGE) {
      for (let z = minZ + clear; z <= maxZ - clear + 1e-6; z += EYE_NUDGE) {
        const d = Math.hypot(x - start.x, z - start.z);
        if (d < bestD && !blocked({ x, z }, clear)) {
          best = { x, z };
          bestD = d;
        }
      }
    }
    if (best) {
      Object.assign(spot, best);
      break;
    }
  }
  let lookH = LOOK_H;
  if (SMALL_KINDS.has(room.kind)) {
    const aim = fixturesCentre(floor, room);
    if (aim) {
      far = aim;
      lookH = SMALL_LOOK_H;
      for (const clear of EYE_CLEAR_STEPS) {
        let best = null;
        let bestD = -1;
        for (let x = minX + clear; x <= maxX - clear + 1e-6; x += EYE_NUDGE) {
          for (let z = minZ + clear; z <= maxZ - clear + 1e-6; z += EYE_NUDGE) {
            const d = Math.hypot(x - aim.x, z - aim.z);
            if (d > bestD && !blocked({ x, z }, clear)) {
              best = { x, z };
              bestD = d;
            }
          }
        }
        if (best) {
          Object.assign(spot, best);
          break;
        }
      }
    } else {
      far = corners.reduce((a, c) => (Math.hypot(c.x - spot.x, c.z - spot.z) > Math.hypot(a.x - spot.x, a.z - spot.z) ? c : a));
    }
  }
  const floorY = FLOOR_TOP + roomFloorY(room, { drop: ENTRY_DROP });
  return { level, room, rect: { minX, maxX, minZ, maxZ }, spot, far, floorY, lookH, fov: null, leaves: [] };
}

/**
 * The doors and openings on the four edges of a room, not the front door. n points from the wall
 * line into the room; beyond is the room on the other side. score ranks them as the main door: one
 * into a room that is not a wet room or closet beats one into a wet room, then the wider wins.
 * @param {import('./data.js').Floor} floor
 * @param {import('./data.js').Room} room
 */
function edgeDoors(floor, room) {
  const list = [];
  for (const [index, door] of floor.doors.entries()) {
    if (door.kind === 'entry') continue;
    const h = door.wall === 'h';
    const [lo, hi] = h ? [room.x, room.x + room.w] : [room.z, room.z + room.d];
    const mid = (door.from + door.to) / 2;
    if (mid <= lo || mid >= hi) continue;
    const [a, b] = h ? [room.z, room.z + room.d] : [room.x, room.x + room.w];
    const n = Math.abs(door.at - a) < 1e-3 ? 1 : Math.abs(door.at - b) < 1e-3 ? -1 : 0;
    if (!n) continue;
    const beyond = h ? roomAt(floor, mid, door.at - n * 0.02) : roomAt(floor, door.at - n * 0.02, mid);
    const score = (beyond && !PRIVATE_KINDS.has(beyond.kind) ? 100 : 0) + (door.to - door.from);
    list.push({ index, door, n, mid, h, score });
  }
  return list;
}

/**
 * Standing in the room's main doorway, facing across the room; null when no spot on the door's
 * centre line is clear.
 * @param {import('./home.js').Home['floors'][number]} level
 * @param {import('./data.js').Room} room
 * @param {Rect} rect the room inside its walls
 */
function doorwayStance(level, room, rect) {
  const floor = level.floor;
  const edges = edgeDoors(floor, room);
  const main = edges.reduce((best, e) => (!best || e.score > best.score ? e : best), null);
  if (!main) return null;
  const { door, n, mid, h } = main;
  // The main door's leaf, and any other leaf of this room that swings into it, would stand in the
  // picture: they are hidden. Leaves in other rooms stay.
  const leaves = edges
    .filter((e) => e === main || (e.door.kind === 'door' && doorSwing(floor, e.door).side === e.n))
    .map((e) => e.index);
  const pad = (r, by) => ({ minX: r.minX - by, maxX: r.maxX + by, minZ: r.minZ - by, maxZ: r.maxZ + by });
  const obstacles = floor.fixtures.map((f) => pad({ minX: f.x, maxX: f.x + f.w, minZ: f.z, maxZ: f.z + f.d }, DOORWAY_CLEAR));
  for (const [i, other] of floor.doors.entries()) {
    if (leaves.includes(i) || (other.kind !== 'door' && other.kind !== 'entry')) continue;
    obstacles.push(pad(openLeaf(other, doorSwing(floor, other), 2 * ROOM_INSET).rect, DOORWAY_CLEAR / 2));
  }
  const clear = (p) => !obstacles.some((r) => p.x >= r.minX && p.x <= r.maxX && p.z >= r.minZ && p.z <= r.maxZ);
  const at = (t) => (h ? { x: mid, z: door.at + n * t } : { x: door.at + n * t, z: mid });
  const offset = DOORWAY_OFFSETS.find((t) => clear(at(t)));
  if (offset === undefined) return null;
  const spot = at(offset);
  const midRoom = { x: (rect.minX + rect.maxX) / 2, z: (rect.minZ + rect.maxZ) / 2 };
  // The middle of the wall across from the door.
  const far = h ? { x: midRoom.x, z: n > 0 ? rect.maxZ : rect.minZ } : { x: n > 0 ? rect.maxX : rect.minX, z: midRoom.z };
  const dist = Math.hypot(far.x - spot.x, far.z - spot.z);
  const pitch = THREE.MathUtils.clamp(Math.atan2(DOORWAY_LOOK_H - EYE_H, dist), DOORWAY_PITCH_MIN, DOORWAY_PITCH_MAX);
  const lookH = EYE_H + Math.tan(pitch) * dist;
  const floorY = FLOOR_TOP + roomFloorY(room, { drop: ENTRY_DROP });
  return { level, room, rect, spot, far, floorY, lookH, fov: DOORWAY_FOV, leaves };
}

/**
 * Middle of the fixtures standing in the room (stairs aside), or null when it has none.
 * @param {import('./data.js').Floor} floor
 * @param {import('./data.js').Room} room
 * @returns {{ x: number, z: number } | null}
 */
function fixturesCentre(floor, room) {
  const own = floor.fixtures.filter((f) => {
    const cx = f.x + f.w / 2;
    const cz = f.z + f.d / 2;
    return f.kind !== 'stairs' && cx > room.x && cx < room.x + room.w && cz > room.z && cz < room.z + room.d;
  });
  if (!own.length) return null;
  return {
    x: own.reduce((sum, f) => sum + f.x + f.w / 2, 0) / own.length,
    z: own.reduce((sum, f) => sum + f.z + f.d / 2, 0) / own.length,
  };
}

/**
 * Centre of the room's largest window, by glass area, on the room's own walls.
 * @param {import('./data.js').Floor} floor
 * @param {import('./data.js').Room} room
 * @returns {{ x: number, z: number } | null}
 */
function largestWindow(floor, room) {
  let best = null;
  let bestArea = 0;
  for (const win of floor.windows) {
    const h = win.wall === 'h';
    const [lo, hi] = h ? [room.x, room.x + room.w] : [room.z, room.z + room.d];
    const [a, b] = h ? [room.z, room.z + room.d] : [room.x, room.x + room.w];
    if (Math.abs(win.at - a) > 1e-3 && Math.abs(win.at - b) > 1e-3) continue;
    const from = Math.max(win.from, lo);
    const to = Math.min(win.to, hi);
    const area = (to - from) * (win.head - win.sill);
    if (to - from < 0.1 || area <= bestArea) continue;
    bestArea = area;
    const mid = (from + to) / 2;
    best = h ? { x: mid, z: win.at } : { x: win.at, z: mid };
  }
  return best;
}
