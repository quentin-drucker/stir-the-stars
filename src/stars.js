import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BANDS } from './analysis.js';
import { quad, sim, drawVertex, drawFragment } from './shaders.js';

export const SHAPES = [
  { id: 'galaxy', name: 'Galaxy', eye: [0, 5.4, 9.6], light: 0.8, glyph: 'M12 12c0-4 6-5 8-1 2 5-4 10-11 9M12 12c0 4-6 5-8 1-2-5 4-10 11-9' },
  { id: 'plate', name: 'Plate', eye: [0, 12.4, 6.6], light: 0.7, glyph: 'M12 3a9 9 0 1 0 .01 0M7 7l10 10M17 7L7 17' },
  { id: 'sun', name: 'Sun', eye: [0, 1.6, 11], light: 0.75, glyph: 'M12 8a4 4 0 1 0 .01 0M12 2v2.5M12 19.5v2.5M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3L19 19M19 5l-1.7 1.7M6.7 17.3L5 19' },
  { id: 'wormhole', name: 'Wormhole', eye: [0, 0, 11], light: 1.15, glyph: 'M12 3a9 9 0 1 0 .01 0M13 6.5a5.5 5.5 0 1 0 .01 0M14 10a2 2 0 1 0 .01 0' },
  { id: 'tide', name: 'Tide', eye: [0, 4.4, 12], light: 0.9, glyph: 'M3 8c3-4 6-4 9 0s6 4 9 0M3 13c3-4 6-4 9 0s6 4 9 0M3 18c3-4 6-4 9 0s6 4 9 0' },
];
// Plate mode pairs, from simple figures for low notes to fine lace for high ones.
const MODES = [[1, 2], [1, 3], [2, 3], [1, 4], [2, 5], [3, 4], [3, 5], [2, 7], [4, 7], [5, 8], [3, 9], [6, 9]];
const ROWS = 128;
const STEP = 1 / 60;

export class Stars {
  react = 1; swirl = 1; glow = 1;
  shape = 0;
  calm = matchMedia('(prefers-reduced-motion: reduce)');
  #from = 0; #morph = 1; #time = 0; #head = ROWS; #row = ROWS; #spin = 0; #flow = 0;
  #shocks = [0, 1, 2, 3].map(() => new THREE.Vector2(99, 0)); #next = 0;
  #mode = 0; #modeAge = 9; #punch = 0; #crowd = 0; #eye = null;
  #ray = new THREE.Raycaster(); #hand = { x: 9, y: 9, px: 9, py: 9, stir: 0, hold: 0, down: false, burst: 0 };

  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    if (!r.extensions.has('EXT_color_buffer_float')) throw new Error('This device cannot run the star simulation. Try a newer browser or a computer.');
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
    this.camera.position.set(...SHAPES[0].eye);

    const c = this.controls = new OrbitControls(this.camera, canvas);
    c.enableDamping = true; c.enablePan = false; c.minDistance = 4; c.maxDistance = 26;
    c.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    c.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE };
    c.addEventListener('start', () => { this.#eye = null; });

    this.history = new Uint8Array(BANDS * ROWS * 2);
    const h = this.histTex = new THREE.DataTexture(this.history, BANDS, ROWS, THREE.RGFormat, THREE.UnsignedByteType);
    h.minFilter = h.magFilter = THREE.LinearFilter;
    h.wrapT = THREE.RepeatWrapping;

    const u = (value) => ({ value });
    this.shared = { uTime: u(0), uMorph: u(1), uFrom: u(0), uTo: u(0), tPos: u(null), tVel: u(null), uVoiceLevel: u(0) };
    this.simMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: quad, fragmentShader: sim, depthTest: false, depthWrite: false,
      uniforms: {
        ...this.shared, tHist: u(h), uDt: u(STEP), uHead: u(0), uSpin: u(0), uFlow: u(0), uReset: u(1),
        uBass: u(0), uMid: u(0), uHigh: u(0), uLevel: u(0), uReact: u(1), uSwirl: u(1), uVoiceOn: u(0), uVoiceTone: u(0),
        uPlate: u(new THREE.Vector4(1, 2, 1, 2)), uPlateMix: u(1),
        uRayO: u(new THREE.Vector3()), uRayD: u(new THREE.Vector3(0, 0, -1)), uDrag: u(new THREE.Vector3()),
        uStir: u(0), uHold: u(0), uBurst: u(0), uShock: u(this.#shocks),
      },
    });
    this.simScene = new THREE.Scene();
    this.simScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.simMat));
    this.simScene.children[0].frustumCulled = false;
    this.flat = new THREE.Camera();

    this.drawMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: drawVertex, fragmentShader: drawFragment,
      transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        ...this.shared, uSide: u(512), uView: u(new THREE.Vector2()), uScale: u(1), uLight: u(1), uStreak: u(0.03), uIdle: u(1),
        uLow: u(new THREE.Color()), uMidC: u(new THREE.Color()), uHighC: u(new THREE.Color()), uVoiceC: u(new THREE.Color()), uRest: u(new THREE.Color()),
      },
    });
    // No vertex data at all: the shader finds each star by its index.
    this.cloud = new THREE.Mesh(new THREE.BufferGeometry(), this.drawMat);
    this.cloud.frustumCulled = false;
    this.scene.add(this.cloud);

    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.5, 0.6, 0.06);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.setCount(512);
    this.setPixels(Math.min(devicePixelRatio, 2));
    addEventListener('resize', () => this.setPixels(this.pixels));
    this.#listenToHand(canvas);
  }

  get count() { return this.side * this.side; }

  setCount(side) {
    this.side = side;
    this.targets?.forEach((t) => t.dispose());
    this.targets = [0, 1].map(() => new THREE.WebGLRenderTarget(side, side, {
      count: 2, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false,
    }));
    this.cloud.geometry.setDrawRange(0, side * side * 6);
    this.drawMat.uniforms.uSide.value = side;
    this.simMat.uniforms.uReset.value = 1;
  }

  setPixels(ratio) {
    this.pixels = ratio;
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    // Hold the width of the scene on tall screens instead of cropping the sides.
    this.camera.fov = Math.min(95, 2 * Math.atan(Math.tan(25 * Math.PI / 180) * Math.max(1, 1.45 / this.camera.aspect)) * 180 / Math.PI);
    this.camera.updateProjectionMatrix();
    this.drawMat.uniforms.uView.value.set(w * ratio, h * ratio);
  }

  setPalette(p) {
    const u = this.drawMat.uniforms;
    u.uLow.value.set(p.low); u.uMidC.value.set(p.mid); u.uHighC.value.set(p.high); u.uVoiceC.value.set(p.voice); u.uRest.value.set(p.rest);
    this.scene.background.set(p.sky);
  }

  setShape(i) {
    if (i === this.shape) return;
    this.#from = this.shape;
    this.shape = i;
    this.#morph = 0;
    this.#eye = new THREE.Vector3(...SHAPES[i].eye);
  }

  #listenToHand(canvas) {
    const h = this.#hand;
    const move = (e) => {
      h.x = e.clientX / innerWidth * 2 - 1; h.y = 1 - e.clientY / innerHeight * 2;
      if (h.px === 9) { h.px = h.x; h.py = h.y; }
    };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerdown', (e) => { if (e.button === 0 && e.isPrimary) { h.px = 9; move(e); h.down = true; } else h.down = false; });
    const up = (e) => { if (h.down) { h.down = false; if (h.hold > 0.3) h.burst = h.hold; } if (e.pointerType === 'touch') h.px = h.x = 9; };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => { h.px = h.x = 9; });
  }

  #remember(sound, dt) {
    this.#head += dt * 60;
    const { main, voice, lead } = sound;
    while (this.#row < Math.floor(this.#head)) {
      const at = (++this.#row % ROWS) * BANDS * 2;
      for (let i = 0; i < BANDS; i++) {
        this.history[at + i * 2] = Math.max(main.bands[i], voice.bands[i] * lead) * 255;
        this.history[at + i * 2 + 1] = voice.bands[i] * 255;
      }
      this.histTex.needsUpdate = true;
    }
  }

  // sound: { main, voice, lead, voiceOn }
  update(dt, sound) {
    dt = Math.min(dt, 1 / 30);
    const s = this.simMat.uniforms, d = this.drawMat.uniforms, calm = this.calm.matches;
    const { main, voice, lead } = sound;
    const mix = (k) => Math.max(main[k], voice[k] * lead);
    const bass = mix('bass'), level = mix('level'), beat = mix('beat');
    this.#time += dt;
    this.#remember(sound, dt);

    this.#punch *= Math.exp(-dt / 0.16);
    if (beat) {
      this.#punch = Math.max(this.#punch, beat);
      this.#shocks[this.#next++ % 4].set(0.2, beat * (calm ? 0.4 : 1));
    }
    for (const k of this.#shocks) { k.x += dt * 8.5; k.y *= Math.exp(-dt / 0.42); }
    const drive = this.react * (level + this.#punch * 0.6);
    this.#spin -= dt * (0.05 + 0.34 * drive) * (calm ? 0.4 : 1);
    this.#flow += dt * (0.012 + 0.07 * drive);

    // Plate: pick the figure from the strongest pitch, and hold each one long enough to be seen.
    this.#modeAge += dt;
    const mode = Math.round(mix('tone') * (MODES.length - 1) * 1.15);
    const next = Math.min(MODES.length - 1, Math.max(0, mode));
    if (this.#modeAge > 0.55 && next !== this.#mode && level > 0.05) {
      this.#mode = next; this.#modeAge = 0;
      const p = s.uPlate.value;
      p.set(p.z, p.w, ...MODES[next]);
    }
    s.uPlateMix.value = THREE.MathUtils.smoothstep(this.#modeAge, 0, 0.45);

    const c = this.camera, h = this.#hand;
    if (this.#eye) {
      c.position.lerp(this.#eye, 1 - Math.exp(-dt / 0.45));
      if (c.position.distanceTo(this.#eye) < 0.05) this.#eye = null;
    }
    this.controls.autoRotate = !calm && this.shape !== 3 && this.shape !== 4;
    this.controls.autoRotateSpeed = 0.35;
    this.controls.update(dt);
    c.updateMatrixWorld();

    const on = h.x !== 9;
    const vx = on && h.px !== 9 ? (h.x - h.px) / dt : 0, vy = on && h.px !== 9 ? (h.y - h.py) / dt : 0;
    h.px = h.x; h.py = h.y;
    const speed = Math.min(1, Math.hypot(vx * c.aspect, vy) / 2.2);
    h.stir += (Math.max(speed, on ? 0.12 : 0) - h.stir) * (1 - Math.exp(-dt / (speed > h.stir ? 0.04 : 0.35)));
    h.hold += ((h.down && on ? 1 : 0) - h.hold) * (1 - Math.exp(-dt / (h.down ? 0.25 : 0.05)));
    if (on) {
      this.#ray.setFromCamera(h, c);
      s.uRayO.value.copy(this.#ray.ray.origin); s.uRayD.value.copy(this.#ray.ray.direction);
    }
    // Gathered stars overlap, so dim them together or the pile turns solid white.
    this.#crowd += (h.hold - this.#crowd) * (1 - Math.exp(-dt / (h.hold > this.#crowd ? 0.15 : 0.7)));
    const drag = s.uDrag.value.set(vx * c.aspect, vy, 0).clampLength(0, 5);
    drag.transformDirection(c.matrixWorld).multiplyScalar(Math.min(5, Math.hypot(vx * c.aspect, vy)));
    s.uStir.value = h.stir; s.uHold.value = h.hold; s.uBurst.value = h.burst; h.burst = 0;

    this.#morph = Math.min(1, this.#morph + dt / 1.5);
    s.uTime.value = this.#time; s.uMorph.value = this.#morph; s.uFrom.value = this.#from; s.uTo.value = this.shape;
    s.uDt.value = dt; s.uHead.value = this.#head + 0.5; s.uSpin.value = this.#spin; s.uFlow.value = this.#flow;
    s.uBass.value = bass; s.uMid.value = mix('mid'); s.uHigh.value = mix('high'); s.uLevel.value = level;
    s.uReact.value = this.react; s.uSwirl.value = this.swirl;
    s.uVoiceOn.value += ((sound.voiceOn ? 1 : 0) - s.uVoiceOn.value) * (1 - Math.exp(-dt / 0.4));
    s.uVoiceLevel.value = voice.level; s.uVoiceTone.value = voice.tone;

    const [read, write] = this.targets, r = this.renderer;
    s.tPos.value = read.textures[0]; s.tVel.value = read.textures[1];
    r.setRenderTarget(write);
    r.render(this.simScene, this.flat);
    r.setRenderTarget(null);
    this.targets.reverse();
    s.uReset.value = 0;
    s.tPos.value = write.textures[0]; s.tVel.value = write.textures[1];

    // With nothing to hear, the stars glow on their own so the galaxy is never dark.
    d.uIdle.value += ((level > 0.02 ? 0 : 1) - d.uIdle.value) * (1 - Math.exp(-dt / (level > 0.02 ? 0.25 : 1.2)));
    const shine = THREE.MathUtils.lerp(SHAPES[this.#from].light, SHAPES[this.shape].light, this.#morph);
    // More stars, less light each: total brightness stays put at any detail level.
    d.uLight.value = 0.2 * shine * (1 - 0.72 * this.#crowd) * (512 / this.side) ** 1.4 * (1 + (calm ? 0 : 0.25) * this.#punch * this.react);
    d.uScale.value = d.uView.value.y * 0.0082 * Math.tan(25 * Math.PI / 180) / Math.tan(c.fov * Math.PI / 360) * (512 / this.side) ** 0.35;
    this.bloom.strength = this.glow * (0.5 + (calm ? 0 : 0.25) * this.#punch * this.react);
  }

  render() { this.composer.render(); }
}
