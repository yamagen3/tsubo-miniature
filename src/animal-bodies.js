// Upright animal people with fur only (no clothes): a soft, simple, pear-shaped body like a flocked figurine,
// species markings (lighter belly, darker paws) and ONE accessory so roles read at a glance.
import { Cv, lite, dark } from './pixel-canvas.js';
import { SPECIES, head } from './animal-heads.js';

/** Darker paws and lighter belly / chest patch per species. */
export const PAW = { bear: '#5b4332', rabbit: '#bdb3a5', cat: '#6a6154', dog: '#d9b47c' };
export const BELLY = { bear: '#b99b72', rabbit: '#f0eadf', cat: '#cdc3b0', dog: '#e4c895' };

/** Build dimensions per role: m = adult man, f = adult woman, k = child. R is the sprite's row count without the outline. */
function geom(kind, name) {
  const base = {
    m: { R: 71, S: 12, tw: 7, aw: 3, torso: 23, arm: 25, shoe: 3, lw: 6, W: 28 },
    f: { R: 71, S: 12, tw: 6, aw: 3, torso: 22, arm: 24, shoe: 3, lw: 5, W: 26 },
    k: { R: 48, S: 10, tw: 5, aw: 2, torso: 14, arm: 15, shoe: 2, lw: 4, W: 20 },
  }[kind];
  const top = SPECIES[name].earRoom;
  const shY = top + base.S + 2;
  return { ...base, top, shY, hipY: shY + base.torso, ground: base.R, cx: base.W / 2 };
}

function tail(c, name, view, g) {
  const { cx, hipY } = g;
  if (name === 'bear') {
    if (view === 'side') c.shell(cx - 7, hipY + 1, 2, 2.2, SPECIES.bear.fur);
    else if (view === 'back') c.shell(cx, hipY + 4, 2.4, 2.4, SPECIES.bear.fur);
  } else if (name === 'rabbit') {
    if (view === 'side') c.shell(cx - 7, hipY + 2, 2.6, 2.6, '#f1ece2');
    else if (view === 'back') c.shell(cx, hipY + 4, 2.8, 2.8, '#f1ece2');
  }
}

function furBody(c, g, name, view) {
  const { cx, shY, hipY, tw, aw, arm, ground, lw } = g;
  const fur = SPECIES[name].fur;
  const lo = dark(fur, 0.82);
  const paw = PAW[name];
  const belly = BELLY[name];
  const midY = (shY + hipY) / 2 + 1;
  const sl = g.torso / 2 + 2;
  const footH = g.shoe + 1;
  const legTop = hipY - 2;
  const legBot = ground - footH;
  const armEnd = shY + arm;
  const inside = (col) => (nx, ny, x, y) => (c.get(x, y) ? col : null);

  if (view === 'side') {
    const td = Math.round(tw * 0.85) + 1;
    c.rect(cx - 3, legTop, 6, legBot - legTop, lo);
    c.rect(cx - 4, legTop, 6, legBot - legTop, fur);
    c.rect(cx - 5, legBot, 10, footH, paw);
    c.rect(cx - 5, legBot, 10, 1, lite(paw, 0.15));
    c.px(cx + 4, legBot, null);
    c.shell(cx, midY, td, sl, fur);
    c.ell(cx + td * 0.5, midY + 2, td * 0.6, sl * 0.72, inside(belly));
    c.rect(cx - 1, shY + 1, aw + 1, armEnd - 5 - shY - 1, fur);
    c.rect(cx - 1, armEnd - 6, aw + 1, 6, paw);
    c.px(cx - 1, armEnd - 1, null);
    return;
  }
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? cx + 1 : cx - 1 - lw;
    c.rect(x0, legTop, lw, legBot - legTop, fur);
    c.rect(s > 0 ? x0 + lw - 1 : x0, legTop + 6, 1, legBot - legTop - 6, lo);
    c.rect(x0 - 1, legBot, lw + 2, footH, paw);
    c.rect(x0 - 1, legBot, lw + 2, 1, lite(paw, 0.15));
    c.px(x0 - 1, legBot, null).px(x0 + lw, legBot, null);
  }
  c.rect(cx - lw, legTop, lw * 2, 5, fur);
  for (const s of [-1, 1]) c.shell(cx + s * (lw / 2 + 1), legTop + 6, lw * 0.8 + 1, 7, fur);
  c.shell(cx, midY + 1, tw + 2, sl + 1, fur); // pear-shaped torso
  if (view === 'front') c.ell(cx, midY + 2, tw * 0.9, sl * 0.8, inside(belly));
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? cx + tw + 1 : cx - tw - 1 - aw;
    c.rect(x0, shY + 1, aw, armEnd - 5 - shY - 1, fur);
    c.rect(x0, armEnd - 6, aw, 6, paw);
    c.rect(s > 0 ? x0 + aw - 1 : x0, shY + 1, 1, armEnd - shY - 7, lo);
    c.px(x0, armEnd - 1, null).px(x0 + aw - 1, armEnd - 1, null);
    c.px(s > 0 ? x0 + aw - 1 : x0, shY + 1, null);
  }
}

/** Red neckerchief (man), pearl necklace (woman), backpack (child). */
function accessory(c, g, acc, view) {
  if (!acc) return;
  const { cx, shY, tw } = g;
  if (acc.type === 'neckerchief') {
    const col = acc.color;
    if (view === 'front') {
      c.poly([[cx - 5, shY - 1.5], [cx + 5, shY - 1.5], [cx + 1, shY + 6], [cx - 1, shY + 6]], col);
      c.line(cx - 5, shY - 1, cx - 1, shY + 5, lite(col, 0.22));
      for (const [x, y] of [[-2, 1], [1, 2], [-1, 3], [2, 0]]) c.px(cx + x, shY + y, lite(col, 0.35));
    } else if (view === 'side') {
      c.rect(cx - 3, shY - 2, 6, 3, col);
      c.rect(cx - 5, shY, 3, 4, dark(col, 0.85));
    } else {
      c.rect(cx - 4, shY - 2, 8, 3, col);
      c.poly([[cx - 2, shY + 1], [cx + 2, shY + 1], [cx, shY + 4]], dark(col, 0.85));
    }
  } else if (acc.type === 'pearls') {
    // 1px bright beads with a dark gap between them, so the string reads from across a room
    const bead = '#fffaf0';
    const gap = '#8a7a5c';
    if (view === 'front') {
      [[-4, 0], [-4, 1], [-3, 2], [-2, 3], [-1, 3], [0, 3], [1, 3], [2, 3], [3, 2], [3, 1], [3, 0]].forEach(([x, y], i) => c.px(cx + x, shY + y - 1, i % 2 ? gap : bead));
      c.rect(cx - 1, shY + 4, 2, 2, bead).rect(cx - 1, shY + 6, 2, 1, gap);
    } else if (view === 'side') {
      c.px(cx - 2, shY - 1, bead).px(cx - 2, shY, gap).px(cx + 1, shY, bead).px(cx + 2, shY, gap);
    } else {
      for (let x = -3; x < 3; x++) c.px(cx + x, shY - 1, x % 2 ? gap : bead);
    }
  } else if (acc.type === 'backpack') {
    const col = acc.color;
    const lo = dark(col, 0.78);
    if (view === 'front') {
      for (const s of [-1, 1]) c.rect(s > 0 ? cx + 2 : cx - 4, shY - 1, 2, 11, col);
      c.rect(cx - 4, shY + 5, 8, 1, lo);
    } else if (view === 'side') {
      c.rect(cx - 8, shY + 1, 5, 14, col);
      c.rect(cx - 8, shY + 1, 5, 2, lite(col, 0.15));
      c.rect(cx - 7, shY + 8, 3, 4, lo);
      c.rect(cx - 2, shY, 2, 8, col);
    } else {
      c.rect(cx - tw + 1, shY + 1, tw * 2 - 2, 15, col);
      c.rect(cx - tw + 1, shY + 1, tw * 2 - 2, 3, lite(col, 0.15));
      c.rect(cx - 3, shY + 9, 6, 4, lo).rect(cx - 3, shY + 9, 6, 1, lite(lo, 0.2));
    }
  }
}

/** A standing adult or child: { kind: 'm' | 'f' | 'k', sp: 'bear' | 'rabbit', acc }. */
export function biped(spec, view, blink) {
  const g = geom(spec.kind, spec.sp);
  const c = new Cv(g.W, g.R);
  tail(c, spec.sp, view, g);
  furBody(c, g, spec.sp, view);
  c.rect(g.cx - 2, g.top + g.S - 1, 4, 3, dark(SPECIES[spec.sp].fur, 0.9)); // neck
  accessory(c, g, spec.acc, view);
  head(c, spec.sp, view, view === 'side' ? g.cx + 1 : g.cx, g.top, g.S, blink);
  return c;
}
