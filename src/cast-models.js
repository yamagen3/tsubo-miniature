// The cast as small 3D models (ellipsoids plus pixel stamps) that sprite-model.js renders to pixel art.
// Built so each species reads at a glance (see DESIGN.md「人形 v5」): its trait breaks the silhouette
// (bear: round ears and a pale, jutting muzzle; lion: a mane; rabbit: long ears and big hind feet; dog: floppy ears and
// a long muzzle with a blaze; cat: pointed ears, a raised tail and tabby bands), and colour sits where
// the species carries it (pale muzzle and chest, darker paws, pink inner ears).
// Units are sprite pixels at the adult scale before fitting; the figure faces +Z with its feet at y = 0.
// Widths stay close to the data.js footprints, and each model is centred front-to-back so frames line up.
import { eyeStamp, noseStamp, patternStamp } from './sprite-model.js';

const COL = {
  bear: { fur: '#7b5a3c', pale: '#c8a47a', paw: '#4b3627', ear: '#4d3829', nose: '#1b1310', lid: '#3e2e22' },
  rabbit: { fur: '#bfb4a5', pale: '#efe9df', paw: '#e2dbcf', ear: '#d5999a', nose: '#a85d68', mouth: '#7a494e', tail: '#f7f3ec', lid: '#9c9184' },
  dog: { fur: '#c08a4a', pale: '#eedcbc', ear: '#8c5b2d', nose: '#1a1310', collar: '#a03e32', lid: '#7a5530' },
  cat: { fur: '#9c9284', stripe: '#5c534a', pale: '#efe8db', ear: '#dfa3a0', nose: '#c4868a', eye: '#c19a2c', lid: '#5d564d', ribbon: '#c9403e' },
  lion: { fur: '#c9a25e', pale: '#efe0bf', mane: '#8a5a2b', maneDark: '#6e4421', paw: '#b88f4f', nose: '#5a3a2e', lid: '#6b4a2a', tie: '#2f4a7a', tieDark: '#243a61' },
  fox: { fur: '#c46a32', pale: '#f2e9dc', dark: '#3b2a22', nose: '#1b1310', lid: '#7a4320', scarf: '#2f6f73', scarfDark: '#255a5e' },
  tanuki: { fur: '#8d7458', tip: '#6a5b4c', pale: '#e8dfcf', cheek: '#cfc4b2', dark: '#2f2722', mask: '#3a3029', nose: '#1b1310' },
  fawn: { fur: '#b8743e', pale: '#f1e6d4', spot: '#f6efe2', ear: '#e6b8a8', hoof: '#3a2c24', nose: '#1d1512', lid: '#7c4c28' },
  lamb: { wool: '#f1ead9', woolShade: '#ddd3bd', skin: '#d8b996', muzzle: '#e6cfb3', ear: '#e7a9a3', hoof: '#5a463a', nose: '#8a5a52', lid: '#8c6d52' },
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
/** A downward-pointing triangle on a thin plate (neckerchief). */
const triangle = (col) => ({ q }) => (Math.abs(q[0]) < (q[1] + 1) / 2 ? col : null);

function eyes(head, u, opts) {
  return [-1, 1].map((s) => {
    const e = onSurface(head.c, head.r, [s * u[0], u[1], u[2]]);
    return eyeStamp(e.at, e.n, opts);
  });
}

/** くま standing upright, with a red neckerchief. */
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
  parts.push(
    { c: [0, 56, 1], r: [9.5, 2.6, 8.6], col: '#a8473d' },
    { c: [0, 51, 7.8], r: [5.5, 5, 1.6], rot: [-0.08, 0, 0], col: triangle('#9c3f36') },
  );
  const stamps = [
    ...eyes(head, [0.42, 0.24, 0.88], { size: 2, lid: C.lid }),
    noseStamp([0, muz.c[1] + muz.r[1] * 0.45, muz.c[2] + muz.r[2] * 0.88], [0, 0.35, 1], { col: C.nose, w: 4, h: 2 }),
    patternStamp([0, muz.c[1] - muz.r[1] * 0.2, muz.c[2] + muz.r[2] * 0.95], [0, 0.2, 1], ['a', 'a'], { a: '#3a2a20' }),
  ];
  return { parts, stamps };
}

/** ライオン standing upright: a big scalloped mane framing a short-muzzled face, small round ears, a pale
 * belly, and a thin tail ending in a dark tuft. Wears a navy bow tie under the chin. */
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
    // bow tie
    { c: [0, 56.5, 7.2], r: [1, 1.2, 0.9], col: C.tieDark },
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
      { c: [s * 2.3, 56.5, 6.6], r: [2.2, 1.5, 1], col: C.tie },
    );
  }
  const stamps = [
    ...eyes(head, [0.42, 0.24, 0.88], { size: 2, iris: '#2a1a0e', lid: C.lid }),
    noseStamp([0, muz.c[1] + muz.r[1] * 0.5, muz.c[2] + muz.r[2] * 0.9], [0, 0.3, 1], { col: C.nose, w: 3, h: 2 }),
    patternStamp([0, muz.c[1] - muz.r[1] * 0.25, muz.c[2] + muz.r[2] * 0.95], [0, 0.2, 1], ['a'], { a: '#6b4a3a' }),
  ];
  return { parts, stamps };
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
 * "stockings", and a big brush tail with a white tip. Wears a teal knitted scarf. */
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
    // knitted scarf: a thick ring with ribs, and one end hanging down the chest
    { c: [0, 56.4, 0.8], r: [9, 3, 7.9], col: ({ p }) => (Math.floor(p[1] * 1.4) % 2 ? C.scarf : C.scarfDark) },
    { c: [0, 48.5, 7.3], r: [2.7, 6.4, 1.3], rot: [-0.12, 0, 0], col: ({ q }) => (q[1] < -0.7 ? C.scarfDark : C.scarf) },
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
  return { parts, stamps };
}

/** たぬき standing upright: a chubby body, a dark mask across the eyes under a pale brow, small round dark
 * ears, fluffy cheeks, dark legs, arms and chest band, and a bushy tail with a dark tip. Wears a waist pouch. */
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
    // waist pouch: a belt and a pouch with a flap at the front
    { c: [0, 29.5, 0.5], r: [10.4, 1.6, 9.1], col: '#5e4128' },
    { c: [0, 27.4, 8.9], r: [4.8, 3.6, 2.3], col: ({ q }) => (q[1] > 0.25 ? '#6f4a2b' : '#94643a') },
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
  return { parts, stamps };
}

/** Child body shared by the herbivore children (65-row scale): legs, feet, hips, torso, arms and a satchel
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

/** うさぎ child: long upright ears, pale cheeks, big feet, a cotton tail; red satchel. */
function rabbitKid() {
  const C = COL.rabbit;
  const head = { c: [0, 50, 1], r: [8.4, 8, 8.2] };
  const parts = [
    ...childBody({ fur: C.fur, pale: C.pale, paw: C.paw, belly: (q) => q[2] > 0.3 && Math.abs(q[0]) < 0.55 && q[1] < 0.6, foot: [3.4, 2.2, 5.8], strap: '#8c2f2b', pack: '#b5413a', flap: '#c75249' }),
    { c: head.c, r: head.r, col: C.fur },
    { c: [0, 19, -7.6], r: [3.4, 3.4, 3.4], col: C.tail },
  ];
  for (const s of [-1, 1]) {
    parts.push(
      { c: [s * 3.3, 47.4, 6.4], r: [3.5, 3, 3.1], col: C.pale },
      {
        c: [s * 3.3, 63, -0.6], r: [2.5, 7.4, 1.8], rot: [-0.06, 0, -s * 0.15],
        col: ({ q }) => (q[2] > 0.2 && Math.abs(q[0]) < 0.55 && q[1] > -0.75 && q[1] < 0.9 ? C.ear : C.fur),
      },
    );
  }
  const stamps = [
    ...eyes(head, [0.43, 0.2, 0.87], { size: 2, iris: '#2a1d1a', shine: '#d8cfc4', lid: C.lid }),
    noseStamp([0, 48.9, 9.4], [0, 0.2, 1], { col: C.nose, w: 2, h: 1 }),
  ];
  return { parts, stamps };
}

/** こじか (fawn): big ears held out to the sides, a short muzzle with a dark nose, white spots down the back,
 * long thin legs with dark hooves, a short white tail; yellow satchel. */
function fawn() {
  const C = COL.fawn;
  const head = { c: [0, 50, 1.2], r: [7.4, 7.4, 7.6] };
  const muz = { c: [0, 46.4, 8.2], r: [3, 3, 5] };
  // two rows of spots either side of the spine, on the back half
  const spots = ({ p, q }) => {
    if (q[2] > -0.15 || Math.abs(q[0]) < 0.12) return null;
    const u = p[1] / 5;
    const v = Math.abs(p[0]) / 3 + (Math.round(u) % 2) * 0.5;
    const dot = Math.hypot(u - Math.round(u), (v - Math.round(v)) * 0.8) < 0.2;
    return dot && Math.round(v) >= 1 && Math.round(v) <= 2 ? C.spot : null;
  };
  const body = (hit) => spots(hit) ?? C.fur;
  const parts = [
    ...childBody({ fur: C.fur, pale: C.pale, paw: C.hoof, body, hip: body, leg: [2.9, 11, 3.6], foot: [2.6, 2.4, 3.6], strap: '#a07a1e', pack: '#d9a62c', flap: '#e8b940' }),
    { c: head.c, r: head.r, col: C.fur },
    // a long muzzle, fawn on top with a pale chin; a pale patch on the throat
    { c: muz.c, r: muz.r, col: ({ q }) => (q[1] < -0.45 ? C.pale : C.fur) },
    { c: [0, 42.4, 4.2], r: [3.2, 2.6, 2.4], col: C.pale },
    { c: [0, 24, -7.4], r: [2.4, 3, 2], rot: [0.4, 0, 0], col: C.pale },
  ];
  for (const s of [-1, 1]) {
    parts.push({
      c: [s * 9, 55, -0.5], r: [2.3, 5.4, 1.3], rot: [0, 0, -s * 1.0],
      col: ({ q }) => (q[2] > 0.2 && Math.abs(q[0]) < 0.55 && Math.abs(q[1]) < 0.75 ? C.ear : C.fur),
    });
  }
  const stamps = [
    ...eyes(head, [0.45, 0.18, 0.87], { size: 2, iris: '#1a1210', lid: C.lid }),
    noseStamp([0, muz.c[1] + muz.r[1] * 0.4, muz.c[2] + muz.r[2] * 0.88], [0, 0.3, 1], { col: C.nose, w: 3, h: 2 }),
  ];
  return { parts, stamps };
}

/** ひつじ child (lamb): a woolly lumpy body and topknot, a bare tan face and ears held out sideways, tan
 * legs and hands below the wool; blue satchel. */
function lamb() {
  const C = COL.lamb;
  const head = { c: [0, 50, 1.4], r: [6.8, 7.2, 7] };
  const wool = ({ p }) => (Math.sin(p[0] * 1.3) + Math.sin(p[1] * 1.25) + Math.sin(p[2] * 1.3) > 1.1 ? C.woolShade : C.wool);
  const parts = [
    ...childBody({ fur: C.wool, body: wool, hip: wool, pale: C.wool, paw: C.hoof, legCol: ({ q }) => (q[1] > 0.1 ? C.wool : C.skin), armCol: ({ q }) => (q[1] > -0.2 ? C.wool : C.skin), leg: [3.4, 11, 4.2], foot: [2.8, 2.4, 4], strap: '#36566b', pack: '#4f7189', flap: '#5d8199' }),
    { c: head.c, r: head.r, col: ({ q }) => (q[2] > 0.05 && q[1] < 0.3 ? C.skin : C.wool) },
    { c: [0, 46.8, 6.8], r: [3.4, 3, 3.3], col: C.muzzle },
    // a curly topknot and a ruff of wool where the neck meets the shoulders
    { c: [-1.8, 56.2, 0.8], r: [3, 2.8, 3], col: wool },
    { c: [1.8, 56.6, 0], r: [3, 2.8, 3], col: wool },
    { c: [0, 55.6, 2.6], r: [2.6, 2.4, 2.4], col: C.wool },
    { c: [0, 42.4, 0], r: [8.6, 3.4, 7], col: wool },
  ];
  for (const s of [-1, 1]) {
    parts.push(
      // lumps that break the outline: shoulders and hips
      { c: [s * 6.4, 36, 0], r: [3.4, 3.6, 4.6], col: wool },
      { c: [s * 6, 22, -1.5], r: [3.4, 3.6, 4.6], col: wool },
      { c: [s * 8.4, 51.6, 0], r: [3.8, 1.7, 2.1], rot: [0, 0, s * 0.25], col: ({ q }) => (q[2] > 0.2 && Math.abs(q[1]) < 0.5 && Math.abs(q[0]) < 0.6 ? C.ear : C.skin) },
    );
  }
  const stamps = [
    ...eyes(head, [0.44, 0.15, 0.88], { size: 2, iris: '#211816', lid: C.lid }),
    noseStamp([0, 47.6, 9.9], [0, 0.3, 1], { col: C.nose, w: 2, h: 1 }),
  ];
  return { parts, stamps };
}

/** Models per subject id; figures of one kind take the next model in turn (see parts.js syncSlots). */
export const CAST_MODELS = {
  adult: [bear(), lion(), fox(), tanuki()],
  child: [rabbitKid(), fawn(), lamb()],
  baby: [cub()],
  dog: [dog()],
  cat: [cat()],
};

/** Sprite height in pixels per subject (one shared texel: 1.70 m / 96 px ≈ 1.77 cm). */
export const SPRITE_ROWS = { adult: 96, child: 65, baby: 25, dog: 31, cat: 17 };
