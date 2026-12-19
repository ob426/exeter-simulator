/**
 * Exeter Simulator: rendering and input.
 * All game rules live in engine.js; this file only turns state into
 * DOM, turns clicks and keys into engine calls, and handles storage.
 */
import * as E from './engine.js';
import { buildMapSVG } from './map.js';

const AUTOSAVE_KEY = 'exeter-simulator:autosave:v1';
const MANUAL_KEY = 'exeter-simulator:save:v1';
const BEST_KEY = 'exeter-simulator:best:v1';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STAT_META = {
  energy: { icon: '⚡', hint: 'Recovers overnight' },
  wellbeing: { icon: '💛', hint: 'Sleep, exercise and friends' },
  money: { icon: '💷', hint: `Rent £${E.RENT} every Sunday` },
  grades: { icon: '🎓', hint: 'Harder to raise the higher it gets' },
  social: { icon: '🫶', hint: 'Fades if you hide away' },
  fitness: { icon: '🏊', hint: 'Fades without exercise' },
};

let state = null;
let selected = 'campus';
let currentTip = null;
let prevStats = null;

/* ------------------------------------------------------------------ */
/* Storage (guarded: private browsing can throw)                        */
/* ------------------------------------------------------------------ */

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } },
  remove(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } },
};

function autosave() {
  if (!state) return;
  if (state.finished) store.remove(AUTOSAVE_KEY);
  else store.set(AUTOSAVE_KEY, E.serialize(state));
}

/* ------------------------------------------------------------------ */
/* Setup                                                                */
/* ------------------------------------------------------------------ */

function buildMap() {
  $('#map').innerHTML = buildMapSVG(E.LOCATIONS);
  for (const pin of document.querySelectorAll('.pin')) {
    pin.addEventListener('click', () => selectLocation(pin.dataset.loc, false));
    pin.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        selectLocation(pin.dataset.loc, true);
      }
    });
  }
  $('#location-chips').innerHTML = E.LOCATIONS.map((l) =>
    `<button type="button" class="chip" data-loc="${l.id}"><span aria-hidden="true">${l.icon}</span> ${esc(l.short)}</button>`).join('');
  for (const chip of document.querySelectorAll('.chip')) {
    chip.addEventListener('click', () => selectLocation(chip.dataset.loc, true));
  }
}

function bindToolbar() {
  $('#btn-new').addEventListener('click', openStart);
  $('#btn-help').addEventListener('click', () => $('#help-dialog').showModal());
  $('#btn-save').addEventListener('click', () => {
    if (!state || state.finished) return toast('Nothing to save right now.');
    toast(store.set(MANUAL_KEY, E.serialize(state)) ? `💾 Saved (day ${state.day}).` : 'Saving is not available in this browser.');
  });
  $('#btn-load').addEventListener('click', () => {
    const raw = store.get(MANUAL_KEY);
    if (!raw) return toast('No manual save found yet.');
    try {
      loadState(E.deserialize(raw));
      toast(`📂 Loaded day ${state.day}.`);
    } catch (err) {
      toast(`Could not load: ${err.message}`);
    }
  });
  for (const btn of document.querySelectorAll('[data-close]')) {
    btn.addEventListener('click', () => btn.closest('dialog').close());
  }
}

function bindKeys() {
  document.addEventListener('keydown', (ev) => {
    if (ev.target.matches('input, textarea, select') || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    if (ev.key === '?') {
      ev.preventDefault();
      $('#help-dialog').showModal();
      return;
    }
    const n = Number(ev.key);
    if (Number.isInteger(n) && n >= 1 && n <= E.LOCATIONS.length) {
      ev.preventDefault();
      selectLocation(E.LOCATIONS[n - 1].id, true);
    }
  });
}

function openStart() {
  const dlg = $('#start-dialog');
  $('#daily-label').textContent = `(${E.dailySeed().replace('daily-', '')})`;
  const hasAuto = Boolean(store.get(AUTOSAVE_KEY));
  $('#btn-continue').hidden = !hasAuto;
  dlg.showModal();
}

function bindStart() {
  const form = $('#start-form');
  const seedInput = $('#seed-input');
  // There must always be a game running behind the dialog.
  $('#start-dialog').addEventListener('cancel', (ev) => { if (!state) ev.preventDefault(); });
  seedInput.addEventListener('input', () => {
    if (seedInput.value) form.querySelector('input[value="custom"]').checked = true;
  });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const data = new FormData(form);
    const weeks = Number(data.get('weeks')) || 4;
    const mode = data.get('seedmode');
    let seed;
    if (mode === 'daily') seed = E.dailySeed();
    else if (mode === 'custom' && seedInput.value.trim()) seed = seedInput.value.trim();
    else seed = `term-${Math.floor(Math.random() * 1e9).toString(36)}`;
    startGame({ seed, termWeeks: weeks, mode: mode === 'custom' && !seedInput.value.trim() ? 'random' : mode });
    $('#start-dialog').close();
  });
  $('#btn-continue').addEventListener('click', () => {
    try {
      loadState(E.deserialize(store.get(AUTOSAVE_KEY)));
      $('#start-dialog').close();
      toast(`Welcome back: day ${state.day}.`);
    } catch (err) {
      store.remove(AUTOSAVE_KEY);
      $('#btn-continue').hidden = true;
      toast(`Autosave could not be loaded (${err.message}).`);
    }
  });
}

function startGame(opts) {
  state = E.newGame(opts);
  const intro = [{ type: 'info', day: 1, text: `🎒 Term begins. Seed: “${state.seed}”.` }];
  const ev = E.currentEvent(state);
  if (ev.id !== 'none') intro.unshift({ type: 'event', day: 1, text: `${ev.icon} ${ev.name}: ${ev.text}` });
  state.log = intro;
  currentTip = null;
  prevStats = null;
  selected = 'campus';
  autosave();
  render();
}

function loadState(loaded) {
  state = loaded;
  prevStats = null;
  currentTip = state.tipsSeen[state.tipsSeen.length - 1] || null;
  render();
  if (state.finished) showReport();
}

/* ------------------------------------------------------------------ */
/* Actions                                                              */
/* ------------------------------------------------------------------ */

function selectLocation(id, focusActivities) {
  selected = id;
  renderMapState();
  renderLocation();
  if (focusActivities) {
    const first = document.querySelector('#activities button:not([disabled])') || $('#actions-panel');
    first.focus();
  }
}

function doActivity(id) {
  if (!state) return;
  prevStats = { ...state.stats };
  const dayBefore = state.day;
  let result;
  try {
    result = E.performActivity(state, id);
  } catch (err) {
    toast(err.message);
    return;
  }
  state = result.state;
  if (result.tip) currentTip = result.tip;
  for (const m of result.messages) {
    if (m.type === 'achievement') toast(m.text, 'achievement');
  }
  if (state.day !== dayBefore && !state.finished) {
    toast(`🌙 Day ${dayBefore} done. Good morning, ${E.weekdayName(state.day)}!`);
  }
  autosave();
  render();
  if (state.finished) {
    recordBest();
    setTimeout(showReport, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450);
    return;
  }
  // Keep keyboard users in the activity list after re-render.
  const again = document.querySelector(`#activities button[data-act="${id}"]:not([disabled])`)
    || document.querySelector('#activities button:not([disabled])');
  if (again && document.activeElement === document.body) again.focus();
}

/* ------------------------------------------------------------------ */
/* Rendering                                                            */
/* ------------------------------------------------------------------ */

function render() {
  if (!state) return;
  renderClock();
  renderStats();
  renderCoursework();
  renderGoals();
  renderEvent();
  renderMapState();
  renderLocation();
  renderTip();
  renderLog();
  renderAchievements();
  $('#seed-info').textContent = `Seed: ${state.seed} · ${state.termWeeks}-week term`;
}

function renderClock() {
  const day = Math.min(state.day, state.termDays);
  const slot = state.finished ? 'Term over' : E.SLOT_LABELS[E.SLOTS[state.slot]];
  const pct = Math.round(((day - 1) * 2 + (state.finished ? 2 : state.slot)) / (state.termDays * 2) * 100);
  $('#clock').innerHTML = `
    <div class="clock-main">
      <span class="clock-day">${E.weekdayName(day)}</span>
      <span class="clock-slot ${state.slot ? 'is-evening' : 'is-day'}">${state.slot ? '🌙' : '☀️'} ${slot}</span>
    </div>
    <div class="clock-sub">Week ${E.weekNumber(day)} · Day ${day} of ${state.termDays}</div>
    <div class="term-progress" role="progressbar" aria-label="Term progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>`;
}

function statPercent(key, value) {
  if (key === 'money') return Math.max(0, Math.min(100, (value / 600) * 100));
  return value;
}

function levelClass(key, value) {
  if (key === 'money') return value < 0 ? 'low' : value < 120 ? 'mid' : 'high';
  return value < 25 ? 'low' : value < 50 ? 'mid' : 'high';
}

function renderStats() {
  $('#stats').innerHTML = E.STAT_KEYS.map((k) => {
    const v = state.stats[k];
    const display = k === 'money' ? `${v < 0 ? '−' : ''}£${Math.abs(v)}` : v;
    const delta = prevStats ? v - prevStats[k] : 0;
    const deltaHtml = delta
      ? `<span class="delta ${delta > 0 ? 'up' : 'down'}" aria-hidden="true">${delta > 0 ? '+' : '−'}${k === 'money' ? '£' : ''}${Math.abs(delta)}</span>`
      : '';
    const pct = statPercent(k, v);
    const valueText = k === 'money' ? `${display}` : `${v} out of 100`;
    return `<li class="stat stat-${k} ${levelClass(k, v)}">
      <div class="stat-row">
        <span class="stat-name"><span aria-hidden="true">${STAT_META[k].icon}</span> ${E.STAT_LABELS[k]}</span>
        <span class="stat-value">${display}${deltaHtml}</span>
      </div>
      <div class="bar" role="meter" aria-label="${E.STAT_LABELS[k]}" aria-valuemin="${k === 'money' ? -500 : 0}" aria-valuemax="${k === 'money' ? 600 : 100}" aria-valuenow="${v}" aria-valuetext="${valueText}">
        <span style="width:${pct}%"></span>
      </div>
      <span class="stat-hint">${STAT_META[k].hint}</span>
    </li>`;
  }).join('');
}

function renderCoursework() {
  const cw = state.coursework;
  const pct = Math.round(cw.progress);
  const daysLeft = cw.dueDay - state.day;
  let status;
  if (cw.submitted) status = `Submitted · mark ${cw.mark}`;
  else if (daysLeft <= 0) status = 'Due tonight!';
  else status = `Due in ${daysLeft} day${daysLeft === 1 ? '' : 's'} (day ${cw.dueDay})`;
  $('#coursework').innerHTML = `
    <div class="stat-row"><span class="stat-name"><span aria-hidden="true">📝</span> Coursework</span><span class="stat-value">${pct}%</span></div>
    <div class="bar cw-bar ${cw.submitted ? 'done' : daysLeft <= 2 ? 'urgent' : ''}" role="progressbar" aria-label="Coursework progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
    <span class="stat-hint">${status}</span>`;
}

function renderGoals() {
  $('#goals').innerHTML = E.goalsFor(state).map((g) => {
    const mark = g.done ? '✅' : g.failed ? '❌' : '⬜';
    const prog = g.target > 1 ? ` <span class="goal-prog">${g.progress}/${g.target}</span>` : '';
    const label = g.done ? 'complete' : g.failed ? 'missed' : 'in progress';
    return `<li class="goal ${g.done ? 'done' : ''} ${g.failed ? 'failed' : ''}">
      <span aria-hidden="true">${mark}</span>
      <span><strong>${esc(g.name)}</strong>${prog}<span class="sr-only"> (${label})</span><br><small>${esc(g.detail)}</small></span>
    </li>`;
  }).join('');
}

function renderEvent() {
  const ev = E.currentEvent(state);
  const banner = $('#event-banner');
  if (state.finished) {
    banner.innerHTML = '<span class="event-icon" aria-hidden="true">🎒</span><div><strong>The term is over.</strong> Start a new term to play again.</div>';
    banner.className = 'event-banner show';
    return;
  }
  if (ev.id === 'none') {
    banner.innerHTML = `<span class="event-icon" aria-hidden="true">🌤️</span><div><strong>An ordinary ${E.weekdayName(state.day)}.</strong> ${E.isWeekend(state.day) ? 'No lectures today.' : 'Lectures are on today.'}</div>`;
    banner.className = 'event-banner show calm';
  } else {
    banner.innerHTML = `<span class="event-icon" aria-hidden="true">${ev.icon}</span><div><strong>${esc(ev.name)}.</strong> ${esc(ev.text)}</div>`;
    banner.className = `event-banner show ev-${ev.id}`;
  }
}

function renderMapState() {
  const wrap = $('#map');
  wrap.classList.toggle('is-evening', state ? state.slot === 1 : false);
  wrap.classList.toggle('is-rain', state ? state.event === 'rain' : false);
  wrap.classList.toggle('is-sunny', state ? state.event === 'sunny' : false);
  for (const pin of document.querySelectorAll('.pin')) {
    const id = pin.dataset.loc;
    const isSel = id === selected;
    pin.classList.toggle('selected', isSel);
    pin.setAttribute('aria-pressed', String(isSel));
    pin.classList.toggle('visited', Boolean(state && state.visited.includes(id)));
    pin.classList.toggle('closed', Boolean(state && id === 'station' && state.event === 'strike'));
  }
  for (const chip of document.querySelectorAll('.chip')) {
    chip.setAttribute('aria-pressed', String(chip.dataset.loc === selected));
  }
}

const STAT_SHORT = { energy: 'Energy', wellbeing: 'Wellbeing', money: '', grades: 'Grades', social: 'Social', fitness: 'Fitness' };

function effectChips(preview) {
  const chips = Object.entries(preview.effects)
    .filter(([, v]) => v)
    .map(([k, v]) => {
      const txt = k === 'money' ? `${v > 0 ? '+' : '−'}£${Math.abs(v)}` : `${v > 0 ? '+' : '−'}${Math.abs(v)} ${STAT_SHORT[k]}`;
      return `<span class="fx ${v > 0 ? 'pos' : 'neg'} fx-${k}">${txt}</span>`;
    });
  if (preview.coursework > 0) chips.push(`<span class="fx pos fx-cw">+${preview.coursework}% coursework</span>`);
  return chips.join('');
}

function renderLocation() {
  const loc = E.LOCATION_MAP[selected];
  $('#loc-title').innerHTML = `<span aria-hidden="true">${loc.icon}</span> ${esc(loc.name)}`;
  $('#loc-blurb').textContent = loc.blurb;
  if (!state) { $('#activities').innerHTML = ''; return; }
  const list = E.availableActivities(state, selected);
  $('#activities').innerHTML = list.map(({ activity: a, ok, reason, preview }) => {
    const extra = [];
    if (a.sleepPenalty) extra.push('<span class="fx neg">worse sleep</span>');
    if (a.sleepBonus) extra.push('<span class="fx pos">better sleep</span>');
    if (a.groceries) extra.push('<span class="fx pos">cheaper living</span>');
    const notes = preview.notes.length ? `<span class="notes">${preview.notes.map(esc).join(' · ')}</span>` : '';
    return `<button type="button" class="activity" data-act="${a.id}" ${ok ? '' : 'disabled'}>
      <span class="act-name">${esc(a.name)}${ok ? '' : `<span class="reason">${esc(reason)}</span>`}</span>
      <span class="act-desc">${esc(a.desc)}</span>
      <span class="fx-row">${effectChips(preview)}${extra.join('')}</span>
      ${notes}
    </button>`;
  }).join('');
  for (const btn of document.querySelectorAll('#activities .activity')) {
    btn.addEventListener('click', () => doActivity(btn.dataset.act));
  }
}

function renderTip() {
  const box = $('#tip');
  if (!currentTip || !E.TIPS[currentTip]) { box.hidden = true; return; }
  const tip = E.TIPS[currentTip];
  box.hidden = false;
  box.innerHTML = `<p class="tip-title"><span aria-hidden="true">💡</span> Did you know?</p>
    <p>${esc(tip.text)}</p>
    <p class="tip-source">Based on: ${esc(tip.source)}</p>`;
}

function renderLog() {
  $('#log').innerHTML = state.log.slice(0, 14).map((m) =>
    `<li class="log-${m.type}"><span class="log-day">D${m.day}</span> ${esc(m.text)}</li>`).join('');
}

function renderAchievements() {
  const got = new Set(state.achievements.map((a) => a.id));
  $('#ach-count').textContent = `(${got.size}/${E.ACHIEVEMENTS.length})`;
  $('#achievements').innerHTML = E.ACHIEVEMENTS.map((a) => `
    <li class="ach ${got.has(a.id) ? 'got' : 'locked'}">
      <span class="ach-icon" aria-hidden="true">${got.has(a.id) ? a.icon : '🔒'}</span>
      <span><strong>${esc(a.name)}</strong><span class="sr-only">${got.has(a.id) ? ' (unlocked)' : ' (locked)'}</span><br><small>${esc(a.desc)}</small></span>
    </li>`).join('');
}

/* ------------------------------------------------------------------ */
/* Report card                                                          */
/* ------------------------------------------------------------------ */

function recordBest() {
  const r = E.scoreEndOfTerm(state);
  const best = Number(store.get(BEST_KEY)) || 0;
  if (r.overall > best) store.set(BEST_KEY, String(r.overall));
}

function sparkline(history, key, colourClass, max = 100, min = 0) {
  const w = 280;
  const h = 70;
  const n = history.length - 1 || 1;
  const pts = history.map((p, i) => {
    const x = (i / n) * w;
    const y = h - ((Math.max(min, Math.min(max, p[key])) - min) / (max - min)) * h;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return `<polyline points="${pts}" class="spark ${colourClass}"/>`;
}

function showReport() {
  const r = E.scoreEndOfTerm(state);
  const best = Number(store.get(BEST_KEY)) || r.overall;
  const s = state.stats;
  const goals = E.goalsFor(state);
  const got = new Set(state.achievements.map((a) => a.id));
  const rows = [
    ['Grades', s.grades, r.letters.grades],
    ['Coursework', r.courseworkMark, r.letters.coursework],
    ['Wellbeing', s.wellbeing, r.letters.wellbeing],
    ['Social life', s.social, r.letters.social],
    ['Fitness', s.fitness, r.letters.fitness],
    ['Finances', `${s.money < 0 ? '−' : ''}£${Math.abs(s.money)}`, r.letters.money],
  ];
  const summary = `Exeter Simulator: ${r.endingInfo.title}. ${r.degreeClass} trajectory, overall ${r.overall}/100. Seed “${state.seed}” (${state.termWeeks}-week term).`;
  $('#report-body').innerHTML = `
    <p class="report-kicker">End-of-term report · ${state.termWeeks}-week term</p>
    <div class="report-hero">
      <span class="report-icon" aria-hidden="true">${r.endingInfo.icon}</span>
      <div>
        <h2 id="report-title" tabindex="-1">${esc(r.endingInfo.title)}</h2>
        <p>${esc(r.endingInfo.text)}</p>
      </div>
    </div>
    <div class="report-grid">
      <div class="report-score">
        <span class="big">${r.overall}</span><span class="out-of">/100</span>
        <span class="label">Overall</span>
        <span class="best">Personal best: ${Math.max(best, r.overall)}</span>
      </div>
      <div class="report-score">
        <span class="big">${esc(r.degreeClass)}</span>
        <span class="label">Degree trajectory</span>
        <span class="best">Academic score ${r.academic}</span>
      </div>
    </div>
    <table class="report-table">
      <caption class="sr-only">Report card</caption>
      <thead><tr><th scope="col">Area</th><th scope="col">Score</th><th scope="col">Grade</th></tr></thead>
      <tbody>${rows.map(([a, v, l]) => `<tr><th scope="row">${a}</th><td>${v}</td><td><span class="letter letter-${l}">${l}</span></td></tr>`).join('')}</tbody>
    </table>
    <figure class="report-chart">
      <svg viewBox="-4 -4 288 78" role="img" aria-label="Wellbeing and grades across the term">
        <line x1="0" y1="35" x2="280" y2="35" class="spark-mid"/>
        ${sparkline(state.history, 'wellbeing', 'spark-wellbeing')}
        ${sparkline(state.history, 'grades', 'spark-grades')}
      </svg>
      <figcaption><span class="key key-wellbeing"></span> Wellbeing <span class="key key-grades"></span> Grades, day by day</figcaption>
    </figure>
    <h3>Goals</h3>
    <ul class="report-goals">${goals.map((g) => `<li>${g.done ? '✅' : '❌'} ${esc(g.name)}</li>`).join('')}</ul>
    <h3>Achievements (${got.size}/${E.ACHIEVEMENTS.length})</h3>
    <p class="report-ach">${E.ACHIEVEMENTS.filter((a) => got.has(a.id)).map((a) => `<span class="badge">${a.icon} ${esc(a.name)}</span>`).join('') || 'None this time: plenty to aim for next term.'}</p>
    <p class="hint">You uncovered ${state.tipsSeen.length} of ${Object.keys(E.TIPS).length} psychology insights this term.</p>
    <div class="dialog-actions">
      <button type="button" class="btn ghost" id="btn-copy">Copy summary</button>
      <button type="button" class="btn ghost" id="btn-replay">Replay this seed</button>
      <button type="button" class="btn primary" id="btn-again">New term</button>
    </div>`;
  const dlg = $('#report-dialog');
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  $('#report-title').focus();
  $('#btn-again').addEventListener('click', () => { dlg.close(); openStart(); });
  $('#btn-replay').addEventListener('click', () => {
    dlg.close();
    startGame({ seed: state.seed, termWeeks: state.termWeeks, mode: state.mode });
  });
  $('#btn-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(summary);
      toast('Summary copied to clipboard.');
    } catch {
      toast(summary);
    }
  });
}

/* ------------------------------------------------------------------ */
/* Toasts                                                               */
/* ------------------------------------------------------------------ */

function toast(text, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = text;
  const stack = $('#toasts');
  stack.appendChild(el);
  while (stack.children.length > 4) stack.firstElementChild.remove();
  setTimeout(() => el.classList.add('leaving'), 3200);
  setTimeout(() => el.remove(), 3700);
}

/* ------------------------------------------------------------------ */

function init() {
  buildMap();
  bindToolbar();
  bindKeys();
  bindStart();
  renderLocation();
  openStart();
}

init();

// Exposed for debugging in the console; not used by the game itself.
window.exeterSim = { get state() { return state; }, engine: E };
