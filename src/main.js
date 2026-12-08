import { createStage } from './scene.js';
import {
  HOUSING,
  SUBJECTS,
  TSUBO_M2,
  describeArea,
  formatArea,
  housingFloorAreaM2,
  toM2,
} from './data.js';

/**
 * @typedef {import('./data.js').AreaUnit} AreaUnit
 * @typedef {import('./data.js').SubjectId} SubjectId
 * @typedef {{
 *   mode: 'compare' | 'home',
 *   areaValue: number,
 *   areaUnit: AreaUnit,
 *   housingId: string,
 *   showTsuboGrid: boolean,
 *   counts: Record<SubjectId, number>,
 * }} AppState
 */

const PRESETS = [
  {
    id: 'family4',
    label: '家族4人',
    counts: { adult: 2, child: 1, baby: 1, dog: 0, cat: 0 },
  },
  {
    id: 'solo-cat',
    label: 'ひとり暮らし+猫',
    counts: { adult: 1, child: 0, baby: 0, dog: 0, cat: 1 },
  },
  {
    id: 'family-dog',
    label: '家族と犬',
    counts: { adult: 2, child: 1, baby: 0, dog: 1, cat: 0 },
  },
];

const COUNT_MAX = 4;
const AREA_MIN_M2 = 0.5;
const AREA_MAX_M2 = 300 * TSUBO_M2;
const AREA_STEP = 0.1;

/** @returns {AppState} */
export function createState() {
  return {
    mode: 'compare',
    areaValue: 10,
    areaUnit: 'tsubo',
    housingId: 'mansion-2ldk',
    showTsuboGrid: true,
    counts: { adult: 1, child: 0, baby: 0, dog: 0, cat: 0 },
  };
}

/**
 * Switch the displayed unit. The square-meter area stays the same.
 * @param {AppState} state
 * @param {AreaUnit} unit
 * @returns {AppState}
 */
export function applyUnit(state, unit) {
  if (unit === state.areaUnit) return state;
  const m2 = toM2(state.areaValue, state.areaUnit);
  const areaValue = unit === 'tsubo' ? m2 / TSUBO_M2 : m2;
  return { ...state, areaUnit: unit, areaValue };
}

/** @param {AppState['counts']} counts @returns {SubjectId[]} */
export function expandFigures(counts) {
  /** @type {SubjectId[]} */
  const figures = [];
  for (const subject of SUBJECTS) {
    const n = counts[subject.id] ?? 0;
    for (let i = 0; i < n; i += 1) figures.push(subject.id);
  }
  return figures;
}

/** @param {AppState} state @returns {import('./data.js').View} */
export function toView(state) {
  const figures = expandFigures(state.counts);
  if (state.mode === 'home') {
    return {
      mode: 'home',
      housingId: state.housingId,
      figures,
      showTsuboGrid: state.showTsuboGrid,
    };
  }
  return {
    mode: 'compare',
    areaM2: toM2(state.areaValue, state.areaUnit),
    figures,
  };
}

/** @param {number} n */
function clampCount(n) {
  return Math.min(COUNT_MAX, Math.max(0, n));
}

/**
 * Clamp an input in the current unit so the square-meter area stays inside
 * 0.5㎡ .. 300坪.
 * @param {number} value
 * @param {AreaUnit} unit
 */
function clampArea(value, unit) {
  const m2 = Math.min(AREA_MAX_M2, Math.max(AREA_MIN_M2, toM2(value, unit)));
  return unit === 'tsubo' ? m2 / TSUBO_M2 : m2;
}

/** One decimal, on the 0.1 grid, never above `value`. */
function stepFloor(value) {
  return Math.floor((value + 1e-9) * 10) / 10;
}

/** One decimal, on the 0.1 grid, never below `value`. */
function stepCeil(value) {
  return Math.ceil((value - 1e-9) * 10) / 10;
}

/**
 * Spinner limits in the unit the field shows. Step is 0.1 in both units so
 * typed values land on the grid. The m² clamp stays the real limit: the
 * minimum is the first aligned step at or above it, the maximum the last
 * aligned step at or below it.
 * @param {AreaUnit} unit
 */
function areaFieldBounds(unit) {
  if (unit === 'm2') {
    return { min: AREA_MIN_M2, max: stepFloor(AREA_MAX_M2), step: AREA_STEP };
  }
  return {
    min: stepCeil(AREA_MIN_M2 / TSUBO_M2),
    max: stepFloor(AREA_MAX_M2 / TSUBO_M2),
    step: AREA_STEP,
  };
}

/** Two decimals, trailing zeros dropped, full precision stays in state. */
function formatInputValue(n) {
  const rounded = Math.round((n + Number.EPSILON) * 100) / 100;
  return String(rounded);
}

/** @param {AppState['counts']} a @param {AppState['counts']} b */
function countsEqual(a, b) {
  return SUBJECTS.every((subject) => (a[subject.id] ?? 0) === (b[subject.id] ?? 0));
}

/** @param {string} raw */
function parseArea(raw) {
  const text = raw.trim();
  if (text === '' || text === '.' || text === '-' || text.endsWith('.')) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function boot() {
  const stageEl = document.getElementById('stage');
  if (!(stageEl instanceof HTMLElement)) throw new Error('missing #stage');
  const stage = createStage(stageEl);

  /** @type {AppState} */
  let state = createState();

  const modeCompare = document.getElementById('mode-compare');
  const modeHome = document.getElementById('mode-home');
  const compareSection = document.getElementById('compare-section');
  const homeSection = document.getElementById('home-section');
  const areaInput = document.getElementById('area-value');
  const unitM2 = document.getElementById('unit-m2');
  const unitTsubo = document.getElementById('unit-tsubo');
  const convM2 = document.getElementById('conv-m2');
  const convTsubo = document.getElementById('conv-tsubo');
  const convJo = document.getElementById('conv-jo');
  const housingList = document.getElementById('housing-list');
  const gridToggle = document.getElementById('grid-toggle');
  const figureList = document.getElementById('figure-list');
  const presetList = document.getElementById('preset-list');
  const panel = document.getElementById('panel');
  const sheetHandle = document.getElementById('sheet-handle');
  const sheetLabel = document.getElementById('sheet-handle-label');

  if (
    !(modeCompare instanceof HTMLButtonElement) ||
    !(modeHome instanceof HTMLButtonElement) ||
    !(compareSection instanceof HTMLElement) ||
    !(homeSection instanceof HTMLElement) ||
    !(areaInput instanceof HTMLInputElement) ||
    !(unitM2 instanceof HTMLButtonElement) ||
    !(unitTsubo instanceof HTMLButtonElement) ||
    !(convM2 instanceof HTMLElement) ||
    !(convTsubo instanceof HTMLElement) ||
    !(convJo instanceof HTMLElement) ||
    !(housingList instanceof HTMLElement) ||
    !(gridToggle instanceof HTMLButtonElement) ||
    !(figureList instanceof HTMLElement) ||
    !(presetList instanceof HTMLElement) ||
    !(panel instanceof HTMLElement) ||
    !(sheetHandle instanceof HTMLButtonElement) ||
    !(sheetLabel instanceof HTMLElement)
  ) {
    throw new Error('missing panel controls');
  }

  for (const housing of HOUSING) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'housing';
    button.dataset.housingId = housing.id;
    const label = document.createElement('span');
    label.className = 'housing__label';
    label.textContent = housing.label;
    const meta = document.createElement('span');
    meta.className = 'housing__meta';
    const floor = document.createElement('span');
    floor.textContent = `延床 ${formatArea(housingFloorAreaM2(housing))}`;
    meta.append(floor);
    if (housing.landM2 != null) {
      const land = document.createElement('span');
      land.textContent = `敷地 ${formatArea(housing.landM2)}`;
      meta.append(land);
    }
    const note = document.createElement('span');
    note.className = 'housing__note';
    note.textContent = housing.note;
    meta.append(note);
    button.append(label, meta);
    button.addEventListener('click', () => commit({ housingId: housing.id }));
    housingList.append(button);
  }

  for (const subject of SUBJECTS) {
    const chip = document.createElement('div');
    chip.className = 'chip';
    chip.dataset.subjectId = subject.id;

    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = subject.color;
    dot.setAttribute('aria-hidden', 'true');

    const name = document.createElement('span');
    name.className = 'chip__label';
    name.textContent = subject.label;

    const stepper = document.createElement('div');
    stepper.className = 'stepper';

    const minus = document.createElement('button');
    minus.type = 'button';
    minus.className = 'stepper__btn';
    minus.dataset.step = 'down';
    minus.textContent = '−';
    minus.setAttribute('aria-label', `${subject.label}を減らす`);

    const count = document.createElement('span');
    count.className = 'chip__count';

    const plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'stepper__btn';
    plus.dataset.step = 'up';
    plus.textContent = '+';
    plus.setAttribute('aria-label', `${subject.label}を増やす`);

    minus.addEventListener('click', () => {
      const next = clampCount((state.counts[subject.id] ?? 0) - 1);
      commit({ counts: { ...state.counts, [subject.id]: next } });
    });
    plus.addEventListener('click', () => {
      const next = clampCount((state.counts[subject.id] ?? 0) + 1);
      commit({ counts: { ...state.counts, [subject.id]: next } });
    });

    stepper.append(minus, count, plus);
    chip.append(dot, name, stepper);
    figureList.append(chip);
  }

  for (const preset of PRESETS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'preset';
    button.dataset.presetId = preset.id;
    button.textContent = preset.label;
    button.addEventListener('click', () => commit({ counts: { ...preset.counts } }));
    presetList.append(button);
  }

  modeCompare.addEventListener('click', () => commit({ mode: 'compare' }));
  modeHome.addEventListener('click', () => commit({ mode: 'home' }));
  unitM2.addEventListener('click', () => commit(applyUnit(state, 'm2'), { refreshArea: true }));
  unitTsubo.addEventListener('click', () => commit(applyUnit(state, 'tsubo'), { refreshArea: true }));
  gridToggle.addEventListener('click', () => commit({ showTsuboGrid: !state.showTsuboGrid }));

  areaInput.addEventListener('input', () => {
    const n = parseArea(areaInput.value);
    if (n === null) return;
    const m2 = toM2(n, state.areaUnit);
    if (m2 < AREA_MIN_M2 || m2 > AREA_MAX_M2) return;
    commit({ areaValue: n });
  });

  areaInput.addEventListener('blur', () => {
    const shown = formatInputValue(state.areaValue);
    if (areaInput.value.trim() === shown) {
      areaInput.value = shown;
      return;
    }
    const n = parseArea(areaInput.value);
    if (n === null) {
      areaInput.value = shown;
      return;
    }
    commit({ areaValue: clampArea(n, state.areaUnit) });
    areaInput.value = formatInputValue(state.areaValue);
  });

  let sheetOpen = true;
  sheetHandle.addEventListener('click', () => {
    sheetOpen = !sheetOpen;
    panel.classList.toggle('is-collapsed', !sheetOpen);
    sheetHandle.setAttribute('aria-expanded', String(sheetOpen));
    sheetLabel.textContent = sheetOpen ? 'パネルを畳む' : 'パネルを開く';
    syncInsets();
  });
  panel.addEventListener('transitionend', (event) => {
    if (event.target !== panel) return;
    syncInsets();
  });

  function syncInsets() {
    const mast = document.querySelector('.mast');
    const panelRect = panel.getBoundingClientRect();
    const top = mast instanceof HTMLElement ? Math.max(0, mast.getBoundingClientRect().bottom) : 0;
    const mobile = window.matchMedia('(max-width: 639px)').matches;
    if (mobile) {
      stage.setInsets({
        top,
        right: 0,
        bottom: Math.max(0, window.innerHeight - panelRect.top),
        left: 0,
      });
      return;
    }
    stage.setInsets({
      top,
      right: Math.max(0, window.innerWidth - panelRect.left),
      bottom: 0,
      left: 0,
    });
  }

  window.addEventListener('resize', syncInsets);
  if (document.fonts) document.fonts.ready.then(syncInsets);

  /** @param {Partial<AppState>} patch @param {{ refreshArea?: boolean }} [options] */
  function commit(patch, options) {
    state = { ...state, ...patch };
    paint(options);
    stage.setView(toView(state));
  }

  /** @param {{ refreshArea?: boolean }} [options] */
  function paint(options = {}) {
    const compare = state.mode === 'compare';
    modeCompare.setAttribute('aria-pressed', String(compare));
    modeHome.setAttribute('aria-pressed', String(!compare));
    compareSection.hidden = !compare;
    homeSection.hidden = compare;

    const bounds = areaFieldBounds(state.areaUnit);
    areaInput.min = String(bounds.min);
    areaInput.max = String(bounds.max);
    areaInput.step = String(bounds.step);
    if (options.refreshArea || document.activeElement !== areaInput) {
      const shown = formatInputValue(state.areaValue);
      if (areaInput.value !== shown) areaInput.value = shown;
    }
    unitM2.setAttribute('aria-pressed', String(state.areaUnit === 'm2'));
    unitTsubo.setAttribute('aria-pressed', String(state.areaUnit === 'tsubo'));

    const area = describeArea(toM2(state.areaValue, state.areaUnit));
    convM2.textContent = area.m2.toFixed(2);
    convTsubo.textContent = area.tsubo.toFixed(2);
    convJo.textContent = area.jo.toFixed(2);

    for (const button of housingList.querySelectorAll('.housing')) {
      if (!(button instanceof HTMLButtonElement)) continue;
      button.setAttribute('aria-pressed', String(button.dataset.housingId === state.housingId));
    }
    gridToggle.setAttribute('aria-pressed', String(state.showTsuboGrid));

    for (const subject of SUBJECTS) {
      const n = state.counts[subject.id] ?? 0;
      const chip = figureList.querySelector(`[data-subject-id="${subject.id}"]`);
      if (!(chip instanceof HTMLElement)) continue;
      const count = chip.querySelector('.chip__count');
      if (count) count.textContent = String(n);
      chip.classList.toggle('is-on', n > 0);
      const minus = chip.querySelector('[data-step="down"]');
      const plus = chip.querySelector('[data-step="up"]');
      if (minus instanceof HTMLButtonElement) minus.disabled = n <= 0;
      if (plus instanceof HTMLButtonElement) plus.disabled = n >= COUNT_MAX;
    }

    for (const button of presetList.querySelectorAll('.preset')) {
      if (!(button instanceof HTMLButtonElement)) continue;
      const preset = PRESETS.find((item) => item.id === button.dataset.presetId);
      button.setAttribute('aria-pressed', String(preset ? countsEqual(state.counts, preset.counts) : false));
    }
  }

  paint();
  syncInsets();
  stage.setView(toView(state));
}

if (typeof document !== 'undefined') boot();
