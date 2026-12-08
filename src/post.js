// "HD-2D 風" post-processing: tilt-shift in the dollhouse view, gentle bloom, light vignette and a warm grade.
// Labels and UI are DOM overlays, so none of this touches them.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** Quality tiers, best first. 'off' renders straight to the canvas as before. */
const TIERS = ['high', 'mid', 'low', 'off'];
/** Device pixel ratio cap per tier. An `off` reached by a slow-frame step-down stays at 1; only `?fx=off` may use 2. */
const PIXEL_RATIO_CAP = { high: 2, mid: 1.5, low: 1, off: 1 };
/**
 * Adaptive step-down. Every SAMPLE_EVERY frames, once WARMUP frames have passed (shader compiles, atlas bake, resizes),
 * one frame is timed through gl.finish(): that is the real cost of the frame, CPU and GPU, whatever rAF does
 * (a throttled or 30 Hz rAF does not slow it). SLOW_RUN slow samples in a row step the tier down once;
 * SETTLE_RUN fast ones in a row stop the probing until the next resize or tab return.
 */
const SLOW_MS = 20;
const SAMPLE_EVERY = 45;
const SLOW_RUN = 3;
const WARMUP = 120;
/** Fast samples in a row after which probing stops (gl.finish stalls the pipeline) until a resize or tab return. */
const SETTLE_RUN = 6;

const TILT_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    dir: { value: new THREE.Vector2(1, 0) },
    texel: { value: new THREE.Vector2(1, 1) },
    focus: { value: 0.5 },
    band: { value: 0.16 },
    falloff: { value: 0.3 },
    maxBlur: { value: 3 },
    taps: { value: 4 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 dir;
    uniform vec2 texel;
    uniform float focus;
    uniform float band;
    uniform float falloff;
    uniform float maxBlur;
    uniform int taps;
    varying vec2 vUv;
    void main() {
      float d = abs(vUv.y - focus);
      float amount = smoothstep(band, band + falloff, d) * maxBlur;
      vec4 c = texture2D(tDiffuse, vUv);
      if (amount < 0.05) { gl_FragColor = c; return; }
      vec2 stepv = dir * texel * amount / float(taps);
      float total = 1.0;
      for (int i = 1; i <= 6; i++) {
        if (i > taps) break;
        float w = exp(-0.5 * float(i * i) / (float(taps * taps) * 0.45));
        c += (texture2D(tDiffuse, vUv + stepv * float(i)) + texture2D(tDiffuse, vUv - stepv * float(i))) * w;
        total += 2.0 * w;
      }
      gl_FragColor = c / total;
    }`,
};

const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    vignette: { value: 0.2 },
    warm: { value: new THREE.Vector3(1.035, 1.0, 0.95) },
    saturation: { value: 1.07 },
  },
  vertexShader: TILT_SHADER.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float vignette;
    uniform vec3 warm;
    uniform float saturation;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, saturation) * warm;
      vec2 p = vUv - 0.5;
      float v = smoothstep(0.35, 0.95, length(p * vec2(1.0, 1.15)));
      c.rgb *= 1.0 - vignette * v;
      gl_FragColor = c;
    }`,
};

/** `?fx=` with a valid tier forces it (no adaptive step-down); anything else is ignored. */
const FORCED = (() => {
  const value = new URLSearchParams(location.search).get('fx');
  return TIERS.includes(value) ? value : null;
})();

/** The tier the screen alone asks for: small windows and weak devices start lighter. */
function viewportTier(w, h) {
  const small = Math.min(w, h) < 640;
  const weak = (navigator.hardwareConcurrency ?? 8) <= 4 || (navigator.deviceMemory ?? 8) <= 4;
  return small || weak ? 'mid' : 'high';
}

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 */
export function createPost(renderer, scene) {
  /** Steps the tier went down because frames were slow; the viewport default is re-derived on every resize. */
  let penalty = 0;
  /** Test hook (setTier): wins over everything but never over a valid `?fx=`. */
  let override = null;
  let tier = FORCED ?? 'high';
  let width = 1;
  let height = 1;
  let dpr = 1;
  let pixelRatio = 1;
  let held = false;
  let warm = WARMUP;
  let frames = 0;
  let slowRun = 0;
  let fastRun = 0;
  const _v = new THREE.Vector3();

  // The composer (MSAA 4 HalfFloat targets, bloom chain) is created on first use and not kept in step while 'off'.
  /** @type {null | { composer: EffectComposer, renderPass: RenderPass, bloom: UnrealBloomPass, tiltH: ShaderPass, tiltV: ShaderPass, grade: ShaderPass, output: OutputPass, w: number, h: number, ratio: number }} */
  let fx = null;
  function ensureFx() {
    if (fx) return fx;
    const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    const renderPass = new RenderPass(scene, new THREE.PerspectiveCamera());
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.5, 1.2);
    const tiltH = new ShaderPass(TILT_SHADER);
    const tiltV = new ShaderPass(TILT_SHADER); // ShaderPass clones the uniforms it is given
    tiltH.uniforms.dir.value.set(1, 0);
    tiltV.uniforms.dir.value.set(0, 1);
    const grade = new ShaderPass(GRADE_SHADER);
    const output = new OutputPass();
    for (const pass of [renderPass, bloom, tiltH, tiltV, grade, output]) composer.addPass(pass);
    fx = { composer, renderPass, bloom, tiltH, tiltV, grade, output, w: 0, h: 0, ratio: 0 };
    return fx;
  }

  function currentTier() {
    if (FORCED) return FORCED;
    if (override) return override;
    return TIERS[Math.min(TIERS.indexOf(viewportTier(width, height)) + penalty, TIERS.length - 1)];
  }

  /** Brings renderer and composer to the current size / tier / pixel ratio, resizing each once. */
  function apply() {
    tier = currentTier();
    const cap = tier === 'off' && FORCED === 'off' ? 2 : PIXEL_RATIO_CAP[tier];
    pixelRatio = Math.min(dpr, cap);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    if (tier === 'off') {
      // free the heavy targets; they come back by themselves if the tier rises again
      if (fx) {
        fx.composer.renderTarget1.dispose();
        fx.composer.renderTarget2.dispose();
        fx.bloom.dispose();
        fx.w = fx.h = fx.ratio = 0;
      }
      return;
    }
    const f = ensureFx();
    if (f.ratio !== pixelRatio) {
      f.composer.setPixelRatio(pixelRatio); // resizes with the composer's own last size
      if (f.w !== width || f.h !== height) f.composer.setSize(width, height);
    } else if (f.w !== width || f.h !== height) f.composer.setSize(width, height);
    f.w = width;
    f.h = height;
    f.ratio = pixelRatio;
    for (const pass of [f.tiltH, f.tiltV]) {
      pass.uniforms.texel.value.set(1 / (width * pixelRatio), 1 / (height * pixelRatio));
      pass.uniforms.maxBlur.value = (tier === 'high' ? 7 : 4) * pixelRatio;
      pass.uniforms.taps.value = tier === 'high' ? 5 : 3;
    }
  }

  function setSize(w, h, ratio) {
    const changed = w !== width || h !== height || ratio !== dpr;
    width = w;
    height = h;
    dpr = ratio;
    if (changed || !fx) rearm();
    apply();
  }

  function render(camera, view) {
    renderer.info.autoReset = false;
    renderer.info.reset();
    const timed = !FORCED && !override && !held && tier !== 'off' && warm <= 0 && fastRun < SETTLE_RUN && ++frames % SAMPLE_EVERY === 0 && document.visibilityState === 'visible';
    const started = timed ? performance.now() : 0;
    if (tier === 'off') {
      renderer.render(scene, camera);
    } else {
      const f = ensureFx();
      f.renderPass.camera = camera;
      f.bloom.enabled = tier === 'high';
      const tilt = !view.eye && tier !== 'low';
      f.tiltH.enabled = tilt;
      f.tiltV.enabled = tilt;
      if (tilt) {
        _v.copy(view.target).project(camera);
        const focus = THREE.MathUtils.clamp(_v.y * 0.5 + 0.5, 0.25, 0.75);
        f.tiltH.uniforms.focus.value = focus;
        f.tiltV.uniforms.focus.value = focus;
      }
      f.grade.uniforms.vignette.value = view.eye ? 0.16 : 0.2;
      f.composer.render();
    }
    if (warm > 0) warm -= 1;
    if (timed) {
      renderer.getContext().finish();
      if (performance.now() - started > SLOW_MS) {
        fastRun = 0;
        if (++slowRun >= SLOW_RUN && tier !== 'off') {
          penalty += 1;
          rearm();
          apply();
        }
      } else {
        slowRun = 0;
        fastRun += 1;
      }
    }
  }

  /** Starts the warm-up and probing again (resize, tab return, a step down). */
  function rearm() {
    warm = WARMUP;
    slowRun = 0;
    fastRun = 0;
  }

  // A hidden tab pauses rAF and brings the compositor back cold: start the warm-up again.
  const onVisibility = rearm;
  document.addEventListener('visibilitychange', onVisibility);

  return {
    render,
    setSize,
    get tier() {
      return tier;
    },
    /** Test hook: pins a tier, or null to hand control back (ignored with a valid `?fx=`). */
    setTier(next) {
      if (next !== null && !TIERS.includes(next)) return;
      override = next;
      apply();
    },
    /** Stops the step-down while something else (the bench hook) renders. */
    hold(on) {
      held = on;
    },
    dispose() {
      document.removeEventListener('visibilitychange', onVisibility);
      if (!fx) return;
      fx.composer.dispose();
      for (const pass of [fx.bloom, fx.tiltH, fx.tiltV, fx.grade, fx.output]) pass.dispose?.();
      fx = null;
    },
    get size() {
      return { width, height, pixelRatio };
    },
  };
}
