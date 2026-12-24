import '@fontsource/tilt-neon/latin-400.css';
import '@fontsource/anton/latin-400.css';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource-variable/doto/wght.css';
import '@fontsource/cormorant-infant/latin-500.css';
import '@fontsource/cormorant-infant/latin-700.css';
import '@fontsource/bagel-fat-one/latin-400.css';
import './looks.css';
import { Sound, canHearComputer } from './audio.js';
import { TRACKS } from './music.js';
import { LOOKS } from './looks.js';
import { Stars, SHAPES } from './stars.js';

const $ = (q, root = document) => root.querySelector(q);
const $$ = (q, root = document) => [...root.querySelectorAll(q)];
const ui = $('#ui'), note = $('#note'), gallery = $('#gallery');

const KEY = 'stir-the-stars';
const saved = { look: 'tube', shape: 0, react: 1, swirl: 1, glow: 1, volume: 0.8, detail: 'auto', panel: innerWidth >= 1180 };
try { Object.assign(saved, JSON.parse(localStorage.getItem(KEY))); } catch { /* first visit or storage blocked */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private window */ } };

let noteTimer;
function say(text) {
  note.textContent = text;
  clearTimeout(noteTimer);
  if (text) noteTimer = setTimeout(() => { note.textContent = ''; }, 9000);
}
const attempt = (job) => job.catch((e) => { console.warn(e); say(e.message); });

let stars;
try { stars = new Stars($('#stage')); } catch (e) {
  say(/simulation/.test(e.message) ? e.message : 'The stars need WebGL 2. Turn on hardware acceleration in your browser settings, or try another browser.');
  throw e;
}
const sound = new Sound();

// ---- Build the lists -------------------------------------------------------
$('.tracks').append(...TRACKS.map((t, i) => {
  const b = document.createElement('button');
  b.dataset.track = i;
  b.innerHTML = '<b></b><span></span>';
  $('b', b).textContent = t.title; $('span', b).textContent = t.genre;
  return b;
}));
$('.shapes').append(...SHAPES.map((s, i) => {
  const l = document.createElement('label');
  l.dataset.shape = s.id;
  l.innerHTML = `<input type="radio" name="shape" value="${i}"><svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="${s.glyph}"/></svg><span>${s.name}</span>`;
  return l;
}));

// ---- Looks -----------------------------------------------------------------
function dress(el, look) {
  el.dataset.look = look.id;
  for (const k of ['low', 'mid', 'high', 'voice', 'sky']) el.style.setProperty(`--${k}`, look[k]);
}
const lookOf = (id) => LOOKS.find((l) => l.id === id) ?? LOOKS[0];
function setLook(id) {
  const look = lookOf(id);
  saved.look = look.id;
  dress(ui, look); dress(note, look);
  stars.setPalette(look);
  save();
}

function openGallery() {
  // Each card is the real interface at the current window size, scaled down, over a frame in its own colors.
  $('.cards').replaceChildren(...LOOKS.map((look) => {
    const card = document.createElement('button');
    card.className = 'card';
    card.dataset.pick = look.id;
    card.setAttribute('aria-pressed', look.id === saved.look);
    const frame = document.createElement('div');
    frame.className = 'frame'; frame.inert = true; frame.setAttribute('aria-hidden', 'true');
    frame.style.aspectRatio = `${innerWidth} / ${innerHeight}`;
    const shot = document.createElement('canvas');
    shot.width = 720; shot.height = Math.round(720 * innerHeight / innerWidth);
    stars.setPalette(look); stars.render();
    shot.getContext('2d').drawImage(stars.renderer.domElement, 0, 0, shot.width, shot.height);
    const copy = ui.cloneNode(true);
    copy.removeAttribute('id');
    copy.dataset.panel = 'open'; copy.dataset.live = 'true';
    $$('input[type=radio]', copy).forEach((r) => { r.name = `shape-${look.id}`; r.checked = +r.value === saved.shape; });
    $$('.meter', copy).forEach((m, i) => m.style.setProperty('--l', [0.9, 0.65, 0.5, 0.35][i]));
    copy.style.width = `${innerWidth}px`; copy.style.height = `${innerHeight}px`;
    dress(copy, look);
    frame.append(shot, copy);
    const words = document.createElement('p');
    words.innerHTML = '<b></b><span></span>';
    $('b', words).textContent = look.name; $('span', words).textContent = look.about;
    card.append(frame, words);
    return card;
  }));
  stars.setPalette(lookOf(saved.look));
  gallery.showModal();
  fitCards();
  $('.card[aria-pressed=true]').focus();
}
function fitCards() {
  for (const f of $$('.frame')) $('.ui', f).style.transform = `scale(${f.clientWidth / innerWidth})`;
}
addEventListener('resize', () => { if (gallery.open) { gallery.close(); openGallery(); } });
gallery.addEventListener('click', (e) => {
  const card = e.target.closest('.card');
  if (card) { setLook(card.dataset.pick); gallery.close(); say(`${lookOf(saved.look).name} is on.`); }
  else if (e.target === gallery || e.target.closest('[data-do=close]')) gallery.close();
});
gallery.addEventListener('close', () => $('.cards').replaceChildren());

// ---- Controls --------------------------------------------------------------
function setShape(i) {
  saved.shape = i;
  stars.setShape(i);
  $$('.shapes input', ui).forEach((r) => { r.checked = +r.value === i; });
  save();
}
function setPanel(open) {
  saved.panel = open;
  ui.dataset.panel = open ? 'open' : 'closed';
  $('[data-do=panel]', ui).setAttribute('aria-expanded', open);
  save();
}
function tune(input) {
  const k = input.dataset.tune;
  saved[k] = k === 'detail' ? input.value : +input.value;
  if (k === 'volume') sound.setVolume(saved.volume);
  else if (k === 'detail') { if (saved.detail === 'auto') governor.restart(); else stars.setCount(+saved.detail); }
  else stars[k] = saved[k];
  if (input.type === 'range') input.parentElement.style.setProperty('--v', (input.value - input.min) / (input.max - input.min));
  save();
}
const actions = {
  play: () => attempt(sound.toggle()),
  next: () => attempt(sound.step(1)),
  looks: openGallery,
  panel: () => setPanel(!saved.panel),
  full: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()),
  voice: () => attempt(sound.setVoice(!sound.voice).then(() => sound.voice && say('Voice is on. It moves its own ring while music plays, and everything when the music stops.'))),
};
const sources = {
  music: () => sound.source === 'music' ? sound.playing || attempt(sound.toggle()) : attempt(sound.playTrack(sound.track)),
  computer: () => attempt(sound.hearComputer()),
  file: () => $('#file').click(),
};
ui.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.track) attempt(sound.playTrack(+b.dataset.track));
  else if (b.dataset.source) sources[b.dataset.source]();
  else actions[b.dataset.do]?.();
});
ui.addEventListener('input', (e) => {
  if (e.target.name === 'shape') setShape(+e.target.value);
  else if (e.target.dataset.tune) tune(e.target);
});
$('#file').addEventListener('change', (e) => { const [f] = e.target.files; e.target.value = ''; if (f) attempt(sound.playFile(f)); });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); const [f] = e.dataTransfer.files; if (f) attempt(sound.playFile(f)); });
if (!canHearComputer) $('[data-source=computer]').title = 'Works in Chrome and Edge on a computer';

addEventListener('keydown', (e) => {
  if (gallery.open || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('select')) return;
  const key = e.key.toLowerCase();
  if (key === ' ' && !e.target.closest('button, input')) { e.preventDefault(); actions.play(); }
  else if (key >= '1' && key <= String(SHAPES.length)) setShape(+key - 1);
  else if (key === 'l') { setLook(LOOKS[(LOOKS.findIndex((l) => l.id === saved.look) + 1) % LOOKS.length].id); say(lookOf(saved.look).name); }
  else if (key === 'h') setPanel(!saved.panel);
  else if (key === 'f') actions.full();
});

sound.addEventListener('change', () => {
  const t = TRACKS[sound.track];
  $('.title b', ui).textContent = sound.title || t.title;
  $('.title span', ui).textContent = sound.loading ? 'Getting the band ready' : sound.source === 'music' ? t.genre : sound.source === 'computer' ? 'Listening to shared sound' : 'Your file';
  ui.dataset.live = sound.playing || sound.voice;
  const play = $('.play', ui);
  play.classList.toggle('on', sound.playing);
  play.classList.toggle('busy', sound.loading);
  play.setAttribute('aria-label', sound.source === 'computer' && sound.playing ? 'Stop listening' : sound.playing ? 'Pause' : 'Play');
  $$('[data-track]', ui).forEach((b, i) => b.setAttribute('aria-pressed', sound.source === 'music' && i === sound.track));
  $$('[data-source]', ui).forEach((b) => b.setAttribute('aria-pressed', b.dataset.source === sound.source));
  $('[data-do=voice]', ui).setAttribute('aria-pressed', sound.voice);
});

// ---- Fade the interface away while something is playing ----------------------
let lastTouch = performance.now();
for (const type of ['pointermove', 'pointerdown', 'keydown', 'focusin']) addEventListener(type, () => { lastTouch = performance.now(); }, { passive: true });
let overUi = false;
ui.addEventListener('pointerover', () => { overUi = true; });
ui.addEventListener('pointerout', () => { overUi = false; });

// ---- Keep it smooth: give up sharpness first, then stars ---------------------
const governor = {
  ladder: [], step: 0, slow: 0, wait: 0,
  restart() {
    const top = Math.min(devicePixelRatio, 2);
    this.ladder = [[top, 512], [Math.min(top, 1.25), 512], [1, 384], [1, 256], [0.75, 192]];
    this.go(0);
  },
  go(i) { this.step = i; this.wait = 2; this.slow = 0; const [px, side] = this.ladder[i]; stars.setPixels(px); if (stars.side !== side) stars.setCount(side); },
  tick(dt) {
    if (saved.detail !== 'auto' || dt > 0.25) return; // dt > 0.25: the tab was hidden
    if ((this.wait -= dt) > 0) return;
    this.slow = Math.max(0, this.slow + (dt > 1 / 42 ? dt : -dt * 2));
    if (this.slow > 1.2 && this.step < this.ladder.length - 1) this.go(this.step + 1);
  },
};

// ---- Start -------------------------------------------------------------------
setLook(saved.look);
setPanel(saved.panel);
setShape(SHAPES[saved.shape] ? saved.shape : 0);
$$('[data-tune]', ui).forEach((i) => { i.value = saved[i.dataset.tune]; if (i.dataset.tune !== 'detail') tune(i); });
governor.restart();
if (saved.detail !== 'auto') stars.setCount(+saved.detail);
sound.dispatchEvent(new Event('change'));

const hush = { bands: new Float32Array(64), bass: 0, mid: 0, high: 0, level: 0, tone: 0.3, beat: 0 };
const meters = $$('.meter', ui), brand = $('.brand', ui);
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.max(0.001, (now - last) / 1000);
  last = now;
  const heard = sound.listen(Math.min(dt, 0.1)) ?? { main: hush, voice: hush };
  if (!gallery.open) {
    governor.tick(dt);
    stars.update(dt, { ...heard, lead: sound.lead, voiceOn: sound.voice });
    stars.render();
  }
  const { main, voice } = heard;
  [main.bass, main.mid, main.high, voice.level * 1.5].forEach((v, i) => meters[i].style.setProperty('--l', Math.min(1, v).toFixed(3)));
  brand.style.setProperty('--l', Math.max(main.bass, voice.level * sound.lead).toFixed(3));
  document.body.classList.toggle('idle', (sound.playing || sound.voice) && now - lastTouch > 4500 && !overUi && !gallery.open);
}
requestAnimationFrame(frame);

if (import.meta.env.DEV) window.lab = { stars, sound, setLook, setShape, saved, governor };
