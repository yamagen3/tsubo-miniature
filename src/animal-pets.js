// Baby (sitting), dog and cat painters: a lighter belly / face patch separates the features at small sizes.
import { Cv, lite, dark } from './pixel-canvas.js';
import { SPECIES, head } from './animal-heads.js';
import { BELLY, PAW } from './animal-bodies.js';

const clip = (c, col) => (nx, ny, x, y) => (c.get(x, y) ? col : null);

/** Baby (sitting): { sp, bib }. */
export function baby(spec, view, blink) {
  const spn = spec.sp;
  const sp = SPECIES[spn];
  const W = 16;
  const c = new Cv(W, 18);
  const cx = W / 2;
  const col = sp.fur;
  const lo = dark(col, 0.82);
  const top = Math.max(0, sp.earRoom - 2);
  const pw = PAW[spn];
  const bel = BELLY[spn];
  // The head sits on rows 0–7 so the figure reaches its real height; an upper body joins it to the seated torso.
  if (view === 'side') {
    c.shell(cx, 10.8, 3.2, 3.2, col);
    c.shell(cx - 1, 14, 5, 3.8, col);
    c.ell(cx + 1.5, 14.6, 2.6, 2.8, clip(c, bel));
    c.rect(cx - 5, 12, 2, 3, lo);
    c.shell(cx + 3, 16.4, 3.4, 1.7, col);
    c.shell(cx + 6, 16.8, 2.2, 1.3, pw);
    c.shell(cx + 1, 13.6, 1.4, 2.4, dark(col, 0.9));
    c.shell(cx + 1, 15.4, 1.2, 1.2, pw);
    if (spec.bib) c.rect(cx + 2, 12, 2, 4, '#efe9da');
    head(c, spn, 'side', cx + 1, top, 8, blink);
    return c;
  }
  c.shell(cx, 10.5, 3.2, 3, col);
  c.shell(cx, 13.6, 3.9, 4.6, col);
  for (const s of [-1, 1]) {
    c.shell(cx + s * 4.6, 13.2, 1.5, 2.8, dark(col, 0.92));
    c.shell(cx + s * 4.7, 15.9, 1.2, 1.2, pw);
    c.shell(cx + s * 2.2, 17, 2.2, 1.2, col);
    c.shell(cx + s * 2.6, 17.4, 2.1, 0.9, pw);
  }
  if (view === 'front') {
    c.ell(cx, 14.4, 2.5, 3.2, clip(c, bel));
    if (spec.bib) {
      c.poly([[cx - 3, 11.5], [cx + 3, 11.5], [cx + 2.5, 16], [cx, 17], [cx - 2.5, 16]], '#f0eadb');
      c.rect(cx - 3, 11, 6, 1, spec.bib);
      c.px(cx - 1, 14, spec.bib).px(cx, 14, spec.bib).px(cx - 1, 13, spec.bib).px(cx, 13, spec.bib);
    }
  } else if (spec.bib) c.rect(cx - 3, 11, 6, 1, spec.bib);
  head(c, spn, view, cx, top, 8, blink);
  return c;
}

/** Dog: { collar }. */
export function dog(spec, view, blink) {
  const sp = SPECIES.dog;
  const fur = sp.fur;
  const lo = dark(fur, 0.8);
  const hi = lite(fur, 0.14);
  const col = spec.collar;
  const chest = BELLY.dog;
  const paw = PAW.dog;
  if (view === 'side') {
    const W = 30;
    const cx = 13;
    const c = new Cv(W, 22);
    c.poly([[cx - 8, 8], [cx - 13, 4], [cx - 12, 2], [cx - 7, 6]], lite(fur, 0.05));
    c.poly([[cx - 8, 8], [cx - 11, 6], [cx - 7, 8]], hi);
    c.rect(cx - 6, 13, 3, 9, lo).rect(cx + 6, 13, 3, 9, lo);
    c.rect(cx - 8, 13, 3, 9, fur).rect(cx + 4, 13, 3, 9, fur);
    c.rect(cx - 8, 20, 3, 2, paw).rect(cx + 4, 20, 3, 2, paw);
    c.rect(cx - 6, 20, 3, 2, dark(paw, 0.85)).rect(cx + 6, 20, 3, 2, dark(paw, 0.85));
    c.shell(cx - 1, 11, 9, 4.6, fur);
    c.ell(cx + 5.5, 12.5, 3.8, 4.4, chest);
    c.ell(cx + 1, 14.2, 6, 1.6, (nx, ny, x, y) => (c.get(x, y) ? lite(fur, 0.2) : null));
    c.shell(cx + 6, 7.6, 3.4, 4.2, fur);
    head(c, "dog", "side", cx + 9, 0, 8, blink);
    if (col) c.rect(cx + 5, 8, 4, 2, col).px(cx + 9, 10, "#d0b46a");
    return c;
  }
  const W = 12;
  const cx = 6;
  const c = new Cv(W, 22);
  if (view === 'back') c.poly([[cx - 1, 11], [cx + 1, 11], [cx + 2, 3], [cx - 2, 3]], hi);
  c.shell(cx, 14, 4.2, 5.6, fur);
  c.rect(cx - 4, 15, 3, 7, fur).rect(cx + 1, 15, 3, 7, fur);
  c.rect(cx - 4, 19, 3, 3, paw).rect(cx + 1, 19, 3, 3, paw);
  if (view === 'front') {
    c.ell(cx, 14, 2.6, 4.2, (nx, ny, x, y) => (c.get(x, y) ? chest : null));
    if (col) c.rect(cx - 3, 10, 6, 2, col).px(cx, 12, '#d0b46a');
  } else if (col) c.rect(cx - 3, 10, 6, 1, col);
  head(c, "dog", view, cx, 0, 8, blink);
  return c;
}

/** Cat: { collar } with a bell. */
export function cat(spec, view, blink) {
  const sp = SPECIES.cat;
  const fur = sp.fur;
  const lo = dark(fur, 0.82);
  const st = sp.stripe;
  const col = spec.collar;
  const cream = BELLY.cat;
  if (view === 'side') {
    const W = 22;
    const cx = 9;
    const c = new Cv(W, 12);
    for (let i = 0; i < 10; i++) c.rect(cx - 8 - (i > 5 ? 1 : 0), 8 - i, 2, 1, i % 3 === 2 ? st : fur);
    c.rect(cx - 7, 8, 2, 2, fur);
    c.rect(cx - 5, 8, 2, 4, lo).rect(cx + 3, 8, 2, 4, lo);
    c.rect(cx - 6, 8, 2, 4, fur).rect(cx + 4, 8, 2, 4, fur);
    c.rect(cx - 6, 11, 2, 1, cream).rect(cx + 4, 11, 2, 1, cream);
    c.shell(cx - 1, 7, 6.5, 3, fur);
    c.ell(cx + 2, 8.2, 4.5, 1.4, (nx, ny, x, y) => (c.get(x, y) ? cream : null));
    for (const x of [-4, -1, 2]) c.rect(cx + x, 4, 1, 3, st);
    c.shell(cx + 5, 6, 2.6, 2.6, fur);
    head(c, "cat", "side", cx + 7, 1, 6, blink);
    if (col) c.rect(cx + 5, 6, 2, 1, col).px(cx + 6, 7, '#d0b46a');
    return c;
  }
  const W = 8;
  const cx = 4;
  const c = new Cv(W, 12);
  if (view === 'back') c.rect(cx - 1, 2, 2, 9, st).rect(cx, 1, 1, 2, fur);
  c.shell(cx, 8, 3, 3.4, fur);
  c.rect(cx - 3, 8, 2, 4, fur).rect(cx + 1, 8, 2, 4, fur);
  c.rect(cx - 3, 10, 2, 2, cream).rect(cx + 1, 10, 2, 2, cream);
  if (view === 'front') {
    c.ell(cx, 9, 1.6, 2.2, (nx, ny, x, y) => (c.get(x, y) ? cream : null));
    if (col) c.rect(cx - 2, 7, 4, 1, col).px(cx - 1, 8, '#d0b46a');
  } else if (col) c.rect(cx - 2, 7, 4, 1, col);
  head(c, "cat", view, cx, 0, 6, blink);
  return c;
}
