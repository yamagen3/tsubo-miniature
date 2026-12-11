import { createStage } from './scene.js';
import { DRESS_PATTERNS } from './sprite-art.js';
import { AREA_EXAMPLES } from './area-examples.js';
import { planMarkup } from './plan2d.js';
import {
  HOUSING,
  JO_M2,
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
 *   eye: import('./data.js').Eye | null,
 *   placement: import('./data.js').Placement,
 *   dress: number,
 *   exampleId: string | null,
 * }} AppState
 * exampleId: the 身近な広さ the area was last set from (area-examples.js); typing an area clears it.
 * eye: first-person room in 住まい mode; null when looking down at the model.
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
    eye: null,
    placement: { mode: 'gather', seed: 1 },
    dress: 0,
    exampleId: null,
  };
}

/**
 * Room kinds a person can stand in for the first-person view (DESIGN.md「一人称視点」): every
 * labelled room except 階段; 廊下 and 収納 have no label. None of the three gets a chip.
 */
const EYE_KINDS = new Set(['living', 'kitchen', 'bed', 'wet', 'entry']);

/**
 * Rooms offered for the first-person view, every floor, in plan order.
 * @param {import('./data.js').Housing} housing
 * @returns {{ eye: import('./data.js').Eye, label: string, jo: number }[]}
 */
export function eyeRooms(housing) {
  const multi = housing.floors.length > 1;
  return housing.floors.flatMap((floor, f) =>
    floor.rooms.flatMap((room, r) =>
      EYE_KINDS.has(room.kind)
        ? [{ eye: { floor: f, room: r }, label: multi ? `${f + 1}F ${room.name}` : room.name, jo: (room.w * room.d) / JO_M2 }]
        : [],
    ),
  );
}

/**
 * The first-person room to start in: the largest offered room on the ground floor.
 * @param {import('./data.js').Housing} housing
 * @returns {import('./data.js').Eye | null}
 */
export function defaultEye(housing) {
  let best = null;
  for (const item of eyeRooms(housing)) {
    if (item.eye.floor === 0 && (!best || item.jo > best.jo)) best = item;
  }
  return best ? best.eye : null;
}

/** @param {import('./data.js').Eye | null} a @param {import('./data.js').Eye | null} b */
function sameEye(a, b) {
  return a === b || (a !== null && b !== null && a.floor === b.floor && a.room === b.room);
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
      dress: state.dress,
      showTsuboGrid: state.showTsuboGrid,
      eye: state.eye,
      placement: state.placement,
    };
  }
  return {
    mode: 'compare',
    areaM2: toM2(state.areaValue, state.areaUnit),
    exampleId: state.exampleId,
    figures,
    dress: state.dress,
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

  const areaMeta = document.getElementById('area-meta');
  const areaExamples = document.getElementById('area-examples');
  const housingMeta = document.getElementById('housing-meta');
  const figuresMeta = document.getElementById('figures-meta');
  const placeGather = document.getElementById('place-gather');
  const placeScatter = document.getElementById('place-scatter');
  const placeShuffle = document.getElementById('place-shuffle');
  const placementMeta = document.getElementById('placement-meta');
  const placementNote = document.getElementById('placement-note');
  if (
    !areaMeta || !areaExamples || !housingMeta || !figuresMeta || !placementMeta || !placementNote ||
    !(placeGather instanceof HTMLButtonElement) ||
    !(placeScatter instanceof HTMLButtonElement) ||
    !(placeShuffle instanceof HTMLButtonElement)
  ) {
    throw new Error('missing fold controls');
  }

  /**
   * An accordion section like the ones in index.html: closed at first, the title plus a one-line summary.
   * @param {string} title
   */
  function createFold(title) {
    const fold = document.createElement('details');
    fold.className = 'fold';
    const head = document.createElement('summary');
    head.className = 'fold__head';
    const titleEl = document.createElement('span');
    titleEl.className = 'fold__title';
    titleEl.textContent = title;
    const meta = document.createElement('span');
    meta.className = 'fold__meta';
    head.append(titleEl, meta);
    const body = document.createElement('div');
    body.className = 'fold__body';
    fold.append(head, body);
    return { fold, meta, body };
  }

  const plan = createFold('間取り図');
  const planBox = document.createElement('div');
  plan.body.append(planBox);

  // 一人称で見る: an on/off toggle (largest 1F room) and one chip per room to stand in.
  const eye = createFold('視点');
  const eyeToggle = document.createElement('button');
  eyeToggle.type = 'button';
  eyeToggle.className = 'toggle';
  eyeToggle.id = 'eye-toggle';
  const eyeToggleText = document.createElement('span');
  eyeToggleText.textContent = '一人称で見る';
  const eyeTrack = document.createElement('span');
  eyeTrack.className = 'toggle__track';
  eyeTrack.setAttribute('aria-hidden', 'true');
  const eyeKnob = document.createElement('span');
  eyeKnob.className = 'toggle__knob';
  eyeTrack.append(eyeKnob);
  eyeToggle.append(eyeToggleText, eyeTrack);
  const eyeRoomList = document.createElement('div');
  eyeRoomList.className = 'eye-rooms';
  eyeRoomList.setAttribute('role', 'group');
  eyeRoomList.setAttribute('aria-label', '立つ部屋');
  eye.body.append(eyeToggle, eyeRoomList);
  homeSection.append(eye.fold, plan.fold);

  // Top bar while in first person: what you are seeing, and the way back.
  const eyeBar = document.createElement('div');
  eyeBar.className = 'eye-bar';
  eyeBar.hidden = true;
  const eyePill = document.createElement('p');
  eyePill.className = 'eye-bar__pill';
  eyePill.setAttribute('role', 'status');
  const eyeExit = document.createElement('button');
  eyeExit.type = 'button';
  eyeExit.className = 'eye-bar__exit';
  eyeExit.textContent = '見下ろしに戻る';
  eyeBar.append(eyePill, eyeExit);
  document.body.append(eyeBar);

  eyeToggle.addEventListener('click', () => {
    if (state.eye) {
      commit({ eye: null });
      return;
    }
    const housing = HOUSING.find((item) => item.id === state.housingId);
    if (housing) commit({ eye: defaultEye(housing) });
  });
  eyeRoomList.addEventListener('click', (event) => {
    const chip = event.target instanceof Element ? event.target.closest('.eye-room') : null;
    if (!(chip instanceof HTMLButtonElement)) return;
    commit({ eye: { floor: Number(chip.dataset.floor), room: Number(chip.dataset.room) } });
  });
  /** Back to the dollhouse; focus that sat in the (now hidden) eye bar moves to the toggle. */
  function exitEye() {
    const refocus = eyeBar.contains(document.activeElement);
    commit({ eye: null });
    if (refocus) eyeToggle.focus({ preventScroll: true });
  }
  eyeExit.addEventListener('click', exitEye);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.eye) exitEye();
  });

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

  for (const example of AREA_EXAMPLES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'preset';
    const tsubo = example.m2 / TSUBO_M2;
    button.textContent = `${example.label} ${Math.abs(tsubo - Math.round(tsubo)) < 1e-6 ? '' : '約'}${formatInputValue(Math.round(tsubo * 10) / 10)}坪`;
    button.addEventListener('click', () => {
      const value = state.areaUnit === 'tsubo' ? example.m2 / TSUBO_M2 : example.m2;
      commit({ areaValue: clampArea(value, state.areaUnit), exampleId: example.id }, { refreshArea: true });
    });
    areaExamples.append(button);
  }

  // 大人の小物: steps through the accessory patterns (cast-models.js adults()).
  const dressChip = document.createElement('div');
  dressChip.className = 'chip chip--dress';
  const dressLabel = document.createElement('span');
  dressLabel.className = 'chip__label';
  dressLabel.textContent = '大人の小物';
  const dressStepper = document.createElement('div');
  dressStepper.className = 'stepper';
  const dressPrev = document.createElement('button');
  dressPrev.type = 'button';
  dressPrev.className = 'stepper__btn';
  dressPrev.textContent = '−';
  dressPrev.setAttribute('aria-label', '前の小物パターン');
  const dressCount = document.createElement('span');
  dressCount.className = 'chip__count';
  const dressNext = document.createElement('button');
  dressNext.type = 'button';
  dressNext.className = 'stepper__btn';
  dressNext.textContent = '+';
  dressNext.setAttribute('aria-label', '次の小物パターン');
  dressPrev.addEventListener('click', () => commit({ dress: Math.max(0, state.dress - 1) }));
  dressNext.addEventListener('click', () => commit({ dress: Math.min(DRESS_PATTERNS - 1, state.dress + 1) }));
  dressStepper.append(dressPrev, dressCount, dressNext);
  dressChip.append(dressLabel, dressStepper);
  figureList.append(dressChip);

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
  placeGather.addEventListener('click', () => commit({ placement: { ...state.placement, mode: 'gather' } }));
  placeScatter.addEventListener('click', () => commit({ placement: { ...state.placement, mode: 'scatter' } }));
  placeShuffle.addEventListener('click', () => commit({ placement: { mode: 'scatter', seed: state.placement.seed + 1 } }));

  areaInput.addEventListener('input', () => {
    const n = parseArea(areaInput.value);
    if (n === null) return;
    const m2 = toM2(n, state.areaUnit);
    if (m2 < AREA_MIN_M2 || m2 > AREA_MAX_M2) return;
    commit({ areaValue: n, exampleId: null });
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
    commit({ areaValue: clampArea(n, state.areaUnit), exampleId: null });
    areaInput.value = formatInputValue(state.areaValue);
  });

  let sheetOpen = true;
  /** The sheet was folded by entering first person, so leaving it opens the sheet again. */
  let sheetFoldedForEye = false;
  /** @param {boolean} open */
  function setSheet(open) {
    sheetOpen = open;
    panel.classList.toggle('is-collapsed', !sheetOpen);
    sheetHandle.setAttribute('aria-expanded', String(sheetOpen));
    sheetLabel.textContent = sheetOpen ? 'パネルを畳む' : 'パネルを開く';
    syncInsets();
  }
  sheetHandle.addEventListener('click', () => {
    sheetFoldedForEye = false;
    setSheet(!sheetOpen);
  });
  const mobileQuery = window.matchMedia('(max-width: 639px)');
  // Opening or closing a fold changes the bottom sheet's height, which the stage's insets follow.
  // 'toggle' does not bubble, so listen in the capture phase.
  panel.addEventListener('toggle', syncInsets, true);
  panel.addEventListener('transitionend', (event) => {
    if (event.target !== panel) return;
    syncInsets();
  });

  /** @param {{ refit?: boolean } | Event} [options] refit: false when stage.setView reframes right after */
  function syncInsets(options) {
    const fit = { refit: options?.refit !== false };
    const mast = document.querySelector('.mast');
    const panelRect = panel.getBoundingClientRect();
    const top = mast instanceof HTMLElement ? Math.max(0, mast.getBoundingClientRect().bottom) : 0;
    if (mobileQuery.matches) {
      stage.setInsets({
        top,
        right: 0,
        bottom: Math.max(0, window.innerHeight - panelRect.top),
        left: 0,
      }, fit);
      return;
    }
    stage.setInsets({
      top,
      right: Math.max(0, window.innerWidth - panelRect.left),
      bottom: 0,
      left: 0,
    }, fit);
  }

  window.addEventListener('resize', syncInsets);
  if (document.fonts) document.fonts.ready.then(syncInsets);

  /** @param {Partial<AppState>} patch @param {{ refreshArea?: boolean }} [options] */
  function commit(patch, options) {
    const prev = state;
    state = { ...state, ...patch };
    // First person belongs to one home: leaving 住まい or switching homes ends it.
    if (state.mode !== 'home' || state.housingId !== prev.housingId) state = { ...state, eye: null };
    paint(options);
    // paint has shown or hidden the masthead (body.is-eye), which the stage's insets follow. On the
    // way out they are right before the dollhouse is framed; on the way in the stage ignores them.
    // On the way out the sheet unfolds first, so the dollhouse is framed once, for the final insets.
    const entering = !prev.eye && Boolean(state.eye);
    const leaving = Boolean(prev.eye) && !state.eye;
    if (leaving && sheetFoldedForEye) {
      sheetFoldedForEye = false;
      setSheet(true);
    } else if (leaving) {
      syncInsets();
    } else if (state.mode !== prev.mode && !entering) {
      // A mode switch swaps the panel's sections, so on a phone the sheet changes height. setView
      // frames the new content just below, so the outgoing one is not refitted first.
      syncInsets({ refit: false });
    }
    stage.setView(toView(state));
    if (entering) {
      syncInsets();
      if (mobileQuery.matches && sheetOpen) {
        sheetFoldedForEye = true;
        setSheet(false);
      }
    }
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
    areaMeta.textContent =
      state.areaUnit === 'tsubo'
        ? `${formatInputValue(state.areaValue)}坪 · ${area.m2.toFixed(1)}㎡`
        : `${formatInputValue(state.areaValue)}㎡ · ${area.tsubo.toFixed(1)}坪`;

    AREA_EXAMPLES.forEach((example, i) => {
      areaExamples.children[i]?.setAttribute('aria-pressed', String(example.id === state.exampleId));
    });

    for (const button of housingList.querySelectorAll('.housing')) {
      if (!(button instanceof HTMLButtonElement)) continue;
      button.setAttribute('aria-pressed', String(button.dataset.housingId === state.housingId));
    }
    gridToggle.setAttribute('aria-pressed', String(state.showTsuboGrid));
    const housing = HOUSING.find((item) => item.id === state.housingId);
    housingMeta.textContent = housing ? housing.label : '';
    const scatter = state.placement.mode === 'scatter';
    placeGather.setAttribute('aria-pressed', String(!scatter));
    placeScatter.setAttribute('aria-pressed', String(scatter));
    placeShuffle.hidden = !scatter;
    placementMeta.textContent = scatter ? '部屋に散らばる' : 'リビングに集合';
    placementNote.textContent = scatter
      ? 'キッチンには大人、洋室には子供や猫、玄関には犬。部屋ごとにいそうな顔ぶれが、その部屋らしい向きで立ちます。'
      : 'みんなリビングに集まります。';
    if (!compare && planBox.dataset.housingId !== state.housingId) {
      planBox.innerHTML = housing ? planMarkup(housing) : '';
      planBox.dataset.housingId = state.housingId;
      eyeRoomList.replaceChildren(
        ...(housing ? eyeRooms(housing) : []).map((item) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'eye-room';
          chip.dataset.floor = String(item.eye.floor);
          chip.dataset.room = String(item.eye.room);
          chip.textContent = item.label;
          return chip;
        }),
      );
    }
    eyeToggle.setAttribute('aria-pressed', String(state.eye !== null));
    for (const chip of eyeRoomList.querySelectorAll('.eye-room')) {
      if (!(chip instanceof HTMLButtonElement)) continue;
      const here = { floor: Number(chip.dataset.floor), room: Number(chip.dataset.room) };
      chip.setAttribute('aria-pressed', String(sameEye(here, state.eye)));
    }
    const viewing = housing && state.eye ? eyeRooms(housing).find((item) => sameEye(item.eye, state.eye)) : null;
    eyeBar.hidden = !viewing;
    document.body.classList.toggle('is-eye', Boolean(viewing));
    eye.meta.textContent = viewing ? viewing.label : '見下ろし';
    if (viewing) eyePill.textContent = `一人称視点 · ${viewing.label}（${viewing.jo.toFixed(1)}帖） · 目線 1.5m`;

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

    dressCount.textContent = `${state.dress + 1}/${DRESS_PATTERNS}`;
    dressPrev.disabled = state.dress <= 0;
    dressNext.disabled = state.dress >= DRESS_PATTERNS - 1;
    dressChip.hidden = (state.counts.adult ?? 0) === 0;

    const chosen = SUBJECTS.filter((subject) => (state.counts[subject.id] ?? 0) > 0);
    figuresMeta.textContent = chosen.length
      ? chosen.map((subject) => `${subject.label}${state.counts[subject.id]}`).join(' · ')
      : 'なし';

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
