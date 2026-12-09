// The cast's pixel art, rendered from the small 3D models in cast-models.js. Pure data, no three.js.
//   大人: くま (red neckerchief), うさぎ (pearl necklace), きつね (teal scarf), たぬき (waist pouch) in turn by adult index;
//   子供 (herbivores): うさぎ, こじか, ひつじ with satchels; 赤ちゃん: くま cub with a bib; 犬: collar; 猫: ribbon and bell.
// Each figure is { pal, views } as figures.js bakes it: rows of palette letters ('.' = empty), 1 char = 1 texel.
// Five views turn the figure in 45° steps (front, q = 3/4 front, side, bq = 3/4 back, back); the three that
// show the face also have a blink frame. Turned views face screen right; figures.js mirrors them for the left.
import { CAST_MODELS, SPRITE_ROWS } from './cast-models.js';
import { cropTogether, finish, prepareModel, renderBody } from './sprite-model.js';

/** How many models a kind of figure has; figures of that kind take them in turn. */
export const variantCount = (id) => CAST_MODELS[id].length;

/** [name, which of the five ray-cast bodies, eyes shut]; blink frames reuse a body and redraw only the face. */
const VIEWS = [
  ['front', 0, false],
  ['q', 1, false],
  ['side', 2, false],
  ['bq', 3, false],
  ['back', 4, false],
  ['frontBlink', 0, true],
  ['qBlink', 1, true],
  ['sideBlink', 2, true],
];

/**
 * @param {string} id subject id
 * @param {number} [variant] which model of that kind (wraps around)
 * @returns {{ pal: Record<string, string>, views: Record<string, string[]> }}
 */
export function spriteArt(id, variant = 0) {
  const list = CAST_MODELS[id];
  const model = list[variant % list.length];
  const rows = SPRITE_ROWS[id];
  const prep = prepareModel(model, rows);
  const bodies = [0, 1, 2, 3, 4].map((step) => renderBody(prep, (step * Math.PI) / 4));
  const canvases = cropTogether(VIEWS.map(([, body, blink]) => finish(bodies[body], blink)));
  const letters = new Map();
  const views = {};
  VIEWS.forEach(([name], i) => {
    views[name] = canvases[i].rows(letters);
  });
  const pal = {};
  for (const [hex, ch] of letters) pal[ch] = hex;
  return { pal, views };
}
