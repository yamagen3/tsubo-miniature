// First-person camera (DESIGN.md「一人称視点」): the eye camera, its room light, and the
// drag / wheel / pinch look-around. The eye never moves; only the head turns and the lens zooms.
import * as THREE from 'three';
import { eyePose, placeEyeFigures, setInterior } from './eye.js';
import { easeInOut } from './ease.js';

/** Vertical field of view, its wheel/pinch range, and the pitch limit. */
const EYE_FOV = 68;
const EYE_FOV_MIN = 45;
const EYE_FOV_MAX = 80;
const EYE_PITCH = THREE.MathUtils.degToRad(60);
const EYE_FADE_MS = 240;
/** Room light: an even fill, and a lamp under the ceiling whose falloff sets walls, floor and ceiling apart. */
const EYE_FILL = 0.55;
const EYE_LAMP = 5;
/** Wheel units per line / page, and fov degrees per wheel pixel. */
const WHEEL_LINE_PX = 16;
const WHEEL_FOV_PER_PX = 0.04;

/**
 * @typedef {{
 *   scene: THREE.Scene, container: HTMLElement, mats: { wall: THREE.Material, glass: THREE.Material },
 *   reduced: () => boolean,
 *   animate: (name: string, duration: number, step: (t: number) => void) => void,
 *   dropJobs: (match: (job: { name: string }) => boolean) => void,
 *   onEnter: () => void, onLeave: () => void,
 * }} EyeRigOptions
 * onEnter / onLeave: the stage's side of switching in and out (orbit controls, labels, fog).
 */

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {EyeRigOptions} options
 */
export function createEyeRig(renderer, { scene, container, mats, reduced, animate, dropJobs, onEnter, onLeave }) {
  const canvas = renderer.domElement;
  // Always in the scene, intensity 0 in the dollhouse, so shaders never recompile.
  const fill = new THREE.AmbientLight(0xfff8ef, 0);
  const lamp = new THREE.PointLight(0xfff3e2, 0, 0, 2);
  scene.add(fill, lamp);
  const camera = new THREE.PerspectiveCamera(EYE_FOV, 1, 0.03, 120);
  camera.rotation.order = 'YXZ';

  /**
   * Null for the dollhouse. key names the room, yaw/pitch the look direction, hidden the figures
   * with no room to stand in the eye's room.
   * leaves: door leaves hidden while the eye stands in their doorway.
   * @type {{ key: string, spec: import('./data.js').Eye, yaw: number, pitch: number, hidden: THREE.Object3D[], leaves: THREE.Object3D[] } | null}
   */
  let eye = null;

  function applyLook() {
    if (!eye) return;
    camera.rotation.set(eye.pitch, eye.yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
  }

  function showHidden() {
    if (!eye) return;
    for (const group of eye.hidden) group.visible = true;
    eye.hidden = [];
  }

  function showLeaves() {
    if (!eye) return;
    for (const mesh of eye.leaves) mesh.visible = true;
    eye.leaves = [];
  }

  /** Moves the figures into the eye's room, away from the eye; hides those with no spot there. */
  function seat(home) {
    if (!eye || !home) return;
    showHidden();
    eye.hidden = placeEyeFigures(home, eye.spec);
    for (const group of eye.hidden) group.visible = false;
  }

  function fadeIn() {
    if (reduced()) {
      dropJobs((job) => job.name === 'fade');
      canvas.style.opacity = '';
      return;
    }
    animate('fade', EYE_FADE_MS, (t) => {
      canvas.style.opacity = t >= 1 ? '' : String(0.2 + 0.8 * easeInOut(t));
    });
  }

  /**
   * Stands the eye camera in a room of the home, or, for the same room, only re-seats the
   * figures (placeHomeFigures has just put them back in the dollhouse).
   * @param {import('./home.js').Home} home
   * @param {import('./data.js').Eye} spec
   * @param {string} key
   */
  function lookFrom(home, spec, key) {
    if (!eye || eye.key !== key) {
      const pose = eyePose(home, spec);
      const dir = pose.target.clone().sub(pose.position);
      const entering = !eye;
      showHidden();
      showLeaves();
      // A drag cut short by the room change must not leave a ghost finger behind.
      resetPointers();
      eye = {
        key,
        yaw: Math.atan2(-dir.x, -dir.z),
        pitch: Math.atan2(dir.y, Math.hypot(dir.x, dir.z)),
        spec,
        hidden: [],
        leaves: pose.leaves,
      };
      for (const mesh of pose.leaves) mesh.visible = false;
      if (entering) {
        setInterior(home, true, mats);
        fill.intensity = EYE_FILL;
        lamp.intensity = EYE_LAMP;
        onEnter();
      }
      lamp.position.copy(pose.center);
      camera.position.copy(pose.position);
      camera.fov = pose.fov ?? EYE_FOV;
      camera.updateProjectionMatrix();
      applyLook();
      fadeIn();
    }
    seat(home);
  }

  /** Back to the dollhouse: cutaway, marker, labels and orbiting. The caller frames the camera. */
  function leave(home) {
    if (!eye) return;
    showHidden();
    showLeaves();
    eye = null;
    resetPointers();
    fill.intensity = 0;
    lamp.intensity = 0;
    if (home) setInterior(home, false, mats);
    onLeave();
  }

  // Look-around: drag or swipe turns the head, wheel or pinch zooms the lens. OrbitControls is
  // disabled meanwhile, so it ignores these events.
  /** @type {Map<number, { x: number, y: number }>} */
  const pointers = new Map();
  let pinch = 0;
  function resetPointers() {
    pointers.clear();
    pinch = 0;
  }
  const pinchSpan = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const setFov = (fov) => {
    camera.fov = THREE.MathUtils.clamp(fov, EYE_FOV_MIN, EYE_FOV_MAX);
    camera.updateProjectionMatrix();
  };
  function onPointerDown(event) {
    // Right and middle buttons open menus or scroll: a drag only starts from the primary one.
    if (!eye || event.button !== 0) return;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone; the drag still works while it stays over the canvas.
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) pinch = pinchSpan();
  }
  function onPointerMove(event) {
    const prev = pointers.get(event.pointerId);
    if (!eye || !prev) return;
    const next = { x: event.clientX, y: event.clientY };
    if (pointers.size === 1) {
      // One screen height of drag turns the head by the field of view: the room follows the finger.
      const rate = THREE.MathUtils.degToRad(camera.fov) / Math.max(1, container.clientHeight);
      eye.yaw += (next.x - prev.x) * rate;
      eye.pitch = THREE.MathUtils.clamp(eye.pitch + (next.y - prev.y) * rate, -EYE_PITCH, EYE_PITCH);
      applyLook();
    }
    pointers.set(event.pointerId, next);
    if (pointers.size === 2) {
      const span = pinchSpan();
      if (pinch > 0 && span > 0) setFov(camera.fov * (pinch / span));
      pinch = span;
    }
  }
  // Up, cancel and a lost capture (the context menu, a dropped pointer) all end the drag.
  function onPointerEnd(event) {
    pointers.delete(event.pointerId);
    pinch = pointers.size === 2 ? pinchSpan() : 0;
  }
  function onWheel(event) {
    if (!eye) return;
    event.preventDefault();
    // Lines and pages are not pixels: bring them to pixels so a notched wheel zooms like a trackpad.
    const unit = event.deltaMode === 1 ? WHEEL_LINE_PX : event.deltaMode === 2 ? container.clientHeight : 1;
    setFov(camera.fov + event.deltaY * unit * WHEEL_FOV_PER_PX);
  }
  const listeners = [
    ['pointerdown', onPointerDown],
    ['pointermove', onPointerMove],
    ['pointerup', onPointerEnd],
    ['pointercancel', onPointerEnd],
    ['lostpointercapture', onPointerEnd],
  ];
  for (const [type, fn] of listeners) canvas.addEventListener(type, fn);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  function dispose() {
    for (const [type, fn] of listeners) canvas.removeEventListener(type, fn);
    canvas.removeEventListener('wheel', onWheel);
    resetPointers();
    showHidden();
    showLeaves();
    eye = null;
    lamp.dispose();
    fill.dispose();
  }

  return {
    camera,
    get active() {
      return eye !== null;
    },
    get key() {
      return eye?.key ?? '';
    },
    lookFrom,
    leave,
    fadeIn,
    setAspect(aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    dispose,
  };
}
