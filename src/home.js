// Home model: lot or slab, floors of rooms with walls, balcony, tsubo grid, and the figures inside.
import * as THREE from 'three';
import { TSUBO_SIDE, housingFloorAreaM2 } from './data.js';
import { packFigures, rowInFront } from './layout.js';
import {
  PLATE_TOP,
  PLATE_Y,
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
const FLOOR_TOP = FLOOR_LIFT + FLOOR_THICK;
const WALL_H = 0.9;
const WALL_T = 0.1;
const ROOM_INSET = WALL_T / 2;
const EXPLODE_Y = 3.2;
const SLAB_H = 0.3;
const SLAB_MARGIN = 0.18;
const BALCONY_THICK = 0.03;
const RAIL_H = 0.9;
const RAIL_T = 0.05;

/**
 * Floor colour and label style per room kind (DESIGN.md「間取り v2」).
 * label: 'normal' | 'minor' (small, hidden on a narrow stage) | null (no label).
 * @type {Record<import('./data.js').RoomKind, { color: number, label: 'normal' | 'minor' | null }>}
 */
export const ROOM_KINDS = {
  living: { color: 0xefe1cc, label: 'normal' },
  kitchen: { color: 0xebe4d8, label: 'normal' },
  bed: { color: 0xf4ebde, label: 'normal' },
  wet: { color: 0xdce7ea, label: 'minor' },
  entry: { color: 0xd9d3ca, label: 'minor' },
  stairs: { color: 0xe3d6c2, label: 'minor' },
  hall: { color: 0xece3d4, label: null },
  storage: { color: 0xe2ddd6, label: null },
};

/**
 * @typedef {{
 *   grass: THREE.Material, slab: THREE.Material, wall: THREE.Material, balcony: THREE.Material,
 *   rail: THREE.Material, rooms: Record<string, THREE.Material>,
 * }} HomeMaterials
 * @typedef {{
 *   housingId: string,
 *   group: THREE.Group,
 *   floors: { group: THREE.Group, floor: import('./data.js').Floor, grid: THREE.Group | null }[],
 *   showGrid: boolean | null,
 *   slots: import('./parts.js').Slot[],
 *   packRect: { w: number, d: number },
 *   packOrigin: { x: number, y: number, z: number },
 *   frontZ: number,
 * }} Home
 */

/**
 * @param {import('./data.js').Housing} housing
 * @param {HomeMaterials} mats
 * @returns {Home}
 */
export function buildHome(housing, mats) {
  const group = new THREE.Group();
  const floor1 = housing.floors[0];
  // Figures stand in the largest room of the ground floor.
  let largest = floor1.rooms[0];
  for (const room of floor1.rooms) {
    if (room.w * room.d > largest.w * largest.d) largest = room;
  }
  let floorY = 0;
  let frontZ = floor1.d / 2;

  if (housing.kind === 'house') {
    const side = Math.sqrt(housing.landM2);
    const land = new THREE.Mesh(roundedPlate(side), mats.grass);
    land.position.y = PLATE_Y;
    land.castShadow = true;
    land.receiveShadow = true;
    group.add(land);
    const landLabel = makeLabel(metricLabel('敷地', housing.landM2));
    // Near corner of the lot, toward the camera: clear of the house and its 延床 label.
    landLabel.position.set(side / 2, PLATE_TOP, side / 2);
    group.add(landLabel);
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

  const floors = housing.floors.map((floor, index) => {
    const y = floorY + (housing.kind === 'house' ? index * EXPLODE_Y : 0);
    const explodeZ = housing.kind === 'house' ? -index * (floor.d + 0.5) : 0;
    const floorGroup = buildFloor(floor, y, mats, index === 0 ? largest : null);
    floorGroup.position.z += explodeZ;
    group.add(floorGroup);
    return { group: floorGroup, floor, grid: /** @type {THREE.Group | null} */ (null) };
  });

  const areaLabel = makeLabel(metricLabel('延床', housingFloorAreaM2(housing)));
  if (housing.kind === 'house') {
    areaLabel.position.set(floor1.w / 2, floorY, floor1.d / 2);
  } else {
    areaLabel.position.set(floor1.w / 2 + SLAB_MARGIN, 0, frontZ);
  }
  group.add(areaLabel);

  return {
    housingId: housing.id,
    group,
    floors,
    showGrid: null,
    slots: [],
    packRect: {
      w: Math.max(largest.w - ROOM_INSET * 2, 0.05),
      d: Math.max(largest.d - ROOM_INSET * 2, 0.05),
    },
    packOrigin: {
      x: -floor1.w / 2 + largest.x + ROOM_INSET,
      y: floorY + FLOOR_TOP,
      z: -floor1.d / 2 + largest.z + ROOM_INSET,
    },
    frontZ,
  };
}

/**
 * @param {import('./data.js').Floor} floor
 * @param {number} y
 * @param {HomeMaterials} mats
 * @param {import('./data.js').Room | null} figureRoom room the figures are packed into, centred
 */
function buildFloor(floor, y, mats, figureRoom) {
  const group = new THREE.Group();
  group.position.set(-floor.w / 2, y, -floor.d / 2);
  for (const room of floor.rooms) {
    const kind = ROOM_KINDS[room.kind];
    if (!kind) throw new Error(`Unknown room kind: ${room.kind}`);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(room.w, FLOOR_THICK, room.d), mats.rooms[room.kind]);
    slab.position.set(room.x + room.w / 2, FLOOR_LIFT + FLOOR_THICK / 2, room.z + room.d / 2);
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);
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
  for (const edge of wallEdges(floor.rooms)) group.add(wallMesh(edge, mats.wall));
  if (floor.balconyD) addBalcony(group, floor, mats);
  return group;
}

/**
 * Anchor candidates inside a room, floor-local: the preferred spot, then a 3×3 grid nearest-first.
 * @param {import('./data.js').Room} room
 * @param {THREE.Vector3} prefer
 */
function labelSpots(room, prefer) {
  const grid = [];
  for (const fx of [0.25, 0.5, 0.75]) {
    for (const fz of [0.2, 0.5, 0.8]) {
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

function wallMesh(edge, material) {
  const y = FLOOR_TOP + WALL_H / 2;
  let width;
  let depth;
  let x;
  let z;
  if (edge.axis === 'h') {
    width = edge.end - edge.start + WALL_T;
    depth = WALL_T;
    x = (edge.start + edge.end) / 2;
    z = edge.fixed;
  } else {
    const trim = WALL_T / 2 + 0.001;
    width = WALL_T;
    depth = Math.max(edge.end - edge.start - trim * 2, 0.02);
    x = edge.fixed;
    z = (edge.start + edge.end) / 2;
  }
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, WALL_H, depth), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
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
 * Packs the figures into the figure room; any that do not fit stand in a row in front of the home.
 * @param {Home} home
 * @param {string[]} ids
 * @param {(group: THREE.Object3D) => void} onRemove
 * @returns {THREE.Object3D[]} figures created by this call
 */
export function placeHomeFigures(home, ids, onRemove) {
  const list = footprints(ids);
  const packed = packFigures(list, home.packRect);
  const spots = new Array(ids.length);
  for (const spot of packed.placed) {
    spots[spot.index] = {
      x: home.packOrigin.x + spot.x,
      y: home.packOrigin.y,
      z: home.packOrigin.z + spot.z,
    };
  }
  if (packed.overflow.length) {
    const items = packed.overflow.map((spot) => list[spot.index]);
    const row = rowInFront(items, 0, home.frontZ);
    packed.overflow.forEach((spot, index) => {
      spots[spot.index] = { x: row[index].x, y: 0, z: row[index].z };
    });
  }
  const synced = syncSlots(home.slots, home.group, ids, spots, onRemove);
  home.slots = synced.slots;
  return synced.born;
}
