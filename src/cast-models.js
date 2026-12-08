// The cast as small 3D models (ellipsoids plus pixel stamps) that sprite-model.js renders to pixel art.
// Built so each species reads at a glance (see DESIGN.md「人形 v5」): its trait breaks the silhouette
// (bear: round ears and a pale, jutting muzzle; rabbit: long ears and big hind feet; dog: floppy ears and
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

/** くま standing upright. role 'adult' (with a red neckerchief) or 'child' (with a backpack). */
function bear(role) {
  const C = COL.bear;
  const child = role === 'child';
  const belly = (q) => q[2] > 0.28 && Math.abs(q[0]) < 0.62 && q[1] < 0.62 && q[1] > -0.8;
  const strap = (q, lo) => child && q[2] > lo && Math.abs(q[0]) > 0.36 && Math.abs(q[0]) < 0.56;
  const g = child
    ? { leg: [4, 11, 0, 4, 11, 5], foot: [4.2, 2.6, 1.8, 3.8, 2.6, 5.2], hip: [21, 8.4, 7, 7.4], torso: [30, 8.2, 12, 7.4], shoulder: [37.8, 8.9, 4.8, 6.8], arm: [9, 29.5, 2.8, 9.5, 3.3], paw: [9.8, 20.5, 3, 3, 3.3], head: [0, 52, 1.5, 10.5, 9.8, 9.8], cheek: [7.6, 48.5, 3, 4.4, 4, 4.4], ear: [8.3, 60.5, 4, 2.8], muz: [0, 48, 9.8, 5, 3.8, 4.2], tail: [18, -7.6, 2.8] }
    : { leg: [4.3, 14, 0, 4.1, 14, 5.6], foot: [4.5, 3, 1.8, 4, 3.2, 6], hip: [26, 9.8, 9, 8.6], torso: [41, 9.2, 19, 9.2], shoulder: [52, 10.6, 4.5, 8.2], arm: [9.6, 40, 3.1, 13, 4], paw: [10.6, 27.5, 3.3, 3.4, 4], head: [0, 69, 1.5, 11, 10, 10], cheek: [8, 65, 3, 4.8, 4.4, 4.8], ear: [8.6, 78, 4.3, 3], muz: [0, 64.5, 10, 5.8, 4.4, 5], tail: [25, -9.4, 3.3] };
  const head = { c: g.head.slice(0, 3), r: g.head.slice(3) };
  const muz = { c: g.muz.slice(0, 3), r: g.muz.slice(3) };
  const parts = [
    { c: [0, g.hip[0], 0], r: g.hip.slice(1), col: C.fur },
    { c: [0, g.torso[0], 0], r: g.torso.slice(1), col: ({ q }) => (strap(q, 0) && q[1] > -0.3 ? '#3f5b6e' : belly(q) ? C.pale : C.fur) },
    { c: [0, g.shoulder[0], 0.5], r: g.shoulder.slice(1), col: ({ q }) => (strap(q, -0.2) ? '#3f5b6e' : C.fur) },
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
  if (child) {
    // a squarish satchel: the pack and an overhanging flap
    parts.push(
      { c: [0, 29, -9], r: [6.2, 6, 3.5], col: ({ q }) => (q[1] < 0.1 && q[1] > -0.6 && Math.abs(q[0]) < 0.5 && q[2] < -0.3 ? '#3f5b6e' : '#4f6f86') },
      { c: [0, 35.2, -9.4], r: [6.4, 2.7, 3.8], col: '#5d7f96' },
    );
  } else {
    parts.push(
      { c: [0, 56, 1], r: [9.5, 2.6, 8.6], col: '#a8473d' },
      { c: [0, 51, 7.8], r: [5.5, 5, 1.6], rot: [-0.08, 0, 0], col: triangle('#9c3f36') },
    );
  }
  const stamps = [
    ...eyes(head, [0.42, 0.24, 0.88], { size: 2, lid: C.lid }),
    noseStamp([0, muz.c[1] + muz.r[1] * 0.45, muz.c[2] + muz.r[2] * 0.88], [0, 0.35, 1], { col: C.nose, w: 4, h: 2 }),
    patternStamp([0, muz.c[1] - muz.r[1] * 0.2, muz.c[2] + muz.r[2] * 0.95], [0, 0.2, 1], ['a', 'a'], { a: '#3a2a20' }),
  ];
  return { parts, stamps };
}

/** うさぎ standing upright, with a pearl necklace. */
function rabbit() {
  const C = COL.rabbit;
  const head = { c: [0, 66.5, 1], r: [8.4, 8.6, 8.8] };
  const parts = [
    { c: [0, 27, -0.5], r: [9, 8.5, 7.8], col: C.fur },
    { c: [0, 42, 0], r: [8.8, 16.5, 7.8], col: patched(C.fur, C.pale, (q) => q[2] > 0.3 && Math.abs(q[0]) < 0.6 && q[1] < 0.7) },
    { c: [0, 51, 0.2], r: [8.4, 6.8, 6.8], col: C.fur },
    { c: head.c, r: head.r, col: C.fur },
    { c: [0, 26, -8.5], r: [3.8, 3.8, 3.8], col: C.tail },
    {
      // pearls on a dark cord, draped onto the upper chest, with a gold clasp bead at the front
      c: [0, 54.6, 1.6], r: [6.8, 2, 5.8], rot: [0.34, 0, 0],
      col: ({ q }) => {
        if (q[2] > 0.72 && Math.abs(q[0]) < 0.2) return '#b88c3e';
        return Math.floor(((Math.atan2(q[0], q[2]) + Math.PI) / (2 * Math.PI)) * 10) % 2 ? '#5b4d42' : '#fffdf8';
      },
    },
  ];
  for (const s of [-1, 1]) {
    parts.push(
      { c: [s * 4.2, 2.4, 2.5], r: [3.4, 2.4, 6.5], col: C.paw },
      { c: [s * 4.8, 15.5, -0.8], r: [4.6, 11.5, 5.6], col: C.fur },
      { c: [s * 8.2, 42, 1], r: [2.6, 11.5, 3], rot: [0, 0, s * 0.1], col: C.fur },
      { c: [s * 9.6, 30.5, 1.6], r: [2.9, 2.8, 3.1], col: C.paw },
      { c: [s * 3.5, 63, 6.6], r: [3.9, 3.3, 3.5], col: C.pale },
      {
        c: [s * 3.6, 82, -1], r: [2.7, 9.5, 2], rot: [-0.06, 0, -s * 0.16],
        col: ({ q }) => (q[2] > 0.2 && Math.abs(q[0]) < 0.55 && q[1] > -0.75 && q[1] < 0.9 ? C.ear : C.fur),
      },
    );
  }
  const stamps = [
    ...eyes(head, [0.43, 0.22, 0.87], { size: 2, iris: '#2a1d1a', shine: '#d8cfc4', lid: C.lid }),
    noseStamp([0, 64.7, 9.7], [0, 0.2, 1], { col: C.nose, w: 2, h: 1 }),
    patternStamp([0, 63.1, 9.8], [0, 0.2, 1], ['a'], { a: C.mouth }),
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

/** Models per subject id; adults alternate between the two. */
export const CAST_MODELS = {
  adult: [bear('adult'), rabbit()],
  child: [bear('child')],
  baby: [cub()],
  dog: [dog()],
  cat: [cat()],
};

/** Sprite height in pixels per subject (one shared texel: 1.70 m / 96 px ≈ 1.77 cm). */
export const SPRITE_ROWS = { adult: 96, child: 65, baby: 25, dog: 31, cat: 17 };
