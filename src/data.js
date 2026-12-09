// Shared contract. All modules import units, subjects and housing from here.
// 1 three.js unit = 1 meter.

export const TSUBO_M2 = 400 / 121; // ≈ 3.3058 m²
export const TSUBO_SIDE = Math.sqrt(TSUBO_M2); // ≈ 1.818 m
export const JO_M2 = 1.62;

/** @typedef {'m2' | 'tsubo'} AreaUnit */

/** @param {number} value @param {AreaUnit} unit */
export const toM2 = (value, unit) => (unit === 'tsubo' ? value * TSUBO_M2 : value);

/** @param {number} m2 */
export const describeArea = (m2) => ({
  m2,
  tsubo: m2 / TSUBO_M2,
  jo: m2 / JO_M2,
});

/** @param {number} m2 → "33.06㎡ / 10.00坪" */
export const formatArea = (m2) => `${m2.toFixed(2)}㎡ / ${(m2 / TSUBO_M2).toFixed(2)}坪`;

/**
 * @typedef {'adult' | 'child' | 'baby' | 'dog' | 'cat'} SubjectId
 * @typedef {{ id: SubjectId, label: string, height: number, footprint: { w: number, d: number }, color: string }} Subject
 * height: top of figure in meters. footprint: x-width (w) and z-depth (d) in meters, used for layout.
 */

/** @type {readonly Subject[]} */
export const SUBJECTS = [
  { id: 'adult', label: '大人', height: 1.7, footprint: { w: 0.52, d: 0.38 }, color: '#7d9cc4' },
  { id: 'child', label: '子供', height: 1.15, footprint: { w: 0.4, d: 0.3 }, color: '#e8a87c' },
  { id: 'baby', label: '赤ちゃん', height: 0.45, footprint: { w: 0.3, d: 0.36 }, color: '#f2c6c2' },
  { id: 'dog', label: '犬', height: 0.55, footprint: { w: 0.28, d: 0.6 }, color: '#c9a27e' },
  { id: 'cat', label: '猫', height: 0.3, footprint: { w: 0.14, d: 0.46 }, color: '#9e9e9e' },
];

/** @param {SubjectId} id */
export const subjectById = (id) => SUBJECTS.find((s) => s.id === id);

/**
 * Floor plans modelled on published national averages (see README「間取りの出典」).
 * Rooms are axis-aligned rectangles on one floor, in meters, origin at the floor's min corner.
 * z = 0 is the back (shared corridor / north), z = d the front (balcony / garden, toward the camera).
 * Rooms tile the floor exactly: no gaps, no overlaps.
 * kind sets the floor colour and whether the room is labelled (hall and storage are not).
 * @typedef {'living' | 'kitchen' | 'bed' | 'wet' | 'entry' | 'hall' | 'stairs' | 'storage'} RoomKind
 * @typedef {{ name: string, kind: RoomKind, x: number, z: number, w: number, d: number }} Room
 *
 * Openings sit on a wall line: wall 'h' is the line z = at running along x (from..to are x),
 * wall 'v' is the line x = at running along z (from..to are z).
 * @typedef {'entry' | 'door' | 'sliding' | 'open'} DoorKind
 * entry: 玄関ドア (exterior, hinged). door: 開き戸. sliding: 引き戸 / 収納の引き戸.
 * open: no wall at all along that span (LDK continuity, 上がり框, hall to hall).
 * Doors other than open are 2.0 m high with wall above to the ceiling.
 * @typedef {{ wall: 'h' | 'v', at: number, from: number, to: number, kind: DoorKind }} Door
 * @typedef {{ wall: 'h' | 'v', at: number, from: number, to: number, sill: number, head: number }} Window
 * Windows sit on exterior walls only. sill 0 = 掃き出し窓, 0.9 = 腰窓, 1.1+ = 小窓.
 * @typedef {'bathtub' | 'toilet' | 'basin' | 'washer' | 'kitchen' | 'shoebox' | 'stairs'} FixtureKind
 * @typedef {{ kind: FixtureKind, x: number, z: number, w: number, d: number, face: '+x' | '-x' | '+z' | '-z' }} Fixture
 * Fixture footprints are world-axis rectangles (w along x, d along z). face is the side a person uses
 * (toilet front, sink front, counter front); for stairs it is the direction of ascent.
 * @typedef {{ rooms: Room[], w: number, d: number, balconyD?: number, doors: Door[], windows: Window[], fixtures: Fixture[] }} Floor
 * balconyD: depth of a balcony along the front edge, full floor width, not part of the floor area.
 * @typedef {{ id: string, kind: 'mansion' | 'house', label: string, note: string, ceilingH: number, floors: Floor[], landM2?: number }} Housing
 * ceilingH: 天井高 in meters (戸建て・賃貸 about 2.4, 新築分譲マンション about 2.5; legal minimum 2.1).
 * Total floor area (専有面積 / 延床面積) = sum over floors of w*d.
 */

/** @type {readonly Housing[]} */
export const HOUSING = [
  {
    id: 'mansion-1k',
    kind: 'mansion',
    label: 'マンション 1K',
    ceilingH: 2.4,
    note: '一人暮らしの賃貸で平均的な約25㎡',
    floors: [{
      w: 3.2, d: 7.8, balconyD: 1.0,
      rooms: [
        { name: '玄関', kind: 'entry', x: 0, z: 0, w: 1.1, d: 1.7 },
        { name: 'トイレ', kind: 'wet', x: 1.1, z: 0, w: 0.8, d: 1.7 },
        { name: '浴室', kind: 'wet', x: 1.9, z: 0, w: 1.3, d: 1.7 },
        { name: 'キッチン', kind: 'kitchen', x: 0, z: 1.7, w: 2.2, d: 2.5 },
        { name: '洗面所', kind: 'wet', x: 2.2, z: 1.7, w: 1.0, d: 1.5 },
        { name: '収納', kind: 'storage', x: 2.2, z: 3.2, w: 1.0, d: 1.0 },
        { name: '洋室', kind: 'bed', x: 0, z: 4.2, w: 3.2, d: 3.6 },
      ],
      doors: [
        { wall: 'h', at: 0, from: 0.1, to: 0.9, kind: 'entry' },
        { wall: 'h', at: 1.7, from: 0.1, to: 1.0, kind: 'open' },
        { wall: 'h', at: 1.7, from: 1.2, to: 1.8, kind: 'door' },
        { wall: 'v', at: 2.2, from: 1.85, to: 2.6, kind: 'sliding' },
        { wall: 'h', at: 1.7, from: 2.3, to: 3.0, kind: 'door' },
        { wall: 'h', at: 4.2, from: 2.3, to: 3.1, kind: 'sliding' },
        { wall: 'h', at: 4.2, from: 0.5, to: 1.3, kind: 'door' },
      ],
      windows: [
        { wall: 'h', at: 7.8, from: 0.3, to: 2.9, sill: 0, head: 2.0 },
      ],
      fixtures: [
        { kind: 'bathtub', x: 2.0, z: 0.08, w: 1.1, d: 0.7, face: '+z' },
        { kind: 'toilet', x: 1.3, z: 0.05, w: 0.4, d: 0.65, face: '+z' },
        { kind: 'basin', x: 2.7, z: 2.45, w: 0.5, d: 0.7, face: '-x' },
        { kind: 'washer', x: 1.55, z: 3.55, w: 0.6, d: 0.6, face: '-x' },
        { kind: 'kitchen', x: 0.02, z: 2.0, w: 0.6, d: 1.8, face: '+x' },
        { kind: 'shoebox', x: 0.75, z: 0.85, w: 0.33, d: 0.8, face: '-x' },
      ],
    }],
  },
  {
    id: 'mansion-2ldk',
    kind: 'mansion',
    label: 'マンション 2LDK',
    ceilingH: 2.5,
    note: '分譲で平均的な約58㎡・間口5.5m',
    floors: [{
      w: 5.5, d: 10.6, balconyD: 1.5,
      rooms: [
        { name: '洋室1', kind: 'bed', x: 0, z: 0, w: 2.9, d: 3.6 },
        { name: '玄関', kind: 'entry', x: 2.9, z: 0, w: 1.5, d: 1.6 },
        { name: 'トイレ', kind: 'wet', x: 4.4, z: 0, w: 1.1, d: 1.6 },
        { name: '廊下', kind: 'hall', x: 2.9, z: 1.6, w: 1.1, d: 3.8 },
        { name: '洗面所', kind: 'wet', x: 4.0, z: 1.6, w: 1.5, d: 1.8 },
        { name: '浴室', kind: 'wet', x: 4.0, z: 3.4, w: 1.5, d: 2.0 },
        { name: 'キッチン', kind: 'kitchen', x: 0, z: 3.6, w: 2.9, d: 1.8 },
        { name: 'LD', kind: 'living', x: 0, z: 5.4, w: 3.3, d: 5.2 },
        { name: '廊下', kind: 'hall', x: 3.3, z: 5.4, w: 0.7, d: 1.0 },
        { name: '収納', kind: 'storage', x: 4.0, z: 5.4, w: 1.5, d: 1.0 },
        { name: '洋室2', kind: 'bed', x: 3.3, z: 6.4, w: 2.2, d: 4.2 },
      ],
      doors: [
        { wall: 'h', at: 0, from: 3.3, to: 4.15, kind: 'entry' },
        { wall: 'h', at: 1.6, from: 2.95, to: 3.95, kind: 'open' },
        { wall: 'v', at: 4.4, from: 0.8, to: 1.45, kind: 'door' },
        { wall: 'v', at: 2.9, from: 2.0, to: 2.8, kind: 'door' },
        { wall: 'v', at: 4.0, from: 1.95, to: 2.75, kind: 'sliding' },
        { wall: 'h', at: 3.4, from: 4.3, to: 5.1, kind: 'door' },
        { wall: 'h', at: 5.4, from: 3.3, to: 4.0, kind: 'open' },
        { wall: 'h', at: 5.4, from: 0.4, to: 2.9, kind: 'open' },
        { wall: 'v', at: 3.3, from: 5.5, to: 6.3, kind: 'door' },
        { wall: 'v', at: 4.0, from: 5.5, to: 6.3, kind: 'sliding' },
        { wall: 'h', at: 6.4, from: 3.35, to: 4.0, kind: 'door' },
        { wall: 'v', at: 3.3, from: 7.2, to: 9.6, kind: 'sliding' },
      ],
      windows: [
        { wall: 'h', at: 0, from: 0.4, to: 2.4, sill: 0.9, head: 2.0 },
        { wall: 'h', at: 10.6, from: 0.3, to: 3.0, sill: 0, head: 2.0 },
        { wall: 'h', at: 10.6, from: 3.6, to: 5.2, sill: 0, head: 2.0 },
      ],
      fixtures: [
        { kind: 'bathtub', x: 4.1, z: 4.6, w: 1.3, d: 0.72, face: '-z' },
        { kind: 'toilet', x: 4.75, z: 0.05, w: 0.4, d: 0.65, face: '+z' },
        { kind: 'basin', x: 5.0, z: 1.7, w: 0.5, d: 0.75, face: '-x' },
        { kind: 'washer', x: 4.9, z: 2.55, w: 0.6, d: 0.6, face: '-x' },
        { kind: 'kitchen', x: 0.05, z: 4.7, w: 2.05, d: 0.65, face: '-z' },
        { kind: 'shoebox', x: 2.92, z: 0.1, w: 0.3, d: 1.2, face: '+x' },
      ],
    }],
  },
  {
    id: 'mansion-3ldk',
    kind: 'mansion',
    label: 'マンション 3LDK',
    ceilingH: 2.5,
    note: '新築分譲の定番「田の字」約70㎡・間口6m',
    floors: [{
      w: 6.0, d: 11.7, balconyD: 1.8,
      rooms: [
        { name: '洋室1', kind: 'bed', x: 0, z: 0, w: 2.7, d: 3.4 },
        { name: '玄関', kind: 'entry', x: 2.7, z: 0, w: 1.1, d: 1.6 },
        { name: '洋室2', kind: 'bed', x: 3.8, z: 0, w: 2.2, d: 4.0 },
        { name: '廊下', kind: 'hall', x: 2.7, z: 1.6, w: 1.1, d: 5.4 },
        { name: '収納', kind: 'storage', x: 0, z: 3.4, w: 1.7, d: 1.6 },
        { name: 'トイレ', kind: 'wet', x: 1.7, z: 3.4, w: 1.0, d: 1.6 },
        { name: '浴室', kind: 'wet', x: 0, z: 5.0, w: 1.5, d: 2.0 },
        { name: '洗面所', kind: 'wet', x: 1.5, z: 5.0, w: 1.2, d: 2.0 },
        { name: 'キッチン', kind: 'kitchen', x: 3.8, z: 4.0, w: 2.2, d: 3.0 },
        { name: '洋室3', kind: 'bed', x: 0, z: 7.0, w: 2.2, d: 4.7 },
        { name: 'LD', kind: 'living', x: 2.2, z: 7.0, w: 3.8, d: 4.7 },
      ],
      doors: [
        { wall: 'h', at: 0, from: 3.0, to: 3.75, kind: 'entry' },
        { wall: 'h', at: 1.6, from: 2.75, to: 3.75, kind: 'open' },
        { wall: 'v', at: 2.7, from: 1.9, to: 2.7, kind: 'door' },
        { wall: 'v', at: 3.8, from: 1.9, to: 2.7, kind: 'door' },
        { wall: 'v', at: 2.7, from: 3.65, to: 4.3, kind: 'door' },
        { wall: 'v', at: 2.7, from: 5.5, to: 6.3, kind: 'sliding' },
        { wall: 'v', at: 1.5, from: 5.5, to: 6.3, kind: 'door' },
        { wall: 'h', at: 3.4, from: 0.15, to: 1.55, kind: 'sliding' },
        { wall: 'h', at: 7.0, from: 2.75, to: 3.75, kind: 'door' },
        { wall: 'h', at: 7.0, from: 3.8, to: 6.0, kind: 'open' },
        { wall: 'v', at: 2.2, from: 7.4, to: 9.8, kind: 'sliding' },
      ],
      windows: [
        { wall: 'h', at: 0, from: 0.4, to: 2.3, sill: 0.9, head: 2.0 },
        { wall: 'h', at: 0, from: 4.1, to: 5.7, sill: 0.9, head: 2.0 },
        { wall: 'h', at: 11.7, from: 2.5, to: 5.7, sill: 0, head: 2.0 },
        { wall: 'h', at: 11.7, from: 0.3, to: 1.9, sill: 0, head: 2.0 },
      ],
      fixtures: [
        { kind: 'bathtub', x: 0.05, z: 5.15, w: 0.75, d: 1.6, face: '+x' },
        { kind: 'toilet', x: 1.75, z: 3.95, w: 0.65, d: 0.4, face: '+x' },
        { kind: 'basin', x: 1.6, z: 5.05, w: 0.75, d: 0.5, face: '+z' },
        { kind: 'washer', x: 1.55, z: 6.35, w: 0.6, d: 0.6, face: '+x' },
        { kind: 'kitchen', x: 5.33, z: 4.3, w: 0.65, d: 2.25, face: '-x' },
        { kind: 'shoebox', x: 2.72, z: 0.6, w: 0.28, d: 0.9, face: '+x' },
      ],
    }],
  },
  {
    id: 'house-2f',
    kind: 'house',
    label: '一軒家 2階建て',
    ceilingH: 2.4,
    note: '建売住宅の全国平均 延床約100㎡・敷地145.5㎡',
    landM2: 145.5,
    floors: [
      {
        w: 7.28, d: 6.825,
        rooms: [
          { name: '玄関', kind: 'entry', x: 0, z: 0, w: 1.82, d: 1.82 },
          { name: 'トイレ', kind: 'wet', x: 1.82, z: 0, w: 0.91, d: 1.82 },
          { name: '洗面所', kind: 'wet', x: 2.73, z: 0, w: 1.82, d: 1.82 },
          { name: '浴室', kind: 'wet', x: 4.55, z: 0, w: 1.82, d: 1.82 },
          { name: '収納', kind: 'storage', x: 6.37, z: 0, w: 0.91, d: 1.82 },
          { name: 'ホール', kind: 'hall', x: 0, z: 1.82, w: 4.55, d: 0.91 },
          { name: 'キッチン', kind: 'kitchen', x: 4.55, z: 1.82, w: 2.73, d: 2.275 },
          { name: '階段', kind: 'stairs', x: 0, z: 2.73, w: 0.91, d: 2.73 },
          { name: '収納', kind: 'storage', x: 0, z: 5.46, w: 0.91, d: 1.365 },
          { name: 'リビング', kind: 'living', x: 0.91, z: 2.73, w: 3.64, d: 4.095 },
          { name: 'ダイニング', kind: 'living', x: 4.55, z: 4.095, w: 2.73, d: 2.73 },
        ],
        doors: [
          { wall: 'h', at: 0, from: 0.5, to: 1.35, kind: 'entry' },
          { wall: 'h', at: 1.82, from: 0.1, to: 1.75, kind: 'open' },
          { wall: 'h', at: 1.82, from: 1.95, to: 2.6, kind: 'door' },
          { wall: 'h', at: 1.82, from: 2.9, to: 3.7, kind: 'sliding' },
          { wall: 'v', at: 4.55, from: 0.95, to: 1.75, kind: 'door' },
          { wall: 'h', at: 1.82, from: 6.45, to: 7.2, kind: 'sliding' },
          { wall: 'v', at: 4.55, from: 1.9, to: 2.65, kind: 'door' },
          { wall: 'h', at: 2.73, from: 1.0, to: 1.8, kind: 'door' },
          { wall: 'v', at: 4.55, from: 2.73, to: 6.825, kind: 'open' },
          { wall: 'h', at: 4.095, from: 4.55, to: 7.28, kind: 'open' },
          { wall: 'v', at: 0.91, from: 2.73, to: 5.46, kind: 'open' },
          { wall: 'v', at: 0.91, from: 5.55, to: 6.75, kind: 'sliding' },
        ],
        windows: [
          { wall: 'h', at: 6.825, from: 1.2, to: 4.3, sill: 0, head: 2.0 },
          { wall: 'h', at: 6.825, from: 4.9, to: 6.9, sill: 0, head: 2.0 },
          { wall: 'v', at: 7.28, from: 2.2, to: 3.7, sill: 1.1, head: 2.0 },
          { wall: 'h', at: 0, from: 5.0, to: 5.9, sill: 1.2, head: 1.8 },
          { wall: 'h', at: 0, from: 3.2, to: 4.1, sill: 1.2, head: 1.8 },
          { wall: 'h', at: 0, from: 2.05, to: 2.5, sill: 1.2, head: 1.8 },
        ],
        fixtures: [
          { kind: 'bathtub', x: 4.65, z: 0.06, w: 1.62, d: 0.75, face: '+z' },
          { kind: 'toilet', x: 2.075, z: 0.05, w: 0.4, d: 0.65, face: '+z' },
          { kind: 'basin', x: 2.78, z: 0.05, w: 0.75, d: 0.5, face: '+z' },
          { kind: 'washer', x: 3.88, z: 0.05, w: 0.6, d: 0.6, face: '+z' },
          { kind: 'kitchen', x: 4.75, z: 3.4, w: 2.25, d: 0.65, face: '-z' },
          { kind: 'shoebox', x: 0.02, z: 0.1, w: 0.38, d: 1.1, face: '+x' },
          { kind: 'stairs', x: 0, z: 2.73, w: 0.91, d: 2.73, face: '-z' },
        ],
      },
      {
        w: 7.28, d: 6.825,
        rooms: [
          { name: 'トイレ', kind: 'wet', x: 0, z: 0, w: 0.91, d: 1.82 },
          { name: '収納', kind: 'storage', x: 0.91, z: 0, w: 0.91, d: 1.82 },
          { name: 'クローゼット', kind: 'storage', x: 1.82, z: 0, w: 1.82, d: 1.82 },
          { name: '収納', kind: 'storage', x: 3.64, z: 0, w: 0.91, d: 1.82 },
          { name: '洋室2', kind: 'bed', x: 4.55, z: 0, w: 2.73, d: 2.73 },
          { name: 'ホール', kind: 'hall', x: 0, z: 1.82, w: 0.91, d: 0.91 },
          { name: '廊下', kind: 'hall', x: 0.91, z: 1.82, w: 3.64, d: 0.91 },
          { name: '階段', kind: 'stairs', x: 0, z: 2.73, w: 0.91, d: 2.73 },
          { name: '廊下', kind: 'hall', x: 0.91, z: 2.73, w: 0.91, d: 2.73 },
          { name: '収納', kind: 'storage', x: 0, z: 5.46, w: 1.82, d: 1.365 },
          { name: '洋室1', kind: 'bed', x: 1.82, z: 2.73, w: 1.82, d: 4.095 },
          { name: '主寝室', kind: 'bed', x: 3.64, z: 2.73, w: 3.64, d: 4.095 },
        ],
        doors: [
          { wall: 'v', at: 0.91, from: 1.82, to: 2.73, kind: 'open' },
          { wall: 'h', at: 2.73, from: 0.91, to: 1.82, kind: 'open' },
          { wall: 'h', at: 2.73, from: 0, to: 0.91, kind: 'open' },
          { wall: 'h', at: 1.82, from: 0.15, to: 0.8, kind: 'door' },
          { wall: 'h', at: 1.82, from: 1.0, to: 1.75, kind: 'sliding' },
          { wall: 'h', at: 1.82, from: 1.95, to: 3.5, kind: 'sliding' },
          { wall: 'h', at: 1.82, from: 3.7, to: 4.45, kind: 'sliding' },
          { wall: 'v', at: 4.55, from: 1.9, to: 2.65, kind: 'door' },
          { wall: 'h', at: 2.73, from: 3.75, to: 4.5, kind: 'door' },
          { wall: 'v', at: 1.82, from: 3.0, to: 3.8, kind: 'door' },
          { wall: 'h', at: 5.46, from: 0.95, to: 1.75, kind: 'sliding' },
        ],
        windows: [
          { wall: 'h', at: 6.825, from: 2.0, to: 3.45, sill: 0.9, head: 2.0 },
          { wall: 'h', at: 6.825, from: 4.0, to: 6.9, sill: 0.9, head: 2.0 },
          { wall: 'h', at: 0, from: 5.0, to: 6.8, sill: 0.9, head: 2.0 },
          { wall: 'v', at: 7.28, from: 0.5, to: 2.2, sill: 0.9, head: 2.0 },
          { wall: 'v', at: 7.28, from: 3.5, to: 5.5, sill: 0.9, head: 2.0 },
        ],
        fixtures: [
          { kind: 'toilet', x: 0.255, z: 0.05, w: 0.4, d: 0.65, face: '+z' },
        ],
      },
    ],
  },
];

/** Stair flight length in steps, shared by the 3D model and the 2D plan. */
export const STAIR_STEPS = 13;

/**
 * Floor colour and label style per room kind (DESIGN.md「間取り v2」).
 * label: 'normal' | 'minor' (small, hidden on a narrow stage) | null (no label).
 * @type {Record<RoomKind, { color: number, label: 'normal' | 'minor' | null }>}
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

/** @param {Housing} h */
export const housingFloorAreaM2 = (h) => h.floors.reduce((sum, f) => sum + f.w * f.d, 0);

/**
 * What the UI hands the 3D stage.
 * @typedef {{ mode: 'compare', areaM2: number, exampleId: string | null, figures: SubjectId[], dress: number }
 *         | { mode: 'home', housingId: string, figures: SubjectId[], dress: number, showTsuboGrid: boolean, eye: Eye | null, placement: Placement }} View
 * dress: 小物パターン, which accessory each adult wears (0 = each species' own).
 * exampleId: the 身近な広さ (area-examples.js) the area was set from; null for a typed area.
 * @typedef {{ floor: number, room: number }} Eye
 * eye: first-person viewpoint (index into housing.floors and that floor's rooms); null = the dollhouse view.
 * @typedef {{ mode: 'gather' | 'scatter', seed: number }} Placement
 * Figures in a home: 'gather' リビングに集合, 'scatter' 部屋に散らばる (scatter.js), laid out by seed.
 * figures may repeat ids, e.g. ['adult','adult','cat'].
 */
