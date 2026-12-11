import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { ROOM_KINDS, HOUSING } from './data.js';
import { CUSTOM_COLOR, buildPlates, compareLabel, fitOverlay, moveSlots, plateSpecs, resizePlate, setPlateExample, sizeOf, spotsForSize } from './plates.js';
import { exampleById } from './area-examples.js';
import { azimuthQuarter, buildHome, placeHomeFigures, setCutaway, setGrid } from './home.js';
import { createEyeRig } from './eyecam.js';
import { easeInOut, easeOutBack } from './ease.js';
import { arrangeLabels as layoutLabels } from './labels.js';
import { PLATE_Y, disposeOwned, footprints, syncSlots } from './parts.js';
import { atlasCanvas, bakeStats, pruneFigures, updateFigures } from './figures.js';
import { createPost } from './post.js';
import { createBackdrop } from './backdrop.js';

const BG = 0xf4f1ec;
const LABEL_EDGE_PX = 18;
/** Below this inset-free stage width, labels go compact and minor room labels hide. */
const NARROW_STAGE_PX = 480;

/** Near plane syncDepth writes for a camera-to-target radius. */
function nearForRadius(radius) {
  // 0.05 puts a point at `radius` on NDC z ≈ 1, so radius*4 still clips it.
  return Math.max(0.05, radius * 0.02);
}

/**
 * Key light, high and to the viewer's front-left of the default azimuth-45 camera
 * (camera on +X/+Z). Shadows fall back-right. Turns with the camera's azimuth quarter.
 * @type {THREE.Vector3}
 */
const SUN_OFFSET = new THREE.Vector3(4, 14, 11);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
/** Once the orbit settles this far from the pose the labels were laid out for, they are laid out again. */
const RELAYOUT_ANGLE = THREE.MathUtils.degToRad(4);
const RELAYOUT_SCALE = 0.05;

/**
 * @param {HTMLElement} container
 * @returns {{
 *   setView(view: import('./data.js').View): void,
 *   setInsets(insets: { top?: number, right?: number, bottom?: number, left?: number }, options?: { refit?: boolean }): void,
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
  const backdrop = createBackdrop(`#${BG.toString(16).padStart(6, '0')}`);
  scene.background = backdrop.texture;
  // First person looks out through windows and doors, where a screen-locked picture would slide with the view.
  const plainBackground = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 14, 48);

  // HD-2D 風 post-processing (post.js); it owns the device pixel ratio and steps its quality down on slow screens.
  // A tier change only resizes the renderer and the composer: the camera framing is never touched.
  const post = createPost(renderer, scene);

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
    dress: 0,
    exampleId: /** @type {string | null} */ (null),
    placeKey: '',
    framed: false,
  };
  /** @type {{ top: number, right: number, bottom: number, left: number }} */
  let insets = { top: 0, right: 0, bottom: 0, left: 0 };
  let viewW = 0;
  let viewH = 0;
  let disposed = false;
  const eyeRig = createEyeRig(renderer, {
    scene,
    container,
    mats,
    reduced,
    animate,
    dropJobs,
    onEnter() {
      dropJobs((job) => job.name === 'camera');
      controls.enabled = false;
      labelRoot.style.display = 'none';
      scene.fog.near = 30;
      scene.fog.far = 90;
      scene.background = plainBackground;
    },
    onLeave() {
      controls.enabled = true;
      labelRoot.style.display = '';
      // dispose() leaves first person on its way out: no redraw for a backdrop about to go.
      if (!disposed) backdrop.resize(viewW, viewH, insets);
      scene.background = backdrop.texture;
      syncDepth();
    },
  });

  /** Content box the camera was fit to. Resize and insets reuse it so a mid-tween measure cannot shrink the frame. */
  let framedBox = /** @type {THREE.Box3 | null} */ (null);
  /** Camera pose the last frameContent aimed for; arrangeLabels lays labels out for it. */
  let labelPose = /** @type {{ center: THREE.Vector3, dist: number, phi: number, theta: number } | null} */ (null);
  const _size = new THREE.Vector3();
  const _offset = new THREE.Vector3();
  const _spherical = new THREE.Spherical();
  /** SUN_OFFSET turned to the camera's azimuth quarter. */
  const sunOffset = SUN_OFFSET.clone();
  let sunQuarter = 0;
  let layoutKey = '';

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
    post.setSize(width, height, window.devicePixelRatio || 1);
    // Hidden in first person; onLeave draws it for the insets then.
    if (!eyeRig.active) backdrop.resize(width, height, insets);
    labelRenderer.setSize(width, height);
    eyeRig.setAspect(width / height);
    labelRoot.classList.toggle('stage-labels--narrow', width - insets.left - insets.right < NARROW_STAGE_PX);
    return true;
  }

  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === viewW && height === viewH) return;
    if (!applyViewport()) return;
    viewW = width;
    viewH = height;
    // First person has no dollhouse frame to fit; leaving it frames the camera afresh.
    if (!eyeRig.active) refit(false);
  }

  /**
   * @param {{ top?: number, right?: number, bottom?: number, left?: number }} next
   * @param {{ refit?: boolean }} [options] refit: false when setView reframes right after
   */
  function setInsets(next, options) {
    if (disposed) return;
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
    if (!eyeRig.active && options?.refit !== false) refit(false);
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

  /**
   * Turns the sun and the home cutaway to the camera's azimuth quarter, so every side is lit
   * like the default view. Does work only when the quarter changes.
   * @returns {boolean} whether the cutaway, and with it the ceiling marker, moved
   */
  function followAzimuth(dx, dz) {
    const quarter = azimuthQuarter(dx, dz);
    if (quarter !== sunQuarter) {
      sunQuarter = quarter;
      sunOffset.copy(SUN_OFFSET).applyAxisAngle(Y_AXIS, (quarter * Math.PI) / 2);
      if (framedBox) fitShadows(framedBox);
    }
    return state.home && !eyeRig.active ? setCutaway(state.home, quarter) : false;
  }

  /** Whether the camera rests away from the pose the labels were laid out for. */
  function labelsStale() {
    if (!state.home || !labelPose || jobs.some((job) => job.name === 'camera')) return false;
    const pose = _spherical.setFromVector3(_offset.subVectors(camera.position, controls.target));
    const turn = pose.theta - labelPose.theta;
    return (
      Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > RELAYOUT_ANGLE ||
      Math.abs(pose.phi - labelPose.phi) > RELAYOUT_ANGLE ||
      Math.abs(pose.radius / labelPose.dist - 1) > RELAYOUT_SCALE ||
      controls.target.distanceTo(labelPose.center) > pose.radius * RELAYOUT_SCALE
    );
  }

  function layoutForCamera() {
    const pose = _spherical.setFromVector3(_offset.subVectors(camera.position, controls.target));
    labelPose = { center: controls.target.clone(), dist: pose.radius, phi: pose.phi, theta: pose.theta };
    arrangeLabels();
  }

  function renderNow() {
    const time = performance.now() / 1000;
    if (eyeRig.active) {
      updateFigures(eyeRig.camera, time, reduced());
      post.render(eyeRig.camera, { eye: true, target: controls.target });
      return;
    }
    const moving = controls.update();
    syncDepth();
    const moved = followAzimuth(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
    if (moved || (!moving && labelsStale())) layoutForCamera();
    updateFigures(camera, time, reduced());
    post.render(camera, { eye: false, target: controls.target });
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
  // Label widths change once the web font arrives.
  document.fonts?.ready.then(() => {
    if (!disposed) arrangeLabels();
  });

  function setView(view) {
    const figures = view.figures ?? [];
    if (view.mode === 'compare') {
      const area = Number.isFinite(view.areaM2) ? view.areaM2 : 0;
      const exampleId = view.exampleId ?? null;
      if (
        state.mode === 'compare' && area === state.areaM2 && exampleId === state.exampleId &&
        sameList(figures, state.figures) && view.dress === state.dress
      ) return;
      const tweenSize = state.mode === 'compare';
      if (state.mode !== 'compare') {
        clearContent();
        state.plates = buildPlates(content, mats);
        state.mode = 'compare';
        state.home = null;
      }
      const { born, box } = applyCompare(area, exampleById(exampleId), figures, tweenSize, view.dress);
      state.areaM2 = area;
      state.exampleId = exampleId;
      state.figures = figures.slice();
      state.dress = view.dress;
      frameContent(box, true);
      for (const group of born) popIn(group);
      renderNow();
      return;
    }
    if (view.mode !== 'home') throw new Error(`Unknown view mode: ${view.mode}`);

    const housing = HOUSING.find((item) => item.id === view.housingId);
    if (!housing) throw new Error(`Unknown housingId: ${view.housingId}`);
    const gridOn = view.showTsuboGrid === true;
    const eyeKey = view.eye ? `${view.eye.floor}:${view.eye.room}` : '';
    const placeKey = `${view.placement.mode}:${view.placement.seed}`;
    const sameHouse = state.mode === 'home' && state.home?.housingId === housing.id;
    const samePlace = placeKey === state.placeKey;
    const sameFigures = sameList(figures, state.figures) && view.dress === state.dress;
    if (sameHouse && state.home.showGrid === gridOn && samePlace && sameFigures && eyeKey === eyeRig.key) {
      return;
    }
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
    const born = placeHomeFigures(state.home, figures, forgetFigure, view.placement, view.dress);
    state.placeKey = placeKey;
    state.figures = figures.slice();
    state.dress = view.dress;
    if (view.eye) {
      eyeRig.lookFrom(state.home, view.eye, eyeKey);
    } else if (eyeRig.active) {
      eyeRig.leave(state.home);
      // Back to the default dollhouse pose.
      state.framed = false;
      frameContent(measure(), false);
      eyeRig.fadeIn();
    } else {
      frameContent(measure(), true);
    }
    for (const group of born) popIn(group);
    renderNow();
  }

  function applyCompare(areaM2, example, ids, tweenSize, dress) {
    dropJobs((job) => job.name === 'plates');
    const list = footprints(ids);
    const end = sizeOf(areaM2, example);
    const custom = state.plates[2];
    const start = { w: custom.w, d: custom.d };
    for (const plate of state.plates) {
      const area = plate.kind === 'custom' ? areaM2 : plate.area;
      plate.label.element.innerHTML = compareLabel(plate.kind, area, plate.kind === 'custom' ? example?.label : null);
    }
    setPlateExample(custom, example);

    const born = [];
    const finalSpots = spotsForSize(end, list);
    state.plates.forEach((plate, index) => {
      const synced = syncSlots(plate.slots, content, ids, finalSpots[index], forgetFigure, dress);
      plate.slots = synced.slots;
      born.push(...synced.born);
    });

    const paint = (size) => {
      const specs = plateSpecs(size);
      const spots = spotsForSize(size, list);
      specs.forEach((spec, index) => {
        const plate = state.plates[index];
        plate.w = spec.w;
        plate.d = spec.d;
        resizePlate(plate.mesh, spec);
        plate.mesh.position.set(spec.x, PLATE_Y, 0);
        plate.label.position.set(spec.x, 0.36, spec.d / 2 + 0.08);
        if (plate.overlay) fitOverlay(plate.overlay, spec.x, spec);
        moveSlots(plate.slots, spots[index]);
      });
    };

    paint(end);
    const box = measure();
    const changed = Math.abs(start.w - end.w) > 1e-4 || Math.abs(start.d - end.d) > 1e-4;
    if (tweenSize && changed && !reduced()) {
      paint(start);
      animate('plates', 300, (t) => {
        const k = easeInOut(t);
        paint({ w: start.w + (end.w - start.w) * k, d: start.d + (end.d - start.d) * k });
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

    // The tween keeps theta, so the quarter it ends in is the one the labels are laid out for.
    followAzimuth(Math.sin(theta), Math.cos(theta));
    labelPose = { center: center.clone(), dist, phi, theta };
    arrangeLabels();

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

  /** Lays the room labels out for the pose the camera is heading to (labels.js). */
  function arrangeLabels() {
    if (!state.home || !labelPose) return;
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width < 1 || height < 1) return;
    const probe = camera.clone();
    probe.position
      .copy(labelPose.center)
      .add(new THREE.Vector3().setFromSphericalCoords(labelPose.dist, labelPose.phi, labelPose.theta));
    probe.lookAt(labelPose.center);
    probe.updateMatrixWorld(true);
    content.updateMatrixWorld(true);
    layoutLabels(state.home.group, labelRoot, probe, { width, height }, visibleArea(width, height));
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

  /** Stage area outside the UI insets, in px. */
  function visibleArea(width, height) {
    const left = Math.min(insets.left, width - 1);
    const top = Math.min(insets.top, height - 1);
    const right = Math.max(left + 1, width - insets.right);
    const bottom = Math.max(top + 1, height - insets.bottom);
    return { left, top, right, bottom };
  }

  function innerBounds(width, height) {
    const { left, top, right, bottom } = visibleArea(width, height);
    const mx = edgeMargin(right - left);
    const my = edgeMargin(bottom - top);
    return { left: left + mx, top: top + my, right: right - mx, bottom: bottom - my };
  }

  function fitShadows(box) {
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const reach = Math.max(size.length(), 1);
    sun.target.position.copy(center);
    sun.position.copy(center).addScaledVector(sunOffset, (reach * 2 + 12) / sunOffset.length());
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
    if (eyeRig.active) {
      eyeRig.leave(state.home);
      state.framed = false;
      eyeRig.fadeIn();
    }
    dropJobs((job) => job.name === 'plates' || job.name.startsWith('scale:'));
    const figures = [];
    content.traverse((obj) => {
      if (obj.userData.figure) figures.push(obj);
    });
    for (const fig of figures) fig.removeFromParent();
    pruneFigures();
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
    eyeRig.dispose();
    ground.geometry.dispose();
    disposeMaterials(mats);
    post.dispose();
    scene.background = null;
    backdrop.dispose();
    if (window.__tsubo?.renderer === renderer) delete window.__tsubo;
    renderer.dispose();
    renderer.domElement.remove();
    labelRoot.remove();
  }

  // `?bench` exposes a tiny probe for measuring frame cost by hand (GPU time is waited for with finish()).
  if (new URLSearchParams(location.search).has('bench')) {
    window.__tsubo = {
      renderer,
      post,
      camera,
      controls,
      bakeStats,
      atlasCanvas,
      dispose,
      bench(frames = 90) {
        const gl = renderer.getContext();
        post.hold(true);
        try {
          gl.finish();
          const start = performance.now();
          for (let i = 0; i < frames; i++) renderNow();
          gl.finish();
          return (performance.now() - start) / frames;
        } finally {
          post.hold(false);
        }
      },
    };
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
 * @typedef {import('./parts.js').Slot} Slot
 * @typedef {import('./home.js').Home} Home
 * @typedef {{ kind: 'm2' | 'tsubo' | 'custom', area: number, w: number, d: number, mesh: THREE.Mesh, label: import('three/addons/renderers/CSS2DRenderer.js').CSS2DObject, slots: Slot[], overlay: THREE.Mesh | null }} Plate
 */

function createMaterials() {
  const standard = (color, extra) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra });
  return {
    m2: standard(0xcfe0d8),
    tsubo: standard(0xf3dcc6),
    custom: standard(CUSTOM_COLOR),
    // The 身近な広さ floor picture on the custom plate; drawn just above the plate's top, under the figure decals.
    pattern: standard(0xffffff, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    grass: standard(0xd7e3c8),
    wall: standard(0xffffff),
    ceiling: standard(0xf7f5f1),
    slab: standard(0xc5c3bd),
    ground: new THREE.ShadowMaterial({ opacity: 0.28 }),
    grid: standard(0xd9765f, { transparent: true, opacity: 0.55, depthWrite: false }),
    balcony: standard(0xd6d3cd),
    rail: standard(0xeceae6),
    glass: standard(0xffffff, { transparent: true, opacity: 0.22, depthWrite: false }),
    ceilingLine: new THREE.MeshBasicMaterial({ color: 0xb9b2a7 }),
    marker: new THREE.MeshBasicMaterial({ color: 0xd9765f }),
    // A faint glow, so the bloom picks windows up.
    pane: standard(0xcfe3ec, { transparent: true, opacity: 0.35, depthWrite: false, emissive: 0xbfdcec, emissiveIntensity: 0.9 }),
    wood: standard(0xc9b49a),
    entryDoor: standard(0x6f6458),
    fixture: standard(0xf7f6f3),
    water: standard(0xbcd9e3),
    mirror: standard(0xdfe9ee),
    counter: standard(0xe9e4dc),
    burner: standard(0x2f2b28),
    dark: standard(0x8d8679),
    rooms: Object.fromEntries(
      Object.entries(ROOM_KINDS).map(([kind, spec]) => [kind, standard(spec.color)]),
    ),
  };
}

function disposeMaterials(mats) {
  for (const value of Object.values(mats)) {
    if (value.isMaterial) value.dispose();
    else Object.values(value).forEach((material) => material.dispose());
  }
}

function sameList(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
