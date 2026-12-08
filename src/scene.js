import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createFigure } from './figures.js';
import {
  TSUBO_M2,
  TSUBO_SIDE,
  describeArea,
  formatArea,
  HOUSING,
  housingFloorAreaM2,
  subjectById,
} from './data.js';
import { packFigures, rowCenters, rowInFront } from './layout.js';

const BG = 0xf4f1ec;
const PLATE_GAP = 0.6;
const PLATE_H = 0.08;
const PLATE_Y = PLATE_H / 2;
const PLATE_TOP = PLATE_H;
const FLOOR_THICK = 0.04;
const FLOOR_LIFT = 0.002;
const FLOOR_TOP = FLOOR_LIFT + FLOOR_THICK;
const WALL_H = 0.9;
const WALL_T = 0.1;
const ROOM_INSET = WALL_T / 2;
const EXPLODE_Y = 3.2;
const SLAB_H = 0.3;
const SLAB_MARGIN = 0.18;
const LABEL_EDGE_PX = 18;
const ROOM_TINTS = [0xefe6d8, 0xf6efe2, 0xe7efe6, 0xf3e6e1, 0xe9e6f3, 0xf4f0e4, 0xe5eef2];

/** Near plane syncDepth writes for a camera-to-target radius. */
function nearForRadius(radius) {
  // 0.05 puts a point at `radius` on NDC z ≈ 1, so radius*4 still clips it.
  return Math.max(0.05, radius * 0.02);
}

/**
 * Key light, high and to the viewer's front-left of the default azimuth-45 camera
 * (camera on +X/+Z). Shadows fall back-right.
 * @type {THREE.Vector3}
 */
const SUN_OFFSET = new THREE.Vector3(4, 14, 11);

/**
 * @param {HTMLElement} container
 * @returns {{
 *   setView(view: import('./data.js').View): void,
 *   setInsets(insets: { top?: number, right?: number, bottom?: number, left?: number }): void,
 *   dispose(): void,
 * }}
 */
export function createStage(container) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => reducedMotion.matches;
  const jobs = [];

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(BG, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';

  const labelRenderer = new CSS2DRenderer();
  const labelRoot = labelRenderer.domElement;
  labelRoot.style.position = 'absolute';
  labelRoot.style.inset = '0';
  labelRoot.style.pointerEvents = 'none';
  labelRoot.style.overflow = 'hidden';

  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.append(renderer.domElement, labelRoot);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 14, 48);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 240);
  camera.position.set(6, 6, 6);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minPolarAngle = THREE.MathUtils.degToRad(15);
  controls.maxPolarAngle = THREE.MathUtils.degToRad(80);
  controls.minDistance = 0.5;
  controls.maxDistance = 80;
  controls.target.set(0, 0.2, 0);
  controls.update();

  const sun = new THREE.DirectionalLight(0xfff6e8, 2.8);
  sun.position.copy(SUN_OFFSET);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 80;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe8e0d4, 1.7), sun, sun.target);

  const mats = createMaterials();
  const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 72), mats.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.002;
  ground.receiveShadow = true;
  scene.add(ground);

  const content = new THREE.Group();
  scene.add(content);

  const state = {
    mode: /** @type {null | 'compare' | 'home'} */ (null),
    plates: /** @type {Plate[]} */ ([]),
    home: /** @type {Home | null} */ (null),
    areaM2: /** @type {number | null} */ (null),
    figures: /** @type {string[]} */ ([]),
    framed: false,
  };

  /** @type {{ top: number, right: number, bottom: number, left: number }} */
  let insets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** Content box the camera was fit to. Resize and insets reuse it so a mid-tween measure cannot shrink the frame. */
  let framedBox = /** @type {THREE.Box3 | null} */ (null);
  const _size = new THREE.Vector3();
  let viewW = 0;
  let viewH = 0;
  let layoutKey = '';

  let disposed = false;
  let raf = 0;

  function applyViewport() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width < 1 || height < 1) return false;
    camera.setViewOffset(
      width,
      height,
      (insets.right - insets.left) / 2,
      (insets.bottom - insets.top) / 2,
      width,
      height,
    );
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    labelRenderer.setSize(width, height);
    return true;
  }

  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === viewW && height === viewH) return;
    if (!applyViewport()) return;
    viewW = width;
    viewH = height;
    refit(false);
  }

  /**
   * @param {{ top?: number, right?: number, bottom?: number, left?: number }} next
   */
  function setInsets(next) {
    const incoming = {
      top: Math.max(0, Number(next.top) || 0),
      right: Math.max(0, Number(next.right) || 0),
      bottom: Math.max(0, Number(next.bottom) || 0),
      left: Math.max(0, Number(next.left) || 0),
    };
    const width = container.clientWidth;
    const height = container.clientHeight;
    const key = `${incoming.top}|${incoming.right}|${incoming.bottom}|${incoming.left}|${width}|${height}`;
    if (key === layoutKey) return;
    insets = incoming;
    layoutKey = key;
    if (!applyViewport()) return;
    viewW = width;
    viewH = height;
    refit(false);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  function dropJobs(match) {
    for (let i = jobs.length - 1; i >= 0; i--) {
      if (match(jobs[i])) jobs.splice(i, 1);
    }
  }

  controls.addEventListener('start', () => {
    dropJobs((job) => job.name === 'camera');
  });

  function animate(name, duration, step) {
    dropJobs((job) => job.name === name);
    if (reduced() || duration <= 0) {
      step(1);
      return;
    }
    jobs.push({ name, start: performance.now(), duration, step });
  }

  function forgetFigure(group) {
    dropJobs((job) => job.name === `scale:${group.uuid}`);
  }

  function popIn(group) {
    if (reduced()) {
      group.scale.setScalar(1);
      return;
    }
    group.scale.setScalar(0);
    animate(`scale:${group.uuid}`, 200, (t) => {
      if (!group.parent) return;
      group.scale.setScalar(Math.max(0, easeOutBack(t)));
    });
  }

  function measure() {
    /** @type {{ obj: THREE.Object3D, x: number, y: number, z: number }[]} */
    const saved = [];
    content.traverse((obj) => {
      if (!obj.userData.figure) return;
      saved.push({ obj, x: obj.scale.x, y: obj.scale.y, z: obj.scale.z });
      obj.scale.setScalar(1);
    });
    content.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(content);
    const anchor = new THREE.Vector3();
    content.traverse((obj) => {
      if (!obj.isCSS2DObject) return;
      obj.getWorldPosition(anchor);
      box.expandByPoint(anchor);
    });
    for (const item of saved) item.obj.scale.set(item.x, item.y, item.z);
    if (saved.length) content.updateMatrixWorld(true);
    return box;
  }

  function refit(animateCamera) {
    const box = framedBox ? framedBox.clone() : measure();
    frameContent(box, animateCamera);
  }

  function syncDepth() {
    const radius = Math.max(0.001, camera.position.distanceTo(controls.target));
    const contentSize = framedBox && !framedBox.isEmpty() ? framedBox.getSize(_size).length() : 0;
    camera.near = nearForRadius(radius);
    camera.far = Math.max(240, radius * 4 + contentSize);
    camera.updateProjectionMatrix();
    scene.fog.near = Math.max(6, radius * 0.9);
    scene.fog.far = Math.max(scene.fog.near + 12, radius * 3.4);
  }

  function renderNow() {
    controls.update();
    syncDepth();
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  }

  function tick(now) {
    if (disposed) return;
    raf = requestAnimationFrame(tick);
    for (let i = jobs.length - 1; i >= 0; i--) {
      const job = jobs[i];
      const t = Math.min(1, (now - job.start) / job.duration);
      let failed = false;
      try {
        job.step(t);
      } catch (error) {
        failed = true;
        console.error(error);
      } finally {
        if (failed || t >= 1) {
          const index = jobs.indexOf(job);
          if (index !== -1) jobs.splice(index, 1);
        }
      }
    }
    renderNow();
  }
  raf = requestAnimationFrame(tick);

  function setView(view) {
    const figures = view.figures ?? [];
    if (view.mode === 'compare') {
      const area = Number.isFinite(view.areaM2) ? view.areaM2 : 0;
      if (state.mode === 'compare' && area === state.areaM2 && sameList(figures, state.figures)) return;
      const tweenSize = state.mode === 'compare' && area !== state.areaM2;
      if (state.mode !== 'compare') {
        clearContent();
        state.plates = buildPlates(content, mats);
        state.mode = 'compare';
        state.home = null;
      }
      const { born, box } = applyCompare(area, figures, tweenSize);
      state.areaM2 = area;
      state.figures = figures.slice();
      frameContent(box, true);
      for (const group of born) popIn(group);
      renderNow();
      return;
    }
    if (view.mode !== 'home') throw new Error(`Unknown view mode: ${view.mode}`);

    const housing = HOUSING.find((item) => item.id === view.housingId);
    if (!housing) throw new Error(`Unknown housingId: ${view.housingId}`);
    const gridOn = view.showTsuboGrid === true;
    const sameHouse = state.mode === 'home' && state.home?.housingId === housing.id;
    if (sameHouse && state.home.showGrid === gridOn && sameList(figures, state.figures)) return;
    if (!sameHouse) {
      clearContent();
      state.home = buildHome(housing, mats);
      content.add(state.home.group);
      state.mode = 'home';
      state.plates = [];
      state.areaM2 = null;
    }
    if (state.home.showGrid !== gridOn) {
      setGrid(state.home, gridOn, mats.grid);
      state.home.showGrid = gridOn;
    }
    const born = placeHomeFigures(state.home, figures, forgetFigure);
    state.figures = figures.slice();
    frameContent(measure(), true);
    for (const group of born) popIn(group);
    renderNow();
  }

  function applyCompare(areaM2, ids, tweenSize) {
    dropJobs((job) => job.name === 'plates');
    const list = footprints(ids);
    const endSide = sideOf(areaM2);
    const startSide = state.plates[2].side;
    for (const plate of state.plates) {
      const area = plate.kind === 'custom' ? areaM2 : plate.area;
      plate.label.element.innerHTML = compareLabel(plate.kind, area);
    }

    const born = [];
    const finalSpots = spotsForSide(endSide, list);
    state.plates.forEach((plate, index) => {
      const synced = syncSlots(plate.slots, content, ids, finalSpots[index], forgetFigure);
      plate.slots = synced.slots;
      born.push(...synced.born);
    });

    const paint = (side) => {
      const specs = plateSpecs(side);
      const spots = spotsForSide(side, list);
      specs.forEach((spec, index) => {
        const plate = state.plates[index];
        plate.side = spec.side;
        resizePlate(plate.mesh, spec.side);
        plate.mesh.position.set(spec.x, PLATE_Y, 0);
        plate.label.position.set(spec.x, 0.36, spec.side / 2 + 0.08);
        moveSlots(plate.slots, spots[index]);
      });
    };

    paint(endSide);
    const box = measure();
    if (tweenSize && !reduced() && Math.abs(startSide - endSide) > 1e-4) {
      paint(startSide);
      animate('plates', 300, (t) => {
        paint(startSide + (endSide - startSide) * easeInOut(t));
      });
    }
    return { born, box };
  }

  function frameContent(box, animateCamera) {
    if (!box || box.isEmpty()) return;
    framedBox = box.clone();
    const center = box.getCenter(new THREE.Vector3());
    const offset = new THREE.Vector3().subVectors(camera.position, controls.target);
    let theta = Math.PI / 4;
    let phi = Math.PI / 4;
    if (state.framed && offset.lengthSq() > 1e-6) {
      const spherical = new THREE.Spherical().setFromVector3(offset);
      theta = spherical.theta;
      phi = THREE.MathUtils.clamp(spherical.phi, controls.minPolarAngle, controls.maxPolarAngle);
    }
    const dist = fitDistance(box, center, theta, phi);
    let startRadius = dist;
    if (state.framed && offset.lengthSq() > 1e-6) startRadius = offset.length();
    state.framed = true;

    const startTarget = controls.target.clone();
    const endMin = Math.max(0.45, dist * 0.3);
    const endMax = Math.max(dist * 5, 14);
    const apply = (t) => {
      controls.target.lerpVectors(startTarget, center, easeInOut(t));
      const radius = startRadius + (dist - startRadius) * easeInOut(t);
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSphericalCoords(radius, phi, theta));
      controls.minDistance = Math.min(endMin, radius * 0.999);
      controls.maxDistance = Math.max(endMax, radius * 1.001);
      controls.update();
    };

    fitShadows(box);
    if (!animateCamera) {
      dropJobs((job) => job.name === 'camera');
      apply(1);
      controls.minDistance = endMin;
      controls.maxDistance = endMax;
      return;
    }
    animate('camera', 500, (t) => {
      apply(t);
      if (t >= 1) {
        controls.minDistance = endMin;
        controls.maxDistance = endMax;
      }
    });
  }

  function fitDistance(box, center, theta, phi) {
    const width = container.clientWidth;
    const height = container.clientHeight;
    const bounds = innerBounds(width, height);
    const corners = boxCorners(box);
    const savedPos = camera.position.clone();
    const savedQuat = camera.quaternion.clone();
    const view = new THREE.Vector3();
    const place = new THREE.Vector3();

    const inside = (radius) => {
      place.setFromSphericalCoords(radius, phi, theta);
      camera.position.copy(center).add(place);
      camera.lookAt(center);
      camera.updateMatrixWorld(true);
      for (const corner of corners) {
        view.copy(corner).applyMatrix4(camera.matrixWorldInverse);
        if (view.z > -nearForRadius(radius)) return false;
        view.applyMatrix4(camera.projectionMatrix);
        const x = (view.x * 0.5 + 0.5) * width;
        const y = (-view.y * 0.5 + 0.5) * height;
        if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return false;
      }
      return true;
    };

    let lo = 0.35;
    let hi = 2;
    let steps = 0;
    while (!inside(hi) && hi < 500 && steps < 14) {
      hi *= 2;
      steps += 1;
    }
    if (inside(hi)) {
      for (let i = 0; i < 20; i += 1) {
        const mid = (lo + hi) / 2;
        if (inside(mid)) hi = mid;
        else lo = mid;
      }
    }
    camera.position.copy(savedPos);
    camera.quaternion.copy(savedQuat);
    camera.updateMatrixWorld(true);
    return hi;
  }

  // Labels are centred on their anchors, so content at the box edge needs room
  // for half a label pill plus its shadow.
  function edgeMargin(span) {
    return Math.min(span * 0.25, Math.max(LABEL_EDGE_PX, span * 0.06));
  }

  function innerBounds(width, height) {
    const left = Math.min(insets.left, width - 1);
    const top = Math.min(insets.top, height - 1);
    const right = Math.max(left + 1, width - insets.right);
    const bottom = Math.max(top + 1, height - insets.bottom);
    const mx = edgeMargin(right - left);
    const my = edgeMargin(bottom - top);
    return { left: left + mx, top: top + my, right: right - mx, bottom: bottom - my };
  }

  function fitShadows(box) {
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const reach = Math.max(size.length(), 1);
    sun.target.position.copy(center);
    sun.position.copy(center).addScaledVector(SUN_OFFSET, (reach * 2 + 12) / SUN_OFFSET.length());
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();

    const cam = sun.shadow.camera;
    cam.position.copy(sun.position);
    cam.up.set(0, 1, 0);
    cam.lookAt(sun.target.position);
    cam.updateMatrixWorld();

    const corners = boxCorners(box);
    const view = new THREE.Vector3();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const corner of corners) {
      view.copy(corner).applyMatrix4(cam.matrixWorldInverse);
      minX = Math.min(minX, view.x);
      maxX = Math.max(maxX, view.x);
      minY = Math.min(minY, view.y);
      maxY = Math.max(maxY, view.y);
      minZ = Math.min(minZ, view.z);
      maxZ = Math.max(maxZ, view.z);
    }
    const pad = Math.max(0.55, size.y * 0.85, reach * 0.04);
    cam.left = minX - pad;
    cam.right = maxX + pad;
    cam.bottom = minY - pad;
    cam.top = maxY + pad;
    cam.near = Math.max(0.1, -maxZ - pad);
    cam.far = Math.max(cam.near + 1, -minZ + pad);
    cam.updateProjectionMatrix();
  }

  function clearContent() {
    dropJobs((job) => job.name === 'plates' || job.name.startsWith('scale:'));
    const figures = [];
    content.traverse((obj) => {
      if (obj.userData.figure) figures.push(obj);
    });
    for (const fig of figures) fig.removeFromParent();
    disposeOwned(content);
    content.clear();
    state.plates = [];
    state.home = null;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    jobs.length = 0;
    observer.disconnect();
    clearContent();
    controls.dispose();
    ground.geometry.dispose();
    disposeMaterials(mats);
    renderer.dispose();
    renderer.domElement.remove();
    labelRoot.remove();
  }

  return { setView, setInsets, dispose };
}

function boxCorners(box) {
  const { min, max } = box;
  return [
    new THREE.Vector3(min.x, min.y, min.z),
    new THREE.Vector3(min.x, min.y, max.z),
    new THREE.Vector3(min.x, max.y, min.z),
    new THREE.Vector3(min.x, max.y, max.z),
    new THREE.Vector3(max.x, min.y, min.z),
    new THREE.Vector3(max.x, min.y, max.z),
    new THREE.Vector3(max.x, max.y, min.z),
    new THREE.Vector3(max.x, max.y, max.z),
  ];
}

/**
 * @typedef {{ kind: 'm2' | 'tsubo' | 'custom', area: number, mesh: THREE.Mesh, label: CSS2DObject, slots: Slot[] }} Plate
 * @typedef {{ id: string, group: THREE.Group }} Slot
 * @typedef {{
 *   housingId: string,
 *   group: THREE.Group,
 *   floors: { group: THREE.Group, floor: import('./data.js').Floor, grid: THREE.Group | null }[],
 *   showGrid: boolean | null,
 *   slots: Slot[],
 *   packRect: { w: number, d: number },
 *   packOrigin: { x: number, y: number, z: number },
 *   frontZ: number,
 * }} Home
 */

function createMaterials() {
  const standard = (color, extra) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra });
  return {
    m2: standard(0xcfe0d8),
    tsubo: standard(0xf3dcc6),
    custom: standard(0xdcd6ea),
    grass: standard(0xd7e3c8),
    wall: standard(0xffffff),
    slab: standard(0xc5c3bd),
    ground: new THREE.ShadowMaterial({ opacity: 0.28 }),
    grid: standard(0xd9765f, { transparent: true, opacity: 0.55, depthWrite: false }),
    rooms: ROOM_TINTS.map((color) => standard(color)),
  };
}

function disposeMaterials(mats) {
  for (const value of Object.values(mats)) {
    if (Array.isArray(value)) value.forEach((material) => material.dispose());
    else value.dispose();
  }
}

function buildPlates(content, mats) {
  return [
    { kind: 'm2', area: 1, material: mats.m2 },
    { kind: 'tsubo', area: TSUBO_M2, material: mats.tsubo },
    { kind: 'custom', area: 0, material: mats.custom },
  ].map((spec) => {
    const mesh = new THREE.Mesh(roundedPlate(1), spec.material);
    mesh.position.y = PLATE_Y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const label = makeLabel('');
    content.add(mesh, label);
    mesh.userData.visualSide = 1;
    return { kind: spec.kind, area: spec.area, side: 1, mesh, label, slots: [] };
  });
}

function makeLabel(html) {
  const el = document.createElement('div');
  el.className = 'stage-label';
  el.innerHTML = html;
  return new CSS2DObject(el);
}

function makeTextLabel(text) {
  const el = document.createElement('div');
  el.className = 'stage-label';
  el.textContent = text;
  return new CSS2DObject(el);
}

function compareLabel(kind, m2) {
  const area = describeArea(m2);
  if (kind === 'm2') return `1㎡ · <b class="stage-label__tsubo">${area.tsubo.toFixed(2)}</b>坪`;
  if (kind === 'tsubo') return `<b class="stage-label__tsubo">1</b>坪 · ${area.m2.toFixed(2)}㎡`;
  return `指定 · ${boldTsubo(formatArea(m2))}`;
}

function metricLabel(prefix, m2) {
  return `${prefix} ${boldTsubo(formatArea(m2))}`;
}

function boldTsubo(formatted) {
  return formatted.replace(/([0-9]+(?:\.[0-9]+)?)坪$/, '<b class="stage-label__tsubo">$1</b>坪');
}

function sideOf(areaM2) {
  if (!Number.isFinite(areaM2) || areaM2 <= 0) return 0;
  return Math.sqrt(areaM2);
}

function plateSpecs(customSide) {
  const sides = [1, TSUBO_SIDE, Math.max(customSide, 0)];
  const xs = rowCenters(sides, PLATE_GAP);
  return [
    { kind: 'm2', side: sides[0], x: xs[0] },
    { kind: 'tsubo', side: sides[1], x: xs[1] },
    { kind: 'custom', side: sides[2], x: xs[2] },
  ];
}

function spotsForSide(side, list) {
  const specs = plateSpecs(side);
  /** @type {{ minX: number, maxX: number, minZ: number, maxZ: number }[]} */
  const blocked = specs.map((spec) => ({
    minX: spec.x - spec.side / 2,
    maxX: spec.x + spec.side / 2,
    minZ: -spec.side / 2,
    maxZ: spec.side / 2,
  }));
  return specs.map((spec) => {
    const packed = packFigures(list, { w: spec.side, d: spec.side });
    const originX = spec.x - spec.side / 2;
    const originZ = -spec.side / 2;
    const spots = new Array(list.length);
    for (const spot of packed.placed) {
      spots[spot.index] = { x: originX + spot.x, y: PLATE_TOP, z: originZ + spot.z };
    }
    if (packed.overflow.length) {
      const items = packed.overflow.map((spot) => list[spot.index]);
      let front = spec.side / 2;
      let row = rowInFront(items, spec.x, front);
      for (let attempt = 0; attempt < 8; attempt++) {
        const boxes = row.map((spot, index) => footprintBox(spot, items[index]));
        const hits = blocked.filter((box) => boxes.some((item) => overlaps(item, box)));
        if (hits.length === 0) break;
        front = Math.max(...hits.map((box) => box.maxZ));
        row = rowInFront(items, spec.x, front);
      }
      blocked.push(...row.map((spot, index) => footprintBox(spot, items[index])));
      packed.overflow.forEach((spot, index) => {
        spots[spot.index] = { x: row[index].x, y: 0, z: row[index].z };
      });
    }
    return spots;
  });
}

function footprintBox(spot, item) {
  return {
    minX: spot.x - item.w / 2,
    maxX: spot.x + item.w / 2,
    minZ: spot.z - item.d / 2,
    maxZ: spot.z + item.d / 2,
  };
}

function overlaps(a, b) {
  const pad = 0.001;
  return a.minX < b.maxX - pad && a.maxX > b.minX + pad && a.minZ < b.maxZ - pad && a.maxZ > b.minZ + pad;
}

function footprints(ids) {
  return ids.map((id) => {
    const subject = subjectById(id);
    if (!subject) throw new Error(`Unknown figure: ${id}`);
    return { w: subject.footprint.w, d: subject.footprint.d, h: subject.height };
  });
}

function syncSlots(prev, parent, ids, spots, onRemove) {
  /** @type {Map<string, Slot[]>} */
  const pool = new Map();
  for (const slot of prev) {
    const list = pool.get(slot.id) ?? [];
    list.push(slot);
    pool.set(slot.id, list);
  }
  /** @type {Slot[]} */
  const slots = [];
  /** @type {THREE.Object3D[]} */
  const born = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const spot = spots[i];
    const existing = pool.get(id)?.shift();
    if (existing) {
      existing.group.position.set(spot.x, spot.y, spot.z);
      slots.push(existing);
      continue;
    }
    const group = createFigure(id);
    group.userData.figure = true;
    group.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    group.position.set(spot.x, spot.y, spot.z);
    parent.add(group);
    slots.push({ id, group });
    born.push(group);
  }
  for (const list of pool.values()) {
    for (const slot of list) {
      onRemove(slot.group);
      slot.group.removeFromParent();
    }
  }
  return { slots, born };
}

function moveSlots(slots, spots) {
  for (let i = 0; i < slots.length; i++) {
    const spot = spots[i];
    slots[i].group.position.set(spot.x, spot.y, spot.z);
  }
}

function buildHome(housing, mats) {
  const group = new THREE.Group();
  const floor1 = housing.floors[0];
  let floorY = 0;
  let frontZ = floor1.d / 2;

  if (housing.kind === 'house') {
    const side = Math.sqrt(housing.landM2);
    const land = new THREE.Mesh(roundedPlate(side), mats.grass);
    land.position.y = PLATE_Y;
    land.castShadow = true;
    land.receiveShadow = true;
    group.add(land);
    const landLabel = makeLabel(metricLabel('敷地', housing.landM2));
    landLabel.position.set(0, 0.42, side / 2 + 0.16);
    group.add(landLabel);
    floorY = PLATE_TOP;
    frontZ = side / 2;
  } else {
    const slab = new THREE.Mesh(
      roundedBox(floor1.w + SLAB_MARGIN * 2, SLAB_H, floor1.d + SLAB_MARGIN * 2),
      mats.slab,
    );
    slab.position.y = SLAB_H / 2;
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);
    floorY = SLAB_H;
    frontZ = floor1.d / 2 + SLAB_MARGIN;
  }

  const floors = housing.floors.map((floor, index) => {
    const y = floorY + (housing.kind === 'house' ? index * EXPLODE_Y : 0);
    const explodeZ = housing.kind === 'house' ? -index * (floor.d + 0.5) : 0;
    const floorGroup = buildFloor(floor, y, mats);
    floorGroup.position.z += explodeZ;
    group.add(floorGroup);
    return { group: floorGroup, floor, grid: /** @type {THREE.Group | null} */ (null) };
  });

  const areaLabel = makeLabel(metricLabel('延床', housingFloorAreaM2(housing)));
  if (housing.kind === 'house') {
    areaLabel.position.set(0, floorY + WALL_H + 0.28, floor1.d / 2 + 0.22);
  } else {
    areaLabel.position.set(floor1.w / 2 + SLAB_MARGIN, 0, frontZ);
  }
  group.add(areaLabel);

  let largest = floor1.rooms[0];
  for (const room of floor1.rooms) {
    if (room.w * room.d > largest.w * largest.d) largest = room;
  }
  return {
    housingId: housing.id,
    group,
    floors,
    showGrid: null,
    slots: [],
    packRect: {
      w: Math.max(largest.w - ROOM_INSET * 2, 0.05),
      d: Math.max(largest.d - ROOM_INSET * 2, 0.05),
    },
    packOrigin: {
      x: -floor1.w / 2 + largest.x + ROOM_INSET,
      y: floorY + FLOOR_TOP,
      z: -floor1.d / 2 + largest.z + ROOM_INSET,
    },
    frontZ,
  };
}

function buildFloor(floor, y, mats) {
  const group = new THREE.Group();
  group.position.set(-floor.w / 2, y, -floor.d / 2);
  floor.rooms.forEach((room, index) => {
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(room.w, FLOOR_THICK, room.d),
      mats.rooms[index % mats.rooms.length],
    );
    slab.position.set(room.x + room.w / 2, FLOOR_LIFT + FLOOR_THICK / 2, room.z + room.d / 2);
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);
    const label = makeTextLabel(room.name);
    label.position.set(room.x + room.w / 2, FLOOR_TOP + 0.16, room.z + room.d * 0.78);
    group.add(label);
  });
  for (const edge of wallEdges(floor.rooms)) group.add(wallMesh(edge, mats.wall));
  return group;
}

function wallEdges(rooms) {
  /** @type {Map<string, { axis: 'h' | 'v', fixed: number, ranges: number[][] }>} */
  const groups = new Map();
  const add = (axis, fixed, a, b) => {
    const start = Math.min(a, b);
    const end = Math.max(a, b);
    const key = `${axis}|${Math.round(fixed * 1000)}`;
    let group = groups.get(key);
    if (!group) {
      group = { axis, fixed, ranges: [] };
      groups.set(key, group);
    }
    group.ranges.push([start, end]);
  };
  for (const room of rooms) {
    add('h', room.z, room.x, room.x + room.w);
    add('h', room.z + room.d, room.x, room.x + room.w);
    add('v', room.x, room.z, room.z + room.d);
    add('v', room.x + room.w, room.z, room.z + room.d);
  }
  /** @type {{ axis: 'h' | 'v', fixed: number, start: number, end: number }[]} */
  const edges = [];
  for (const group of groups.values()) {
    const ranges = group.ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let [start, end] = ranges[0];
    for (let i = 1; i < ranges.length; i++) {
      const [nextStart, nextEnd] = ranges[i];
      if (nextStart <= end + 1e-3) end = Math.max(end, nextEnd);
      else {
        edges.push({ axis: group.axis, fixed: group.fixed, start, end });
        start = nextStart;
        end = nextEnd;
      }
    }
    edges.push({ axis: group.axis, fixed: group.fixed, start, end });
  }
  return edges;
}

function wallMesh(edge, material) {
  const y = FLOOR_TOP + WALL_H / 2;
  let width;
  let depth;
  let x;
  let z;
  if (edge.axis === 'h') {
    width = edge.end - edge.start + WALL_T;
    depth = WALL_T;
    x = (edge.start + edge.end) / 2;
    z = edge.fixed;
  } else {
    const trim = WALL_T / 2 + 0.001;
    width = WALL_T;
    depth = Math.max(edge.end - edge.start - trim * 2, 0.02);
    x = edge.fixed;
    z = (edge.start + edge.end) / 2;
  }
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, WALL_H, depth), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function setGrid(home, on, material) {
  for (const floor of home.floors) {
    if (floor.grid) {
      disposeOwned(floor.grid);
      floor.grid.removeFromParent();
      floor.grid = null;
    }
    if (!on) continue;
    floor.grid = buildGrid(floor.floor, material);
    floor.group.add(floor.grid);
  }
}

function buildGrid(floor, material) {
  const group = new THREE.Group();
  const y = FLOOR_TOP + 0.01;
  for (let x = TSUBO_SIDE; x < floor.w - 1e-3; x += TSUBO_SIDE) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.004, floor.d), material);
    line.position.set(x, y, floor.d / 2);
    group.add(line);
  }
  for (let z = TSUBO_SIDE; z < floor.d - 1e-3; z += TSUBO_SIDE) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(floor.w, 0.004, 0.028), material);
    line.position.set(floor.w / 2, y + 0.001, z);
    group.add(line);
  }
  return group;
}

function placeHomeFigures(home, ids, onRemove) {
  const list = footprints(ids);
  const packed = packFigures(list, home.packRect);
  const spots = new Array(ids.length);
  for (const spot of packed.placed) {
    spots[spot.index] = {
      x: home.packOrigin.x + spot.x,
      y: home.packOrigin.y,
      z: home.packOrigin.z + spot.z,
    };
  }
  if (packed.overflow.length) {
    const items = packed.overflow.map((spot) => list[spot.index]);
    const row = rowInFront(items, 0, home.frontZ);
    packed.overflow.forEach((spot, index) => {
      spots[spot.index] = { x: row[index].x, y: 0, z: row[index].z };
    });
  }
  const synced = syncSlots(home.slots, home.group, ids, spots, onRemove);
  home.slots = synced.slots;
  return synced.born;
}

function roundedPlate(side) {
  const visual = Math.max(side, 0.02);
  return roundedBox(visual, PLATE_H, visual);
}

function roundedBox(width, height, depth) {
  const radius = Math.min(0.03, width / 2 - 0.001, height / 2 - 0.001, depth / 2 - 0.001);
  return new RoundedBoxGeometry(width, height, depth, 3, Math.max(radius, 0.001));
}

function resizePlate(mesh, side) {
  const visual = Math.max(side, 0.02);
  const current = mesh.userData.visualSide ?? 0;
  if (Math.abs(current - visual) < 1e-4) return;
  mesh.geometry.dispose();
  mesh.geometry = roundedPlate(side);
  mesh.userData.visualSide = visual;
}

function disposeOwned(root) {
  /** @type {Set<THREE.BufferGeometry>} */
  const geometries = new Set();
  const walk = (obj) => {
    if (obj !== root && obj.userData.figure) return;
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.element?.remove) obj.element.remove();
    for (const child of obj.children) walk(child);
  };
  walk(root);
  for (const geometry of geometries) geometry.dispose();
}

function sameList(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function easeInOut(t) {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5 ? 4 * clamped * clamped * clamped : 1 - ((-2 * clamped + 2) ** 3) / 2;
}

function easeOutBack(t) {
  const clamped = Math.min(1, Math.max(0, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (clamped - 1) ** 3 + c1 * (clamped - 1) ** 2;
}
