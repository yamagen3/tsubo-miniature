// Naturalistic animal heads (flocked-figurine spirit): species-correct muzzle, nose, eye placement, ears and fur.
// No blush, no big chibi eyes, no smile. cx is a pixel boundary (use an even size S) so heads are symmetric.
import { lite, dark, mix } from './pixel-canvas.js';

export const SPECIES = {
  bear: { fur: '#97744f', muz: '#e0c8a0', nose: '#241a16', ear: '#6a5039', eye: '#241912', sn: 0.28, earRoom: 0 },
  rabbit: { fur: '#d0c7ba', muz: '#e8e1d5', nose: '#bd8486', ear: '#d3a39d', eye: '#2c211e', sn: 0.18, earRoom: 8 },
  cat: { fur: '#8a7f6e', muz: '#bdb3a0', nose: '#ac7578', ear: '#b38884', eye: '#b8892a', sn: 0.16, earRoom: 2, stripe: '#554d42' },
  dog: { fur: '#c1934d', muz: '#dcbb83', nose: '#1f1713', ear: '#82592b', eye: '#1b130f', sn: 0.4, earRoom: 0 },
};

/** Two-pixel-wide eye block at (x, y); a bright shine on the upper-left pixel keeps dark eyes alive in dark fur. */
function eye(c, x, y, col, open) {
  if (!open) {
    c.rect(x, y + 1, 2, 1, dark(col, 0.9));
    return;
  }
  c.rect(x, y, 2, 2, col);
  c.px(x, y, mix(col, '#f4ead8', 0.85));
}

/**
 * @param {import('./pixel-canvas.js').Cv} c
 * @param {keyof typeof SPECIES} name
 * @param {'front' | 'back' | 'side'} view side faces right
 * @param {number} cx centre column, top: skull top row, S: skull size (even)
 */
export function head(c, name, view, cx, top, S, blink = false) {
  const sp = SPECIES[name];
  const R = S / 2;
  const hy = top + R;
  const fur = sp.fur;
  const hi = lite(fur, 0.16);
  const lo = dark(fur, 0.82);
  const skull = new Set([fur, hi, lo]);
  const onSkull = (col) => (nx, ny, x, y) => (skull.has(c.get(x, y)) ? col : null);
  const open = !blink;

  if (view === 'side') return headSide(c, name, sp, cx, top, S, open);

  for (const s of [-1, 1]) {
    if (name === 'bear') {
      c.shell(cx + s * R * 0.74, top + R * 0.3, R * 0.34, R * 0.34, fur);
      if (view === 'front') c.ell(cx + s * R * 0.74, top + R * 0.34, R * 0.17, R * 0.17, sp.ear);
    } else if (name === 'rabbit') {
      c.shell(cx + s * R * 0.42, top - R * 0.45, R * 0.24, R * 0.9, fur);
      if (view === 'front') c.ell(cx + s * R * 0.42, top - R * 0.4, R * 0.11, R * 0.68, sp.ear);
    } else if (name === 'cat') {
      c.poly([[cx + s * R * 0.18, top + R * 0.5], [cx + s * R * 0.95, top + R * 0.6], [cx + s * R * 0.72, top - R * 0.5]], fur);
      if (view === 'front') c.poly([[cx + s * R * 0.34, top + R * 0.45], [cx + s * R * 0.78, top + R * 0.5], [cx + s * R * 0.68, top - R * 0.12]], sp.ear);
    }
  }
  c.shell(cx, hy, R * 1.02, R * 0.98, fur);
  if (name === 'dog') {
    // floppy ears fall over the sides of the head
    for (const s of [-1, 1]) c.shell(cx + s * R * 0.9, hy + R * 0.18, R * 0.3, R * 0.66, sp.ear, lite(sp.ear, 0.12), dark(sp.ear, 0.8));
  }
  if (view === 'back') {
    c.ell(cx, hy + R * 0.5, R * 0.9, R * 0.45, onSkull(lo)); // nape shade
    return;
  }

  // face patches
  if (name === 'cat') {
    c.ell(cx, hy + R * 0.4, R * 0.52, R * 0.36, onSkull(sp.muz));
    for (const s of [-1, 1]) for (const k of [0, 1]) c.px(cx + (s > 0 ? 1 + k * 2 : -2 - k * 2), top + 1 + (k ? 0 : 1), sp.stripe);
    c.px(cx - 1, top + 2, sp.stripe).px(cx, top + 2, sp.stripe);
  } else if (name === 'rabbit') {
    c.ell(cx, hy + R * 0.38, R * 0.5, R * 0.4, onSkull(sp.muz));
  } else {
    c.ell(cx, hy + R * 0.38, R * (name === 'dog' ? 0.5 : 0.56), R * 0.46, onSkull(sp.muz));
  }
  // eyes
  const ey = Math.round(hy - R * 0.2);
  const dx = name === 'cat' ? 2 : 3;
  if (name === 'cat') {
    const ew = S < 10 ? 2 : 3;
    for (const x of [cx + (S < 10 ? 1 : dx - 1), cx - (S < 10 ? 3 : dx + 2)]) {
      if (open) {
        c.rect(x, ey, ew, 2, sp.eye);
        c.px(x + (ew > 2 ? 1 : 0), ey, '#241b14').px(x + (ew > 2 ? 1 : 0), ey + 1, '#241b14');
      } else c.rect(x, ey + 1, ew, 1, dark(sp.stripe, 0.9));
    }
  } else {
    if (S >= 10 && (name === 'bear' || name === 'dog')) for (const s of [-1, 1]) c.ell(cx + s * dx, ey + 1, 2.4, 2.2, onSkull(lite(fur, 0.2)));
    if (name === 'dog') for (let yy = top + 1; yy < top + 1 + Math.round(R); yy++) for (const xx of [cx - 1, cx]) if (skull.has(c.get(xx, yy))) c.px(xx, yy, sp.muz);
    eye(c, cx + dx - 1, ey, sp.eye, open);
    eye(c, cx - dx - 1, ey, sp.eye, open);
  }
  // nose and a plain, closed mouth
  const ny = Math.round(hy + R * (name === 'cat' ? 0.22 : name === 'rabbit' ? 0.24 : 0.14));
  const broad = name === 'bear' || name === 'dog';
  c.ell(cx, ny + 0.6, broad ? (S < 10 ? 1.4 : 1.8) : 1.3, broad ? 1.05 : 0.95, sp.nose);
  c.px(cx - 1, ny, lite(sp.nose, 0.3));
  const my = ny + (broad ? 2 : 1) + 1;
  c.px(cx - 1, my - 1, sp.nose).px(cx, my - 1, sp.nose);
  c.rect(cx - 1, my, 2, 1, dark(sp.muz, 0.55));
}

function headSide(c, name, sp, cx, top, S, open) {
  const R = S / 2;
  const hy = top + R;
  const fur = sp.fur;
  const hi = lite(fur, 0.16);
  const lo = dark(fur, 0.82);
  const skull = new Set([fur, hi, lo, sp.muz]);
  const L = Math.max(2, Math.round(S * sp.sn));
  if (name === 'bear') {
    c.shell(cx - R * 0.15, top + R * 0.32, R * 0.36, R * 0.36, fur);
    c.ell(cx - R * 0.08, top + R * 0.36, R * 0.17, R * 0.17, sp.ear);
  } else if (name === 'rabbit') {
    c.shell(cx - R * 0.35, top - R * 0.4, R * 0.26, R * 0.95, fur);
    c.ell(cx - R * 0.3, top - R * 0.35, R * 0.1, R * 0.7, sp.ear);
  } else if (name === 'cat') {
    c.poly([[cx - R * 0.6, top + R * 0.5], [cx + R * 0.1, top + R * 0.55], [cx - R * 0.3, top - R * 0.5]], fur);
    c.poly([[cx - R * 0.45, top + R * 0.45], [cx - R * 0.05, top + R * 0.5], [cx - R * 0.28, top - R * 0.1]], sp.ear);
  }
  c.shell(cx, hy, R * 0.98, R * 0.97, fur);
  const mlen = R * 0.45 + L;
  const mry = R * (name === 'cat' ? 0.3 : 0.28);
  const my = hy + R * 0.3;
  c.shell(cx + R * 0.55 + L * 0.4, my, mlen * 0.62 + R * 0.12, mry * 1.15 + R * 0.12, sp.muz);
  if (name === 'bear') c.ell(cx + R * 0.1, hy + R * 0.62, R * 0.55, R * 0.3, (nx, ny, x, y) => (skull.has(c.get(x, y)) ? sp.muz : null));
  const tipX = Math.round(cx + R * 0.1 + mlen * 0.95);
  const nr = name === 'bear' || name === 'dog' ? 1.6 : 1.1;
  c.ell(tipX - 0.4, my - R * 0.12, nr, nr, sp.nose);
  const ex = Math.round(cx + R * 0.38);
  const ey = Math.round(hy - R * 0.2);
  if (name === 'cat') {
    if (open) { c.rect(ex, ey, 3, 2, sp.eye); c.px(ex + 1, ey, '#241b14').px(ex + 1, ey + 1, '#241b14'); }
    else c.rect(ex, ey + 1, 3, 1, dark(sp.stripe, 0.9));
  } else eye(c, ex, ey, sp.eye, open);
  c.rect(cx + Math.round(R * 0.3), Math.round(my + mry * 0.9), Math.round(mlen * 0.85), 1, dark(sp.muz, 0.5));
  if (name === 'dog') c.shell(cx - R * 0.15, hy + R * 0.22, R * 0.34, R * 0.62, sp.ear, lite(sp.ear, 0.12), dark(sp.ear, 0.8));
  if (name === 'cat') for (const k of [0, 1]) c.px(cx - 1 + k * 2, top + 1, sp.stripe);
}
