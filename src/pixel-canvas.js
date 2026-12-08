// Tiny pixel painter for the hand-built sprite art (sprite-art.js). Pixels hold hex strings (or null);
// rows() turns them into the palette-letter rows that the sprite baker in figures.js consumes.

const POOL = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
export const lite = (h, t = 0.14) => mix(h, '#fff4e0', t);
export const dark = (h, k = 0.8) => hex(rgb(h).map((v, i) => v * k * [1, 0.99, 1.02][i]));

export class Cv {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.a = new Array(w * h).fill(null);
  }
  get(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.a[y * this.w + x] : null;
  }
  px(x, y, c) {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.a[y * this.w + x] = c;
    return this;
  }
  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
    return this;
  }
  /** Ellipse by pixel centres. c is a colour or (nx, ny) => colour|null. */
  ell(cx, cy, rx, ry, c) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x + 0.5 - cx) / rx;
        const ny = (y + 0.5 - cy) / ry;
        if (nx * nx + ny * ny <= 1) {
          const v = typeof c === "function" ? c(nx, ny, x, y) : c;
          if (v) this.px(x, y, v);
        }
      }
    return this;
  }
  /** Ellipse with a toon shade: light from the upper left. */
  shell(cx, cy, rx, ry, base, hi = lite(base, 0.16), lo = dark(base, 0.82)) {
    return this.ell(cx, cy, rx, ry, (nx, ny) => {
      const l = -nx * 0.5 - ny * 0.85;
      return l > 0.62 ? hi : l < -0.55 ? lo : base;
    });
  }
  /** Even-odd polygon fill by pixel centres. */
  poly(pts, c) {
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const p of pts) {
      y0 = Math.min(y0, p[1]);
      y1 = Math.max(y1, p[1]);
    }
    for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
      const yc = y + 0.5;
      const xs = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= yc && by > yc) || (by <= yc && ay > yc)) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2)
        for (let x = Math.ceil(xs[i] - 0.5); x < xs[i + 1] - 0.5 + 1e-9; x++) {
          const v = typeof c === 'function' ? c(x, y) : c;
          if (v) this.px(x, y, v);
        }
    }
    return this;
  }
  line(x0, y0, x1, y1, c) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.px(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
    return this;
  }
  /** Rows of palette letters + the letter -> colour map. */
  rows(pal) {
    return this.a.reduce((rows, c, i) => {
      const y = Math.floor(i / this.w);
      if (!rows[y]) rows[y] = '';
      if (!c) { rows[y] += '.'; return rows; }
      let ch = pal.get(c);
      if (!ch) { ch = POOL[pal.size] ?? String.fromCharCode(0xc0 + pal.size); pal.set(c, ch); }
      rows[y] += ch;
      return rows;
    }, []);
  }
}
