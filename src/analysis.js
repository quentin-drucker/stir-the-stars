// Spectrum -> what the stars need. No browser APIs here, so Node can test it.

export const BANDS = 64;
const LOW_HZ = 40, HIGH_HZ = 14000;
const FLOOR_DB = -68; // quieter than this is treated as silence, not amplified
const RANGE_DB = 40;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (dt, tau) => 1 - Math.exp(-dt / tau);
export const bandHz = (i) => LOW_HZ * (HIGH_HZ / LOW_HZ) ** (i / (BANDS - 1));

export class Spectrum {
  constructor(sampleRate, fftSize) {
    this.binHz = sampleRate / fftSize;
    this.raw = new Float32Array(BANDS);
    this.slow = new Float32Array(BANDS);
    this.bands = new Float32Array(BANDS);
    this.lowEnd = 0;
    while (bandHz(this.lowEnd) < 160) this.lowEnd++;
    this.midEnd = this.lowEnd;
    while (bandHz(this.midEnd) < 2200) this.midEnd++;
    this.peakDb = FLOOR_DB;
    this.fluxMean = 0;
    this.sinceBeat = 1;
    Object.assign(this, { bass: 0, mid: 0, high: 0, level: 0, tone: 0.3, beat: 0, active: false });
  }

  // db: decibels per FFT bin. gain: 0..1, used by the voice gate.
  update(db, dt, gain = 1) {
    const { raw, slow, bands } = this;
    let top = -200;
    const value = this.tmp ??= new Float32Array(BANDS);
    for (let i = 0; i < BANDS; i++) {
      const hz = bandHz(i);
      const from = hz * 0.955 / this.binHz, to = hz * 1.047 / this.binHz;
      let v;
      if (to - from < 1) {
        const c = hz / this.binHz, k = Math.floor(c);
        v = db[k] + (db[k + 1] - db[k]) * (c - k);
      } else {
        v = -200;
        for (let k = Math.ceil(from); k <= to && k < db.length; k++) v = Math.max(v, db[k]);
      }
      if (!(v > -200)) v = -200; // -Infinity and NaN when silent
      // Music gets quieter toward the treble; lean against that so hats count as much as kicks.
      value[i] = v + Math.min(12, Math.max(-9, 3 * Math.log2(hz / 700)));
      top = Math.max(top, value[i]);
    }
    this.active = top > FLOOR_DB;
    this.peakDb = Math.max(FLOOR_DB + 14, top, this.peakDb - 5 * dt); // automatic volume matching

    let flux = 0, best = 0, sum = 0;
    const part = [0, 0, 0];
    for (let i = 0; i < BANDS; i++) {
      const v = this.active ? clamp01((value[i] - this.peakDb + RANGE_DB) / RANGE_DB) ** 1.7 * gain : 0;
      if (i < this.lowEnd) flux += Math.max(0, v - raw[i]);
      raw[i] = v;
      slow[i] += (v - slow[i]) * ease(dt, 0.9);
      // Emphasize change: a steady drone settles, a new note jumps.
      const shown = clamp01(v * 0.5 + Math.max(0, v - slow[i]) * 1.3);
      bands[i] += (shown - bands[i]) * ease(dt, shown > bands[i] ? 0.014 : 0.17);
      part[i < this.lowEnd ? 0 : i < this.midEnd ? 1 : 2] += bands[i];
      sum += v;
      if (i >= 6 && v > raw[best]) best = i;
    }
    this.bass = clamp01(part[0] / this.lowEnd * 1.5);
    this.mid = clamp01(part[1] / (this.midEnd - this.lowEnd) * 1.9);
    this.high = clamp01(part[2] / (BANDS - this.midEnd) * 2.1);
    this.level += (clamp01(sum / BANDS * 1.8) - this.level) * ease(dt, 0.12);
    if (raw[best] > 0.3) this.tone += (best / (BANDS - 1) - this.tone) * ease(dt, 0.08);

    flux /= this.lowEnd;
    this.sinceBeat += dt;
    const hit = flux > this.fluxMean * 2.2 + 0.035 && this.sinceBeat > 0.2;
    this.beat = hit ? clamp01(0.45 + flux * 2.5) : 0;
    if (hit) this.sinceBeat = 0;
    this.fluxMean += (flux - this.fluxMean) * ease(dt, 0.7);
  }
}

// Decides whether the microphone is hearing a person, or just the room and the speakers.
export class VoiceGate {
  constructor() { this.floor = null; this.leak = -20; this.open = 0; }

  // Levels in dBFS. mainDb is the music the app is analyzing, or -Infinity when there is none.
  update(micDb, mainDb, dt) {
    if (!Number.isFinite(micDb)) micDb = -100;
    // Follows quiet moments quickly and loud ones slowly, so it settles on "nobody is talking".
    const settle = (from, to) => from + (to - from) * ease(dt, to < from ? 0.15 : 10);
    const musicOn = mainDb > -55;
    if (musicOn) this.leak = settle(this.leak, Math.min(6, micDb - mainDb));
    else this.floor = settle(this.floor ?? Math.min(micDb, -45), micDb);
    const threshold = Math.max(-58, (this.floor ?? -60) + 9, musicOn ? mainDb + this.leak + 9 : -100);
    const want = clamp01((micDb - threshold) / 6);
    this.open += (want - this.open) * ease(dt, want > this.open ? 0.03 : 0.25);
    return this.open;
  }
}

export function rmsDb(samples) {
  let s = 0;
  for (const x of samples) s += x * x;
  return 10 * Math.log10(s / samples.length + 1e-12);
}
