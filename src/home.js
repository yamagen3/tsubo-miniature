// Home model: lot or slab, floors of rooms with walls, balcony, tsubo grid, and the figures inside.
import * as THREE from 'three';
import { ROOM_KINDS, TSUBO_SIDE, housingFloorAreaM2 } from './data.js';
import { FIGURE_GAP, packFigures, rowInFront } from './layout.js';
import { DOOR_H, addFittings, roomFloorY, roomsBeside } from './fixtures.js';
import { scatterFigures } from './scatter.js';
import {
  PLATE_TOP,
  PLATE_Y,
  createBatch,
  disposeOwned,
  footprints,
  makeLabel,
  makeTextLabel,
  metricLabel,
  roundedBox,
  roundedPlate,
  syncSlots,
} from './parts.js';

const FLOOR_THICK = 0.04;
const FLOOR_LIFT = 0.002;
/** 上がり框: the 玄関 floor sits this far below the other rooms. */
export const ENTRY_DROP = 0.12;
export const FLOOR_TOP = FLOOR_LIFT + ENTRY_DROP + FLOOR_THICK;
/** Bottom of the floor slabs, measured from FLOOR_TOP like everything in a floor batch. */
const SLAB_BASE = FLOOR_LIFT - FLOOR_TOP;
/** Camera-side exterior walls are cut to this height; interior walls are opaque up to it, glass above. */
const WAIST_H = 0.9;
const WALL_T = 0.1;
export const ROOM_INSET = WALL_T / 2;
const EXPLODE_Y = 3.2;
const SLAB_H = 0.3;
const SLAB_MARGIN = 0.18;
const BALCONY_THICK = 0.03;
const RAIL_H = 1.1;
const RAIL_T = 0.05;
/** Cross-section of the ceiling outline and the ceiling-height marker. */
const LINE_T = 0.025;
const MARKER_INSET = 0.18;
const TICK_LEN = 0.24;
/** The 天井高 label's left edge sits this fraction of its width right of the marker line. */
const MARKER_LABEL_GAP = 0.1;
/** Exterior sides facing the camera, per azimuthQuarter. */
const CUT_SIDES = ['es', 'en', 'wn', 'ws'];
/** Floor batch buckets that neither cast nor receive shadows. */
const SHADOWLESS = new Set(['glass', 'pane', 'ceilingLine']);

/**
 * @typedef {{
 *   grass: THREE.Material, slab: THREE.Material, wall: THREE.Material, balcony: THREE.Material,
 *   ceiling: THREE.Material,
 *   rail: THREE.Material, glass: THREE.Material, ceilingLine: THREE.Material, marker: THREE.Material,
 *   pane: THREE.Material, wood: THREE.Material, entryDoor: THREE.Material, fixture: THREE.Material,
 *   water: THREE.Material, mirror: THREE.Material, counter: THREE.Material, burner: THREE.Material,
 *   dark: THREE.Material, rooms: Record<string, THREE.Material>,
 * }} HomeMaterials
 * Exterior wall side, by its outward face: n is z = 0 (back), s is z = d (front), w is x = 0, e is x = w.
 * @typedef {'n' | 's' | 'w' | 'e'} Side
 * One floor's exterior side above the waist (walls, windows, door leaf), swapped for a ceiling
 * outline while the side faces the camera.
 * @typedef {{ side: Side, upper: THREE.Object3D, outline: THREE.Object3D }} ExteriorWall
 * @typedef {import('./fixtures.js').Rect} Rect
 * Area label that setCutaway keeps on the corner nearest the camera, at x = ±x and z = back or
 * front (group coordinates, centred on x).
 * @typedef {{ label: THREE.Object3D, x: number, back: number, front: number }} NearLabel
 * @typedef {{
 *   housingId: string,
 *   group: THREE.Group,
 *   floors: {
 *     group: THREE.Group, floor: import('./data.js').Floor, grid: THREE.Group | null,
 *     blocked: Rect[], glass: THREE.Mesh[], leaves: Map<number, THREE.Mesh[]>, ceiling: THREE.Mesh,
 *   }[],
 *   exterior: ExteriorWall[],
 *   interior: boolean,
 *   ceilingH: number,
 *   marker: THREE.Group,
 *   nearLabels: NearLabel[],
 *   cut: number,
 *   showGrid: boolean | null,
 *   slots: import('./parts.js').Slot[],
 *   figureRoom: Rect,
 *   figureBlocked: Rect[],
 *   figureOrigin: { x: number, y: number, z: number },
 *   frontZ: number,
 * }} Home
 * figureRoom: floor of the room the figures stand in, inside its walls, in 1F floor coordinates.
 * figureBlocked: fixtures and door leaves there. figureOrigin: 1F floor origin in home coordinates.
 * floors[].blocked: fixture and door leaf footprints of that floor, floor-local. glass: its frosted
 * interior wall uppers. ceiling: plane at ceilingH, shown in first person. interior: whether
 * setInterior closed the rooms up for first person.
 */

/**
 * @param {import('./data.js').Housing} housing
 * @param {HomeMaterials} mats
 * @returns {Home}
 */
export function buildHome(housing, mats) {
  const group = new THREE.Group();
  const floor1 = housing.floors[0];
  // リビングに集合: figures gather in the ground floor's living room, the largest room when it has none.
  const living = floor1.rooms.filter((room) => room.kind === 'living');
  const pool = living.length ? living : floor1.rooms;
  let largest = pool[0];
  for (const room of pool) {
    if (room.w * room.d > largest.w * largest.d) largest = room;
  }
  let floorY = 0;
  let frontZ = floor1.d / 2;
  /** @type {NearLabel[]} */
  const nearLabels = [];

  if (housing.kind === 'house') {
    const side = Math.sqrt(housing.landM2);
    const land = new THREE.Mesh(roundedPlate(side), mats.grass);
    land.position.y = PLATE_Y;
    land.castShadow = true;
    land.receiveShadow = true;
    group.add(land);
    const landLabel = makeLabel(metricLabel('敷地', housing.landM2));
    // Near corner of the lot, toward the camera: clear of the house and its 延床 label.
    landLabel.position.y = PLATE_TOP;
    group.add(landLabel);
    nearLabels.push({ label: landLabel, x: side / 2, back: -side / 2, front: side / 2 });
    floorY = PLATE_TOP;
    frontZ = side / 2;
  } else {
    const balconyD = floor1.balconyD ?? 0;
    const slab = new THREE.Mesh(
      roundedBox(floor1.w + SLAB_MARGIN * 2, SLAB_H, floor1.d + balconyD + SLAB_MARGIN * 2),
      mats.slab,
    );
    slab.position.set(0, SLAB_H / 2, balconyD / 2);
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);
    floorY = SLAB_H;
    frontZ = floor1.d / 2 + balconyD + SLAB_MARGIN;
  }

  /** @type {ExteriorWall[]} */
  const exterior = [];
  /** @type {Rect[]} */
  let figureBlocked = [];
  const floors = housing.floors.map((floor, index) => {
    const y = floorY + (housing.kind === 'house' ? index * EXPLODE_Y : 0);
    const explodeZ = housing.kind === 'house' ? -index * (floor.d + 0.5) : 0;
    const below = index > 0 ? housing.floors[index - 1] : null;
    const figureRoom = index === 0 ? largest : null;
    const built = buildFloor(floor, below, y, housing.ceilingH, mats, figureRoom, exterior);
    if (index === 0) figureBlocked = built.blocked;
    built.group.position.z += explodeZ;
    group.add(built.group);
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(floor.w, floor.d), mats.ceiling);
    // Faces down, just under the wall tops.
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(floor.w / 2, FLOOR_TOP + housing.ceilingH - 0.002, floor.d / 2);
    ceiling.visible = false;
    built.group.add(ceiling);
    return {
      group: built.group,
      floor,
      grid: /** @type {THREE.Group | null} */ (null),
      blocked: built.blocked,
      glass: built.glass,
      leaves: built.leaves,
      ceiling,
    };
  });
  const marker = ceilingMarker(housing.ceilingH, mats.marker);
  floors[0].group.add(marker);

  const areaLabel = makeLabel(metricLabel('延床', housingFloorAreaM2(housing)));
  group.add(areaLabel);
  if (housing.kind === 'house') {
    areaLabel.position.y = floorY;
    nearLabels.push({ label: areaLabel, x: floor1.w / 2, back: -floor1.d / 2, front: floor1.d / 2 });
  } else {
    nearLabels.push({ label: areaLabel, x: floor1.w / 2 + SLAB_MARGIN, back: -floor1.d / 2 - SLAB_MARGIN, front: frontZ });
  }

  /** @type {Home} */
  const home = {
    housingId: housing.id,
    group,
    floors,
    exterior,
    interior: false,
    ceilingH: housing.ceilingH,
    marker,
    nearLabels,
    cut: -1,
    showGrid: null,
    slots: [],
    figureRoom: {
      minX: largest.x + ROOM_INSET,
      maxX: largest.x + largest.w - ROOM_INSET,
      minZ: largest.z + ROOM_INSET,
      maxZ: largest.z + largest.d - ROOM_INSET,
    },
    figureBlocked,
    figureOrigin: { x: -floor1.w / 2, y: floorY + FLOOR_TOP, z: -floor1.d / 2 },
    frontZ,
  };
  setCutaway(home, 0);
  return home;
}

/**
 * Room floors, walls with their openings, fittings and fixtures, merged into one mesh per
 * material (DESIGN.md「見取り図に忠実な模型」), plus the room labels and the balcony.
 * @param {import('./data.js').Floor} floor
 * @param {import('./data.js').Floor | null} below floor under this one; its stairs open a stairwell here
 * @param {number} y
 * @param {number} ceilingH
 * @param {HomeMaterials} mats
 * @param {import('./data.js').Room | null} figureRoom room the figures are packed into, centred
 * @param {ExteriorWall[]} exterior collects this floor's exterior sides for setCutaway
 * @returns {{ group: THREE.Group, blocked: Rect[], glass: THREE.Mesh[], leaves: Map<number, THREE.Mesh[]> }}
 * blocked: fixture and door leaf footprints. glass: the frosted interior wall uppers. leaves: the
 * meshes of each hinged door leaf, by index in floor.doors.
 */
function buildFloor(floor, below, y, ceilingH, mats, figureRoom, exterior) {
  const group = new THREE.Group();
  group.position.set(-floor.w / 2, y, -floor.d / 2);
  const batch = createBatch();
  /** @type {import('./fixtures.js').Frame} */
  const frame = {
    wallT: WALL_T,
    waist: WAIST_H,
    drop: ENTRY_DROP,
    base: SLAB_BASE,
    ceilingH,
    sideOf: (axis, at) => exteriorSide({ axis, fixed: at }, floor),
  };
  for (const room of floor.rooms) {
    const kind = ROOM_KINDS[room.kind];
    if (!kind) throw new Error(`Unknown room kind: ${room.kind}`);
    // Over a flight below, the stairwell is open: addFittings draws the well instead.
    if (!(below && room.kind === 'stairs')) {
      const top = roomFloorY(room, frame);
      batch.box(`slab:${room.kind}`, room.x + room.w / 2, room.z + room.d / 2, room.w, room.d, SLAB_BASE, top);
    }
    if (!kind.label) continue;
    const label = makeTextLabel(room.name, kind.label === 'minor');
    // The figure room's label sits toward the front, clear of the figures centred in the room.
    // A stair label marks the foot of the flight, clear of the small rooms beside its upper end.
    const along = room === figureRoom ? 0.8 : room.kind === 'stairs' ? 0.75 : 0.5;
    const prefer = new THREE.Vector3(room.x + room.w / 2, FLOOR_TOP + 0.16, room.z + room.d * along);
    label.position.copy(prefer);
    label.userData.spots = labelSpots(room, prefer);
    label.userData.minor = kind.label === 'minor';
    label.userData.area = room.w * room.d;
    group.add(label);
  }
  for (const edge of wallEdges(floor.rooms)) {
    addWall(batch, edge, exteriorSide(edge, floor), openingsOn(edge, floor, frame), ceilingH);
  }
  const blocked = addFittings(batch, floor, below, frame);
  const { glass, leaves } = addBatchMeshes(group, batch, mats, exterior);
  if (floor.balconyD) addBalcony(group, floor, mats);
  return { group, blocked, glass, leaves };
}

/**
 * One mesh per bucket. Buckets named "<side>/<name>" belong to an exterior side: they go in its
 * upper group, or, for the ceiling line, become the ceiling outline setCutaway shows instead.
 * @param {THREE.Group} group
 * @param {import('./parts.js').Batch} batch
 * @param {HomeMaterials} mats
 * @param {ExteriorWall[]} exterior
 * @returns {{ glass: THREE.Mesh[], leaves: Map<number, THREE.Mesh[]> }} the frosted glass meshes, and
 * the meshes of each hinged door's leaf by its index in floor.doors
 */
function addBatchMeshes(group, batch, mats, exterior) {
  /** @type {Map<string, ExteriorWall>} */
  const sides = new Map();
  /** @type {THREE.Mesh[]} */
  const glass = [];
  /** @type {Map<number, THREE.Mesh[]>} */
  const leaves = new Map();
  for (const [key, geometry] of batch.merge()) {
    const [side, tagged] = key.includes('/') ? key.split('/') : [null, key];
    // A hinged door leaf's bucket is `<material>@<door index>`.
    const [name, doorIndex] = tagged.split('@');
    const material = name.startsWith('slab:') ? mats.rooms[name.slice(5)] : mats[name];
    if (!material) throw new Error(`No material for ${key}`);
    const mesh = new THREE.Mesh(geometry, material);
    if (doorIndex !== undefined) {
      const list = leaves.get(Number(doorIndex)) ?? [];
      list.push(mesh);
      leaves.set(Number(doorIndex), list);
    }
    mesh.position.y = FLOOR_TOP;
    mesh.castShadow = !SHADOWLESS.has(name) && name !== 'dark';
    mesh.receiveShadow = !SHADOWLESS.has(name);
    if (!side) {
      if (name === 'glass') glass.push(mesh);
      group.add(mesh);
      continue;
    }
    let wall = sides.get(side);
    if (!wall) {
      wall = { side: /** @type {Side} */ (side), upper: new THREE.Group(), outline: new THREE.Group() };
      wall.outline.visible = false;
      group.add(wall.upper, wall.outline);
      sides.set(side, wall);
      exterior.push(wall);
    }
    (name === 'ceilingLine' ? wall.outline : wall.upper).add(mesh);
  }
  return { glass, leaves };
}

/**
 * Vertical spans cut out of a wall line: the whole height for `open`, floor to door head for
 * doors, sill to head for windows.
 * @param {{ axis: 'h' | 'v', fixed: number, start: number, end: number }} edge
 * @param {import('./data.js').Floor} floor
 * @param {import('./fixtures.js').Frame} frame
 * @returns {{ from: number, to: number, y0: number, y1: number }[]}
 */
function openingsOn(edge, floor, frame) {
  const onLine = (o) => o.wall === edge.axis && Math.abs(o.at - edge.fixed) < 1e-3 && o.to > edge.start && o.from < edge.end;
  const cuts = [];
  for (const door of floor.doors) {
    if (!onLine(door)) continue;
    if (door.kind === 'open') {
      cuts.push({ from: door.from, to: door.to, y0: -Infinity, y1: Infinity });
      continue;
    }
    const [low, high] = roomsBeside(floor.rooms, door);
    const y0 = Math.min(roomFloorY(low, frame), roomFloorY(high, frame));
    cuts.push({ from: door.from, to: door.to, y0, y1: DOOR_H });
  }
  for (const win of floor.windows) {
    if (onLine(win)) cuts.push({ from: win.from, to: win.to, y0: win.sill, y1: win.head });
  }
  return cuts;
}

/**
 * Opaque waist-high wall, topped up to the ceiling with frosted glass (interior) or with an
 * opaque upper that setCutaway swaps for a ceiling outline (exterior), with the openings cut out.
 * @param {import('./parts.js').Batch} batch
 * @param {{ axis: 'h' | 'v', fixed: number, start: number, end: number }} edge
 * @param {Side | null} side
 * @param {{ from: number, to: number, y0: number, y1: number }[]} cuts
 * @param {number} ceilingH
 */
function addWall(batch, edge, side, cuts, ceilingH) {
  const h = edge.axis === 'h';
  // Walls along x run through both corners and walls along z stop at their faces, so no two boxes
  // share a corner face. Of the two exterior sides left standing by the cutaway, or by first person,
  // one is always along x, which keeps every corner filled.
  const bands = [
    { y0: SLAB_BASE, y1: WAIST_H, key: 'wall', through: h },
    side
      ? { y0: WAIST_H, y1: ceilingH, key: `${side}/wall`, through: h }
      : { y0: WAIST_H, y1: ceilingH, key: 'glass', through: h },
  ];
  const stops = [edge.start, edge.end];
  for (const cut of cuts) stops.push(Math.max(cut.from, edge.start), Math.min(cut.to, edge.end));
  stops.sort((a, b) => a - b);
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (b - a < 1e-4) continue;
    const mid = (a + b) / 2;
    const here = cuts.filter((cut) => cut.from <= mid && cut.to >= mid);
    for (const band of bands) {
      // Only the ends of the whole run meet crossing walls.
      const trim = band.through ? -WALL_T / 2 : WALL_T / 2 + 0.001;
      const s0 = Math.abs(a - edge.start) < 1e-6 ? a + trim : a;
      const s1 = Math.abs(b - edge.end) < 1e-6 ? b - trim : b;
      if (s1 - s0 < 0.005) continue;
      for (const [y0, y1] of solidSpans(band.y0, band.y1, here)) {
        alongWall(batch, band.key, edge, s0, s1, y0, y1, WALL_T);
      }
    }
  }
  if (side) {
    alongWall(batch, `${side}/ceilingLine`, edge, edge.start - WALL_T / 2, edge.end + WALL_T / 2, ceilingH - LINE_T / 2, ceilingH + LINE_T / 2, LINE_T);
  }
}

/** Parts of y0..y1 that no cut covers. */
function solidSpans(y0, y1, cuts) {
  let spans = [[y0, y1]];
  for (const cut of cuts) {
    spans = spans.flatMap(([a, b]) => {
      if (cut.y1 <= a || cut.y0 >= b) return [[a, b]];
      const rest = [];
      if (cut.y0 > a) rest.push([a, cut.y0]);
      if (cut.y1 < b) rest.push([cut.y1, b]);
      return rest;
    });
  }
  return spans.filter(([a, b]) => b - a > 1e-4);
}

/** Box from s0 to s1 along a wall line, `thick` across, y measured from the floor top. */
function alongWall(batch, key, edge, s0, s1, y0, y1, thick) {
  if (edge.axis === 'h') batch.box(key, (s0 + s1) / 2, edge.fixed, s1 - s0, thick, y0, y1);
  else batch.box(key, edge.fixed, (s0 + s1) / 2, thick, s1 - s0, y0, y1);
}

/** @param {{ axis: 'h' | 'v', fixed: number }} edge @param {import('./data.js').Floor} floor @returns {Side | null} */
function exteriorSide(edge, floor) {
  const at = (value) => Math.abs(edge.fixed - value) < 1e-3;
  if (edge.axis === 'h') return at(0) ? 'n' : at(floor.d) ? 's' : null;
  return at(0) ? 'w' : at(floor.w) ? 'e' : null;
}

/**
 * Camera azimuth quarter: 0 for the default camera on +X/+Z, then one per quarter turn of
 * spherical theta about +Y: 1 on +X/-Z, 2 on -X/-Z, 3 on -X/+Z.
 * @param {number} dx camera x minus orbit target x
 * @param {number} dz camera z minus orbit target z
 */
export function azimuthQuarter(dx, dz) {
  if (dx >= 0) return dz >= 0 ? 0 : 1;
  return dz >= 0 ? 3 : 2;
}

/**
 * Cuts the exterior walls whose outward face looks toward the camera, moves the ceiling marker
 * into the back corner where the two full walls meet, and the area labels to the near corner.
 * Does nothing for the same quarter.
 * @param {Home} home
 * @param {number} quarter azimuthQuarter of the camera
 * @returns {boolean} whether anything changed
 */
export function setCutaway(home, quarter) {
  if (home.interior || quarter === home.cut) return false;
  home.cut = quarter;
  const cut = CUT_SIDES[quarter];
  for (const wall of home.exterior) {
    const open = cut.includes(wall.side);
    wall.upper.visible = !open;
    wall.outline.visible = open;
  }
  const { w, d } = home.floors[0].floor;
  home.marker.position.set(cut.includes('w') ? w : 0, 0, cut.includes('n') ? d : 0);
  home.marker.rotation.y = (quarter * Math.PI) / 2;
  for (const near of home.nearLabels) {
    near.label.position.x = cut.includes('e') ? near.x : -near.x;
    near.label.position.z = cut.includes('s') ? near.front : near.back;
  }
  return true;
}

/**
 * Dimension line in an inside corner: a vertical accent line with ticks at the floor and the
 * ceiling, and the 天井高 label beside it halfway up. Built for the x = 0, z = 0 corner;
 * setCutaway moves and turns it into the corner at the back of the view. Floor-local.
 * @param {number} ceilingH
 * @param {THREE.Material} material
 */
function ceilingMarker(ceilingH, material) {
  const group = new THREE.Group();
  const at = WALL_T / 2 + MARKER_INSET;
  const post = new THREE.Mesh(new THREE.BoxGeometry(LINE_T, ceilingH, LINE_T), material);
  post.position.set(at, FLOOR_TOP + ceilingH / 2, at);
  group.add(post);
  for (const y of [LINE_T / 2, ceilingH]) {
    const tick = new THREE.Mesh(new THREE.BoxGeometry(TICK_LEN, LINE_T, LINE_T), material);
    tick.position.set(at, FLOOR_TOP + y, at);
    // Across the corner diagonal, so the tick reads horizontal from the default camera.
    tick.rotation.y = Math.PI / 4;
    group.add(tick);
  }
  const label = makeTextLabel(`天井高 ${ceilingH.toFixed(1)}m`);
  label.position.set(at, FLOOR_TOP + ceilingH / 2, at);
  label.center.set(-MARKER_LABEL_GAP, 0.5);
  // labels.js may slide it along the line or flip it to the line's left when rooms crowd it.
  // Placed first, so room labels make way for it in its usual spot when they can.
  label.userData.spots = [0.5, 0.72, 0.28].map((f) => new THREE.Vector3(at, FLOOR_TOP + ceilingH * f, at));
  label.userData.centers = [new THREE.Vector2(-MARKER_LABEL_GAP, 0.5), new THREE.Vector2(1 + MARKER_LABEL_GAP, 0.5)];
  label.userData.minor = false;
  label.userData.area = Infinity;
  group.add(label);
  return group;
}

/**
 * Anchor candidates inside a room, floor-local: the preferred spot, then a 5×5 grid nearest-first.
 * @param {import('./data.js').Room} room
 * @param {THREE.Vector3} prefer
 */
function labelSpots(room, prefer) {
  const grid = [];
  for (const fx of [0.15, 0.325, 0.5, 0.675, 0.85]) {
    for (const fz of [0.15, 0.325, 0.5, 0.675, 0.85]) {
      const spot = new THREE.Vector3(room.x + room.w * fx, prefer.y, room.z + room.d * fz);
      if (spot.distanceToSquared(prefer) > 1e-8) grid.push(spot);
    }
  }
  grid.sort((a, b) => a.distanceToSquared(prefer) - b.distanceToSquared(prefer));
  return [prefer.clone(), ...grid];
}

/**
 * Deck along the front edge (z = floor.d), railed on its three open sides, flush with the
 * exterior wall faces. Floor-local coordinates.
 */
function addBalcony(group, floor, mats) {
  const depth = floor.balconyD;
  const outerW = floor.w + WALL_T;
  const z0 = floor.d + WALL_T / 2;
  const z1 = floor.d + depth;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(outerW, BALCONY_THICK, depth), mats.balcony);
  deck.position.set(floor.w / 2, FLOOR_LIFT + BALCONY_THICK / 2, floor.d + depth / 2);
  deck.receiveShadow = true;
  group.add(deck);

  const railY = FLOOR_LIFT + BALCONY_THICK + RAIL_H / 2;
  const sideD = Math.max(z1 - RAIL_T - z0, 0.02);
  const sideZ = z0 + sideD / 2;
  const rails = [
    { x: floor.w / 2, z: z1 - RAIL_T / 2, w: outerW, d: RAIL_T },
    { x: -WALL_T / 2 + RAIL_T / 2, z: sideZ, w: RAIL_T, d: sideD },
    { x: floor.w + WALL_T / 2 - RAIL_T / 2, z: sideZ, w: RAIL_T, d: sideD },
  ];
  for (const rail of rails) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(rail.w, RAIL_H, rail.d), mats.rail);
    mesh.position.set(rail.x, railY, rail.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}

function wallEdges(rooms) {
  /** @type {Map<string, { axis: 'h' | 'v', fixed: number, ranges: number[][] }>} */
  const groups = new Map();
  const add = (axis, fixed, a, b) => {
    const start = Math.min(a, b);
    const end = Math.max(a, b);
    const key = `${axis}|${Math.round(fixed * 1000)}`;
    let group = groups.get(key);
    if (!group) {
      group = { axis, fixed, ranges: [] };
      groups.set(key, group);
    }
    group.ranges.push([start, end]);
  };
  for (const room of rooms) {
    add('h', room.z, room.x, room.x + room.w);
    add('h', room.z + room.d, room.x, room.x + room.w);
    add('v', room.x, room.z, room.z + room.d);
    add('v', room.x + room.w, room.z, room.z + room.d);
  }
  /** @type {{ axis: 'h' | 'v', fixed: number, start: number, end: number }[]} */
  const edges = [];
  for (const group of groups.values()) {
    const ranges = group.ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let [start, end] = ranges[0];
    for (let i = 1; i < ranges.length; i++) {
      const [nextStart, nextEnd] = ranges[i];
      if (nextStart <= end + 1e-3) end = Math.max(end, nextEnd);
      else {
        edges.push({ axis: group.axis, fixed: group.fixed, start, end });
        start = nextStart;
        end = nextEnd;
      }
    }
    edges.push({ axis: group.axis, fixed: group.fixed, start, end });
  }
  return edges;
}

/**
 * @param {Home} home
 * @param {boolean} on
 * @param {THREE.Material} material
 */
export function setGrid(home, on, material) {
  for (const floor of home.floors) {
    if (floor.grid) {
      disposeOwned(floor.grid);
      floor.grid.removeFromParent();
      floor.grid = null;
    }
    if (!on) continue;
    floor.grid = buildGrid(floor.floor, material);
    floor.grid.visible = !home.interior;
    floor.group.add(floor.grid);
  }
}

/** One-tsubo lines from the floor origin, stopping short of the far exterior walls. */
function buildGrid(floor, material) {
  const group = new THREE.Group();
  const y = FLOOR_TOP + 0.01;
  for (let x = TSUBO_SIDE; x < floor.w - ROOM_INSET - 1e-3; x += TSUBO_SIDE) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.004, floor.d), material);
    line.position.set(x, y, floor.d / 2);
    group.add(line);
  }
  for (let z = TSUBO_SIDE; z < floor.d - ROOM_INSET - 1e-3; z += TSUBO_SIDE) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(floor.w, 0.004, 0.028), material);
    line.position.set(floor.w / 2, y + 0.001, z);
    group.add(line);
  }
  return group;
}

/**
 * The room itself when nothing stands in it, else the parts of it left beside the obstacles:
 * each obstacle in the way splits the rect into the strips on its four sides.
 * @param {Rect} room
 * @param {Rect[]} blocked
 * @returns {Rect[]}
 */
export function clearRects(room, blocked) {
  const hit = blocked.find((o) => o.minX < room.maxX && o.maxX > room.minX && o.minZ < room.maxZ && o.maxZ > room.minZ);
  if (!hit) return [room];
  const strips = [
    { ...room, maxX: hit.minX },
    { ...room, minX: hit.maxX },
    { ...room, maxZ: hit.minZ },
    { ...room, minZ: hit.maxZ },
  ].filter((r) => r.maxX - r.minX > 0.05 && r.maxZ - r.minZ > 0.05);
  const rest = blocked.filter((o) => o !== hit);
  const out = strips.flatMap((strip) => clearRects(strip, rest));
  return out.length ? out : [room];
}

/**
 * Stands the figures in the home. 'gather' (リビングに集合) packs them into the part of the figure
 * room clear of fixtures and door leaves that holds the most of them. 'scatter' (部屋に散らばる)
 * spreads them over the rooms by scatter.js's room patterns. Either way, any that find no
 * space stand in a row in front of the home.
 * @param {Home} home
 * @param {string[]} ids
 * @param {(group: THREE.Object3D) => void} onRemove
 * @param {import('./data.js').Placement} placement
 * @param {number} dress 小物パターン for the adults
 * @returns {THREE.Object3D[]} figures created by this call
 */
export function placeHomeFigures(home, ids, onRemove, placement, dress) {
  const list = footprints(ids);
  /** @type {{ x: number, y: number, z: number, yaw: number }[]} */
  const spots = new Array(ids.length);
  /** @type {number[]} */
  let homeless = [];
  if (placement.mode === 'scatter') {
    const found = scatterFigures(
      home.floors.map((level) => level.floor),
      home.floors.map((level) => level.blocked),
      ids,
      list,
      placement.seed,
      ROOM_INSET,
    );
    found.forEach((spot, index) => {
      if (!spot) {
        homeless.push(index);
        return;
      }
      const origin = home.floors[spot.floor].group.position;
      spots[index] = {
        x: origin.x + spot.x,
        y: origin.y + FLOOR_TOP + roomFloorY(spot.room, { drop: ENTRY_DROP }),
        z: origin.z + spot.z,
        yaw: spot.yaw,
      };
    });
  } else {
    const { rect, packed } = packBest(list, clearRects(home.figureRoom, home.figureBlocked));
    for (const spot of packed.placed) {
      spots[spot.index] = {
        x: home.figureOrigin.x + rect.minX + spot.x,
        y: home.figureOrigin.y,
        z: home.figureOrigin.z + rect.minZ + spot.z,
        yaw: 0,
      };
    }
    homeless = packed.overflow.map((spot) => spot.index);
  }
  if (homeless.length) {
    const row = rowInFront(homeless.map((index) => list[index]), 0, home.frontZ);
    homeless.forEach((index, i) => {
      spots[index] = { x: row[i].x, y: 0, z: row[i].z, yaw: 0 };
    });
  }
  const synced = syncSlots(home.slots, home.group, ids, spots, onRemove, dress);
  home.slots = synced.slots;
  // Also undoes placeEyeFigures turning them toward the eye.
  home.slots.forEach((slot, index) => {
    slot.group.rotation.y = spots[index].yaw;
  });
  return synced.born;
}

/**
 * The rect, of those given, that packs the most figures; ties go to the larger rect.
 * @param {import('./layout.js').Footprint[]} list
 * @param {Rect[]} rects
 * @param {number} [gap]
 * @returns {{ rect: Rect, packed: ReturnType<typeof packFigures> } | null}
 */
export function packBest(list, rects, gap = FIGURE_GAP) {
  let best = null;
  for (const rect of rects) {
    const size = { w: rect.maxX - rect.minX, d: rect.maxZ - rect.minZ };
    const packed = packFigures(list, size, gap);
    const area = size.w * size.d;
    if (!best || packed.placed.length > best.packed.placed.length || (packed.placed.length === best.packed.placed.length && area > best.area)) {
      best = { rect, packed, area };
    }
  }
  return best;
}
