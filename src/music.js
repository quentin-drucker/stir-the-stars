// Eight tracks, synthesized from scratch. No samples or recordings, so nothing to license.
// Each is rendered once to a buffer and then simply played. Rendering works in short sections, because
// the browser spends time on every note in a context, even ones that have ended or not yet begun.

const RATE = 44100;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
// "F#4" -> 66
const n = (s) => NOTE[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0) + 12 * (+s.at(-1) + 1);
const ns = (s) => s.split(' ').map(n);

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A tiny studio: a few instruments, a reverb, an echo and a sidechain bus.
// It only plays notes that start between `begin` and `finish`; times are given for the whole song.
function studio(ctx, seed, [begin, finish], { room = 2.2, echo = 0.375, echoLevel = 0.3 } = {}) {
  const rnd = random(seed);       // for the composer: must run the same in every section
  const grit = random(seed + begin * 1000); // for noise
  const away = (t) => t < begin - 1e-6 || t >= finish - 1e-6;
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filter = (type, f, q, to) => {
    const b = ctx.createBiquadFilter();
    b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to);
    return b;
  };
  const out = gain(1, ctx.destination);
  const duck = gain(1, out); // everything here dips under the kick

  const reverb = ctx.createConvolver();
  const dust = random(seed); // the same room in every section
  const len = Math.floor(RATE * room), ir = ctx.createBuffer(2, len, RATE);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      lp += ((dust() * 2 - 1) - lp) * (0.75 - 0.6 * t); // the tail gets darker
      d[i] = lp * (1 - t) ** 3;
    }
  }
  reverb.buffer = ir;
  reverb.connect(duck);
  const wet = gain(1, reverb);

  const delay = ctx.createDelay(2), feedback = gain(0.42, delay);
  delay.delayTime.value = echo;
  delay.connect(filter('lowpass', 2600, 0.3, feedback));
  delay.connect(gain(echoLevel, duck));
  delay.connect(gain(echoLevel * 0.5, wet));
  const echoIn = gain(1, delay);

  const noise = ctx.createBuffer(1, RATE * 4, RATE);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = grit() * 2 - 1;

  // One mixer strip per distinct setting, shared by all its notes: thousands of strips render very slowly.
  const strips = new Map(), ids = new Map();
  const id = (o) => ids.get(o) ?? (ids.set(o, ids.size), ids.size - 1);
  function strip(to, pan, sends) {
    pan = Math.round(Math.max(-1, Math.min(1, pan)) * 6) / 6;
    const key = [id(to), pan, sends.verb ?? 0, sends.echo ?? 0].join();
    if (strips.has(key)) return strips.get(key);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(to);
    if (sends.verb) p.connect(gain(sends.verb, wet));
    if (sends.echo) p.connect(gain(sends.echo, echoIn));
    strips.set(key, p);
    return p;
  }
  function env(t, dur, { a = 0.005, d = 0.1, s = 0.6, r = 0.1 }, level, to) {
    const g = gain(0, to), hold = Math.max(t + a + d, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + a);
    g.gain.setTargetAtTime(level * s, t + a, d / 3);
    g.gain.setTargetAtTime(0, hold, r / 4);
    g.end = hold + r * 1.5;
    return g;
  }
  function osc(type, f, t, end, to, cents = 0) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = f; o.detune.value = cents;
    o.connect(to); o.start(t); o.stop(end);
    return o;
  }
  function hiss(t, end, to, rate = 1) {
    const s = ctx.createBufferSource();
    s.buffer = noise; s.loop = true; s.playbackRate.value = rate;
    s.connect(to); s.start(t, grit() * 3); s.stop(end);
    return s;
  }

  return {
    rnd, out, gain, filter, osc, hiss, env, strip,
    at(t, play) { if (!away(t)) play(t - begin); },

    // Detuned saws through a filter that opens and closes. Bass, pads, stabs and leads are all this.
    saw(t, m, dur, { v = 0.2, voices = 3, spread = 12, cut = 1200, to: open = cut, sweep = dur, q = 0.8, type = 'sawtooth', pan = 0, verb = 0, echo: e = 0, bus = duck, ...shape } = {}) {
      if (away(t)) return;
      t -= begin;
      const g = env(t, dur, shape, v / Math.sqrt(voices), strip(bus, pan, { verb, echo: e }));
      const f = filter('lowpass', cut, q, g);
      f.frequency.setValueAtTime(cut, t);
      f.frequency.exponentialRampToValueAtTime(open, t + sweep);
      for (let i = 0; i < voices; i++)
        osc(type, hz(m), t, g.end, f, voices > 1 ? (i / (voices - 1) - 0.5) * 2 * spread : 0);
    },
    // Two-operator FM: electric piano, bells, plucks and, with a hammer click, piano.
    fm(t, m, dur, { v = 0.25, ratio = 1, index = 1.5, decay = 0.6, pan = 0, verb = 0.2, echo: e = 0, bus = duck, ...shape } = {}) {
      if (away(t)) return;
      t -= begin;
      const g = env(t, dur, { d: decay * 3, s: 0.05, r: 0.4, ...shape }, v, strip(bus, pan, { verb, echo: e }));
      const f = hz(m), carrier = osc('sine', f, t, g.end, g);
      const depth = gain(0, carrier.frequency);
      depth.gain.setValueAtTime(f * index, t);
      depth.gain.setTargetAtTime(f * index * 0.12, t, decay / 3);
      osc('sine', f * ratio, t, g.end, depth);
    },
    sub(t, m, dur, v = 0.4, shape = {}) {
      if (away(t)) return;
      t -= begin;
      osc('sine', hz(m), t, t + dur + 0.3, env(t, dur, { a: 0.01, d: 0.1, s: 0.85, r: 0.12, ...shape }, v, duck));
    },
    kick(t, v = 0.9, { from = 150, to = 46, len: l = 0.32, pump = 0.75 } = {}) {
      const silent = away(t);
      if (t < begin - 1e-6) return;
      t -= begin;
      if (pump) { // later kicks still duck the tails of this section
        duck.gain.setTargetAtTime(1 - pump, t, 0.006);
        duck.gain.setTargetAtTime(1, t + 0.06, 0.09);
      }
      if (silent) return;
      const g = gain(0, out);
      g.gain.setValueAtTime(v, t);
      g.gain.setTargetAtTime(0, t + 0.03, l / 4);
      const o = osc('sine', from, t, t + l * 2, g);
      o.frequency.setValueAtTime(from, t);
      o.frequency.exponentialRampToValueAtTime(to, t + 0.07);
      const c = gain(0, out);
      c.gain.setValueAtTime(v * 0.25, t);
      c.gain.setTargetAtTime(0, t, 0.004);
      hiss(t, t + 0.05, filter('highpass', 2500, 0.5, c));
    },
    snare(t, v = 0.5, { tone = 190, len: l = 0.16, verb = 0.12, hp = 1400 } = {}) {
      if (away(t)) return;
      t -= begin;
      const s = strip(out, 0, { verb });
      hiss(t, t + l * 3, filter('highpass', hp, 0.6, env(t, 0, { a: 0.001, d: l, s: 0, r: 0.05 }, v, s)));
      osc('triangle', tone, t, t + 0.2, env(t, 0, { a: 0.001, d: 0.09, s: 0, r: 0.03 }, v * 0.7, s))
        .frequency.exponentialRampToValueAtTime(tone * 0.6, t + 0.1);
    },
    hat(t, v = 0.15, l = 0.04, pan = 0.15) {
      if (away(t)) return;
      t -= begin;
      hiss(t, t + l * 4 + 0.05, filter('highpass', 7800, 0.8, env(t, 0, { a: 0.001, d: l, s: 0, r: 0.03 }, v, strip(out, pan, {}))), 1.4);
    },
    // Filtered noise swell: risers, waves, wind.
    wash(t, dur, { v = 0.1, from = 400, to = 6000, q = 0.8, type = 'bandpass', pan = 0, verb = 0.2, peak = 0.95, bus = out } = {}) {
      if (away(t)) return;
      t -= begin;
      const g = gain(0, strip(bus, pan, { verb }));
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(v, t + dur * peak);
      g.gain.linearRampToValueAtTime(0, t + dur);
      const f = filter(type, from, q, g);
      f.frequency.setValueAtTime(from, t);
      f.frequency.exponentialRampToValueAtTime(to, t + dur * peak);
      hiss(t, t + dur, f);
    },
  };
}

const each = (count, fn) => { for (let i = 0; i < count; i++) fn(i); };
// "x..x" -> calls fn(step) for each x
const steps = (pattern, fn) => [...pattern].forEach((c, i) => c !== '.' && fn(i, c === 'X' ? 1 : 0.6));

export const TRACKS = [
  {
    id: 'neon-mile', title: 'Neon mile', genre: 'House', bpm: 126, bars: 48,
    options: { room: 1.6, echo: 60 / 126 * 0.75 }, ring: 4,
    write(s, bar) {
      const beat = bar / 4, six = beat / 4;
      const chords = ['A3 C4 E4 G4', 'F3 A3 C4 E4', 'C4 E4 G4 B4', 'G3 B3 D4 F4'].map(ns);
      const roots = ns('A1 F1 C2 G1');
      const hook = [76, 0, 79, 76, 0, 74, 0, 72, 74, 0, 76, 0, 72, 0, 69, 0];
      each(48, (b) => {
        const t = b * bar, c = chords[b % 4], root = roots[b % 4];
        const drop = (b >= 16 && b < 28) || (b >= 32 && b < 44);
        const build = b >= 12 && b < 16 || b >= 28 && b < 32;
        const lift = b < 16 ? b / 16 : drop ? 1 : 0.5;
        if (!build || b % 4 < 2) each(4, (i) => b < 44 && s.kick(t + i * beat, 0.85));
        if (b >= 4 && !build) each(4, (i) => s.hat(t + (i + 0.5) * beat, 0.16, 0.07));
        if (drop) { each(16, (i) => s.hat(t + i * six, 0.05 + 0.03 * s.rnd(), 0.02, -0.3)); }
        if (b >= 8 && !build && b < 44) [1, 3].forEach((i) => s.snare(t + i * beat, 0.3, { len: 0.13, hp: 1100 }));
        if (build) each(b % 4 === 3 ? 16 : 8, (i) => s.snare(t + i * bar / (b % 4 === 3 ? 16 : 8), 0.08 + 0.05 * (b % 4), { len: 0.07 }));
        if (b === 12 || b === 28) s.wash(t, bar * 4, { v: 0.16, from: 300, to: 9000 });
        if (b === 16 || b === 32) s.wash(t, bar * 2, { v: 0.2, from: 9000, to: 900, type: 'highpass', peak: 0.01, verb: 0.5 });
        // Off-beat bass and pumping chords
        if (b >= 4 && !build && b < 44) each(4, (i) => s.saw(t + (i + 0.5) * beat, root + (i === 3 ? 12 : 0), beat * 0.4, { v: 0.34, voices: 2, spread: 6, cut: 900, to: 180, q: 3, d: 0.1, s: 0.7 }));
        c.forEach((m, k) => {
          s.saw(t, m, bar * 0.98, { v: drop ? 0.11 : 0.06, voices: 3, spread: 16, cut: 300 + 1500 * lift, to: 500 + 3200 * lift, a: 0.03, r: 0.3, pan: (k - 1.5) * 0.35, verb: 0.25 });
        });
        if (drop || b >= 44) hook.forEach((m, i) => m && s.saw(t + i * six, m + (b % 4 === 3 && i > 11 ? 2 : 0), six * 1.4, { v: 0.13, voices: 2, spread: 9, cut: 5200, to: 1100, type: 'square', d: 0.12, s: 0.3, echo: 0.5, verb: 0.15 }));
        else if (b >= 4) [0, 3, 6, 10, 12].forEach((i, k) => s.fm(t + i * six, c[k % 4] + 12, six, { v: 0.12, ratio: 2, index: 2, decay: 0.2, echo: 0.7, pan: k % 2 ? 0.4 : -0.4 }));
      });
    },
  },
  {
    id: 'undertow', title: 'Undertow', genre: 'Ambient', bpm: 60, bars: 24, ring: 4,
    options: { room: 4.5, echo: 0.9, echoLevel: 0.45 },
    write(s, bar) {
      const chords = ['D3 A3 C4 F4 E4', 'Bb2 F3 A3 D4 C4', 'F3 C4 E4 A4 G4', 'C3 G3 D4 E4 B4'].map(ns);
      const scale = ns('D5 F5 G5 A5 C6 D6 E6 A6');
      each(12, (b) => {
        const t = b * bar * 2, c = chords[b % 4];
        c.forEach((m, k) => s.saw(t, m, bar * 1.7, { v: 0.12, voices: 3, spread: 9, cut: 260, to: 1500, sweep: bar, a: 2.4, d: 1, s: 0.8, r: 4, pan: (k - 2) * 0.4, verb: 0.5 }));
        s.sub(t, c[0] - 12, bar * 1.8, 0.34, { a: 1.2, r: 2.5 });
        s.wash(t, bar * 2, { v: 0.05, from: 300, to: 1500, peak: 0.45, pan: b % 2 ? 0.5 : -0.5, verb: 0.4 });
        each(5, (i) => s.fm(t + (i + s.rnd() * 0.8) * bar * 0.4, scale[Math.floor(s.rnd() * 8)], 0.4, { v: 0.05 + 0.06 * s.rnd(), ratio: 3.5, index: 1.3, decay: 1.6, r: 2, pan: s.rnd() * 1.6 - 0.8, verb: 0.8, echo: 0.6 }));
      });
    },
  },
  {
    id: 'rain-check', title: 'Rain check', genre: 'Lo-fi', bpm: 78, bars: 24,
    options: { room: 1.4, echo: 0.29, echoLevel: 0.18 },
    bed: (s, end) => s.hiss(0, end, s.filter('bandpass', 3000, 0.4, s.gain(0.012, s.out))), // vinyl
    write(s, bar) {
      const beat = bar / 4, six = beat / 4, late = six * 0.32; // swing
      const chords = ['F3 A3 C4 E4 G4', 'E3 G3 B3 D4 G4', 'D3 F3 A3 C4 E4', 'G3 B3 F4 A4 C5'].map(ns);
      const roots = ns('F1 E1 D1 G1');
      const licks = [[0, 81, 3, 79, 6, 76, 10, 72], [2, 74, 5, 76, 8, 79], [0, 77, 4, 76, 7, 72, 12, 69], [6, 71, 9, 74, 12, 76]];
      each(24 * 9, () => { const t = s.rnd() * bar * 24; s.hat(t, 0.05 * s.rnd(), 0.004, s.rnd() * 2 - 1); });
      each(24, (b) => {
        const t = b * bar, c = chords[b % 4], full = b >= 4 && b < 22;
        c.forEach((m, k) => {
          s.fm(t + k * 0.014, m, beat * 2.2, { v: 0.13, ratio: 1, index: 1.1, decay: 0.9, s: 0.25, pan: (k - 2) * 0.25, verb: 0.25 });
          s.fm(t + beat * 2.5 + late + k * 0.01, m, beat, { v: 0.08, ratio: 1, index: 0.9, decay: 0.6, pan: (k - 2) * 0.25, verb: 0.25 });
        });
        if (full) {
          steps('X.....x.X.x.....', (i, v) => s.kick(t + i * six + (i % 2 ? late : 0), 0.75 * v + 0.1, { from: 110, len: 0.24, pump: 0.45 }));
          [4, 12].forEach((i) => s.snare(t + i * six + 0.012, 0.3, { tone: 170, len: 0.12, hp: 900 }));
          each(8, (i) => s.hat(t + i * 2 * six + (i % 2 ? late : 0), i % 2 ? 0.06 : 0.1, 0.03));
        }
        [[0, 6], [7, 3], [10, 5]].forEach(([i, l]) => s.sub(t + i * six, roots[b % 4] + 12 + (i === 7 ? 7 : 0), l * six * 0.9, 0.36));
        if (b >= 8 && b < 20) { const l = licks[b % 4]; for (let i = 0; i < l.length; i += 2) s.fm(t + l[i] * six + (l[i] % 2 ? late : 0), l[i + 1], beat * 0.7, { v: 0.13, ratio: 4, index: 0.5, decay: 0.5, echo: 0.5, verb: 0.35, pan: 0.2 }); }
      });
    },
  },
  {
    id: 'coast-road', title: 'Coast road', genre: 'Synthwave', bpm: 104, bars: 40,
    options: { room: 2.4, echo: 60 / 104 * 0.75, echoLevel: 0.35 },
    write(s, bar) {
      const beat = bar / 4, six = beat / 4;
      const chords = ['E3 B3 E4 G4', 'C3 G3 C4 E4', 'G3 B3 D4 G4', 'D3 A3 D4 F#4'].map(ns);
      const roots = ns('E1 C1 G1 D1').map((m) => m + 12);
      const lead = [[0, 6, 83], [6, 2, 81], [8, 6, 79], [14, 2, 78], [16, 8, 76], [24, 4, 79], [28, 4, 81], [32, 10, 83], [42, 2, 86], [44, 4, 83], [48, 12, 81], [60, 4, 78]];
      each(40, (b) => {
        const t = b * bar, c = chords[b % 4], root = roots[b % 4], full = b >= 8 && b < 38, rest = b >= 24 && b < 28;
        if (b < 38) each(8, (i) => s.saw(t + i * beat / 2, root + (i % 4 === 3 ? 12 : 0), beat * 0.38, { v: 0.32, voices: 2, spread: 7, cut: 1500, to: 240, q: 2, d: 0.12, s: 0.5 }));
        c.forEach((m, k) => s.saw(t, m + 12, bar, { v: 0.075, spread: 14, cut: 700, to: 2200, a: 0.12, r: 0.6, pan: (k - 1.5) * 0.45, verb: 0.35 }));
        if (b >= 4) each(16, (i) => s.saw(t + i * six, c[[0, 2, 1, 3, 2, 3, 1, 2][i % 8]] + 24, six * 0.7, { v: 0.05, voices: 1, type: 'square', cut: 2600, to: 900, d: 0.08, s: 0.2, echo: 0.35, pan: i % 2 ? 0.5 : -0.5 }));
        if (full && !rest) {
          each(4, (i) => s.kick(t + i * beat, i % 2 ? 0.5 : 0.8, { pump: 0.5 }));
          [1, 3].forEach((i) => s.snare(t + i * beat, 0.5, { len: 0.22, tone: 175, verb: 0.35 })); // big gated-style snare
          each(8, (i) => s.hat(t + i * beat / 2, i % 2 ? 0.12 : 0.07, 0.035));
          if (b % 8 === 7) each(6, (i) => s.kick(t + bar - (6 - i) * six, 0.55, { from: 260 - i * 26, to: 120 - i * 12, len: 0.24, pump: 0 }));
        }
        if (b % 4 === 0 && (b >= 12 && b < 24 || b >= 28 && b < 36)) lead.forEach(([at, l, m]) => s.saw(t + at * six, m, l * six * 0.95, { v: 0.15, voices: 2, spread: 8, cut: 3800, to: 2200, a: 0.02, d: 0.2, s: 0.7, r: 0.25, echo: 0.45, verb: 0.3 }));
      });
    },
  },
  {
    id: 'kingfisher', title: 'Kingfisher', genre: 'Drum and bass', bpm: 172, bars: 64,
    options: { room: 2.2, echo: 60 / 172 * 1.5, echoLevel: 0.35 },
    write(s, bar) {
      const six = bar / 16;
      const chords = ['F3 C4 Eb4 G4 Ab4', 'Db3 Ab3 C4 F4 G4', 'Ab3 Eb4 G4 C5 Bb4', 'Eb3 Bb3 D4 G4 F4'].map(ns);
      const roots = ns('F1 Db1 Ab1 Eb1');
      each(64, (b) => {
        const t = b * bar, i4 = (b >> 1) % 4, drop = b >= 16 && b < 40 || b >= 48 && b < 62;
        if (b % 2 === 0) chords[i4].forEach((m, k) => s.saw(t, m, bar * 1.95, { v: drop ? 0.09 : 0.2, spread: 11, cut: 400, to: drop ? 1500 : 2600, a: 0.25, r: 0.8, pan: (k - 2) * 0.4, verb: 0.45 }));
        if (drop) {
          steps(b % 4 === 3 ? 'X.....x...X..x..' : 'X.........X.....', (i, v) => s.kick(t + i * six, 0.55 + 0.3 * v, { len: 0.2, pump: 0.6 }));
          [4, 12].forEach((i) => s.snare(t + i * six, 0.52, { tone: 215, len: 0.13 }));
          steps('..x..x.x.x....x.', (i) => s.snare(t + i * six, 0.07 + 0.05 * s.rnd(), { len: 0.05, tone: 230, verb: 0 }));
          each(16, (i) => s.hat(t + i * six, i % 2 ? 0.05 : 0.11, 0.022, -0.2));
          // Reese bass: two saws beating against each other
          [[0, 7], [7, 3], [10, 6]].forEach(([i, l]) => {
            const m = roots[i4] + 12 + (i === 10 && b % 2 ? 7 : 0);
            s.saw(t + i * six, m, l * six * 0.92, { v: 0.26, voices: 3, spread: 24, cut: 260, to: 900, q: 2.5, s: 0.9 });
            s.sub(t + i * six, m, l * six * 0.92, 0.34);
          });
        } else if (b >= 8 && b < 62) each(8, (i) => s.hat(t + i * 2 * six, i % 2 ? 0.05 : 0.09, 0.03));
        if (b === 14 || b === 46) s.wash(t, bar * 2, { v: 0.16, from: 400, to: 9000 });
        const arp = chords[i4];
        [0, 3, 6, 9, 12, 14].forEach((i, k) => s.fm(t + i * six, arp[(k * 2 + b) % 5] + 24, six * 2, { v: drop ? 0.08 : 0.16, ratio: 2, index: 1.4, decay: 0.3, echo: 0.6, verb: 0.4, pan: k % 2 ? 0.5 : -0.5 }));
      });
    },
  },
  {
    id: 'prelude', title: 'Prelude in C', genre: 'Classical, J. S. Bach', bpm: 72, bars: 35,
    options: { room: 2.6, echoLevel: 0 },
    write(s, bar) {
      // Well-Tempered Clavier, Book I (1722). Five notes per bar, broken in the same pattern.
      const bars = `C4 E4 G4 C5 E5|C4 D4 A4 D5 F5|B3 D4 G4 D5 F5|C4 E4 G4 C5 E5|C4 E4 A4 E5 A5|C4 D4 F#4 A4 D5|B3 D4 G4 D5 G5|B3 C4 E4 G4 C5|A3 C4 E4 G4 C5|D3 A3 D4 F#4 C5|G3 B3 D4 G4 B4|G3 Bb3 E4 G4 C#5|F3 A3 D4 A4 D5|F3 Ab3 D4 F4 B4|E3 G3 C4 G4 C5|E3 F3 A3 C4 F4|D3 F3 A3 C4 F4|G2 D3 G3 B3 F4|C3 E3 G3 C4 E4|C3 G3 Bb3 C4 E4|F2 F3 A3 C4 E4|F#2 C3 A3 C4 Eb4|Ab2 F3 B3 C4 D4|G2 F3 G3 B3 D4|G2 E3 G3 C4 E4|G2 D3 G3 C4 F4|G2 D3 G3 B3 F4|G2 Eb3 A3 C4 F#4|G2 E3 G3 C4 G4|G2 D3 G3 C4 F4|G2 D3 G3 B3 F4|C2 C3 G3 Bb3 E4`.split('|').map(ns);
      const six = bar / 16;
      const piano = (t, m, dur, v) => {
        const pan = (m - 62) / 45;
        s.fm(t, m, dur, { v, ratio: 1, index: 0.9, decay: 1.1, d: 2.4, s: 0.08, r: 0.5, a: 0.003, pan, verb: 0.3 });
        s.fm(t, m, dur * 0.5, { v: v * 0.3, ratio: 3, index: 1.2, decay: 0.12, d: 0.5, r: 0.2, a: 0.002, pan, verb: 0.2 });
      };
      bars.forEach((c, b) => each(2, (h) => {
        const t = b * bar + h * bar / 2, v = 0.3 + 0.06 * Math.sin(b / 5) - h * 0.03;
        piano(t, c[0], six * 7.6, v);
        piano(t + six, c[1], six * 6.6, v * 0.85);
        [2, 3, 4, 2, 3, 4].forEach((k, i) => piano(t + (i + 2) * six, c[k], six * 1.5, v * (0.72 + (k === 4 ? 0.14 : 0))));
      }));
      // The last bars open the pattern out into a run and a held chord.
      const run = (at, notes) => ns(notes).forEach((m, i) => piano(at + i * six, m, six * 2.5, 0.28 - i * 0.004));
      run(32 * bar, 'C2 C3 F3 A3 C4 F4 C4 A3 C4 A3 F3 A3 F3 D3 F3 D3');
      run(33 * bar, 'C2 B2 G4 B4 D5 F5 D5 B4 D5 B4 G4 B4 D4 F4 E4 D4');
      ns('C2 C3 E4 G4 C5').forEach((m) => piano(34 * bar, m, bar * 0.9, 0.24));
    },
  },
  {
    id: 'coin-slot', title: 'Coin slot', genre: 'Chiptune', bpm: 150, bars: 40,
    options: { room: 0.5, echo: 0.2, echoLevel: 0.2 },
    write(s, bar) {
      const six = bar / 16;
      const chords = ['C4 E4 G4', 'A3 C4 E4', 'F3 A3 C4', 'G3 B3 D4'].map(ns);
      const tuneA = 'G5 . E5 . C5 . E5 G5 C6 . . B5 . A5 . .|A5 . E5 . C5 . E5 A5 G5 . . E5 . D5 . .|F5 . A5 . C6 . A5 F5 G5 . . A5 . G5 . .|D5 . G5 . B5 . D6 . C6 B5 A5 G5 F5 E5 D5 .'.split('|').map((x) => x.split(' '));
      const tuneB = 'E6 . . D6 . . C6 . G5 . . A5 . . C6 .|A5 . . C6 . . E6 . D6 . . C6 . . A5 .|F5 . . A5 . . C6 . F6 . . E6 . . C6 .|D6 . . B5 . . G5 . B5 . D6 . G6 . . .'.split('|').map((x) => x.split(' '));
      const chip = (t, m, l, v, pan = 0, extra = {}) => s.saw(t, m, l, { v, voices: 1, type: 'square', cut: 9000, q: 0.1, a: 0.001, d: 0.06, s: 0.6, r: 0.02, pan, ...extra });
      each(40, (b) => {
        const t = b * bar, c = chords[b % 4], tune = (b >> 3) % 2 ? tuneB : tuneA;
        const quiet = b >= 24 && b < 28;
        if (b >= 4 || b % 4 === 3) each(16, (i) => chip(t + i * six, c[i % 3] + (i % 6 > 2 ? 24 : 12), six * 0.6, 0.05, -0.4));
        each(8, (i) => !quiet && s.saw(t + i * 2 * six, c[0] - 12 - (i % 2 ? 0 : 12), six * 1.5, { v: 0.36, voices: 1, type: 'triangle', cut: 4000, a: 0.002, r: 0.02 }));
        if (b >= 4 && b < 39) tune[b % 4].forEach((m, i) => {
          if (m !== '.') { chip(t + i * six, n(m), six * 1.7, 0.13, 0.1, { echo: 0.4 }); if (b >= 28) chip(t + i * six, n(m) - 12, six * 1.7, 0.06, 0.4); }
        });
        if (b >= 8 && !quiet) {
          [0, 6, 8].forEach((i) => s.kick(t + i * six, 0.6, { from: 240, to: 60, len: 0.14, pump: 0 }));
          [4, 12].forEach((i) => s.snare(t + i * six, 0.24, { len: 0.08, verb: 0 }));
          each(8, (i) => s.hat(t + (i * 2 + 1) * six, 0.07, 0.015));
        }
        if (b % 8 === 7) each(8, (i) => chip(t + (8 + i) * six, 72 + i * 3, six * 0.6, 0.06, 0.5));
      });
    },
  },
  {
    id: 'storm-window', title: 'Storm window', genre: 'Rain and thunder', bpm: 60, bars: 22,
    options: { room: 3.5, echoLevel: 0 },
    bed(s, end) {
      const layer = (type, f, q, v, pan, depth, rate) => {
        const g = s.gain(v, s.strip(s.out, pan, { verb: 0.1 }));
        s.osc('sine', rate, 0, end, s.gain(v * depth, g.gain)); // slow gusts
        s.hiss(0, end, s.filter(type, f, q, g), 0.9 + s.rnd() * 0.2);
      };
      layer('highpass', 2600, 0.3, 0.05, -0.5, 0.4, 0.09);
      layer('highpass', 3400, 0.3, 0.05, 0.5, 0.45, 0.13);
      layer('bandpass', 700, 0.5, 0.09, 0, 0.5, 0.07);
      layer('lowpass', 160, 0.5, 0.16, 0, 0.6, 0.05);
    },
    write(s, bar) {
      const end = bar * 22;
      each(900, () => { // drops on the glass
        const at = s.rnd() * (end - 0.2), f = 1400 + s.rnd() * 3800, v = 0.02 + 0.07 * s.rnd() ** 3, pan = s.rnd() * 2 - 1;
        s.at(at, (t) => {
          const g = s.env(t, 0, { a: 0.001, d: 0.02, s: 0, r: 0.02 }, v, s.strip(s.out, pan, { verb: 0.2 }));
          s.osc('sine', f, t, t + 0.06, g).frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.04);
        });
      });
      [6, 19, 31, 44, 58, 71].forEach((t, i) => { // thunder: a crack, then rolls that get darker
        const near = i % 3 === 1 ? 1 : 0.55;
        if (near === 1) s.wash(t, 0.7, { v: 0.4, from: 5000, to: 500, type: 'lowpass', peak: 0.04, verb: 0.6 });
        each(5, (k) => s.wash(t + 0.2 + k * (0.5 + s.rnd() * 0.5), 2.6, { v: near * (0.9 - k * 0.14), from: 260 - k * 25, to: 60, q: 0.6, type: 'lowpass', peak: 0.12, pan: s.rnd() - 0.5, verb: 0.4 }));
      });
    },
  },
];

export const trackLength = (t) => t.bars * 240 / t.bpm;

const SECTION = 4; // bars
const LANES = Math.min(6, Math.max(2, (navigator.hardwareConcurrency ?? 4) - 2));

export async function renderTrack(track) {
  const bar = 240 / track.bpm, end = trackLength(track), length = Math.ceil((end + 4) * RATE);
  const buffer = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: RATE });
  const chans = [buffer.getChannelData(0), buffer.getChannelData(1)];
  const seed = track.id.length * 7919 + track.bpm;

  async function layer(from, to, seconds, play) {
    const frames = Math.min(length - Math.round(from * RATE), Math.ceil(seconds * RATE));
    const ctx = new OfflineAudioContext(2, frames, RATE);
    play(studio(ctx, seed, [from, to], track.options));
    const part = await ctx.startRendering(), at = Math.round(from * RATE);
    chans.forEach((d, c) => { const p = part.getChannelData(c); for (let i = 0; i < p.length; i++) d[at + i] += p[i]; });
  }
  // Each section keeps rendering past its end so its last notes and echoes can ring over the next one.
  const ring = (track.ring ?? 2) * bar + 5;
  const jobs = [];
  if (track.bed) jobs.push(() => layer(0, end, end, (s) => track.bed(s, end)));
  for (let b = 0; b < track.bars; b += SECTION)
    jobs.push(() => layer(b * bar, (b + SECTION) * bar, SECTION * bar + ring, (s) => track.write(s, bar)));
  await Promise.all(Array.from({ length: LANES }, async () => { while (jobs.length) await jobs.shift()(); }));

  // Match loudness between tracks, without clipping: louder peaks are rounded off, not cut.
  let sum = 0;
  for (const d of chans) for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
  const gain = 0.16 / Math.sqrt(sum / (2 * buffer.length) + 1e-9);
  for (const d of chans) for (let i = 0; i < d.length; i++) {
    const x = d[i] * gain, m = Math.abs(x);
    d[i] = m < 0.6 ? x : Math.sign(x) * (0.6 + 0.36 * Math.tanh((m - 0.6) / 0.36));
  }
  return buffer;
}
