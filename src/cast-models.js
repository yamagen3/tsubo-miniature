// The cast as small 3D models (ellipsoids plus pixel stamps) that sprite-model.js renders to pixel art.
// Built so each species reads at a glance (see DESIGN.md「人形 v5」): its trait breaks the silhouette
// (bear: round ears and a pale, jutting muzzle; lion: a mane; squirrel: a tall bushy tail; mouse: big round ears; dog: floppy ears and
// a long muzzle with a blaze; cat: pointed ears, a raised tail and tabby bands), and colour sits where
// the species carries it (pale muzzle and chest, darker paws, pink inner ears).
// Units are sprite pixels at the adult scale before fitting; the figure faces +Z with its feet at y = 0.
// Widths stay close to the data.js footprints, and each model is centred front-to-back so frames line up.
import { eyeStamp, noseStamp, patternStamp } from './sprite-model.js';

const COL = {
  bear: { fur: '#7b5a3c', pale: '#c8a47a', paw: '#4b3627', ear: '#4d3829', nose: '#1b1310', lid: '#3e2e22' },
  dog: { fur: '#c08a4a', pale: '#eedcbc', ear: '#8c5b2d', nose: '#1a1310', collar: '#a03e32', lid: '#7a5530' },
  cat: { fur: '#9c9284', stripe: '#5c534a', pale: '#efe8db', ear: '#dfa3a0', nose: '#c4868a', eye: '#c19a2c', lid: '#5d564d', ribbon: '#c9403e' },
  lion: { fur: '#c9a25e', pale: '#efe0bf', mane: '#8a5a2b', maneDark: '#6e4421', paw: '#b88f4f', nose: '#5a3a2e', lid: '#6b4a2a' },
  fox: { fur: '#c46a32', pale: '#f2e9dc', dark: '#3b2a22', nose: '#1b1310', lid: '#7a4320' },
  piglet: { skin: '#e9aba3', pale: '#f4cdc5', snout: '#f0b5ae', ear: '#d98583', hoof: '#7a5048', nostril: '#8a4a4c', lid: '#a86a68' },
  squirrel: { fur: '#b2632f', pale: '#f1e2c8', tail: '#a5572a', tailTip: '#bd7442', dark: '#5a3320', ear: '#dba28c', nose: '#3a2520', lid: '#6e3a1c' },
  mouse: { fur: '#9b958c', pale: '#ece6dc', paw: '#e4c3bf', ear: '#e3a7a5', nose: '#d07f86', tail: '#dcaaa6', lid: '#5e5852' },
  tanuki: { fur: '#8d7458', tip: '#6a5b4c', pale: '#e8dfcf', cheek: '#cfc4b2', dark: '#2f2722', mask: '#3a3029', nose: '#1b1310' },
};

/** A point on an axis-aligned ellipsoid in direction u, and the surface normal there. */
function onSurface(c, r, u) {
  const l = Math.hypot(...u);
  const d = u.map((v) => v / l);
  return { at: c.map((v, i) => v + r[i] * d[i]), n: d.map((v, i) => v / r[i]) };
}

/** Colour for a furry part with a lighter patch where `test` holds (chest, belly, muzzle, socks). */
const patched = (fur, pale, test) => ({ q }) => (test(q) ? pale : fur);
const innerEar = (fur, inner, size = 0.45) => ({ q }) => (q[2] > 0.2 && q[0] * q[0] + (q[1] + 0.1) ** 2 < size ? inner : fur);
/** A smooth tube through [x, y, z, radius] points: spheres stepped closely enough along each segment to merge. */
function tube(points, col) {
  const parts = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (Math.min(a[3], b[3]) * 0.5)));
    for (let k = 0; k < n; k++) {
      const [x, y, z, r] = a.map((v, j) => v + (b[j] - v) * (k / n));
      parts.push({ c: [x, y, z], r: [r, r, r], col });
    }
  }
  const [x, y, z, r] = points.at(-1);
  parts.push({ c: [x, y, z], r: [r, r, r], col });
  return parts;
}
/** A downward-pointing triangle on a thin plate (neckerchief). */
const triangle = (col) => ({ q }) => (Math.abs(q[0]) < (q[1] + 1) / 2 ? col : null);

function eyes(head, u, opts) {
  return [-1, 1].map((s) => {
    const e = onSurface(head.c, head.r, [s * u[0], u[1], u[2]]);
    return eyeStamp(e.at, e.n, opts);
  });
}

/** くま standing upright. */
function bear() {
  const C = COL.bear;
  const belly = (q) => q[2] > 0.28 && Math.abs(q[0]) < 0.62 && q[1] < 0.62 && q[1] > -0.8;
  const g = { leg: [4.3, 14, 0, 4.1, 14, 5.6], foot: [4.5, 3, 1.8, 4, 3.2, 6], hip: [26, 9.8, 9, 8.6], torso: [41, 9.2, 19, 9.2], shoulder: [52, 10.6, 4.5, 8.2], arm: [9.6, 40, 3.1, 13, 4], paw: [10.6, 27.5, 3.3, 3.4, 4], head: [0, 69, 1.5, 11, 10, 10], cheek: [8, 65, 3, 4.8, 4.4, 4.8], ear: [8.6, 78, 4.3, 3], muz: [0, 64.5, 10, 5.8, 4.4, 5], tail: [25, -9.4, 3.3] };
  const head = { c: g.head.slice(0, 3), r: g.head.slice(3) };
  const muz = { c: g.muz.slice(0, 3), r: g.muz.slice(3) };
  const parts = [
    { c: [0, g.hip[0], 0], r: g.hip.slice(1), col: C.fur },
    { c: [0, g.torso[0], 0], r: g.torso.slice(1), col: patched(C.fur, C.pale, belly) },
    { c: [0, g.shoulder[0], 0.5], r: g.shoulder.slice(1), col: C.fur },
    { c: head.c, r: head.r, col: C.fur },
    { c: muz.c, r: muz.r, col: C.pale },
    { c: [0, g.tail[0], g.tail[1]], r: [g.tail[2], g.tail[2], g.tail[2]], col: C.fur },
  ];
  for (const s of [-1, 1]) {
    parts.push(
      { c: [s * g.leg[0], g.leg[1], g.leg[2]], r: g.leg.slice(3), col: C.fur },
      { c: [s * g.foot[0], g.foot[1], g.foot[2]], r: g.foot.slice(3), col: C.paw },
      { c: [s * g.arm[0], g.arm[1], 0.8], r: g.arm.slice(2), rot: [0, 0, s * 0.12], col: C.fur },
      { c: [s * g.paw[0], g.paw[1], 1.5], r: g.paw.slice(2), col: C.paw },
      { c: [s * g.cheek[0], g.cheek[1], g.cheek[2]], r: g.cheek.slice(3), col: C.fur },
      { c: [s * g.ear[0], g.ear[1], -0.5], r: [g.ear[2], g.ear[2], g.ear[3]], col: innerEar(C.fur, C.ear) },
    );
  }
  const stamps = [
    ...eyes(head, [0.42, 0.24, 0.88], { size: 2, lid: C.lid }),
    noseStamp([0, muz.c[1] + muz.r[1] * 0.45, muz.c[2] + muz.r[2] * 0.88], [0, 0.35, 1], { col: C.nose, w: 4, h: 2 }),
    patternStamp([0, muz.c[1] - muz.r[1] * 0.2, muz.c[2] + muz.r[2] * 0.95], [0, 0.2, 1], ['a', 'a'], { a: '#3a2a20' }),
  ];
  const fit = { head, eyeU: [0.42, 0.24, 0.88], neck: { c: [0, 56, 1], r: [9.5, 0, 8.6] }, chestZ: 8.7, waist: { c: [0, 29.5, 0], r: [9.4, 0, 8.3] }, torso: { c: [0, 41, 0], r: [9.2, 19, 9.2] }, paw: [10.6, 27.5, 1.5] };
  return { parts, stamps, fit };
}

/** ライオン standing upright: a big scalloped mane framing a short-muzzled face, small round ears, a pale
 * belly, and a thin tail ending in a dark tuft. */
function lion() {
  const C = COL.lion;
  const head = { c: [0, 67, 2.2], r: [6.8, 6.6, 7] };
  const muz = { c: [0, 63.4, 8.2], r: [3.9, 3, 3.2] };
  const streaks = ({ p }) => (Math.sin(Math.atan2(p[1] - 66, p[0]) * 9) > 0.35 ? C.maneDark : C.mane);
  const parts = [
    { c: [0, 26, -0.5], r: [9, 8.6, 8], col: C.fur },
    { c: [0, 42, 0], r: [9, 16, 8], col: patched(C.fur, C.pale, (q) => q[2] > 0.3 && Math.abs(q[0]) < 0.58 && q[1] < 0.55 && q[1] > -0.8) },
    { c: [0, 52, 0.2], r: [9, 6.4, 7], col: C.fur },
    // the mane: a disc behind the head, scalloped by lobes around its rim
    { c: [0, 66, -2], r: [12, 12, 7.5], col: streaks },
    { c: head.c, r: head.r, col: C.fur },
    { c: muz.c, r: muz.r, col: C.pale },
    // thin tail curving down and back, with a dark tuft
    { c: [0, 14, -11], r: [1.3, 10, 1.3], rot: [0.7, 0, 0], col: C.fur },
    { c: [0, 6.4, -17.6], r: [2.2, 2.6, 2.2], col: C.maneDark },
  ];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 10;
    parts.push({ c: [Math.cos(a) * 11.2, 66 + Math.sin(a) * 11.2, -2.6], r: [3.6, 3.6, 4.6], col: i % 2 ? C.mane : C.maneDark });
  }
  for (const s of [-1, 1]) {
    parts.push(
      { c: [s * 4.4, 2.6, 2], r: [3.2, 2.6, 5.6], col: C.paw },
      { c: [s * 4.6, 15.5, -0.5], r: [4.2, 11.5, 5], col: C.fur },
      { c: [s * 8.8, 42, 1], r: [2.8, 12, 3.2], rot: [0, 0, s * 0.1], col: C.fur },
      { c: [s * 10.2, 30, 1.6], r: [2.9, 2.9, 3.2], col: C.paw },
      { c: [s * 5.2, 72.6, 3], r: [2.2, 2.2, 1.4], col: innerEar(C.fur, C.maneDark, 0.4) },
    );
  }
  const stamps = [
    ...eyes(head, [0.42, 0.24, 0.88], { size: 2, iris: '#2a1a0e', lid: C.lid }),
    noseStamp([0, muz.c[1] + muz.r[1] * 0.5, muz.c[2] + muz.r[2] * 0.9], [0, 0.3, 1], { col: C.nose, w: 3, h: 2 }),
    patternStamp([0, muz.c[1] - muz.r[1] * 0.25, muz.c[2] + muz.r[2] * 0.95], [0, 0.2, 1], ['a'], { a: '#6b4a3a' }),
  ];
  const fit = { head, eyeU: [0.42, 0.24, 0.88], frame: '#3b2a22', neck: { c: [0, 56.6, 0.6], r: [7.8, 0, 7] }, chestZ: 7.2, waist: { c: [0, 29.5, -0.3], r: [8.5, 0, 7.6] }, torso: { c: [0, 42, 0], r: [9, 16, 8] }, paw: [10.2, 30, 1.6] };
  return { parts, stamps, fit };
}

/** くま cub sitting, with a bib (painted on the body, with a green top band). */
function cub() {
  const C = COL.bear;
  const head = { c: [0, 17.5, 1], r: [6.3, 5.8, 5.8] };
  const muz = { c: [0, 15.5, 5.6], r: [2.8, 2.2, 2.2] };
  const bib = ({ q }) => {
    if (q[2] > 0.28 && q[1] > 0.42 && q[1] < 0.62 && Math.abs(q[0]) < 0.58) return '#7ca389';
    return q[2] > 0.25 && q[1] > -0.15 && q[1] <= 0.42 && Math.abs(q[0]) < 0.6 ? '#efe9da' : C.fur;
  };
  const parts = [
    { c: [0, 7.5, 0], r: [7, 7.5, 6.5], col: bib },
    { c: head.c, r: head.r, col: C.fur },
    { c: muz.c, r: muz.r, col: C.pale },
  ];
  for (const s of [-1, 1]) {
    parts.push(
      { c: [s * 3.8, 2.6, 4.5], r: [2.6, 2.6, 4], col: C.fur },
      { c: [s * 3.8, 2.6, 8.2], r: [2.1, 2.1, 0.9], col: C.paw },
      { c: [s * 6.5, 9, 2.5], r: [2, 4, 2.2], col: C.fur },
      { c: [s * 4.9, 22.2, -0.5], r: [2.35, 2.3, 1.7], col: innerEar(C.fur, C.ear) },
    );
  }
  const stamps = [
    ...eyes(head, [0.45, 0.22, 0.87], { size: 1, lid: C.lid }),
    noseStamp([0, 16.3, 7.7], [0, 0.3, 1], { col: C.nose, w: 2, h: 1 }),
  ];
  return { parts, stamps };
}

/** 犬 on four legs: floppy ears, a long muzzle with a blaze up the nose bridge, a curled tail, a collar. */
function dog() {
  const C = COL.dog;
  const head = { c: [0, 27, 8.5], r: [4.8, 4.6, 4.8] };
  const parts = [
    { c: [0, 18, -3.5], r: [4.8, 5.2, 10.5], col: patched(C.fur, C.pale, (q) => q[1] < -0.45) },
    { c: [0, 18.5, 4], r: [5, 6, 4.8], col: patched(C.fur, C.pale, (q) => q[2] > 0.35 && Math.abs(q[0]) < 0.7) },
    { c: [0, 23, 6], r: [3.4, 4.6, 3.5], col: patched(C.fur, C.pale, (q) => q[2] > 0.4 && Math.abs(q[0]) < 0.6) },
    { c: head.c, r: head.r, col: patched(C.fur, C.pale, (q) => q[2] > 0.3 && Math.abs(q[0]) < 0.28) },
    { c: [0, 25.4, 13], r: [2.7, 2.3, 3.6], col: C.pale },
    { c: [0, 21.6, 5.8], r: [3.9, 1.2, 3.9], rot: [0.5, 0, 0], col: C.collar },
    { c: [0, 23.5, -14.2], r: [1.8, 3.6, 1.8], rot: [-0.55, 0, 0], col: C.fur },
    { c: [0, 27.2, -12.2], r: [2.3, 2.3, 2.3], col: patched(C.fur, C.pale, (q) => q[1] < -0.3) },
  ];
  for (const s of [-1, 1]) {
    parts.push(
      { c: [s * 2.5, 7.5, 4.2], r: [1.4, 7.5, 1.6], col: patched(C.fur, C.pale, (q) => q[1] < -0.55) },
      { c: [s * 2.5, 7.8, -10.5], r: [1.6, 7.8, 2], col: patched(C.fur, C.pale, (q) => q[1] < -0.6) },
      { c: [s * 5.4, 25.4, 6], r: [1.9, 4.3, 2.4], rot: [0.12, 0, s * 0.32], col: C.ear },
    );
  }
  const stamps = [
    ...eyes(head, [0.41, 0.3, 0.86], { size: 1, lid: C.lid }),
    // pale dot "eyebrows" above the eyes, a classic dog marking
    ...[-1, 1].map((s) => {
      const b = onSurface(head.c, head.r, [s * 0.42, 0.55, 0.72]);
      return patternStamp(b.at, b.n, ['a'], { a: C.pale }, 0.3, 1);
    }),
    noseStamp([0, 26.4, 16.2], [0, 0.3, 1], { col: C.nose, w: 2, h: 2 }),
  ];
  return { parts, stamps };
}

/** 猫 on four legs: pointed ears, two bold tabby bands, a raised curling tail, a ribbon with a bell. */
function cat() {
  const C = COL.cat;
  const head = { c: [0, 12.5, 7], r: [3.2, 3, 3] };
  const band = (z) => (z > -3 && z < -0.8) || (z > 1.6 && z < 3.6);
  const parts = [
    { c: [0, 9.2, -0.5], r: [2.7, 2.8, 7.2], col: ({ p, q }) => (q[1] < -0.45 ? C.pale : band(p[2]) && q[1] > 0.08 ? C.stripe : C.fur) },
    { c: head.c, r: head.r, col: ({ q }) => (q[2] > 0.45 && q[1] < 0.1 ? C.pale : q[1] > 0.45 && Math.abs(q[0]) < 0.25 ? C.stripe : C.fur) },
    { c: [0, 11.5, 9.6], r: [1.6, 1.2, 1.2], col: C.pale },
    { c: [0, 10.4, 6.3], r: [2.6, 0.9, 2.2], col: C.ribbon },
    { c: [0.8, 12.2, -7.4], r: [0.9, 4.2, 0.9], rot: [0.2, 0, -0.18], col: ({ p }) => (Math.sin(p[1] * 1.6) > 0.3 ? C.stripe : C.fur) },
    { c: [2.3, 15.8, -6.2], r: [1.1, 1.1, 1], col: C.stripe },
  ];
  for (const s of [-1, 1]) {
    parts.push(
      { c: [s * 1.45, 3.6, 5.2], r: [0.9, 3.6, 1], col: patched(C.fur, C.pale, (q) => q[1] < -0.4) },
      { c: [s * 1.45, 3.8, -5.2], r: [1.05, 3.8, 1.3], col: patched(C.fur, C.pale, (q) => q[1] < -0.4) },
      { c: [s * 2.4, 15.5, 6.2], r: [1.3, 2.3, 0.8], rot: [0, 0, -s * 0.28], col: ({ q }) => (q[2] > 0 && q[0] * q[0] + (q[1] + 0.1) ** 2 < 0.65 ? C.ear : C.fur) },
    );
  }
  const stamps = [
    ...eyes(head, [0.45, 0.25, 0.86], { size: 1, iris: C.eye, lid: C.lid, minNz: 0.35 }),
    noseStamp([0, 12.2, 10.5], [0, 0.2, 1], { col: C.nose, w: 1, h: 1 }),
    patternStamp([0, 9.6, 8.1], [0, 0, 1], ['b'], { b: '#d8b44a' }, -0.05),
  ];
  return { parts, stamps };
}


/** きつね standing upright: tall pointed ears with dark backs, a narrow muzzle, white cheeks and bib, dark
 * "stockings", and a big brush tail with a white tip. */
function fox() {
  const C = COL.fox;
  const head = { c: [0, 66, 1.2], r: [7.6, 7.2, 7.4] };
  const muz = { c: [0, 63.4, 8.2], r: [2.4, 2.3, 4.6] };
  // the white of the throat runs down the chest and narrows to a point
  const bib = (q) => q[2] > 0.3 && q[1] > 0.05 && Math.abs(q[0]) < (q[1] - 0.05) * 0.6;
  const parts = [
    { c: [0, 26, -0.5], r: [8.4, 8.2, 7.4], col: C.fur },
    { c: [0, 42, 0], r: [8.2, 16, 7.2], col: patched(C.fur, C.pale, bib) },
    { c: [0, 52, 0.2], r: [8, 6.4, 6.6], col: patched(C.fur, C.pale, (q) => q[2] > 0.3 && Math.abs(q[0]) < 0.6) },
    { c: head.c, r: head.r, col: patched(C.fur, C.pale, (q) => q[2] > 0.3 && q[1] < -0.2) },
    { c: muz.c, r: muz.r, col: ({ q }) => (q[1] > 0.2 ? C.fur : C.pale) },
    // brush tail from the rump, sweeping down and back, white tip
    { c: [0, 15, -12], r: [4.8, 12, 4.8], rot: [0.62, 0, 0], col: ({ q }) => (q[1] < -0.62 ? C.pale : C.fur) },
  ];
  for (const s of [-1, 1]) {
    parts.push(
      { c: [s * 4.2, 2.4, 2.2], r: [3, 2.4, 5.4], col: C.dark },
      { c: [s * 4.4, 15.5, -0.5], r: [3.8, 11.5, 4.6], col: ({ q }) => (q[1] < -0.35 ? C.dark : C.fur) },
      { c: [s * 8, 42, 1], r: [2.4, 11.5, 2.8], rot: [0, 0, s * 0.1], col: ({ q }) => (q[1] < -0.2 ? C.dark : C.fur) },
      { c: [s * 9.4, 30.6, 1.6], r: [2.6, 2.6, 2.9], col: C.dark },
      { c: [s * 5.6, 62.6, 3.2], r: [3.4, 3.2, 3.2], col: C.pale },
      {
        // a pointed ear: the ellipsoid narrows to a tip; dark back and tip, pale inside
        c: [s * 4.6, 76.5, -0.2], r: [3.3, 7.4, 2.4], rot: [-0.05, 0, -s * 0.26],
        col: ({ q }) => {
          if (Math.abs(q[0]) > (1 - q[1]) * 0.62 + 0.04) return null;
          if (q[1] > 0.5 || q[2] < -0.1) return C.dark;
          return q[2] > 0.2 && Math.abs(q[0]) < (1 - q[1]) * 0.36 ? C.pale : C.fur;
        },
      },
    );
  }
  const stamps = [
    ...eyes(head, [0.42, 0.2, 0.88], { size: 2, iris: '#2a1a0e', lid: C.lid }),
    noseStamp([0, muz.c[1] + muz.r[1] * 0.4, muz.c[2] + muz.r[2] * 0.9], [0, 0.3, 1], { col: C.nose, w: 2, h: 2 }),
  ];
  const fit = { head, eyeU: [0.42, 0.2, 0.88], frame: '#3b2a22', neck: { c: [0, 56.4, 0.8], r: [9, 0, 7.9] }, chestZ: 6.8, waist: { c: [0, 29.5, -0.3], r: [7.9, 0, 7] }, torso: { c: [0, 42, 0], r: [8.2, 16, 7.2] }, paw: [9.4, 30.6, 1.6] };
  return { parts, stamps, fit };
}

/** たぬき standing upright: a chubby body, a dark mask across the eyes under a pale brow, small round dark
 * ears, fluffy cheeks, dark legs, arms and chest band, and a bushy tail with a dark tip. */
function tanuki() {
  const C = COL.tanuki;
  const head = { c: [0, 64, 1.4], r: [8.6, 7.8, 8] };
  const muz = { c: [0, 61.4, 8.4], r: [3, 2.6, 3.4] };
  const face = ({ q }) => {
    if (q[2] > 0.3) {
      if (q[1] > -0.4 && q[1] < 0.14 && Math.abs(q[0]) > 0.1) return C.mask;
      if (q[1] >= 0.14 && q[1] < 0.5 && Math.abs(q[0]) < 0.6) return C.pale;
    }
    return C.fur;
  };
  const parts = [
    { c: [0, 25, 0], r: [10, 9.2, 8.6], col: C.fur },
    { c: [0, 40, 0.4], r: [10, 15, 8.8], col: patched(C.fur, C.dark, (q) => q[1] > 0.55 && Math.abs(q[0]) > 0.55) },
    { c: [0, 51, 0], r: [9.2, 6, 7.2], col: patched(C.fur, C.dark, (q) => Math.abs(q[0]) > 0.55) },
    { c: head.c, r: head.r, col: face },
    { c: muz.c, r: muz.r, col: C.pale },
    { c: [0, 16, -12.5], r: [5.2, 10, 5.2], rot: [0.62, 0, 0], col: ({ q }) => (q[1] < -0.55 ? C.dark : q[2] < -0.5 ? C.tip : C.fur) },
  ];
  for (const s of [-1, 1]) {
    parts.push(
      { c: [s * 4.6, 2.6, 2], r: [3.4, 2.6, 5.4], col: C.dark },
      { c: [s * 4.8, 13.5, 0], r: [4.4, 10.5, 5], col: ({ q }) => (q[1] < 0.2 ? C.dark : C.fur) },
      { c: [s * 9.8, 41, 1], r: [2.9, 11, 3.3], rot: [0, 0, s * 0.14], col: C.dark },
      { c: [s * 11, 29.8, 1.8], r: [2.9, 2.8, 3.2], col: C.dark },
      { c: [s * 6.6, 60.6, 2.8], r: [3.6, 3.8, 3.6], col: C.cheek },
      { c: [s * 5.8, 71, -0.6], r: [2.9, 2.9, 1.8], col: innerEar(C.dark, C.cheek, 0.35) },
    );
  }
  const stamps = [
    ...eyes(head, [0.42, 0.12, 0.9], { size: 2, iris: '#0d0907', shine: '#f4ead8', lid: '#0d0907' }),
    noseStamp([0, muz.c[1] + muz.r[1] * 0.45, muz.c[2] + muz.r[2] * 0.9], [0, 0.3, 1], { col: C.nose, w: 3, h: 2 }),
  ];
  const fit = { head, eyeU: [0.42, 0.12, 0.9], neck: { c: [0, 55.2, 0.6], r: [8.4, 0, 7.4] }, chestZ: 7.2, waist: { c: [0, 29.5, 0.5], r: [10.4, 0, 9.1] }, torso: { c: [0, 40, 0.4], r: [10, 15, 8.8] }, paw: [11, 29.8, 1.8] };
  return { parts, stamps, fit };
}

// Adult accessories. Each species gives a `fit`: where things sit on it (head and eye direction, the neck
// ring, the front of the chest just below it, the waist ring, the torso, the right paw), so any accessory
// goes on any species. All stay inside the head-and-ears height, so the figure's scale never changes.
const DECO_COL = {
  kerchief: '#a8473d', kerchiefDark: '#9c3f36', tie: '#2f4a7a', tieDark: '#243a61', scarf: '#2f6f73', scarfDark: '#255a5e',
  belt: '#5e4128', pouch: '#94643a', pouchFlap: '#6f4a2b', frame: '#d9b860', pearl: '#fbf6ea', pearlShade: '#b9ab92',
  bag: '#3f6b4f', bagFlap: '#335a41', strap: '#2c4a37', canvas: '#e6d6b0', band: '#2f4a7a', handle: '#6b4a2e',
};
const D = DECO_COL;

/** Red neckerchief: a band round the neck and a triangle hanging on the chest. */
function neckerchief({ neck, chestZ }) {
  return { parts: [
    { c: neck.c, r: [neck.r[0], 2.6, neck.r[2]], col: D.kerchief },
    { c: [0, neck.c[1] - 5, chestZ - 0.9], r: [5.5, 5, 1.6], rot: [-0.08, 0, 0], col: triangle(D.kerchiefDark) },
  ] };
}

/** Navy bow tie under the chin. */
function bowTie({ neck, chestZ }) {
  const y = neck.c[1];
  return { parts: [
    { c: [0, y, chestZ], r: [1, 1.2, 0.9], col: D.tieDark },
    ...[-1, 1].map((s) => ({ c: [s * 2.3, y, chestZ - 0.6], r: [2.2, 1.5, 1], col: D.tie })),
  ] };
}

/** Teal knitted scarf: a thick ribbed ring and one end hanging down the chest. */
function scarf({ neck, chestZ }) {
  return { parts: [
    { c: [0, neck.c[1], neck.c[2]], r: [neck.r[0], 3, neck.r[2]], col: ({ p }) => (Math.floor(p[1] * 1.4) % 2 ? D.scarf : D.scarfDark) },
    { c: [0, neck.c[1] - 7.9, chestZ + 0.5], r: [2.7, 6.4, 1.3], rot: [-0.12, 0, 0], col: ({ q }) => (q[1] < -0.7 ? D.scarfDark : D.scarf) },
  ] };
}

/** Waist pouch: a belt and a pouch with a flap at the front. */
function waistPouch({ waist }) {
  return { parts: [
    { c: waist.c, r: [waist.r[0], 1.6, waist.r[2]], col: D.belt },
    { c: [0, waist.c[1] - 2.1, waist.c[2] + waist.r[2] - 0.2], r: [4.8, 3.6, 2.3], col: ({ q }) => (q[1] > 0.25 ? D.pouchFlap : D.pouch) },
  ] };
}

/** Round glasses (gold rims, or dark ones where the fur is light): a hollow ring over each eye, a bridge, and arms back along the head. */
function glasses({ head, eyeU, frame = D.frame }) {
  const parts = [];
  let bridge = null;
  for (const s of [-1, 1]) {
    const e = onSurface(head.c, head.r, [s * eyeU[0], eyeU[1], eyeU[2]]);
    const l = Math.hypot(...e.n);
    const n = e.n.map((v) => v / l);
    const c = e.at.map((v, i) => v + n[i] * 0.9);
    parts.push({ c, r: [2.5, 2.5, 0.45], rot: [0, Math.atan2(n[0], n[2]), 0], col: ({ q }) => (q[0] * q[0] + q[1] * q[1] > 0.42 ? frame : null) });
    const dy = (c[1] - head.c[1]) / head.r[1];
    const side = head.r[0] * Math.sqrt(Math.max(0, 1 - dy * dy)) + 0.3;
    parts.push({ c: [s * side, c[1], head.c[2] + head.r[2] * 0.05], r: [0.4, 0.4, head.r[2] * 0.55], col: frame });
    bridge = c;
  }
  parts.push({ c: [0, bridge[1] + 0.3, bridge[2] + 0.4], r: [Math.abs(bridge[0]) - 2.2, 0.35, 0.4], col: frame });
  return { parts };
}

/** A string of pearls round the neck, dipping lowest at the front. */
function pearls({ neck, chestZ }) {
  const parts = [];
  for (let i = 0; i < 11; i++) {
    const a = -1.25 + (i / 10) * 2.5;
    const front = Math.cos(a);
    parts.push({
      c: [Math.sin(a) * (neck.r[0] + 0.3), neck.c[1] - 1.2 - 2.6 * front * front, neck.c[2] + front * (chestZ + 1 - neck.c[2])],
      r: [1.25, 1.25, 1.25], col: ({ q }) => (q[1] > 0.2 ? D.pearl : D.pearlShade),
    });
  }
  return { parts };
}

/** Green cross-body bag: a strap from one shoulder across the chest and back to a bag at the other hip (the
 * side the turned views show). */
function shoulderBag({ torso, waist }) {
  return { parts: [
    { c: torso.c, r: torso.r.map((v) => v + 0.45), col: ({ q }) => (Math.abs(q[0] * 0.55 - q[1] * 0.85 + 0.1) < 0.1 ? D.strap : null) },
    { c: [-waist.r[0] * 0.5, waist.c[1] - 1.5, waist.c[2] + waist.r[2] * 0.87 + 1.2], r: [3.4, 3.2, 1.4], rot: [0, -0.5, 0], col: ({ q }) => (q[1] > 0.1 ? D.bagFlap : D.bag) },
  ] };
}

/** Canvas tote with a navy band, hanging flat-on by its handles from the paw on the side the turned views show. */
function tote({ paw }) {
  const [x, y, z] = paw;
  return { parts: [
    { c: [-(x + 1), y - 0.8, z + 0.6], r: [2.6, 3, 0.5], col: ({ q }) => (q[0] * q[0] + q[1] * q[1] > 0.45 ? D.handle : null) },
    { c: [-(x + 1.4), y - 8.6, z + 0.6], r: [4.6, 5.6, 1.6], col: ({ q }) => (q[1] > 0.5 ? D.band : D.canvas) },
  ] };
}

/** The accessories in order: each species' first one (くま neckerchief, ライオン bow tie, きつね scarf,
 * たぬき waist pouch) comes first, then the rest. */
const DECOS = [neckerchief, bowTie, scarf, waistPouch, glasses, pearls, shoulderBag, tote];

/** How many adult species there are, and how many 小物パターン (accessory patterns) they can be dressed in. */
export const ADULT_KINDS = 4;
export const DRESS_PATTERNS = DECOS.length;

/** Every species in every pattern: model pattern * ADULT_KINDS + k is species k (くま・ライオン・きつね・たぬき)
 * in pattern `pattern`. Pattern 0 gives each species its own accessory; each later pattern shifts who wears
 * what, so over the eight patterns every species wears every accessory once. */
function adults() {
  const species = [bear(), lion(), fox(), tanuki()];
  return Array.from({ length: ADULT_KINDS * DRESS_PATTERNS }, (_, i) => {
    const k = i % ADULT_KINDS;
    const sp = species[k];
    const pattern = Math.floor(i / ADULT_KINDS);
    const deco = DECOS[(k + 4 * pattern + Math.floor(pattern / 2)) % DECOS.length](sp.fit);
    return { parts: [...sp.parts, ...deco.parts], stamps: [...sp.stamps, ...(deco.stamps ?? [])] };
  });
}

/** Child body shared by the children (65-row scale): legs, feet, hips, torso, arms and a satchel
 * with shoulder straps. `sp` gives the species' colours; returns parts the species adds its head and tail to. */
function childBody(sp) {
  const tone = (c, hit) => (typeof c === 'function' ? c(hit) : c);
  const strap = (q, lo) => q[2] > lo && Math.abs(q[0]) > 0.34 && Math.abs(q[0]) < 0.54;
  const parts = [
    { c: [0, 21, 0], r: [7.8, 7, 7], col: sp.hip ?? sp.fur },
    { c: [0, 30, 0], r: [7.4, 11.5, 6.8], col: (hit) => (strap(hit.q, 0) && hit.q[1] > -0.3 ? sp.strap : sp.belly?.(hit.q) ? sp.pale : tone(sp.body ?? sp.fur, hit)) },
    { c: [0, 37.6, 0.4], r: [8, 4.6, 6.2], col: (hit) => (strap(hit.q, -0.2) ? sp.strap : tone(sp.body ?? sp.fur, hit)) },
    // satchel and flap
    { c: [0, 29, -8.4], r: [6, 6, 3.4], col: ({ q }) => (q[1] < 0.1 && q[1] > -0.6 && Math.abs(q[0]) < 0.5 && q[2] < -0.3 ? sp.strap : sp.pack) },
    { c: [0, 35, -8.8], r: [6.2, 2.6, 3.7], col: sp.flap },
  ];
  for (const s of [-1, 1]) {
    parts.push(
      { c: [s * 3.8, 11, 0], r: sp.leg ?? [3.6, 11, 4.4], col: sp.legCol ?? sp.fur },
      { c: [s * 3.9, 2.4, 1.8], r: sp.foot ?? [3.4, 2.4, 4.8], col: sp.paw },
      { c: [s * 8.2, 29.5, 0.8], r: [2.5, 9.2, 3], rot: [0, 0, s * 0.12], col: sp.armCol ?? sp.fur },
      { c: [s * 9, 20.8, 1.5], r: [2.6, 2.6, 2.9], col: sp.paw },
    );
  }
  return parts;
}

/** こぶた child (piglet): pink skin, a flat round snout with two nostrils, ears flopped forward, a curly tail;
 * red satchel. */
function piglet() {
  const C = COL.piglet;
  const head = { c: [0, 50, 1], r: [8.2, 7.6, 7.8] };
  const snout = { c: [0, 47.6, 8.4], r: [3.4, 2.7, 1.9] };
  const parts = [
    ...childBody({ fur: C.skin, pale: C.pale, paw: C.hoof, belly: (q) => q[2] > 0.3 && Math.abs(q[0]) < 0.55 && q[1] < 0.6, leg: [3.4, 11, 4.2], foot: [3, 2.4, 4.2], strap: '#8c2f2b', pack: '#b5413a', flap: '#c75249' }),
    { c: head.c, r: head.r, col: C.skin },
    { c: snout.c, r: snout.r, col: ({ q }) => (q[2] > 0.55 ? C.snout : C.skin) },
    // a curly tail: three beads in a loop under the satchel
    { c: [0.9, 18.4, -7.3], r: [1.2, 1.2, 1.2], col: C.skin },
    { c: [-0.5, 19.6, -7.9], r: [1.1, 1.1, 1.1], col: C.skin },
    { c: [0.7, 20.6, -8.1], r: [1, 1, 1], col: C.skin },
  ];
  for (const s of [-1, 1]) {
    parts.push(
      { c: [s * 3.6, 46.4, 6.2], r: [2.6, 2.2, 2.2], col: C.pale },
      { c: [s * 5, 57, 2.4], r: [3, 3.4, 1.2], rot: [-0.75, 0, -s * 0.35], col: innerEar(C.skin, C.ear, 0.4) },
    );
  }
  const stamps = [
    ...eyes(head, [0.44, 0.24, 0.86], { size: 2, iris: '#2a1a18', lid: C.lid }),
    patternStamp([0, snout.c[1], snout.c[2] + snout.r[2]], [0, 0, 1], ['a.a'], { a: C.nostril }),
  ];
  return { parts, stamps };
}

/** りす child (squirrel): a big bushy tail standing up behind the back and curling over at the top, tufted
 * pointed ears, puffy pale cheeks; yellow satchel. */
function squirrel() {
  const C = COL.squirrel;
  const head = { c: [0, 50, 1.2], r: [7.6, 7.2, 7.6] };
  const muz = { c: [0, 47.2, 7.2], r: [3.2, 2.8, 3] };
  const fluff = ({ p }) => (Math.sin(p[0] * 1.1) + Math.sin(p[1] * 0.9) + Math.sin(p[2] * 1.1) > 1.1 ? C.tailTip : C.tail);
  const parts = [
    ...childBody({ fur: C.fur, pale: C.pale, paw: C.dark, belly: (q) => q[2] > 0.3 && Math.abs(q[0]) < 0.5 && q[1] < 0.65, strap: '#a07a1e', pack: '#d9a62c', flap: '#e8b940' }),
    { c: head.c, r: head.r, col: C.fur },
    { c: muz.c, r: muz.r, col: ({ q }) => (q[1] < -0.2 ? C.pale : C.fur) },
  ];
  // the tail: beads from the rump back and up, then over toward the head
  parts.push(...tube([[0, 18, -9, 3], [0, 22, -13, 4.2], [0, 29, -15.6, 5], [0, 37, -16.4, 5.4], [0, 45, -15.6, 5.4], [0, 52, -12.8, 5], [0, 56.6, -9, 4.4], [0, 58, -5.2, 3.4]], fluff));
  for (const s of [-1, 1]) {
    parts.push(
      { c: [s * 4.2, 46.6, 5.2], r: [3, 2.6, 2.6], col: C.pale },
      { c: [s * 4.4, 58.4, -0.4], r: [1.9, 3.6, 1.3], rot: [0, 0, -s * 0.22], col: innerEar(C.fur, C.ear, 0.35) },
      { c: [s * 5.2, 61.6, -0.6], r: [1, 1.7, 0.9], rot: [0, 0, -s * 0.22], col: C.dark },
    );
  }
  const stamps = [
    ...eyes(head, [0.45, 0.22, 0.86], { size: 2, iris: '#1a1210', shine: '#f4ead8', lid: C.lid }),
    noseStamp([0, muz.c[1] + muz.r[1] * 0.45, muz.c[2] + muz.r[2] * 0.88], [0, 0.35, 1], { col: C.nose, w: 2, h: 1 }),
  ];
  return { parts, stamps };
}

/** ねずみ child (mouse): big round ears held out to the sides, a pointed snout with a pink nose, a long bare
 * tail trailing along the floor; blue satchel. */
function mouse() {
  const C = COL.mouse;
  const head = { c: [0, 49.6, 1.2], r: [7.2, 7, 7.2] };
  const snout = { c: [0, 47.4, 7.4], r: [3.4, 3, 4.6] };
  const parts = [
    ...childBody({ fur: C.fur, pale: C.pale, paw: C.paw, belly: (q) => q[2] > 0.3 && Math.abs(q[0]) < 0.55 && q[1] < 0.6, foot: [3, 2.2, 5.4], strap: '#36566b', pack: '#4f7189', flap: '#5d8199' }),
    { c: head.c, r: head.r, col: C.fur },
    { c: snout.c, r: snout.r, col: ({ q }) => (q[1] < -0.15 ? C.pale : C.fur) },
  ];
  // the tail: thin beads from the rump down to the floor, then curving out to one side
  parts.push(...tube([[0, 18, -8.2, 1.3], [0, 10.5, -12, 1.1], [0, 3.4, -15.8, 1], [0, 1.2, -19.6, 0.95], [1.6, 1.2, -23.4, 0.9], [4.6, 1.2, -24.8, 0.85], [7, 1.2, -24, 0.8]], C.tail));
  for (const s of [-1, 1]) {
    parts.push({ c: [s * 7.2, 57.2, -0.6], r: [4.6, 4.6, 1.2], rot: [0, -s * 0.35, -s * 0.2], col: innerEar(C.fur, C.ear, 0.5) });
  }
  const stamps = [
    ...eyes(head, [0.44, 0.2, 0.87], { size: 2, iris: '#161210', lid: C.lid }),
    noseStamp([0, snout.c[1] + snout.r[1] * 0.2, snout.c[2] + snout.r[2] * 0.96], [0, 0.15, 1], { col: C.nose, w: 2, h: 2 }),
  ];
  return { parts, stamps };
}

/** Models per subject id; figures of one kind take the next model in turn (see parts.js syncSlots). */
export const CAST_MODELS = {
  adult: adults(),
  child: [piglet(), squirrel(), mouse()],
  baby: [cub()],
  dog: [dog()],
  cat: [cat()],
};

/** Sprite height in pixels per subject (one shared texel: 1.70 m / 96 px ≈ 1.77 cm). */
export const SPRITE_ROWS = { adult: 96, child: 65, baby: 25, dog: 31, cat: 17 };
