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
 * @typedef {{ rooms: Room[], w: number, d: number, balconyD?: number }} Floor
 * balconyD: depth of a balcony along the front edge, full floor width, not part of the floor area.
 * @typedef {{ id: string, kind: 'mansion' | 'house', label: string, note: string, floors: Floor[], landM2?: number }} Housing
 * Total floor area (専有面積 / 延床面積) = sum over floors of w*d.
 */

/** @type {readonly Housing[]} */
export const HOUSING = [
  {
    id: 'mansion-1k',
    kind: 'mansion',
    label: 'マンション 1K',
    note: '一人暮らしの賃貸で平均的な約25㎡',
    floors: [{ w: 3.2, d: 7.8, balconyD: 1.0, rooms: [
      { name: '玄関', kind: 'entry', x: 0, z: 0, w: 1.1, d: 1.7 },
      { name: 'トイレ', kind: 'wet', x: 1.1, z: 0, w: 0.8, d: 1.7 },
      { name: '浴室', kind: 'wet', x: 1.9, z: 0, w: 1.3, d: 1.7 },
      { name: 'キッチン', kind: 'kitchen', x: 0, z: 1.7, w: 2.2, d: 2.5 },
      { name: '洗面所', kind: 'wet', x: 2.2, z: 1.7, w: 1.0, d: 1.5 },
      { name: '収納', kind: 'storage', x: 2.2, z: 3.2, w: 1.0, d: 1.0 },
      { name: '洋室', kind: 'bed', x: 0, z: 4.2, w: 3.2, d: 3.6 },
    ] }],
  },
  {
    id: 'mansion-2ldk',
    kind: 'mansion',
    label: 'マンション 2LDK',
    note: '分譲で平均的な約58㎡・間口5.5m',
    floors: [{ w: 5.5, d: 10.6, balconyD: 1.5, rooms: [
      { name: '洋室1', kind: 'bed', x: 0, z: 0, w: 2.9, d: 3.6 },
      { name: '玄関', kind: 'entry', x: 2.9, z: 0, w: 1.5, d: 1.6 },
      { name: 'トイレ', kind: 'wet', x: 4.4, z: 0, w: 1.1, d: 1.6 },
      { name: '廊下', kind: 'hall', x: 2.9, z: 1.6, w: 1.1, d: 3.8 },
      { name: '洗面所', kind: 'wet', x: 4.0, z: 1.6, w: 1.5, d: 1.8 },
      { name: '浴室', kind: 'wet', x: 4.0, z: 3.4, w: 1.5, d: 2.0 },
      { name: 'キッチン', kind: 'kitchen', x: 0, z: 3.6, w: 2.9, d: 1.8 },
      { name: 'LD', kind: 'living', x: 0, z: 5.4, w: 3.3, d: 5.2 },
      { name: '収納', kind: 'storage', x: 3.3, z: 5.4, w: 2.2, d: 1.0 },
      { name: '洋室2', kind: 'bed', x: 3.3, z: 6.4, w: 2.2, d: 4.2 },
    ] }],
  },
  {
    id: 'mansion-3ldk',
    kind: 'mansion',
    label: 'マンション 3LDK',
    note: '新築分譲の定番「田の字」約70㎡・間口6m',
    floors: [{ w: 6.0, d: 11.7, balconyD: 1.8, rooms: [
      { name: '洋室1', kind: 'bed', x: 0, z: 0, w: 2.7, d: 3.4 },
      { name: '玄関', kind: 'entry', x: 2.7, z: 0, w: 1.1, d: 1.6 },
      { name: '洋室2', kind: 'bed', x: 3.8, z: 0, w: 2.2, d: 4.0 },
      { name: '廊下', kind: 'hall', x: 2.7, z: 1.6, w: 1.1, d: 5.4 },
      { name: '洗面所', kind: 'wet', x: 0, z: 3.4, w: 1.7, d: 1.8 },
      { name: 'トイレ', kind: 'wet', x: 1.7, z: 3.4, w: 1.0, d: 1.6 },
      { name: '浴室', kind: 'wet', x: 0, z: 5.2, w: 1.7, d: 1.8 },
      { name: '収納', kind: 'storage', x: 1.7, z: 5.0, w: 1.0, d: 2.0 },
      { name: 'キッチン', kind: 'kitchen', x: 3.8, z: 4.0, w: 2.2, d: 3.0 },
      { name: '洋室3', kind: 'bed', x: 0, z: 7.0, w: 2.2, d: 4.7 },
      { name: 'LD', kind: 'living', x: 2.2, z: 7.0, w: 3.8, d: 4.7 },
    ] }],
  },
  {
    id: 'house-2f',
    kind: 'house',
    label: '一軒家 2階建て',
    note: '建売住宅の全国平均 延床約100㎡・敷地145.5㎡',
    landM2: 145.5,
    floors: [
      { w: 7.28, d: 6.825, rooms: [
        { name: '玄関', kind: 'entry', x: 0, z: 0, w: 1.82, d: 1.365 },
        { name: 'ホール', kind: 'hall', x: 0, z: 1.365, w: 1.82, d: 1.365 },
        { name: '階段', kind: 'stairs', x: 1.82, z: 0, w: 0.91, d: 2.73 },
        { name: 'トイレ', kind: 'wet', x: 2.73, z: 0, w: 0.91, d: 1.82 },
        { name: '洗面所', kind: 'wet', x: 3.64, z: 0, w: 1.82, d: 1.82 },
        { name: '浴室', kind: 'wet', x: 5.46, z: 0, w: 1.82, d: 1.82 },
        { name: '収納', kind: 'storage', x: 2.73, z: 1.82, w: 1.82, d: 0.91 },
        { name: 'キッチン', kind: 'kitchen', x: 4.55, z: 1.82, w: 2.73, d: 2.275 },
        { name: 'リビング', kind: 'living', x: 0, z: 2.73, w: 4.55, d: 4.095 },
        { name: 'ダイニング', kind: 'living', x: 4.55, z: 4.095, w: 2.73, d: 2.73 },
      ] },
      { w: 7.28, d: 6.825, rooms: [
        { name: 'トイレ', kind: 'wet', x: 0, z: 0, w: 0.91, d: 1.82 },
        { name: '収納', kind: 'storage', x: 0.91, z: 0, w: 0.91, d: 1.82 },
        { name: 'ホール', kind: 'hall', x: 0, z: 1.82, w: 1.82, d: 0.91 },
        { name: '階段', kind: 'stairs', x: 1.82, z: 0, w: 0.91, d: 2.73 },
        { name: '洋室2', kind: 'bed', x: 2.73, z: 0, w: 2.73, d: 2.73 },
        { name: 'クローゼット', kind: 'storage', x: 5.46, z: 0, w: 1.82, d: 2.73 },
        { name: '廊下', kind: 'hall', x: 0, z: 2.73, w: 4.095, d: 0.91 },
        { name: '洋室1', kind: 'bed', x: 0, z: 3.64, w: 3.185, d: 3.185 },
        { name: '収納', kind: 'storage', x: 3.185, z: 3.64, w: 0.91, d: 3.185 },
        { name: '主寝室', kind: 'bed', x: 4.095, z: 2.73, w: 3.185, d: 4.095 },
      ] },
    ],
  },
];

/** @param {Housing} h */
export const housingFloorAreaM2 = (h) => h.floors.reduce((sum, f) => sum + f.w * f.d, 0);

/**
 * What the UI hands the 3D stage.
 * @typedef {{ mode: 'compare', areaM2: number, figures: SubjectId[] }
 *         | { mode: 'home', housingId: string, figures: SubjectId[], showTsuboGrid: boolean }} View
 * figures may repeat ids, e.g. ['adult','adult','cat'].
 */
