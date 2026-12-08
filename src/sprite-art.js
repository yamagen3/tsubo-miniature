// The cast's pixel art: upright animal people, fur only, ONE accessory each. Pure data, no three.js.
//   大人: くま (red neckerchief) and うさぎ (pearl necklace) alternate by adult index; 子供: くま with a backpack;
//   赤ちゃん: くま with a bib; 犬: collar; 猫: ribbon and bell.
// Each figure is { pal, views } as figures.js bakes it: rows of palette letters ('.' = empty), 1 char = 1 texel,
// side views face right (figures.js mirrors them), and the blink views have the eyes shut.
import { biped } from './animal-bodies.js';
import { baby, cat, dog } from './animal-pets.js';

/** Adults alternate between these two. */
export const ADULT_VARIANTS = 2;

const CAST = {
  adult: [
    (view, blink) => biped({ kind: 'm', sp: 'bear', acc: { type: 'neckerchief', color: '#a8473d' } }, view, blink),
    (view, blink) => biped({ kind: 'f', sp: 'rabbit', acc: { type: 'pearls' } }, view, blink),
  ],
  child: [(view, blink) => biped({ kind: 'k', sp: 'bear', acc: { type: 'backpack', color: '#5c7a8c' } }, view, blink)],
  baby: [(view, blink) => baby({ sp: 'bear', bib: '#8fae9a' }, view, blink)],
  dog: [(view, blink) => dog({ collar: '#7a3f33' }, view, blink)],
  cat: [(view, blink) => cat({ collar: '#9a3a3a' }, view, blink)],
};

/**
 * @param {string} id subject id
 * @param {number} [variant] which adult (0 くま, 1 うさぎ); ignored for the others
 * @returns {{ pal: Record<string, string>, views: { front: string[], back: string[], side: string[], frontBlink: string[], sideBlink: string[] } }}
 */
export function spriteArt(id, variant = 0) {
  const list = CAST[id];
  const draw = list[variant % list.length];
  const letters = new Map();
  const views = {};
  for (const [name, view, blink] of [['front', 'front', false], ['back', 'back', false], ['side', 'side', false], ['frontBlink', 'front', true], ['sideBlink', 'side', true]]) {
    views[name] = draw(view, blink).rows(letters);
  }
  const pal = {};
  for (const [hex, ch] of letters) pal[ch] = hex;
  return { pal, views };
}
