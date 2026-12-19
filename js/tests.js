/**
 * A tiny in-browser test runner for the engine. No dependencies.
 */
import * as E from './engine.js';

const results = [];
let currentGroup = 'General';

function group(name) { currentGroup = name; }

function test(name, fn) {
  try {
    fn();
    results.push({ group: currentGroup, name, ok: true });
  } catch (err) {
    results.push({ group: currentGroup, name, ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function assert(cond, msg = 'Assertion failed') {
  if (!cond) throw new Error(msg);
}

function assertEqual(actual, expected, msg = '') {
  if (actual !== expected) {
    throw new Error(`${msg ? `${msg}: ` : ''}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assertThrows(fn, msg = 'Expected an error') {
  let threw = false;
  try { fn(); } catch { threw = true; }
  if (!threw) throw new Error(msg);
}

function inBounds(state) {
  for (const k of E.STAT_KEYS) {
    const [lo, hi] = E.STAT_BOUNDS[k];
    const v = state.stats[k];
    if (!(Number.isInteger(v) && v >= lo && v <= hi)) return `${k}=${v} outside [${lo}, ${hi}]`;
  }
  return null;
}

/** Plays a whole term choosing among allowed activities with a separate seeded RNG. */
function playTerm(seed, strategySeed, { termWeeks = 4, onStep } = {}) {
  let state = E.newGame({ seed, termWeeks });
  const pick = E.createRng(strategySeed);
  const events = [state.event];
  let guard = 0;
  while (!state.finished && guard++ < 500) {
    const options = E.ACTIVITIES.filter((a) => E.canDo(state, a.id).ok);
    if (!options.length) throw new Error(`No options on day ${state.day} slot ${state.slot}`);
    const act = options[Math.floor(pick() * options.length)];
    const dayBefore = state.day;
    const result = E.performActivity(state, act.id);
    state = result.state;
    if (state.day !== dayBefore && !state.finished) events.push(state.event);
    if (onStep) onStep(state, act, result.messages);
  }
  return { state, events };
}

/** A clean day-one state with no event, for controlled tests. */
function calmState(opts = {}) {
  const s = E.newGame({ seed: 'calm', ...opts });
  s.event = 'none';
  return s;
}

/* ------------------------------------------------------------------ */
group('Stat bounds');

test('clampStat keeps every stat inside its bounds', () => {
  for (const k of E.STAT_KEYS) {
    const [lo, hi] = E.STAT_BOUNDS[k];
    assertEqual(E.clampStat(k, lo - 1000), lo, `${k} lower`);
    assertEqual(E.clampStat(k, hi + 1000), hi, `${k} upper`);
    assertEqual(E.clampStat(k, (lo + hi) / 2), Math.round((lo + hi) / 2), `${k} middle`);
  }
});

test('clampStat rounds to whole numbers', () => {
  assertEqual(E.clampStat('energy', 41.6), 42);
  assertEqual(E.clampStat('money', -12.4), -12);
});

test('stats stay in bounds through 12 full random terms', () => {
  for (let i = 0; i < 12; i++) {
    playTerm(`bounds-${i}`, i, {
      termWeeks: i % 2 ? 2 : 4,
      onStep: (s, act) => {
        const problem = inBounds(s);
        if (problem) throw new Error(`seed bounds-${i}, day ${s.day} after ${act.id}: ${problem}`);
      },
    });
  }
});

test('energy cannot go below zero: tiring activities are blocked when exhausted', () => {
  const s = calmState();
  s.stats.energy = 5;
  assertEqual(E.canDo(s, 'wallrun').ok, false, 'run should be blocked');
  assertEqual(E.canDo(s, 'wallrun').reason, 'Too tired');
  assertEqual(E.canDo(s, 'rest').ok, true, 'rest should always be possible');
});

test('performActivity never mutates its input state', () => {
  const s = calmState();
  const snapshot = JSON.stringify(s);
  E.performActivity(s, 'study');
  assertEqual(JSON.stringify(s), snapshot);
});

/* ------------------------------------------------------------------ */
group('Seeded RNG');

test('the same seed gives the same sequence', () => {
  const a = E.createRng('exeter');
  const b = E.createRng('exeter');
  for (let i = 0; i < 100; i++) assertEqual(a(), b(), `draw ${i}`);
});

test('different seeds give different sequences', () => {
  const a = E.createRng('exeter');
  const b = E.createRng('exmouth');
  const seqA = Array.from({ length: 10 }, a).join();
  const seqB = Array.from({ length: 10 }, b).join();
  assert(seqA !== seqB, 'sequences should differ');
});

test('numbers are in [0, 1) and roughly uniform', () => {
  const r = E.createRng(12345);
  let sum = 0;
  const n = 5000;
  for (let i = 0; i < n; i++) {
    const x = r();
    assert(x >= 0 && x < 1, `out of range: ${x}`);
    sum += x;
  }
  const mean = sum / n;
  assert(mean > 0.47 && mean < 0.53, `mean ${mean} too far from 0.5`);
});

test('hashSeed is stable and returns unsigned 32-bit integers', () => {
  assertEqual(E.hashSeed('daily-2026-01-01'), E.hashSeed('daily-2026-01-01'));
  const h = E.hashSeed('anything');
  assert(Number.isInteger(h) && h >= 0 && h <= 0xffffffff, `bad hash ${h}`);
});

test('daily seed is formatted from the date', () => {
  assertEqual(E.dailySeed(new Date(2026, 0, 5)), 'daily-2026-01-05');
});

test('a whole term replays identically from the same seed and choices', () => {
  const a = playTerm('replay-me', 7);
  const b = playTerm('replay-me', 7);
  assertEqual(E.serialize(a.state), E.serialize(b.state));
});

test('different game seeds produce different event schedules', () => {
  const a = playTerm('seed-one', 1).events.join();
  const b = playTerm('seed-two', 1).events.join();
  assert(a !== b, 'event schedules should differ');
});

/* ------------------------------------------------------------------ */
group('Rent and money');

function endOfDay(day, money) {
  const s = calmState();
  s.day = day;
  s.slot = 1;
  s.stats.money = money;
  s.groceryDays = 0;
  s.lastSocialDay = day;
  const next = E.performActivity(s, 'callhome').state; // costs nothing
  const eventMoney = (E.EVENT_MAP[next.event].immediate || {}).money || 0;
  return { next, eventMoney };
}

test('rent is deducted at the end of Sunday', () => {
  assertEqual(E.weekdayName(7), 'Sunday');
  const { next, eventMoney } = endOfDay(7, 500);
  assertEqual(next.stats.money, 500 - E.RENT - E.LIVING_COST + eventMoney);
  assert(next.log.some((m) => m.text.includes('Rent day')), 'rent message logged');
});

test('rent is not charged on other days', () => {
  for (const day of [1, 2, 3, 4, 5, 6, 8]) {
    const { next, eventMoney } = endOfDay(day, 500);
    assertEqual(next.stats.money, 500 - E.LIVING_COST + eventMoney, `day ${day}`);
  }
});

test('rent is charged every week of a full term', () => {
  const rentDays = [];
  playTerm('rent-weeks', 3, {
    onStep: (s, act, messages) => {
      if (messages.some((m) => m.text.includes('Rent day'))) rentDays.push(s.day - 1);
    },
  });
  assertEqual(rentDays.join(), '7,14,21,28');
});

test('rent can push you into an overdraft and flags it', () => {
  const { next } = endOfDay(7, 50);
  assert(next.stats.money < 0, 'should be overdrawn');
  assertEqual(next.flags.everOverdrawn, true);
});

test('a big food shop lowers daily living costs', () => {
  const s = calmState();
  s.day = 2; s.slot = 1; s.lastSocialDay = 2; s.stats.money = 300;
  const next = E.performActivity(s, 'foodshop').state;
  const eventMoney = (E.EVENT_MAP[next.event].immediate || {}).money || 0;
  assertEqual(next.stats.money, 300 - 20 - E.GROCERY_LIVING_COST + eventMoney);
});

/* ------------------------------------------------------------------ */
group('Rules and psychology model');

test('a second study session in one day is worth less (diminishing returns)', () => {
  const s = calmState();
  s.stats.energy = 100;
  const first = E.computeEffects(s, 'study');
  const after = E.performActivity(s, 'study').state;
  after.event = 'none';
  const second = E.computeEffects(after, 'study');
  assert(second.coursework < first.coursework, `coursework ${second.coursework} should be < ${first.coursework}`);
  assert(second.effects.grades < first.effects.grades, `grades ${second.effects.grades} should be < ${first.effects.grades}`);
  assert(second.notes.includes('diminishing returns'));
});

test('studying while exhausted or short on sleep is less effective', () => {
  const fresh = calmState();
  fresh.stats.energy = 90;
  const tired = calmState();
  tired.stats.energy = 20;
  const sleepy = calmState();
  sleepy.stats.energy = 90;
  sleepy.poorSleep = true;
  const base = E.computeEffects(fresh, 'homestudy').coursework;
  assert(E.computeEffects(tired, 'homestudy').coursework < base, 'tired should be lower');
  assert(E.computeEffects(sleepy, 'homestudy').coursework < base, 'sleepy should be lower');
});

test('an all-nighter means less energy the next morning than an early night', () => {
  const s = calmState();
  s.slot = 1;
  s.stats.energy = 60;
  s.lastSocialDay = 1; s.lastExerciseDay = 1;
  const cram = E.performActivity(s, 'cram').state;
  const early = E.performActivity(s, 'earlynight').state;
  const evCost = (st) => (E.EVENT_MAP[st.event].immediate || {}).energy || 0;
  assert(cram.stats.energy - evCost(cram) < early.stats.energy - evCost(early), 'cramming should cost sleep');
  assertEqual(cram.poorSleep, true);
});

test('going days without friends lowers wellbeing', () => {
  const s = calmState();
  s.day = 5; s.slot = 1; s.lastSocialDay = 1; s.lastExerciseDay = 5;
  const lonely = E.performActivity(s, 'homestudy').state;
  const t = calmState();
  t.day = 5; t.slot = 1; t.lastSocialDay = 5; t.lastExerciseDay = 5;
  const connected = E.performActivity(t, 'homestudy').state;
  const evWb = (st) => (E.EVENT_MAP[st.event].immediate || {}).wellbeing || 0;
  assert(lonely.stats.wellbeing - evWb(lonely) < connected.stats.wellbeing - evWb(connected));
});

test('slot rules: evening-only and daytime-only activities are enforced', () => {
  const s = calmState();
  assertEqual(s.slot, 0);
  assertEqual(E.canDo(s, 'nightout').ok, false);
  assertThrows(() => E.performActivity(s, 'nightout'));
  s.slot = 1;
  assertEqual(E.canDo(s, 'exmouth').ok, false);
  assertEqual(E.canDo(s, 'nightout').ok, true);
});

test('lectures are weekdays only and the station closes during a strike', () => {
  const s = calmState();
  s.day = 6; // Saturday
  assertEqual(E.canDo(s, 'lecture').ok, false);
  s.day = 1;
  s.event = 'strike';
  assertEqual(E.canDo(s, 'exmouth').ok, false);
  assertEqual(E.canDo(s, 'exmouth').reason, 'Train strike today');
});

test('the coursework is submitted on its due day with a mark', () => {
  const { state } = playTerm('coursework-check', 11, { termWeeks: 2 });
  assertEqual(state.coursework.submitted, true);
  assert(typeof state.coursework.mark === 'number', 'mark should be set');
  assertEqual(state.coursework.dueDay, 12);
});

test('a full term ends on the right day with a history entry per day', () => {
  const { state } = playTerm('full-term', 5);
  assertEqual(state.finished, true);
  assertEqual(state.day, 29);
  assertEqual(state.history.length, 29); // day 0 plus 28 days
  assertThrows(() => E.performActivity(state, 'rest'), 'no actions after the term');
});

test('the day before the deadline is always a deadline crunch', () => {
  const { events } = playTerm('crunch', 2);
  // events[i] is the event on day i + 1; due day is 26, so day 25 is index 24.
  assertEqual(events[24], 'deadline');
});

/* ------------------------------------------------------------------ */
group('End-of-term scoring');

function fakeState(stats, cw = { mark: 70, progress: 100 }, visited = []) {
  return { stats: { energy: 50, ...stats }, coursework: { submitted: true, ...cw }, visited };
}

test('degree class boundaries', () => {
  const cases = [[100, 'First'], [70, 'First'], [69, '2:1'], [60, '2:1'], [59, '2:2'], [50, '2:2'], [49, 'Third'], [40, 'Third'], [39, 'Resit'], [0, 'Resit']];
  for (const [score, cls] of cases) assertEqual(E.degreeClassFor(score), cls, `score ${score}`);
});

test('a balanced term scores a First and the balanced ending', () => {
  const r = E.scoreEndOfTerm(fakeState({ grades: 75, wellbeing: 70, social: 60, fitness: 60, money: 250 }));
  assertEqual(r.academic, 73);
  assertEqual(r.degreeClass, 'First');
  assertEqual(r.life, 63);
  assertEqual(r.moneyScore, 100);
  assertEqual(r.overall, 74);
  assertEqual(r.ending, 'balanced');
  assertEqual(r.letters.grades, 'B');
});

test('low wellbeing gives the burnout ending, whatever the grades', () => {
  const r = E.scoreEndOfTerm(fakeState({ grades: 95, wellbeing: 20, social: 60, fitness: 60, money: 300 }));
  assertEqual(r.ending, 'burnout');
});

test('ending the term overdrawn gives the overdraft ending and a lower money score', () => {
  const r = E.scoreEndOfTerm(fakeState({ grades: 60, wellbeing: 50, social: 50, fitness: 50, money: -100 }));
  assertEqual(r.ending, 'overdraft');
  assertEqual(r.moneyScore, 40);
});

test('high grades with little social life gives the library ghost ending', () => {
  const r = E.scoreEndOfTerm(fakeState({ grades: 80, wellbeing: 50, social: 20, fitness: 40, money: 100 }, { mark: 75, progress: 100 }));
  assertEqual(r.academic, 78);
  assertEqual(r.ending, 'ghost');
});

test('very low academic performance means a resit', () => {
  const r = E.scoreEndOfTerm(fakeState({ grades: 30, wellbeing: 50, social: 50, fitness: 50, money: 100 }, { mark: 20, progress: 40 }));
  assertEqual(r.academic, 26);
  assertEqual(r.degreeClass, 'Resit');
});

test('coursework mark scales with completion', () => {
  assertEqual(E.courseworkMark(0, 80, 80), 0);
  assertEqual(E.courseworkMark(100, 60, 60), 68);
  assert(E.courseworkMark(50, 60, 60) < E.courseworkMark(100, 60, 60));
});

test('moneyScore is clamped between 0 and 100', () => {
  assertEqual(E.moneyScore(1000), 100);
  assertEqual(E.moneyScore(0), 60);
  assertEqual(E.moneyScore(-500), 0);
});

test('every ending has a title and description', () => {
  for (const [id, info] of Object.entries(E.ENDINGS)) {
    assert(info.title && info.text, `ending ${id} incomplete`);
  }
});

/* ------------------------------------------------------------------ */
group('Save and load');

test('serialise then deserialise round-trips a game in progress', () => {
  const { state } = playTerm('save-me', 9, { termWeeks: 2 });
  const copy = E.deserialize(E.serialize(state));
  assertEqual(E.serialize(copy), E.serialize(state));
});

test('a loaded game continues exactly as the original would', () => {
  let s = E.newGame({ seed: 'continue' });
  s = E.performActivity(s, 'lecture').state;
  const loaded = E.deserialize(E.serialize(s));
  const a = E.performActivity(s, 'rest').state;
  const b = E.performActivity(loaded, 'rest').state;
  assertEqual(E.serialize(a), E.serialize(b));
});

test('broken or incompatible saves are rejected with a clear error', () => {
  assertThrows(() => E.deserialize('not json'));
  assertThrows(() => E.deserialize('{}'));
  const s = E.newGame({ seed: 'x' });
  s.version = 999;
  assertThrows(() => E.deserialize(JSON.stringify(s)));
});

test('out-of-range stats in a save are clamped on load', () => {
  const s = E.newGame({ seed: 'x' });
  s.stats.energy = 9999;
  assertEqual(E.deserialize(JSON.stringify(s)).stats.energy, 100);
});

/* ------------------------------------------------------------------ */
group('Content integrity');

test('every activity belongs to a real location and has valid slots and stats', () => {
  for (const a of E.ACTIVITIES) {
    assert(E.LOCATION_MAP[a.location], `${a.id}: unknown location ${a.location}`);
    assert(a.slots.length && a.slots.every((sl) => E.SLOTS.includes(sl)), `${a.id}: bad slots`);
    for (const k of Object.keys(a.effects)) assert(E.STAT_KEYS.includes(k), `${a.id}: unknown stat ${k}`);
  }
});

test('every location has at least two activities, and home always offers a free rest', () => {
  for (const l of E.LOCATIONS) {
    assert(E.ACTIVITIES.filter((a) => a.location === l.id).length >= 2, `${l.id} has too few activities`);
  }
  const s = calmState();
  s.stats.energy = 0;
  s.stats.money = -500;
  assert(E.canDo(s, 'rest').ok, 'rest must never be blocked');
});

/* ------------------------------------------------------------------ */
/* Render results                                                       */

const failed = results.filter((r) => !r.ok);
const summary = document.getElementById('summary');
summary.textContent = failed.length
  ? `${failed.length} of ${results.length} tests failed`
  : `All ${results.length} tests passed`;
summary.className = `summary ${failed.length ? 'fail' : 'pass'}`;

const container = document.getElementById('results');
const groups = [...new Set(results.map((r) => r.group))];
container.innerHTML = groups.map((g) => {
  const items = results.filter((r) => r.group === g).map((r) => `
    <li class="${r.ok ? 'pass' : 'fail'}">
      <span class="status">${r.ok ? '✓ PASS' : '✗ FAIL'}</span>${r.name.replace(/</g, '&lt;')}
      ${r.ok ? '' : `<pre>${r.error.replace(/</g, '&lt;')}</pre>`}
    </li>`).join('');
  return `<h2 class="group">${g}</h2><ol>${items}</ol>`;
}).join('');

// Handy for automated checks.
window.testResults = { total: results.length, failed: failed.length, results };
document.title = `${failed.length ? '✗' : '✓'} ${document.title}`;
