import { Spectrum, VoiceGate, rmsDb } from './analysis.js';
import { TRACKS, renderTrack } from './music.js';

const FFT = 2048;
const meter = (ctx) => new AnalyserNode(ctx, { fftSize: FFT, smoothingTimeConstant: 0, minDecibels: -120 });

export const canHearComputer = !!navigator.mediaDevices?.getDisplayMedia && !!window.chrome;

// One main source at a time (music, computer or file), plus an optional microphone.
export class Sound extends EventTarget {
  source = 'music';   // 'music' | 'computer' | 'file'
  track = 0;
  playing = false;
  loading = false;
  voice = false;
  volume = 0.8;
  title = '';
  lead = 0;           // 0: voice only moves its ring. 1: voice moves everything.
  #rendered = new Map();
  #quiet = 9;
  #turn = 0;          // drops the result of an action the user has already replaced

  #changed() { this.dispatchEvent(new Event('change')); }

  // Browsers allow sound only after a click or key press, so this runs on first use.
  #start() {
    if (!this.ctx) {
      const ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.out = new GainNode(ctx, { gain: this.volume });
      this.out.connect(ctx.destination);
      this.main = meter(ctx);
      this.mic = meter(ctx);
      this.mainDb = new Float32Array(FFT / 2);
      this.micDb = new Float32Array(FFT / 2);
      this.wave = new Float32Array(FFT);
      this.mainSpectrum = new Spectrum(ctx.sampleRate, FFT);
      this.voiceSpectrum = new Spectrum(ctx.sampleRate, FFT);
      this.gate = new VoiceGate();
    }
    return this.ctx.resume();
  }

  #stopMain() {
    this.#turn++;
    if (this.node) { this.node.onended = null; this.node.stop(); this.node.disconnect(); this.node = null; }
    if (this.element) { this.element.pause(); URL.revokeObjectURL(this.element.src); this.elementNode.disconnect(); this.element = null; }
    if (this.capture) { this.capture.getTracks().forEach((t) => t.stop()); this.captureNode.disconnect(); this.capture = null; }
    this.playing = this.loading = false;
  }

  #render(i) {
    // Keep the current and next track only: each one is about 30 MB of samples.
    if (!this.#rendered.has(i)) {
      for (const k of this.#rendered.keys()) if (k !== this.track) this.#rendered.delete(k);
      const job = renderTrack(TRACKS[i]);
      job.catch(() => this.#rendered.delete(i));
      this.#rendered.set(i, job);
    }
    return this.#rendered.get(i);
  }

  async playTrack(i) {
    this.#stopMain();
    const turn = this.#turn;
    this.source = 'music';
    this.track = i;
    this.title = TRACKS[i].title;
    this.loading = true;
    this.#changed();
    await this.#start();
    let buffer;
    try { buffer = await this.#render(i); } catch (e) {
      if (turn !== this.#turn) return;
      this.loading = false; this.#changed();
      throw e;
    }
    if (turn !== this.#turn) return;
    this.node = new AudioBufferSourceNode(this.ctx, { buffer });
    this.node.connect(this.main);
    this.node.connect(this.out);
    this.out.gain.value = this.volume; // may still be at zero from a pause
    this.node.onended = () => this.step(1);
    this.node.start();
    this.loading = false;
    this.playing = true;
    this.#changed();
    this.#render((i + 1) % TRACKS.length).catch(() => {}); // so the next one starts at once
  }

  step(by) { return this.playTrack((this.track + by + TRACKS.length) % TRACKS.length); }

  async toggle() {
    if (this.element) {
      if (this.element.paused) { await this.#start(); await this.element.play(); } else this.element.pause();
      this.playing = !this.element.paused;
      return this.#changed();
    }
    if (this.source === 'computer' && this.capture) { this.#stopMain(); this.source = 'music'; this.title = TRACKS[this.track].title; return this.#changed(); }
    if (this.loading) return;
    if (!this.node) return this.playTrack(this.track);
    // Pausing the music must not freeze the microphone, so stop the tape instead of suspending the context.
    this.playing = !this.playing;
    this.node.playbackRate.value = this.playing ? 1 : 0;
    this.out.gain.setTargetAtTime(this.playing ? this.volume : 0, this.ctx.currentTime, 0.02);
    if (this.playing) { this.node.connect(this.main); } else this.node.disconnect(this.main);
    this.#changed();
  }

  setVolume(v) {
    this.volume = v;
    if (this.ctx && (this.playing || !this.node)) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  async playFile(file) {
    this.#stopMain();
    const turn = this.#turn;
    await this.#start();
    if (turn !== this.#turn) return;
    this.out.gain.value = this.volume;
    const el = this.element = new Audio(URL.createObjectURL(file));
    el.loop = true;
    this.elementNode = this.ctx.createMediaElementSource(el);
    this.elementNode.connect(this.main);
    this.elementNode.connect(this.out);
    this.source = 'file';
    this.title = file.name.replace(/\.[^.]+$/, '');
    try { await el.play(); this.playing = true; } catch {
      if (turn !== this.#turn) return;
      this.#stopMain(); this.source = 'music'; this.title = TRACKS[this.track].title;
      this.#changed();
      throw new Error('That file would not play. Try an MP3, WAV, M4A, OGG or FLAC file.');
    }
    this.#changed();
  }

  // The browser asks which tab or screen to share, every time. Only its sound is kept.
  async hearComputer() {
    if (!canHearComputer) throw new Error('This browser cannot share computer sound. Open this page in Chrome or Edge on a computer, or play a file.');
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: 320, frameRate: 1 }, // required by browsers; stopped below
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
        systemAudio: 'include', windowAudio: 'system', selfBrowserSurface: 'exclude',
      });
    } catch (e) {
      throw new Error(e.name === 'NotAllowedError' ? 'Sharing was canceled, so nothing changed.' : 'This browser could not share sound. Try playing a file instead.');
    }
    const [audio] = stream.getAudioTracks();
    if (!audio) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('That share had no sound. Choose a tab or your entire screen, and switch on “Also share audio”.');
    }
    stream.getVideoTracks().forEach((t) => t.stop());
    this.#stopMain();
    this.capture = stream;
    const turn = this.#turn;
    await this.#start();
    if (turn !== this.#turn) return;
    this.captureNode = this.ctx.createMediaStreamSource(new MediaStream([audio]));
    this.captureNode.connect(this.main); // never to the speakers: it is already playing
    audio.onended = () => {
      if (turn !== this.#turn) return;
      this.#stopMain(); this.source = 'music'; this.title = TRACKS[this.track].title; this.#changed();
    };
    this.source = 'computer';
    this.title = 'This computer';
    this.playing = true;
    this.#changed();
  }

  async setVoice(on) {
    if (!on) {
      this.micStream?.getTracks().forEach((t) => t.stop());
      this.micNode?.disconnect();
      this.micStream = this.micNode = null;
      this.voice = false;
      return this.#changed();
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      throw new Error(e.name === 'NotFoundError' ? 'No microphone found. Plug one in and try again.' : 'The microphone is blocked. Allow it from the icon in the address bar, then try again.');
    }
    this.micStream = stream;
    await this.#start();
    this.gate = new VoiceGate();
    this.micNode = this.ctx.createMediaStreamSource(stream);
    this.micNode.connect(this.mic);
    stream.getAudioTracks()[0].onended = () => this.setVoice(false);
    this.voice = true;
    this.#changed();
  }

  // Call once per frame. Returns null until sound has been started.
  listen(dt) {
    if (!this.ctx) return null;
    const m = this.mainSpectrum, v = this.voiceSpectrum;
    this.main.getFloatFrequencyData(this.mainDb);
    m.update(this.mainDb, dt);
    let open = 0;
    if (this.voice) {
      this.main.getFloatTimeDomainData(this.wave);
      const music = rmsDb(this.wave);
      this.mic.getFloatTimeDomainData(this.wave);
      open = this.gate.update(rmsDb(this.wave), music, dt);
      this.mic.getFloatFrequencyData(this.micDb);
    }
    v.update(this.micDb, dt, this.voice ? open : 0);
    this.#quiet = m.active ? 0 : this.#quiet + dt;
    const lead = this.voice && this.#quiet > 1 ? 1 : 0;
    this.lead += (lead - this.lead) * (1 - Math.exp(-dt / 0.3));
    return { main: m, voice: v };
  }
}
