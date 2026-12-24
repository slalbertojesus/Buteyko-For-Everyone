(() => {
'use strict';

/* ---------- storage ---------- */
const SKEY = 'lightbreath.settings.v1', HKEY = 'lightbreath.sessions.v1';
const DEFAULTS = { minutes: 15, inhale: 2.5, exhale: 3.5, pause: 1, reduction: 25, nose: false, sound: true };
const NATIVE = typeof window.Android !== 'undefined';
// In the Android app data lives in JSON files in app storage; localStorage is the browser fallback.
const store = {
  get(k, d) {
    try { const v = NATIVE ? window.Android.getItem(k) : localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
  },
  set(k, v) {
    try { const j = JSON.stringify(v); if (NATIVE) return !!window.Android.setItem(k, j); localStorage.setItem(k, j); return true; } catch (e) { return false; }
  }
};
// [min, max, step] for every stepper
const LIMITS = { minutes: [5, 45, 1], inhale: [1.5, 10, .5], exhale: [2, 10, .5], pause: [0, 10, .5], reduction: [10, 40, 5] };
let settings = Object.assign({}, DEFAULTS, store.get(SKEY, {}));
let sessions = store.get(HKEY, []);
if (!Array.isArray(sessions)) sessions = [];
const saveSettings = () => store.set(SKEY, settings);
const saveSessions = () => store.set(HKEY, sessions);

/* ---------- utils ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const sEase = t => (1 - Math.cos(Math.PI * clamp(t, 0, 1))) / 2;
const shortDate = iso => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const dayDate = iso => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const timeOf = iso => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const longDate = iso => new Date(iso).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/* ---------- alerts ---------- */
// In-page replacement for alert/confirm. Resolves true when the action button is pressed.
function ask(message, { ok = 'OK', cancel = 'Cancel', danger = false } = {}) {
  const box = $('#alertBox'), no = $('#alertCancel'), yes = $('#alertOk');
  $('#alertText').textContent = message;
  yes.textContent = ok; yes.classList.toggle('danger', danger);
  no.textContent = cancel || ''; no.hidden = !cancel;
  return new Promise(resolve => {
    yes.onclick = () => box.close('ok');
    no.onclick = () => box.close();
    box.onclose = () => resolve(box.returnValue === 'ok');
    box.returnValue = '';
    box.showModal();
    (cancel ? no : yes).focus();
  });
}

/* ---------- theme ---------- */
const mq = matchMedia('(prefers-color-scheme: dark)');
let COL = {};
function cacheColors() {
  const cs = getComputedStyle(document.documentElement);
  ['accent', 'accent-soft', 'muted', 'hunger', 'rule'].forEach(k => COL[k] = cs.getPropertyValue('--' + k).trim());
}
function applyTheme() { document.documentElement.setAttribute('data-bs-theme', mq.matches ? 'dark' : 'light'); cacheColors(); }
applyTheme();
if (mq.addEventListener) mq.addEventListener('change', applyTheme);

/* ---------- audio ---------- */
let actx = null;
function ensureAudio() {
  if (!settings.sound) return;
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) {}
}
function tone(freq, dur = .9, vol = .05) {
  if (!settings.sound || !actx) return;
  try {
    const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + .08);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + .05);
  } catch (e) {}
}
function chime() { tone(523, 1.1, .05); setTimeout(() => tone(659, 1.3, .045), 170); }

/* ---------- wake lock ---------- */
let wakeLock = null;
async function requestWake() {
  if (NATIVE) { try { window.Android.keepAwake(true); } catch (e) {} return; }
  try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {}
}
function releaseWake() {
  if (NATIVE) { try { window.Android.keepAwake(false); } catch (e) {} return; }
  try { wakeLock && wakeLock.release(); } catch (e) {} wakeLock = null;
}
document.addEventListener('visibilitychange', () => { if (run && document.visibilityState === 'visible') requestWake(); });

/* ---------- orb component ---------- */
const ORB_HTML = `<svg class="ring" viewBox="0 0 200 200" aria-hidden="true"><circle class="ring-track" cx="100" cy="100" r="94"/><circle class="ring-fill" cx="100" cy="100" r="94"/></svg>
<div class="orb-wrap"><div class="orb-halo"></div><div class="orb"></div><div class="orb-normal"></div>
<div class="orb-text"><div class="orb-phase"></div><div class="orb-sub"></div></div></div>`;
function Orb(root) {
  root.innerHTML = ORB_HTML;
  const el = { orb: $('.orb', root), halo: $('.orb-halo', root), normal: $('.orb-normal', root), fill: $('.ring-fill', root), phase: $('.orb-phase', root), sub: $('.orb-sub', root) };
  const C = 2 * Math.PI * 94;
  el.fill.style.strokeDasharray = C;
  el.fill.style.strokeDashoffset = C;
  return {
    set({ vol = 0, showNormal = false, progress = 0, phase = '', sub = '', warm = 0 }) {
      el.orb.style.transform = `scale(${(.5 + .5 * vol).toFixed(4)})`;
      el.halo.style.transform = `scale(${(.5 + .62 * vol).toFixed(4)})`;
      el.halo.style.opacity = (.2 + .6 * vol).toFixed(3);
      el.normal.style.opacity = showNormal ? 1 : 0;
      el.fill.style.strokeDashoffset = (C * (1 - clamp(progress, 0, 1))).toFixed(2);
      el.orb.style.setProperty('--warm', warm.toFixed(3));
      if (el.phase.textContent !== phase) el.phase.textContent = phase;
      if (el.sub.textContent !== sub) el.sub.textContent = sub;
    }
  };
}

/* ---------- breathing model ---------- */
function breathAt(t, p) {
  const cyc = p.inhale + p.exhale + p.pause;
  const x = cyc > 0 ? t % cyc : 0;
  if (x < p.inhale) return { phase: 'in', v: sEase(x / p.inhale), left: p.inhale - x };
  if (x < p.inhale + p.exhale) return { phase: 'out', v: 1 - sEase((x - p.inhale) / p.exhale), left: p.inhale + p.exhale - x };
  return { phase: 'rest', v: 0, left: cyc - x };
}
const PHASE_LABEL = { in: 'In', out: 'Out', rest: 'Pause' };

/* ---------- plan ---------- */
function buildPlan(s) {
  const total = s.minutes * 60;
  const settle = Math.round(clamp(total * .08, 45, 120));
  const remaining = total - settle;
  const n = Math.max(1, Math.round(remaining / 300));
  const roundLen = remaining / n;
  const red = Math.round(roundLen * .8), rec = Math.round(roundLen * .2);
  const steps = [];
  if (s.nose) steps.push({ type: 'nose', title: 'Clear the nose', reps: 2 });
  steps.push({ type: 'settle', title: 'Settle in', dur: settle });
  steps.push({ type: 'cp', title: 'Control Pause', key: 'cpBefore' });
  for (let i = 1; i <= n; i++) {
    steps.push({ type: 'reduced', title: `Reduced breathing, round ${i} of ${n}`, dur: red, round: i });
    steps.push({ type: 'recover', title: `Recovery, round ${i} of ${n}`, dur: rec, round: i });
  }
  steps.push({ type: 'cp', title: 'Control Pause, after', key: 'cpAfter' });
  return { steps, n, red, rec, settle };
}
function renderTimeline(el, steps, live) {
  el.innerHTML = steps.map((s, i) => {
    const manual = !s.dur;
    return `<div class="seg${manual ? ' manual' : ''}" data-type="${s.type}" data-i="${i}"${manual ? '' : ` style="flex-grow:${s.dur}"`}><div class="seg-fill" style="width:${live ? 0 : 100}%"></div></div>`;
  }).join('');
}

/* ---------- setup view ---------- */
const previewOrb = Orb($('#previewStage'));
const sessOrb = Orb($('#sessStage'));

const FORMAT = { minutes: v => `${v}<small> min</small>`, inhale: v => `${v}<small> s</small>`, exhale: v => `${v}<small> s</small>`, pause: v => `${v}<small> s</small>`, reduction: v => `${v}<small>%</small>` };
function showSetting(key) {
  const [min, max] = LIMITS[key], box = $(`[data-key="${key}"]`);
  $('#out-' + key).innerHTML = FORMAT[key](settings[key]);
  $('[data-step="-1"]', box).disabled = settings[key] <= min;
  $('[data-step="1"]', box).disabled = settings[key] >= max;
}
function bump(key, dir) {
  const [min, max, size] = LIMITS[key];
  settings[key] = clamp(settings[key] + dir * size, min, max);
  showSetting(key); saveSettings(); renderPlan();
}
// Tap for one step, press and hold to keep going.
let holdTimer = 0;
const stopRepeat = () => { clearTimeout(holdTimer); clearInterval(holdTimer); };
['pointerup', 'pointercancel', 'blur'].forEach(ev => window.addEventListener(ev, stopRepeat));
$$('[data-key]').forEach(box => {
  const key = box.dataset.key;
  $$('[data-step]', box).forEach(btn => {
    const dir = Number(btn.dataset.step);
    btn.addEventListener('pointerdown', () => {
      stopRepeat();
      holdTimer = setTimeout(() => { holdTimer = setInterval(() => bump(key, dir), 110); }, 450);
    });
    btn.addEventListener('pointerleave', stopRepeat);
    btn.addEventListener('click', () => bump(key, dir));
  });
  showSetting(key);
});
$('#swNose').checked = !!settings.nose;
$('#swSound').checked = !!settings.sound;
$('#swNose').addEventListener('change', e => { settings.nose = e.target.checked; saveSettings(); renderPlan(); });
$('#swSound').addEventListener('change', e => { settings.sound = e.target.checked; saveSettings(); if (settings.sound) ensureAudio(); });

function renderPlan() {
  const p = buildPlan(settings);
  renderTimeline($('#planTimeline'), p.steps, false);
  renderTimeline($('#setupTimeline'), p.steps, false);
  $('#planSummary').textContent =
    `${p.n} round${p.n > 1 ? 's' : ''} of ${fmt(p.red)} reduced breathing, each followed by ${fmt(p.rec)} of recovery, after ${fmt(p.settle)} to settle in. ` +
    `Breath holds aren’t counted in the ${settings.minutes} minutes.`;
  $('#planSteps').innerHTML = p.steps.map(s =>
    `<li>${esc(s.title)} <span class="dur">${s.dur ? fmt(s.dur) : (s.type === 'nose' ? `${s.reps} holds` : 'hold')}</span></li>`).join('');
  $('#previewCaption').textContent = `The dashed ring is a normal breath. Reduced breaths stay ${settings.reduction}% inside it.`;
}

let pvRaf = 0, pvT = 0, pvLast = 0;
function previewLoop(now) {
  const dt = pvLast ? Math.min(.1, (now - pvLast) / 1000) : 0; pvLast = now; pvT += dt;
  const p = { inhale: settings.inhale, exhale: settings.exhale, pause: settings.pause };
  const cyc = p.inhale + p.exhale + p.pause;
  const b = breathAt(pvT, p);
  previewOrb.set({ vol: b.v * (1 - settings.reduction / 100), showNormal: true, progress: (pvT % cyc) / cyc, phase: PHASE_LABEL[b.phase], sub: String(Math.ceil(b.left)) });
  pvRaf = requestAnimationFrame(previewLoop);
}
function startPreview() { cancelAnimationFrame(pvRaf); pvLast = 0; pvRaf = requestAnimationFrame(previewLoop); }
function stopPreview() { cancelAnimationFrame(pvRaf); }

/* ---------- views ---------- */
function show(view) {
  $$('dialog[open]').forEach(d => d.close());
  document.body.dataset.view = view;
  $$('.view').forEach(v => v.hidden = v.id !== 'view-' + view);
  $$('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.view === view ? 'page' : 'false'));
  if (view === 'setup') startPreview(); else stopPreview();
  if (view === 'history') renderHistory();
  window.scrollTo({ top: 0 });
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.view); });

/* ---------- sheets ---------- */
let resumeAfterHelp = false;
$$('.sheet [data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
$('#optionsBtn').addEventListener('click', () => $('#optionsSheet').showModal());
$('#helpBtn').addEventListener('click', () => {
  if (!run) return;
  resumeAfterHelp = !run.paused && !run.holding;
  if (resumeAfterHelp) togglePause();
  $('#helpSheet').showModal();
});
$('#helpSheet').addEventListener('close', () => { if (run && resumeAfterHelp && run.paused) togglePause(); resumeAfterHelp = false; });
$('#brandLink').addEventListener('click', e => { e.preventDefault(); if (!run) show('setup'); });

/* ---------- session engine ---------- */
let run = null, raf = 0, last = 0;
const step = () => run && run.plan.steps[run.idx];
const lastCp = () => { for (const s of sessions) { const v = s.cpAfter ?? s.cpBefore; if (v != null) return v; } return null; };

function startSession() {
  ensureAudio();
  const plan = buildPlan(settings);
  run = {
    plan, idx: -1, stepT: 0, breathT: 0, holdT: 0, holding: false, paused: false, manual: 'ready',
    reduction: settings.reduction, hunger: 'mild', hungerMsg: '',
    pace: { inhale: settings.inhale, exhale: settings.exhale, pause: settings.pause },
    startedAt: new Date().toISOString(), activeSec: 0, trace: [], traceAcc: 0, lastPhase: '',
    cpResult: null, noseRep: 0, data: { cpBefore: null, cpAfter: null, nose: [], rounds: [] }
  };
  renderTimeline($('#sessTimeline'), plan.steps, true);
  $('#pauseBtn').textContent = 'Pause';
  $('#sessStage').classList.remove('is-paused');
  updateSoundBtn();
  show('session');
  requestWake();
  nextStep(true);
  cancelAnimationFrame(raf);
  last = performance.now();
  raf = requestAnimationFrame(tick);
}

function leaveStep() {
  const st = step(); if (!st) return;
  if (st.type === 'reduced' && run.stepT >= 5) run.data.rounds.push({ sec: Math.round(run.stepT), hunger: run.hunger, reduction: run.reduction });
  if (st.type === 'cp' && run.cpResult != null && run.data[st.key] == null) run.data[st.key] = run.cpResult;
}

function nextStep(first) {
  if (!first) leaveStep();
  run.idx++;
  if (run.idx >= run.plan.steps.length) { finish(true); return; }
  Object.assign(run, { stepT: 0, holdT: 0, holding: false, manual: 'ready', cpResult: null, noseRep: 0, hungerMsg: '',
    noseStartLen: run.data.nose.length, reductionAtStart: run.reduction, hungerAtStart: run.hunger });
  renderStep();
  if (!first) chime();
}

function restartStep() {
  if (!run) return;
  const st = step(); if (!st) return;
  run.data.nose.length = run.noseStartLen;           // drop nose holds taken in this step
  Object.assign(run, { stepT: 0, holdT: 0, holding: false, manual: 'ready', cpResult: null, noseRep: 0, hungerMsg: '',
    breathT: 0, lastPhase: '', reduction: run.reductionAtStart, hunger: run.hungerAtStart });
  if (run.paused) togglePause();
  renderStep();
  tone(392, .6, .04);
  const msg = $('#restartNote');
  msg.textContent = `${st.title} restarted.`;
  clearTimeout(restartStep.t); restartStep.t = setTimeout(() => msg.textContent = '', 2500);
}

const TEXT = {
  nose: st => `<p>Use this if your nose feels blocked.</p><ol class="steps">
    <li>Take a small, silent breath in and out through the nose.</li>
    <li>Pinch your nose and start the hold.</li>
    <li>Gently nod your head or sway side to side while holding.</li>
    <li>Release when the urge to breathe is fairly strong, then calm your breathing through the nose only.</li></ol>
    <p class="muted">${st.reps} holds suggested, with about a minute of calm nasal breathing between them.</p>`,
  settle: () => `<p>Sit upright, shoulders dropped, hands resting on your thighs. Close your mouth and breathe only through your nose.</p>
    <p class="muted">Just notice the air: cool on the way in, warm on the way out.</p>`,
  cp: st => {
    const prev = lastCp();
    return `${st.key === 'cpAfter' ? '<p>Measure again to see how today’s practice moved it.</p>' : ''}<ol class="steps">
    <li>Take a few quiet breaths through your nose.</li>
    <li>After a normal exhale (don’t empty your lungs), pinch your nose and start the hold.</li>
    <li>Release at the first physical urge to breathe: a small twitch in the throat or belly.</li>
    <li>Your next breath should be calm. If you gasped, you held too long, so redo it.</li></ol>
    ${prev != null && st.key === 'cpBefore' ? `<p class="muted">Last measured: ${prev} s.</p>` : ''}`;
  },
  reduced: () => `<p>Make each breath softer and smaller so the orb stays inside the dashed ring, as if a feather under your nose shouldn’t move.</p>
    <p class="muted">Aim for a mild, tolerable air hunger, like walking briskly uphill. If you start to gasp or panic, choose “Too strong”.</p>`,
  recover: () => `<p>Let go of the effort. Breathe normally, still through the nose, and let any air hunger fade.</p>`
};
const HUNGER = { none: 'None', mild: 'Mild', strong: 'Too strong' };
function cpNote(s) {
  if (s < 10) return 'Very low. Keep the exercises gentle.';
  if (s < 20) return 'Under 20 s points to over-breathing. Lots of room to grow.';
  if (s < 30) return 'Moving in the right direction.';
  if (s < 40) return 'Good. 40 s is the long-term target.';
  return 'At or above the 40 s target.';
}

function renderStep() {
  const st = step();
  $('#stepTitle').textContent = st.title.replace('Reduced breathing, r', 'Reduced · r').replace('Recovery, r', 'Recovery · r');
  $('#helpTitle').textContent = st.title;
  $('#stepCount').textContent = `Step ${run.idx + 1} of ${run.plan.steps.length}`;
  $('#stepText').innerHTML = TEXT[st.type](st);
  renderActions();
}

function renderActions() {
  const st = step(), a = $('#stepActions');
  let h = '';
  const big = (act, label, cls = 'btn-breath') => `<button type="button" class="btn ${cls}" data-act="${act}">${label}</button>`;
  if (st.type === 'reduced') {
    h = `<div class="hint" aria-live="polite">${esc(run.hungerMsg || `Air hunger? Breaths ${run.reduction}% smaller.`)}</div>
      <div class="seg-group" role="group" aria-label="Air hunger">${Object.keys(HUNGER).map(v =>
        `<button type="button" data-act="hunger" data-v="${v}" aria-pressed="${run.hunger === v}">${HUNGER[v]}</button>`).join('')}</div>`;
  } else if (st.type === 'cp') {
    if (run.manual === 'ready') h = `<div class="hint">Breathe out normally, pinch your nose, then start.</div><div class="act-row">${big('hold', 'Start hold')}</div>`;
    else if (run.manual === 'holding') h = `<div class="hint">Release at the first urge to breathe.</div><div class="act-row">${big('release', 'Release', 'btn-hold')}</div>`;
    else h = `<div class="hint" aria-live="polite"><b>${run.cpResult} s.</b> ${cpNote(run.cpResult)}</div>
      <div class="act-row">${big('redo', 'Redo', 'btn-quiet')}${big('continue', 'Continue')}</div>`;
  } else if (st.type === 'nose') {
    const done = run.noseRep;
    const holds = run.data.nose.slice(run.noseStartLen).map(x => x + ' s').join(', ');
    if (run.manual === 'holding') h = `<div class="hint">Nod gently. Release when the urge is strong.</div><div class="act-row">${big('release', 'Release', 'btn-hold')}</div>`;
    else h = `<div class="hint">${holds ? `Holds: ${holds}` : 'Breathe out, pinch your nose, then start.'}</div><div class="act-row">${done < st.reps
      ? (done ? big('continue', 'Continue', 'btn-quiet') : '') + big('hold', `Start hold ${done + 1} of ${st.reps}`)
      : big('continue', 'Continue')}</div>`;
  } else {
    h = `<div class="hint">${st.type === 'settle' ? 'Sit upright. Breathe through your nose.' : 'Breathe normally. Let the air hunger fade.'}</div>`;
  }
  a.innerHTML = h;
  if (st.type === 'cp' || st.type === 'nose') { const b = $('.btn-breath, .btn-hold', a); if (b) b.focus({ preventScroll: true }); }
}

function act(name, val) {
  const st = step(); if (!st) return;
  if (name === 'hold') {
    run.holding = true; run.holdT = 0; run.manual = 'holding';
    if (run.paused) togglePause();
    tone(330, .7, .045);
  } else if (name === 'release') {
    const v = Math.round(run.holdT);
    run.holding = false;
    if (st.type === 'cp') { run.cpResult = v; run.manual = 'done'; }
    else { run.data.nose.push(v); run.noseRep++; run.manual = 'ready'; }
    tone(440, .8, .045);
  } else if (name === 'redo') {
    run.cpResult = null; run.manual = 'ready';
  } else if (name === 'continue') {
    nextStep(); return;
  } else if (name === 'hunger') {
    run.hunger = val;
    if (val === 'none') { run.reduction = Math.min(45, run.reduction + 5); run.hungerMsg = `Breaths a bit smaller now: ${run.reduction}% under normal.`; }
    else if (val === 'strong') { run.reduction = Math.max(5, run.reduction - 10); run.hungerMsg = `Eased off to ${run.reduction}% under normal. Let the urge settle.`; }
    else run.hungerMsg = `That’s the zone. Stay at ${run.reduction}% under normal.`;
  }
  renderActions();
}
$('#stepActions').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act, b.dataset.v); });

function togglePause() {
  if (!run) return;
  run.paused = !run.paused;
  $('#pauseBtn').textContent = run.paused ? 'Resume' : 'Pause';
  $('#sessStage').classList.toggle('is-paused', run.paused);
}
function updateSoundBtn() { $('#soundBtn').textContent = settings.sound ? 'Sound on' : 'Sound off'; $('#soundBtn').setAttribute('aria-pressed', String(!!settings.sound)); }
$('#pauseBtn').addEventListener('click', togglePause);
$('#restartBtn').addEventListener('click', restartStep);
$('#skipBtn').addEventListener('click', () => { if (run) { run.holding = false; nextStep(); } });
$('#soundBtn').addEventListener('click', () => { settings.sound = !settings.sound; $('#swSound').checked = settings.sound; saveSettings(); ensureAudio(); updateSoundBtn(); });
$('#endBtn').addEventListener('click', async () => {
  if (!run) return;
  const wasRunning = !run.paused && !run.holding;
  if (wasRunning) togglePause();
  if (await ask('End this session now? What you’ve done so far will be saved.', { ok: 'End', danger: true })) finish(false);
  else if (wasRunning && run && run.paused) togglePause();
});
$('#startBtn').addEventListener('click', startSession);

document.addEventListener('keydown', e => {
  if (!run || $('#view-session').hidden || $('dialog[open]')) return;
  const tag = (e.target.tagName || '').toLowerCase();
  const typing = tag === 'textarea' || (tag === 'input' && e.target.type !== 'range');
  if (!typing && !e.metaKey && !e.ctrlKey) {
    if (e.code === 'KeyR') { e.preventDefault(); restartStep(); return; }
    if (e.code === 'KeyP') { e.preventDefault(); togglePause(); return; }
    if (e.code === 'KeyS') { e.preventDefault(); run.holding = false; nextStep(); return; }
  }
  if (e.code !== 'Space') return;
  if (['input', 'textarea', 'button', 'select'].includes(tag)) return;
  e.preventDefault();
  const st = step();
  if (st.type === 'cp' || st.type === 'nose') {
    if (run.manual === 'holding') act('release');
    else if (run.manual === 'ready') act('hold');
  } else togglePause();
});

/* ---------- frame loop ---------- */
function tick(now) {
  if (!run) return;
  const dt = Math.min(600, (now - last) / 1000); last = now;
  const st = step();
  const timed = !!st.dur;

  if (!run.paused) {
    run.activeSec += dt;
    if (timed) run.stepT += dt;
    if (run.holding) run.holdT += dt; else run.breathT += dt;
  }

  let vol = 0, phase = '', sub = '', progress = 0, warm = 0;
  const showNormal = st.type === 'reduced' && !run.holding;
  if (run.holding) {
    phase = String(Math.floor(run.holdT));
    sub = st.type === 'cp' ? 'seconds' : 'nod gently';
    progress = run.holdT / (st.type === 'cp' ? 60 : 45);
    warm = clamp(run.holdT / 45, 0, 1);
  } else {
    const amp = st.type === 'reduced' ? 1 - run.reduction / 100 : 1;
    const b = breathAt(run.breathT, run.pace);
    vol = b.v * amp;
    phase = run.paused ? 'Paused' : PHASE_LABEL[b.phase];
    sub = run.paused ? '' : String(Math.ceil(b.left));
    if (timed) progress = run.stepT / st.dur;
    else if (st.type === 'cp' && run.cpResult != null) progress = run.cpResult / 60;
    if (timed && !run.paused && b.phase !== run.lastPhase) {
      if (b.phase === 'in') tone(392, .8, .045); else if (b.phase === 'out') tone(294, .9, .04);
    }
    run.lastPhase = b.phase;
  }
  sessOrb.set({ vol, showNormal, progress, phase, sub, warm });
  $('#sessStage').classList.toggle('holding', run.holding);

  // clock
  const clockText = timed ? fmt(st.dur - run.stepT) : (run.holding ? fmt(run.holdT) : '');
  const ck = $('#stepClock'); if (ck.textContent !== clockText) ck.textContent = clockText;

  // total left
  let rem = timed ? Math.max(0, st.dur - run.stepT) : 0;
  for (let i = run.idx + 1; i < run.plan.steps.length; i++) rem += run.plan.steps[i].dur || 0;
  const tl = `${fmt(rem)} left`;
  const tle = $('#totalLeft'); if (tle.textContent !== tl) tle.textContent = tl;

  // timeline
  $$('#sessTimeline .seg').forEach((seg, i) => {
    let w = 0;
    if (i < run.idx) w = 100;
    else if (i === run.idx && timed) w = clamp(run.stepT / st.dur, 0, 1) * 100;
    seg.firstElementChild.style.width = w + '%';
    seg.classList.toggle('current', i === run.idx);
  });

  // trace
  if (!run.paused) {
    run.traceAcc += dt;
    if (run.traceAcc > 2) run.traceAcc = 1 / 30;
    while (run.traceAcc >= 1 / 30) { run.trace.push(vol); run.traceAcc -= 1 / 30; }
    if (run.trace.length > 900) run.trace.splice(0, run.trace.length - 900);
  }
  drawTrace(showNormal ? 1 - 0 : null, st.type === 'reduced');

  if (timed && run.stepT >= st.dur) nextStep();
  if (run) raf = requestAnimationFrame(tick);
}

function drawTrace(_, reduced) {
  const c = $('#trace'), dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const N = 900, sx = w / (N - 1), base = h - 4, top = 6;
  const y = v => base - (base - top) * v;
  ctx.strokeStyle = COL.rule; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, base + .5); ctx.lineTo(w, base + .5); ctx.stroke();
  if (reduced) {
    ctx.setLineDash([4, 5]); ctx.strokeStyle = COL.muted;
    ctx.beginPath(); ctx.moveTo(0, y(1)); ctx.lineTo(w, y(1)); ctx.stroke(); ctx.setLineDash([]);
  }
  const arr = run.trace; if (!arr.length) return;
  const start = N - arr.length;
  ctx.beginPath(); ctx.moveTo(start * sx, base);
  for (let i = 0; i < arr.length; i++) ctx.lineTo((start + i) * sx, y(arr[i]));
  ctx.lineTo((N - 1) * sx, base); ctx.closePath();
  ctx.globalAlpha = .35; ctx.fillStyle = COL['accent-soft']; ctx.fill(); ctx.globalAlpha = 1;
  ctx.beginPath();
  for (let i = 0; i < arr.length; i++) { const px = (start + i) * sx, py = y(arr[i]); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
  ctx.strokeStyle = run.holding ? COL.hunger : COL.accent; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
}
window.addEventListener('resize', () => { if (run) drawTrace(null, step() && step().type === 'reduced'); });

/* ---------- finish ---------- */
function finish(completed) {
  if (!run) return;
  if (!completed) leaveStep();
  cancelAnimationFrame(raf);
  releaseWake();
  const d = run.data;
  const meaningful = run.activeSec >= 30 || d.cpBefore != null || d.cpAfter != null;
  if (!meaningful) { run = null; show('setup'); return; }
  const rec = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    date: run.startedAt, plannedMin: settings.minutes, activeSec: Math.round(run.activeSec),
    cpBefore: d.cpBefore, cpAfter: d.cpAfter, rounds: d.rounds, nose: d.nose,
    pace: run.pace, reductionStart: settings.reduction, reductionEnd: run.reduction,
    completed, notes: ''
  };
  sessions.unshift(rec);
  saveSessions();
  run = null;
  if (completed) chime();
  renderResults(rec, true);
  show('results');
}

/* ---------- results ---------- */
let currentRec = null, notesTimer = 0;
function renderResults(rec, fresh) {
  currentRec = rec;
  $('#resTitle').textContent = fresh ? (rec.completed ? 'Session complete' : 'Session saved') : 'Session details';
  $('#resMeta').textContent = `${longDate(rec.date)}. ${fmt(rec.activeSec)} practiced of ${rec.plannedMin} min planned${rec.completed ? '' : ', ended early'}.`;
  const bar = (label, v, after) => `<div class="cpbar"><span class="cpbar-label">${label}</span>
    <div class="cpbar-track"><div class="cpbar-fill${after ? ' after' : ''}" data-w="${v == null ? 0 : clamp(v / 60, 0, 1) * 100}"></div><div class="cpbar-target"></div></div>
    <span class="cpbar-val">${v == null ? 'Not measured' : v + ' s'}</span></div>`;
  let delta = '';
  if (rec.cpBefore != null && rec.cpAfter != null) {
    const dd = rec.cpAfter - rec.cpBefore;
    delta = `<div class="cp-delta">${dd > 0 ? `${dd} s longer after practice.` : dd < 0 ? `${-dd} s shorter after practice.` : 'The same before and after.'}</div>`;
  }
  $('#resCp').innerHTML = bar('Before', rec.cpBefore) + bar('After', rec.cpAfter, true) + delta;
  requestAnimationFrame(() => requestAnimationFrame(() => $$('#resCp .cpbar-fill').forEach(f => f.style.width = f.dataset.w + '%')));
  $('#resRounds').innerHTML = rec.rounds.length
    ? rec.rounds.map((r, i) => `<li><span>Round ${i + 1}, ${fmt(r.sec)}</span><span>${r.reduction}% smaller <span class="pill ${r.hunger}">${HUNGER[r.hunger] || r.hunger} air hunger</span></span></li>`).join('')
    : '<li class="muted">No reduced breathing rounds in this session.</li>';
  if (rec.nose && rec.nose.length) $('#resRounds').insertAdjacentHTML('beforeend', `<li><span>Nose clearing holds</span><span>${rec.nose.map(x => x + ' s').join(', ')}</span></li>`);
  $('#resNotes').value = rec.notes || '';
  $('#notesSaved').textContent = '';
}
$('#resNotes').addEventListener('input', e => {
  if (!currentRec) return;
  currentRec.notes = e.target.value;
  $('#notesSaved').textContent = '';
  clearTimeout(notesTimer);
  notesTimer = setTimeout(() => { saveSessions(); $('#notesSaved').textContent = 'Notes saved'; }, 450);
});
$('#resPractice').addEventListener('click', () => show('setup'));
$('#resHistory').addEventListener('click', () => show('history'));
$('#resDelete').addEventListener('click', async () => {
  if (!currentRec || !await ask('Delete this session?', { ok: 'Delete', danger: true })) return;
  sessions = sessions.filter(s => s.id !== currentRec.id); saveSessions(); currentRec = null; show('history');
});

/* ---------- history ---------- */
function chartSVG(list) {
  const data = list.slice(0, 30).reverse();
  const vals = data.flatMap(r => [r.cpBefore, r.cpAfter]).filter(v => v != null);
  if (!vals.length) return '<p class="muted mb-0">Measure a Control Pause in a session to start the chart.</p>';
  const W = 380, H = 200, L = 30, R = 14, T = 14, B = 28;
  const top = Math.max(50, Math.ceil((Math.max(...vals) + 5) / 10) * 10);
  const x = i => data.length === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (data.length - 1);
  const y = v => T + (H - T - B) * (1 - v / top);
  const line = key => { let d = '', pen = false; data.forEach((r, i) => { const v = r[key]; if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1) + ' '; pen = true; }); return d; };
  const dots = (key, cls) => data.map((r, i) => r[key] == null ? '' : `<circle class="${cls}" cx="${x(i).toFixed(1)}" cy="${y(r[key]).toFixed(1)}" r="4"><title>${esc(shortDate(r.date))}: ${r[key]} s</title></circle>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Control Pause over your last ${data.length} sessions">
    <line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" class="g-line"/>
    ${[20, 40].map(g => `<line x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}" class="${g === 40 ? 'g-target' : 'g-line'}"/><text x="${L - 6}" y="${y(g) + 4}" class="g-label" text-anchor="end">${g}</text>`).join('')}
    <text x="${W - R}" y="${y(40) - 6}" text-anchor="end" class="g-label">Target 40 s</text>
    <path d="${line('cpBefore')}" class="l-before"/><path d="${line('cpAfter')}" class="l-after"/>
    ${dots('cpBefore', 'd-before')}${dots('cpAfter', 'd-after')}
    <text x="${L}" y="${H - 8}" class="g-label">${esc(shortDate(data[0].date))}</text>
    ${data.length > 1 ? `<text x="${W - R}" y="${H - 8}" text-anchor="end" class="g-label">${esc(shortDate(data[data.length - 1].date))}</text>` : ''}
  </svg>`;
}
function renderHistory() {
  const body = $('#histBody');
  $('#exportBtn').disabled = $('#clearBtn').disabled = !sessions.length;
  if (!sessions.length) {
    body.innerHTML = `<div class="panel empty"><p>No sessions yet. Each session you run is saved here with its Control Pause, rounds and notes.</p>
      <button type="button" class="btn btn-breath" data-go="setup">Start a session</button></div>`;
    return;
  }
  const minutes = Math.round(sessions.reduce((a, s) => a + (s.activeSec || 0), 0) / 60);
  const cps = sessions.flatMap(s => [s.cpBefore, s.cpAfter]).filter(v => v != null);
  const latest = lastCp();
  body.innerHTML = `
    <div class="stats">
      <div class="stat"><b>${sessions.length}</b><span>sessions</span></div>
      <div class="stat"><b>${minutes}</b><span>minutes practiced</span></div>
      <div class="stat"><b>${latest ?? '–'}${latest != null ? ' s' : ''}</b><span>latest Control Pause</span></div>
      <div class="stat"><b>${cps.length ? Math.max(...cps) + ' s' : '–'}</b><span>best Control Pause</span></div>
    </div>
    <div class="panel">${chartSVG(sessions)}
      <div class="chart-legend"><span><i class="b"></i>Before</span><span><i></i>After</span></div></div>
    <div class="panel mt-4"><ul class="hist-list">${sessions.map(s => {
      const dd = s.cpBefore != null && s.cpAfter != null ? s.cpAfter - s.cpBefore : null;
      const cp = (s.cpBefore != null || s.cpAfter != null)
        ? `CP ${s.cpBefore ?? '–'} s → ${s.cpAfter ?? '–'} s${dd != null ? `<span class="delta${dd > 0 ? ' up' : ''}">${dd > 0 ? '+' : ''}${dd}</span>` : ''}`
        : '<span class="muted">No Control Pause measured</span>';
      return `<li class="hist-row">
        <div class="hist-date"><strong>${esc(dayDate(s.date))}</strong><span>${esc(timeOf(s.date))}</span></div>
        <div><div class="hist-cp">${cp}</div>
          <div class="hist-sub">${fmt(s.activeSec)} practiced, ${s.rounds.length} round${s.rounds.length === 1 ? '' : 's'}${s.completed ? '' : ', ended early'}</div>
          ${s.notes ? `<div class="hist-notes">${esc(s.notes)}</div>` : ''}</div>
        <div class="hist-actions"><button type="button" class="btn btn-quiet btn-sm" data-open="${s.id}">Open</button>
          <button type="button" class="icon-btn" data-del="${s.id}" aria-label="Delete session from ${esc(dayDate(s.date))}">×</button></div>
      </li>`;
    }).join('')}</ul></div>`;
}
$('#histBody').addEventListener('click', async e => {
  const go = e.target.closest('[data-go]'); if (go) { show(go.dataset.go); return; }
  const op = e.target.closest('[data-open]');
  if (op) { const r = sessions.find(s => s.id === op.dataset.open); if (r) { renderResults(r, false); show('results'); } return; }
  const del = e.target.closest('[data-del]');
  if (del && await ask('Delete this session?', { ok: 'Delete', danger: true })) { sessions = sessions.filter(s => s.id !== del.dataset.del); saveSessions(); renderHistory(); }
});
$('#exportBtn').addEventListener('click', () => {
  const fname = `buteyko-sessions-${new Date().toISOString().slice(0, 10)}.json`;
  if (NATIVE) { window.Android.saveFile(fname, JSON.stringify(sessions, null, 2)); return; }
  const blob = new Blob([JSON.stringify(sessions, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `buteyko-sessions-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
function importText(text) {
  try {
    let arr = JSON.parse(text);
    if (arr && !Array.isArray(arr) && Array.isArray(arr.sessions)) arr = arr.sessions;
    if (!Array.isArray(arr)) throw new Error('not a list');
    const ids = new Set(sessions.map(s => s.id));
    let added = 0;
    arr.forEach(s => { if (s && s.id && s.date && !ids.has(s.id)) { s.rounds = Array.isArray(s.rounds) ? s.rounds : []; s.nose = Array.isArray(s.nose) ? s.nose : []; sessions.push(s); added++; } });
    sessions.sort((a, b) => new Date(b.date) - new Date(a.date));
    saveSessions(); renderHistory();
    ask(`Imported ${added} session${added === 1 ? '' : 's'}.`, { cancel: null });
  } catch (err) { ask('That file isn’t a backup from this app. Choose a .json file exported from this app.', { cancel: null }); }
}
window.__onImport = importText;
$('#importBtn').addEventListener('click', () => NATIVE ? window.Android.pickFile() : $('#importFile').click());
$('#importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (f) importText(await f.text());
});
$('#clearBtn').addEventListener('click', async () => {
  if (await ask('Delete all saved sessions? Export a backup first if you want to keep them.', { ok: 'Delete all', danger: true })) { sessions = []; saveSessions(); renderHistory(); }
});

/* ---------- android back button ---------- */
window.__back = () => {
  const open = $('dialog[open]');
  if (open) { open.close(); return true; }
  if (!$('#view-session').hidden) { $('#endBtn').click(); return true; }
  if (!$('#view-setup').hidden) return false;
  show('setup'); return true;
};

/* ---------- init ---------- */
$('#storeNote').textContent = NATIVE
  ? 'Sessions are saved as JSON inside the app. Use Export JSON for a backup file you can keep or move to another phone.'
  : 'Sessions are stored in this browser only. Export a backup before clearing browser data or switching browsers.';
renderPlan();
show('setup');
})();
