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
  { id: 'adult', label: '大人', height: 1.7, footprint: { w: 0.48, d: 0.3 }, color: '#7d9cc4' },
  { id: 'child', label: '子供', height: 1.15, footprint: { w: 0.34, d: 0.24 }, color: '#e8a87c' },
  { id: 'baby', label: '赤ちゃん', height: 0.45, footprint: { w: 0.3, d: 0.45 }, color: '#f2c6c2' },
  { id: 'dog', label: '犬', height: 0.55, footprint: { w: 0.26, d: 0.7 }, color: '#c9a27e' },
  { id: 'cat', label: '猫', height: 0.3, footprint: { w: 0.16, d: 0.46 }, color: '#9e9e9e' },
];

/** @param {SubjectId} id */
export const subjectById = (id) => SUBJECTS.find((s) => s.id === id);

/**
 * Rooms are axis-aligned rectangles on one floor, in meters, origin at the floor's min corner.
 * @typedef {{ name: string, x: number, z: number, w: number, d: number }} Room
 * @typedef {{ rooms: Room[], w: number, d: number }} Floor
 * @typedef {{ id: string, kind: 'mansion' | 'house', label: string, floors: Floor[], landM2?: number }} Housing
 * Total floor area = sum over floors of w*d.
 */

/** @type {readonly Housing[]} */
export const HOUSING = [
  {
    id: 'mansion-1k',
    kind: 'mansion',
    label: 'マンション 1K',
    floors: [{ w: 4, d: 6.25, rooms: [
      { name: '洋室', x: 0, z: 0, w: 4, d: 4 },
      { name: 'キッチン・水回り', x: 0, z: 4, w: 4, d: 2.25 },
    ] }],
  },
  {
    id: 'mansion-2ldk',
    kind: 'mansion',
    label: 'マンション 2LDK',
    floors: [{ w: 7, d: 8, rooms: [
      { name: 'LDK', x: 0, z: 0, w: 7, d: 4 },
      { name: '洋室1', x: 0, z: 4, w: 3, d: 4 },
      { name: '洋室2', x: 3, z: 4, w: 2.5, d: 4 },
      { name: '水回り', x: 5.5, z: 4, w: 1.5, d: 4 },
    ] }],
  },
  {
    id: 'mansion-3ldk',
    kind: 'mansion',
    label: 'マンション 3LDK',
    floors: [{ w: 8.75, d: 8, rooms: [
      { name: 'LDK', x: 0, z: 0, w: 5.25, d: 5 },
      { name: '洋室1', x: 5.25, z: 0, w: 3.5, d: 3.5 },
      { name: '水回り', x: 5.25, z: 3.5, w: 3.5, d: 1.5 },
      { name: '洋室2', x: 0, z: 5, w: 3, d: 3 },
      { name: '洋室3', x: 3, z: 5, w: 3, d: 3 },
      { name: '廊下・収納', x: 6, z: 5, w: 2.75, d: 3 },
    ] }],
  },
  {
    id: 'house-2f',
    kind: 'house',
    label: '一軒家 2階建て',
    landM2: 132.23, // 40坪
    floors: [
      { w: 7.28, d: 7.28, rooms: [
        { name: 'LDK', x: 0, z: 0, w: 7.28, d: 4.55 },
        { name: '水回り', x: 0, z: 4.55, w: 3.64, d: 2.73 },
        { name: '玄関・階段', x: 3.64, z: 4.55, w: 3.64, d: 2.73 },
      ] },
      { w: 7.28, d: 7.28, rooms: [
        { name: '主寝室', x: 0, z: 0, w: 4.55, d: 3.64 },
        { name: '子供部屋', x: 4.55, z: 0, w: 2.73, d: 3.64 },
        { name: '洋室', x: 0, z: 3.64, w: 3.64, d: 3.64 },
        { name: '階段・収納', x: 3.64, z: 3.64, w: 3.64, d: 3.64 },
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
