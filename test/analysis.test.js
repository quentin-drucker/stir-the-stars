import test from 'node:test';
import assert from 'node:assert/strict';
import { Spectrum, VoiceGate, bandHz, BANDS } from '../src/analysis.js';
import { TRACKS, trackLength } from '../src/music.js';

const RATE = 48000, FFT = 2048, DT = 1 / 60;
const silence = () => new Float32Array(FFT / 2).fill(-Infinity);
const tone = (hz, db) => { const d = new Float32Array(FFT / 2).fill(-110); d[Math.round(hz / (RATE / FFT))] = db; return d; };
const run = (s, db, seconds) => { let beats = 0; for (let t = 0; t < seconds; t += DT) { s.update(db, DT); beats += s.beat > 0; } return beats; };

test('silence stays dark and never produces NaN', () => {
  const s = new Spectrum(RATE, FFT);
  assert.equal(run(s, silence(), 2), 0);
  assert.equal(s.active, false);
  assert.ok(s.bands.every((v) => v === 0) && s.level === 0);
});

test('a tone lights its own part of the spectrum', () => {
  for (const [hz, part] of [[90, 'bass'], [800, 'mid'], [7000, 'high']]) {
    const s = new Spectrum(RATE, FFT);
    run(s, tone(hz, -25), 0.1);
    const others = ['bass', 'mid', 'high'].filter((k) => k !== part);
    assert.ok(others.every((k) => s[part] > s[k]), `${hz} Hz should be ${part}`);
    const top = s.bands.indexOf(Math.max(...s.bands));
    assert.ok(Math.abs(Math.log2(bandHz(top) / hz)) < 0.4, `${hz} Hz landed on ${bandHz(top)} Hz`);
  }
});

test('quiet and loud versions of a sound end up looking alike', () => {
  const level = (db) => { const s = new Spectrum(RATE, FFT); run(s, tone(800, db), 0.2); return s.mid; };
  assert.ok(Math.abs(level(-20) - level(-40)) < 0.05);
});

test('counts kicks, not a steady bass note', () => {
  const s = new Spectrum(RATE, FFT);
  let beats = 0;
  for (let i = 0; i < 8; i++) { beats += run(s, tone(70, -20), 0.1); beats += run(s, tone(70, -75), 0.4); }
  assert.equal(beats, 8);
  const steady = new Spectrum(RATE, FFT);
  assert.ok(run(steady, tone(70, -20), 4) <= 1);
});

test('the voice gate ignores room noise and speaker leak, and opens for speech', () => {
  const settle = (g, mic, main, sec) => { let o; for (let t = 0; t < sec; t += DT) o = g.update(mic, main, DT); return o; };
  const quiet = new VoiceGate();
  assert.ok(settle(quiet, -62, -Infinity, 2) < 0.05, 'room noise');
  assert.ok(settle(quiet, -28, -Infinity, 0.3) > 0.9, 'speech in a quiet room');
  const music = new VoiceGate();
  settle(music, -62, -Infinity, 1);
  assert.ok(settle(music, -36, -16, 3) < 0.05, 'music leaking from the speakers');
  assert.ok(settle(music, -18, -16, 0.3) > 0.9, 'speech over the music');
});

test('every track has a distinct id and a sensible length', () => {
  assert.equal(new Set(TRACKS.map((t) => t.id)).size, TRACKS.length);
  for (const t of TRACKS) assert.ok(trackLength(t) > 55 && trackLength(t) < 130, `${t.title}: ${trackLength(t)} s`);
  assert.equal(BANDS, 64);
});
