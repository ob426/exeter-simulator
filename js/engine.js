/**
 * Exeter Simulator: game engine.
 *
 * Pure game logic only: no DOM access, no localStorage, no timers.
 * Every public function takes a state object and returns a new one
 * (the input is never mutated), so the engine is easy to test and
 * every playthrough is reproducible from its seed.
 */

export const SAVE_VERSION = 1;

export const STAT_KEYS = ['energy', 'wellbeing', 'money', 'grades', 'social', 'fitness'];

export const STAT_LABELS = {
  energy: 'Energy',
  wellbeing: 'Wellbeing',
  money: 'Money',
  grades: 'Grades',
  social: 'Social',
  fitness: 'Fitness',
};

/** Inclusive [min, max] for every stat. Money can go into an overdraft. */
export const STAT_BOUNDS = {
  energy: [0, 100],
  wellbeing: [0, 100],
  money: [-500, 5000],
  grades: [0, 100],
  social: [0, 100],
  fitness: [0, 100],
};

export const SLOTS = ['day', 'evening'];
export const SLOT_LABELS = { day: 'Daytime', evening: 'Evening' };
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const RENT = 100;          // charged at the end of every Sunday
export const LIVING_COST = 7;     // daily food and bits
export const GROCERY_LIVING_COST = 3;
export const BASE_SLEEP = 28;     // energy regained overnight
/** Nightly pull of wellbeing, social and fitness back towards 50 (habits fade). */
export const HOMEOSTASIS = 0.08;
/** Nightly forgetting: a small share of grades above 30 fades without review. */
export const FORGETTING = 0.03;

export const START_STATS = {
  energy: 80,
  wellbeing: 60,
  money: 400,
  grades: 35,
  social: 30,
  fitness: 45,
};

/* ------------------------------------------------------------------ */
/* Seeded random numbers                                               */
/* ------------------------------------------------------------------ */

/** FNV-1a: turns any string into a 32-bit unsigned seed. */
export function hashSeed(input) {
  const str = String(input);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Mulberry32 step. The generator's whole state is one 32-bit integer
 * held on `holder.rng`, so it serialises with the rest of the game.
 */
export function rngNext(holder) {
  holder.rng = (holder.rng + 0x6d2b79f5) >>> 0;
  let t = holder.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Convenience wrapper: returns a function producing numbers in [0, 1). */
export function createRng(seed) {
  const holder = { rng: typeof seed === 'number' ? seed >>> 0 : hashSeed(seed) };
  return () => rngNext(holder);
}

/** The seed string used by "daily seed" mode, e.g. "daily-2026-12-18". */
export function dailySeed(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `daily-${y}-${m}-${d}`;
}

/* ------------------------------------------------------------------ */
/* World data                                                           */
/* ------------------------------------------------------------------ */

export const LOCATIONS = [
  { id: 'campus', name: 'Campus & library', short: 'Campus', icon: '📚', x: 330, y: 108,
    blurb: 'Lecture theatres up the hill, seminar rooms and a library that never quite closes.' },
  { id: 'station', name: 'Railway station', short: 'Station', icon: '🚆', x: 168, y: 222,
    blurb: 'Trains down the Exe estuary to the coast. Exmouth is about half an hour away.' },
  { id: 'northernhay', name: 'Northernhay Gardens', short: 'Northernhay', icon: '🌳', x: 392, y: 236,
    blurb: 'Leafy gardens tucked against the old Roman and medieval city wall.' },
  { id: 'pool', name: 'Swimming pool', short: 'Pool', icon: '🏊', x: 612, y: 178,
    blurb: 'Lane swimming, a friendly swim club and the faint smell of chlorine.' },
  { id: 'highstreet', name: 'High Street', short: 'High St', icon: '🛍️', x: 492, y: 292,
    blurb: 'Shops, cafés and the place to be on a night out.' },
  { id: 'green', name: 'Cathedral Green', short: 'Cathedral', icon: '⛪', x: 478, y: 378,
    blurb: 'A wide lawn in front of the cathedral. Perfect for picnics and people-watching.' },
  { id: 'home', name: 'Your student house', short: 'Home', icon: '🏠', x: 660, y: 392,
    blurb: 'Questionable carpet, brilliant housemates and your own bed.' },
  { id: 'quay', name: 'The Quay', short: 'Quay', icon: '⛵', x: 384, y: 470,
    blurb: 'Historic warehouses, the river, a canal path and cafés by the water.' },
];

export const LOCATION_MAP = Object.fromEntries(LOCATIONS.map((l) => [l.id, l]));

/**
 * Activities. `effects` are the base stat changes; `coursework` is base
 * progress towards the term's coursework (0-100). Tags drive the
 * modifiers, the wellbeing model, the tips and the achievements.
 */
export const ACTIVITIES = [
  // Campus
  { id: 'lecture', location: 'campus', name: 'Attend lectures', slots: ['day'], weekdaysOnly: true,
    tags: ['study', 'social'], effects: { energy: -10, grades: 4, social: 2 }, coursework: 3,
    desc: 'Show up, take notes and say hello to your coursemates.' },
  { id: 'study', location: 'campus', name: 'Focused library session', slots: ['day', 'evening'],
    tags: ['study'], effects: { energy: -14, grades: 6, wellbeing: -1 }, coursework: 12,
    desc: 'Phone in the locker, headphones on, chapter by chapter.' },
  { id: 'groupstudy', location: 'campus', name: 'Group study: quiz each other', slots: ['day', 'evening'],
    tags: ['study', 'social'], effects: { energy: -12, grades: 4, social: 5 }, coursework: 8,
    desc: 'Flashcards and friendly competition in a booked study room.' },
  { id: 'cram', location: 'campus', name: 'All-night cram', slots: ['evening'],
    tags: ['study', 'cram'], effects: { energy: -25, grades: 8, wellbeing: -5 }, coursework: 20,
    sleepPenalty: 25, desc: 'Big progress tonight. Tomorrow-you may disagree.' },

  // Pool
  { id: 'swim', location: 'pool', name: 'Swim lengths', slots: ['day', 'evening'],
    tags: ['exercise', 'swim'], effects: { energy: -12, fitness: 6, wellbeing: 5, money: -4 },
    desc: 'Forty lengths of front crawl and a clear head afterwards.' },
  { id: 'swimclub', location: 'pool', name: 'Swim club training', slots: ['evening'],
    tags: ['exercise', 'swim', 'social'], effects: { energy: -18, fitness: 9, social: 5, wellbeing: 4, money: -5 },
    desc: 'Interval sets, a lane full of friends and a post-training snack.' },
  { id: 'swimteach', location: 'pool', name: "Shift teaching kids' swimming", slots: ['day'],
    tags: ['work'], effects: { energy: -12, money: 40, wellbeing: 2, fitness: 1 },
    desc: 'Paid poolside work helping beginners find their confidence.' },

  // Quay
  { id: 'quaywalk', location: 'quay', name: 'Stroll along the Quay', slots: ['day', 'evening'],
    tags: ['exercise', 'outdoor', 'light'], effects: { energy: -4, wellbeing: 5, fitness: 2 },
    desc: 'Riverside air and a wander past the old warehouses.' },
  { id: 'quaycoffee', location: 'quay', name: 'Coffee by the river with friends', slots: ['day'],
    tags: ['social', 'outdoor'], effects: { energy: 2, social: 7, wellbeing: 3, money: -6 },
    desc: 'Flat whites and gossip on the waterfront.' },
  { id: 'kayak', location: 'quay', name: 'Hire a kayak on the canal', slots: ['day'],
    tags: ['exercise', 'outdoor', 'social'], effects: { energy: -14, fitness: 7, wellbeing: 6, social: 3, money: -15 },
    desc: 'Paddle down the canal with a friend. Try not to capsize.' },

  // Cathedral Green
  { id: 'picnic', location: 'green', name: 'Picnic on the Cathedral Green', slots: ['day'],
    tags: ['social', 'outdoor'], effects: { energy: -2, social: 7, wellbeing: 4, money: -5 },
    desc: 'Meal-deal feast on the grass with your housemates.' },
  { id: 'greenread', location: 'green', name: 'Read on a bench by the cathedral', slots: ['day'],
    tags: ['study', 'outdoor'], effects: { energy: -6, grades: 3, wellbeing: 3 }, coursework: 5,
    desc: 'Set reading with a view of the old stonework.' },
  { id: 'sketch', location: 'green', name: 'Sketch the old buildings', slots: ['day', 'evening'],
    tags: ['outdoor', 'creative'], effects: { energy: -3, wellbeing: 6 },
    desc: 'Pencil, sketchbook and no deadline at all.' },

  // High Street
  { id: 'cafeshift', location: 'highstreet', name: 'Café shift on the high street', slots: ['day', 'evening'],
    tags: ['work'], effects: { energy: -16, money: 48, wellbeing: -2, social: 2 },
    desc: 'Pull espresso shots, remember regulars, earn rent money.' },
  { id: 'foodshop', location: 'highstreet', name: 'Big food shop', slots: ['day', 'evening'],
    tags: ['errand'], effects: { energy: -3, money: -20, wellbeing: 3 }, groceries: 5,
    desc: 'Batch-cook supplies: cheaper living costs for the next five days.' },
  { id: 'nightout', location: 'highstreet', name: 'Night out in town', slots: ['evening'],
    tags: ['social', 'nightout'], effects: { energy: -15, social: 12, wellbeing: 5, money: -25 },
    sleepPenalty: 15, desc: 'Dancing, chips on the way home and a very late night.' },

  // Northernhay Gardens
  { id: 'gardenwalk', location: 'northernhay', name: 'Walk through the gardens', slots: ['day', 'evening'],
    tags: ['exercise', 'outdoor', 'light'], effects: { energy: -3, wellbeing: 6, fitness: 2 },
    desc: 'A slow loop under the trees beside the old wall.' },
  { id: 'wallrun', location: 'northernhay', name: 'Run a loop of the city wall', slots: ['day', 'evening'],
    tags: ['exercise', 'outdoor'], effects: { energy: -15, fitness: 8, wellbeing: 5 },
    desc: 'About two miles of history at a steady jog.' },

  // Station
  { id: 'exmouth', location: 'station', name: 'Train to Exmouth for a beach day', slots: ['day'],
    tags: ['outdoor', 'social', 'trip', 'exercise'], effects: { energy: -10, wellbeing: 12, social: 5, fitness: 3, money: -14 },
    desc: 'Estuary views from the train, then sand, sea and ice cream.' },
  { id: 'seaswim', location: 'station', name: 'Train to the coast for a sea swim', slots: ['day'],
    tags: ['outdoor', 'exercise', 'swim', 'trip'], effects: { energy: -16, wellbeing: 10, fitness: 8, money: -12 },
    desc: 'Bracing, brilliant, and you will talk about it all week.' },

  // Home
  { id: 'rest', location: 'home', name: 'Rest and recharge', slots: ['day', 'evening'],
    tags: ['rest'], effects: { energy: 15, wellbeing: 2 },
    desc: 'Sofa, blanket, a cup of tea. No guilt allowed.' },
  { id: 'homestudy', location: 'home', name: 'Study at your desk', slots: ['day', 'evening'],
    tags: ['study'], effects: { energy: -12, grades: 5 }, coursework: 10,
    desc: 'Free, quiet-ish and only slightly distracted by the fridge.' },
  { id: 'callhome', location: 'home', name: 'Video call with family', slots: ['day', 'evening'],
    tags: ['social'], effects: { wellbeing: 5, social: 3 },
    desc: 'Catch up, get reassured and see the dog on camera.' },
  { id: 'cook', location: 'home', name: 'Cook dinner with housemates', slots: ['evening'],
    tags: ['social'], effects: { energy: 4, social: 6, wellbeing: 3, money: -4 },
    desc: 'One giant pasta bake, four forks.' },
  { id: 'earlynight', location: 'home', name: 'Early night', slots: ['evening'],
    tags: ['rest', 'sleep'], effects: { wellbeing: 2 }, sleepBonus: 18,
    desc: 'Screens off by ten. Tomorrow-you says thank you.' },
];

export const ACTIVITY_MAP = Object.fromEntries(ACTIVITIES.map((a) => [a.id, a]));

/** Daily random events. `weight` is relative likelihood. */
export const EVENTS = [
  { id: 'none', weight: 9 },
  { id: 'rain', weight: 4, icon: '🌧️', name: 'Classic Devon drizzle',
    text: 'Outdoor plans are a bit soggier today.' },
  { id: 'sunny', weight: 2, icon: '☀️', name: 'Surprise sunshine',
    text: 'Outdoor activities feel extra good today.' },
  { id: 'deadline', weight: 2, icon: '⏰', name: 'Deadline crunch',
    text: 'A seminar task was moved forward. Study counts for more, but stress nibbles at you.',
    immediate: { wellbeing: -4 } },
  { id: 'birthday', weight: 2, icon: '🎂', name: "A friend's birthday",
    text: 'Social plans give a bigger boost today. Missing out will sting a little.' },
  { id: 'strike', weight: 1, icon: '🚫', name: 'Train strike',
    text: 'No trains today, so the station is closed.' },
  { id: 'pizza', weight: 1, icon: '🍕', name: 'Free pizza on campus',
    text: 'A society is giving out pizza. Campus activities restore a little energy.' },
  { id: 'extrashift', weight: 2, icon: '💷', name: 'Short-staffed shifts',
    text: 'Paid work pays 50% more today.' },
  { id: 'flu', weight: 1, icon: '🤧', name: 'Sniffles going round',
    text: 'You wake up bunged up and low on energy.', immediate: { energy: -15 } },
  { id: 'parcel', weight: 1, icon: '📦', name: 'Care package from home',
    text: 'Biscuits, socks and a tenner tucked in a card.', immediate: { money: 10, wellbeing: 5 } },
];

export const EVENT_MAP = Object.fromEntries(EVENTS.map((e) => [e.id, e]));

/**
 * "Did you know?" tips. Deliberately general: no invented figures,
 * just the broad direction of well-established findings.
 */
export const TIPS = {
  sleep: { text: 'Sleep helps the brain consolidate what you learned during the day, so a good night can be worth more than an extra late-night hour.',
    source: 'Sleep and memory consolidation research' },
  spacing: { text: 'Spreading study over several shorter sessions tends to beat one long cram for long-term recall.',
    source: 'Spacing effect research in cognitive psychology' },
  fatigue: { text: 'When you are very tired, attention and working memory dip, so the same hour of study achieves less.',
    source: 'Research on fatigue and cognitive performance' },
  exercise: { text: 'Regular physical activity is consistently linked with better mood and lower stress.',
    source: 'Exercise and mental health research' },
  social: { text: 'Feeling connected to other people is one of the most reliable predictors of wellbeing.',
    source: 'Social connection and wellbeing research' },
  nature: { text: 'Time in green and blue spaces, such as parks, rivers and the coast, is associated with feeling restored.',
    source: 'Environmental psychology research on restorative environments' },
  retrieval: { text: 'Testing yourself (retrieval practice) usually strengthens memory more than re-reading your notes.',
    source: 'Retrieval practice research' },
  money: { text: 'Money worries can take up mental bandwidth and make other tasks feel harder.',
    source: 'Research on financial stress and cognition' },
  rest: { text: 'Rest is not wasted time: recovery helps sustain motivation and performance over a long term.',
    source: 'Occupational psychology research on recovery' },
  forgetting: { text: 'Without review, newly learned material fades fastest in the first few days.',
    source: 'Research on the forgetting curve' },
};

export const ACHIEVEMENTS = [
  { id: 'firstday', icon: '🌅', name: 'Fresh start', desc: 'Finish your first day.' },
  { id: 'beach', icon: '🏖️', name: 'Beside the seaside', desc: 'Take the train to Exmouth.' },
  { id: 'seaswim', icon: '🌊', name: 'Open-water convert', desc: 'Go for a sea swim.' },
  { id: 'rainswim', icon: '☔', name: 'Already wet', desc: 'Swim on a rainy day.' },
  { id: 'squad', icon: '🏅', name: 'Squad goals', desc: 'Train with the swim club three times.' },
  { id: 'earlybird', icon: '😴', name: 'Sleep scientist', desc: 'Have three early nights.' },
  { id: 'nightowl', icon: '🦉', name: 'Night owl', desc: 'Pull an all-night cram.' },
  { id: 'explorer', icon: '🧭', name: 'Explorer', desc: 'Visit every place on the map.' },
  { id: 'balanced', icon: '⚖️', name: 'Balanced', desc: 'Grades, wellbeing, social and fitness all at 60 or more at once.' },
  { id: 'birthday', icon: '🎉', name: 'Good friend', desc: "Do something social on a friend's birthday." },
  { id: 'fumes', icon: '🪙', name: 'Running on fumes', desc: 'Pay rent and be left with less than £20.' },
  { id: 'saver', icon: '🐷', name: 'Rainy-day fund', desc: 'Have £500 or more in the bank.' },
  { id: 'coursework', icon: '📝', name: 'Handed in', desc: 'Submit the coursework fully finished.' },
  { id: 'first', icon: '🎓', name: 'First-class term', desc: 'Finish the term on track for a First.' },
];

export const ACHIEVEMENT_MAP = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

export const ENDINGS = {
  burnout: { title: 'Running on Empty', icon: '🕯️',
    text: 'You pushed through, but your wellbeing paid the price. Next term: more sleep, more swims, more friends, fewer 3am library sessions.' },
  overdraft: { title: 'The Overdraft Odyssey', icon: '💸',
    text: 'It was a brilliant term, if your bank statement is not part of the story. A few more shifts and a big food shop or two would help next time.' },
  balanced: { title: 'The Well-Rounded Student', icon: '🌟',
    text: 'Strong grades, good friends, regular exercise and money in the bank. You treated wellbeing as part of the work, not a reward for finishing it.' },
  ghost: { title: 'The Library Ghost', icon: '👻',
    text: 'Your grades are excellent and the library staff know your name. Your housemates, less so. The research says connection matters too.' },
  butterfly: { title: 'The Social Butterfly', icon: '🦋',
    text: 'Everybody on the high street knows you, and you have had a wonderful time. Your reading list has been rather lonely.' },
  swimmer: { title: 'Lane One Legend', icon: '🏊',
    text: 'You have become a fixture at the pool and your fitness shows it. The swim club wants you as captain.' },
  explorer: { title: 'The Devon Explorer', icon: '🧭',
    text: 'From the Quay to the coast, you made the most of the city. You know Exeter better than most people who have lived here for years.' },
  survivor: { title: 'Survived the Term', icon: '🎒',
    text: 'Some highs, some lows, and you made it to the holidays. Solid foundations to build on next term.' },
};

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

export function clampStat(key, value) {
  const [lo, hi] = STAT_BOUNDS[key];
  return Math.min(hi, Math.max(lo, Math.round(value)));
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function applyEffects(state, effects) {
  for (const [key, delta] of Object.entries(effects)) {
    if (!(key in state.stats) || !delta) continue;
    state.stats[key] = clampStat(key, state.stats[key] + delta);
  }
}

function pickWeighted(state, list) {
  const total = list.reduce((sum, item) => sum + item.weight, 0);
  let r = rngNext(state) * total;
  for (const item of list) {
    r -= item.weight;
    if (r < 0) return item;
  }
  return list[list.length - 1];
}

export function weekdayIndex(day) {
  return (day - 1) % 7;
}

export function weekdayName(day) {
  return WEEKDAYS[weekdayIndex(day)];
}

export function isWeekend(day) {
  return weekdayIndex(day) >= 5;
}

export function weekNumber(day) {
  return Math.floor((day - 1) / 7) + 1;
}

export function currentEvent(state) {
  return EVENT_MAP[state.event] || EVENT_MAP.none;
}

/** Goal targets scale with term length so the short mode stays fair. */
export function goalsFor(state) {
  const swimTarget = state.termWeeks + 1;
  return [
    { id: 'coursework', name: 'Hand in finished coursework',
      progress: Math.min(100, Math.round(state.coursework.progress)), target: 100,
      done: state.coursework.submitted && state.coursework.progress >= 100,
      failed: state.coursework.submitted && state.coursework.progress < 100,
      detail: state.coursework.submitted ? 'Submitted' : `Due end of day ${state.coursework.dueDay}` },
    { id: 'swims', name: `Swim ${swimTarget} times`, progress: Math.min(swimTarget, state.counters.swims),
      target: swimTarget, done: state.counters.swims >= swimTarget, failed: false, detail: 'Pool, club or sea' },
    { id: 'explore', name: 'Visit every place on the map', progress: state.visited.length,
      target: LOCATIONS.length, done: state.visited.length >= LOCATIONS.length, failed: false, detail: 'Including a trip' },
    { id: 'solvent', name: 'Never go overdrawn', progress: state.flags.everOverdrawn ? 0 : 1, target: 1,
      done: state.finished && !state.flags.everOverdrawn, failed: state.flags.everOverdrawn,
      detail: `Rent is £${RENT} every Sunday` },
  ];
}

/* ------------------------------------------------------------------ */
/* Game creation                                                        */
/* ------------------------------------------------------------------ */

export function newGame({ seed = 'exeter', termWeeks = 4, mode = 'custom' } = {}) {
  const weeks = termWeeks === 2 ? 2 : 4;
  const termDays = weeks * 7;
  const state = {
    version: SAVE_VERSION,
    seed: String(seed),
    mode,
    termWeeks: weeks,
    termDays,
    rng: hashSeed(seed),
    day: 1,
    slot: 0,
    stats: { ...START_STATS },
    event: 'none',
    today: freshToday(),
    coursework: { progress: 0, dueDay: termDays - 2, submitted: false, mark: null },
    counters: { swims: 0, swimclub: 0, earlynights: 0, studySessions: 0, shifts: 0, trips: 0 },
    lastStudyDay: 0,
    lastExerciseDay: 0,
    lastSocialDay: 0,
    groceryDays: 0,
    poorSleep: false,
    visited: [],
    achievements: [],
    tipsSeen: [],
    flags: { everOverdrawn: false },
    history: [{ day: 0, ...START_STATS }],
    log: [],
    finished: false,
  };
  rollEvent(state, []);
  return state;
}

function freshToday() {
  return { activities: [], tags: [], studyCount: 0, sleepBonus: 0, sleepPenalty: 0, minEnergy: 100 };
}

function rollEvent(state, messages) {
  // The day before the coursework is due is always a crunch.
  let ev;
  if (state.day === state.coursework.dueDay - 1 && !state.coursework.submitted) {
    ev = EVENT_MAP.deadline;
  } else {
    ev = pickWeighted(state, EVENTS);
  }
  state.event = ev.id;
  if (ev.id !== 'none') {
    messages.push({ type: 'event', day: state.day, text: `${ev.icon} ${ev.name}: ${ev.text}` });
    if (ev.immediate) applyEffects(state, ev.immediate);
  }
}

/* ------------------------------------------------------------------ */
/* Rules                                                                */
/* ------------------------------------------------------------------ */

const STUDY_DIMINISHING = [1, 0.6, 0.35, 0.2];

/**
 * Deterministic effect calculation for an activity in the current
 * state, including every modifier. Used for both the preview shown on
 * buttons and the real outcome (which then adds a small random bonus).
 */
export function computeEffects(state, activityId) {
  const act = ACTIVITY_MAP[activityId];
  if (!act) throw new Error(`Unknown activity: ${activityId}`);
  const ev = currentEvent(state);
  const effects = { ...act.effects };
  let coursework = act.coursework || 0;
  const notes = [];
  const has = (tag) => act.tags.includes(tag);

  if (has('study')) {
    let mult = STUDY_DIMINISHING[Math.min(state.today.studyCount, STUDY_DIMINISHING.length - 1)];
    if (state.today.studyCount > 0) notes.push('diminishing returns');
    if (state.stats.energy < 25) { mult *= 0.5; notes.push('too tired to focus'); }
    if (state.poorSleep) { mult *= 0.75; notes.push('short on sleep'); }
    if (ev.id === 'deadline') { mult *= 1.5; notes.push('deadline focus'); }
    // Each extra grade point is harder to earn than the last.
    const ceiling = Math.max(0.2, 1.15 - state.stats.grades / 90);
    const pace = 4 / state.termWeeks;
    effects.grades = Math.round((effects.grades || 0) * mult * ceiling * pace);
    coursework = Math.round(coursework * mult * pace);
  }
  if (has('outdoor') && ev.id === 'rain') {
    effects.wellbeing = (effects.wellbeing || 0) - 4;
    notes.push('rain');
  }
  if (has('outdoor') && ev.id === 'sunny') {
    effects.wellbeing = (effects.wellbeing || 0) + 4;
    notes.push('sunshine');
  }
  if (has('social') && ev.id === 'birthday') {
    effects.social = Math.round((effects.social || 0) * 1.5) + 2;
    effects.wellbeing = (effects.wellbeing || 0) + 2;
    notes.push('birthday boost');
  }
  if (has('work') && ev.id === 'extrashift') {
    effects.money = Math.round(effects.money * 1.5);
    notes.push('extra pay');
  }
  if (act.location === 'campus' && ev.id === 'pizza') {
    effects.energy = (effects.energy || 0) + 8;
    notes.push('free pizza');
  }
  if (state.coursework.submitted) coursework = 0;
  return { effects, coursework, notes };
}

/** Whether an activity can be chosen right now, with a reason if not. */
export function canDo(state, activityId) {
  const act = ACTIVITY_MAP[activityId];
  if (!act) return { ok: false, reason: 'Unknown activity' };
  if (state.finished) return { ok: false, reason: 'The term is over' };
  const slot = SLOTS[state.slot];
  if (!act.slots.includes(slot)) {
    return { ok: false, reason: act.slots.includes('day') ? 'Daytime only' : 'Evenings only' };
  }
  if (act.weekdaysOnly && isWeekend(state.day)) return { ok: false, reason: 'No lectures at the weekend' };
  if (act.location === 'station' && state.event === 'strike') return { ok: false, reason: 'Train strike today' };
  const { effects } = computeEffects(state, activityId);
  if ((effects.energy || 0) < 0 && state.stats.energy + effects.energy < 0) {
    return { ok: false, reason: 'Too tired' };
  }
  if ((effects.money || 0) < 0 && state.stats.money + effects.money < STAT_BOUNDS.money[0]) {
    return { ok: false, reason: 'Card declined' };
  }
  return { ok: true, reason: '' };
}

export function availableActivities(state, locationId) {
  return ACTIVITIES.filter((a) => a.location === locationId).map((a) => ({
    activity: a,
    ...canDo(state, a.id),
    preview: computeEffects(state, a.id),
  }));
}

function pickTip(state, act) {
  const has = (tag) => act.tags.includes(tag);
  if (has('cram')) return 'sleep';
  if (has('study') && state.stats.energy < 25) return 'fatigue';
  if (has('study') && state.today.studyCount >= 2) return 'spacing';
  if (act.id === 'groupstudy') return 'retrieval';
  if (act.id === 'earlynight') return 'sleep';
  if (has('rest')) return 'rest';
  if (state.stats.money < 0) return 'money';
  if (has('outdoor') && has('exercise')) return state.counters.trips % 2 ? 'exercise' : 'nature';
  if (has('outdoor')) return 'nature';
  if (has('exercise')) return 'exercise';
  if (has('social')) return 'social';
  return null;
}

function unlock(state, id, messages) {
  if (state.achievements.some((a) => a.id === id)) return;
  state.achievements.push({ id, day: state.day });
  const a = ACHIEVEMENT_MAP[id];
  messages.push({ type: 'achievement', id, text: `${a.icon} Achievement unlocked: ${a.name}` });
}

function checkStatAchievements(state, messages) {
  const s = state.stats;
  if (s.grades >= 60 && s.wellbeing >= 60 && s.social >= 60 && s.fitness >= 60) unlock(state, 'balanced', messages);
  if (s.money >= 500) unlock(state, 'saver', messages);
  if (state.visited.length >= LOCATIONS.length) unlock(state, 'explorer', messages);
}

/**
 * Perform an activity in the current slot. Returns
 * `{ state, messages, tip, outcome }` and never mutates the input.
 * Throws if the activity is not currently allowed.
 */
export function performActivity(prev, activityId) {
  const check = canDo(prev, activityId);
  if (!check.ok) throw new Error(`Cannot do ${activityId}: ${check.reason}`);
  const state = clone(prev);
  const act = ACTIVITY_MAP[activityId];
  const messages = [];
  const { effects, coursework } = computeEffects(state, activityId);
  const has = (tag) => act.tags.includes(tag);
  const before = { ...state.stats };

  // A little seeded luck keeps runs varied but reproducible.
  const roll = rngNext(state);
  let flourish = null;
  if (has('swim') && roll < 0.18) {
    effects.fitness = (effects.fitness || 0) + 3;
    flourish = 'A new personal best! 🥇';
  } else if (has('work') && roll < 0.25) {
    effects.money = (effects.money || 0) + 8;
    flourish = 'Generous tips today (+£8).';
  } else if (has('study') && roll < 0.12) {
    effects.grades = (effects.grades || 0) + 2;
    flourish = 'A eureka moment: it finally clicks!';
  } else if (has('social') && roll < 0.15) {
    effects.social = (effects.social || 0) + 3;
    flourish = 'You made a new friend.';
  }

  applyEffects(state, effects);
  if (coursework > 0) {
    state.coursework.progress = Math.min(100, state.coursework.progress + coursework);
  }

  // Bookkeeping
  const t = state.today;
  t.activities.push(activityId);
  for (const tag of act.tags) if (!t.tags.includes(tag)) t.tags.push(tag);
  if (has('study')) { t.studyCount += 1; state.counters.studySessions += 1; state.lastStudyDay = state.day; }
  if (has('exercise')) state.lastExerciseDay = state.day;
  if (has('social')) state.lastSocialDay = state.day;
  if (has('swim')) state.counters.swims += 1;
  if (has('work')) state.counters.shifts += 1;
  if (has('trip')) state.counters.trips += 1;
  if (activityId === 'swimclub') state.counters.swimclub += 1;
  if (activityId === 'earlynight') state.counters.earlynights += 1;
  if (act.sleepBonus) t.sleepBonus += act.sleepBonus;
  if (act.sleepPenalty) t.sleepPenalty += act.sleepPenalty;
  if (act.groceries) state.groceryDays = act.groceries;
  t.minEnergy = Math.min(t.minEnergy, state.stats.energy);
  if (!state.visited.includes(act.location)) state.visited.push(act.location);
  if (state.stats.money < 0) state.flags.everOverdrawn = true;

  const delta = {};
  for (const k of STAT_KEYS) if (state.stats[k] !== before[k]) delta[k] = state.stats[k] - before[k];
  const outcome = { activityId, delta, coursework, flourish };
  messages.push({ type: 'action', text: describeAction(state, act, delta, coursework), activityId });
  if (flourish) messages.push({ type: 'good', text: flourish });

  // Achievements tied to the action itself
  if (activityId === 'exmouth') unlock(state, 'beach', messages);
  if (activityId === 'seaswim') unlock(state, 'seaswim', messages);
  if (has('swim') && state.event === 'rain') unlock(state, 'rainswim', messages);
  if (state.counters.swimclub >= 3) unlock(state, 'squad', messages);
  if (state.counters.earlynights >= 3) unlock(state, 'earlybird', messages);
  if (activityId === 'cram') unlock(state, 'nightowl', messages);
  if (has('social') && state.event === 'birthday') unlock(state, 'birthday', messages);
  checkStatAchievements(state, messages);

  const tip = pickTip(state, act);
  if (tip && !state.tipsSeen.includes(tip)) state.tipsSeen.push(tip);

  // Advance time
  if (state.slot === 0) {
    state.slot = 1;
  } else {
    endDay(state, messages);
  }

  state.log = [...messages.map((m) => ({ ...m, day: m.day ?? prev.day })).reverse(), ...state.log].slice(0, 60);
  return { state, messages, tip, outcome };
}

function describeAction(state, act, delta, coursework) {
  const parts = Object.entries(delta).map(([k, v]) => {
    const sign = v > 0 ? '+' : '−';
    return k === 'money' ? `${sign}£${Math.abs(v)}` : `${sign}${Math.abs(v)} ${STAT_LABELS[k]}`;
  });
  if (coursework > 0) parts.push(`+${coursework}% coursework`);
  return `${act.name}${parts.length ? ` (${parts.join(', ')})` : ''}.`;
}

/**
 * Overnight: sleep, living costs, the wellbeing model, rent, the
 * coursework deadline, then the next day's event. Mutates `state`;
 * only called on a fresh clone inside performActivity.
 */
function endDay(state, messages) {
  const t = state.today;
  const day = state.day;
  const s = state.stats;

  // Sleep
  const sleep = BASE_SLEEP + t.sleepBonus - t.sleepPenalty;
  state.poorSleep = t.sleepPenalty > 0;
  applyEffects(state, { energy: sleep });
  if (state.poorSleep) messages.push({ type: 'bad', text: 'A short night: studying will be harder tomorrow.' });
  if (t.sleepBonus > 0) messages.push({ type: 'good', text: 'A proper night of sleep. You wake up refreshed.' });

  // Living costs
  const living = state.groceryDays > 0 ? GROCERY_LIVING_COST : LIVING_COST;
  if (state.groceryDays > 0) state.groceryDays -= 1;
  applyEffects(state, { money: -living });

  // Wellbeing model: movement, connection, fatigue and money worries.
  const drift = { wellbeing: 0, social: 0, fitness: 0, grades: 0 };
  if (t.tags.includes('exercise')) drift.wellbeing += 3;
  if (day - state.lastSocialDay >= 3) {
    drift.wellbeing -= 4;
    drift.social -= 2;
    messages.push({ type: 'bad', text: 'You have not seen friends for a few days and feel a bit flat.' });
  }
  if (day - state.lastExerciseDay >= 4) {
    drift.wellbeing -= 3;
    drift.fitness -= 2;
  } else if (!t.tags.includes('exercise')) {
    drift.fitness -= 1;
  }
  if (t.minEnergy < 15) {
    drift.wellbeing -= 3;
    messages.push({ type: 'bad', text: 'You ran yourself ragged today.' });
  }
  if (s.money < 0) drift.wellbeing -= 3;
  if (state.event === 'birthday' && !t.tags.includes('social')) {
    drift.wellbeing -= 4;
    messages.push({ type: 'bad', text: 'You missed the birthday celebrations.' });
  }
  if (state.lastStudyDay > 0 && day - state.lastStudyDay >= 3) drift.grades -= 2;
  // Highs are hard to hold on to: good habits have to be kept up.
  for (const k of ['wellbeing', 'social', 'fitness']) drift[k] -= Math.round((s[k] - 50) * HOMEOSTASIS);
  drift.grades -= Math.max(0, Math.round((s.grades - 30) * FORGETTING));
  applyEffects(state, drift);

  // Rent every Sunday
  if (weekdayIndex(day) === 6) {
    applyEffects(state, { money: -RENT });
    messages.push({ type: 'info', text: `🏠 Rent day: £${RENT} paid to the landlord.` });
    if (state.stats.money >= 0 && state.stats.money < 20) unlock(state, 'fumes', messages);
  }
  if (state.stats.money < 0) state.flags.everOverdrawn = true;

  // Coursework deadline
  if (day === state.coursework.dueDay && !state.coursework.submitted) {
    state.coursework.submitted = true;
    state.coursework.mark = courseworkMark(state.coursework.progress, state.stats.grades, state.stats.wellbeing);
    const complete = state.coursework.progress >= 100;
    messages.push({ type: complete ? 'good' : 'bad',
      text: `📝 Coursework submitted (${Math.round(state.coursework.progress)}% complete). Provisional mark: ${state.coursework.mark}.` });
    if (complete) unlock(state, 'coursework', messages);
  }

  checkStatAchievements(state, messages);
  if (day === 1) unlock(state, 'firstday', messages);

  state.history.push({ day, ...state.stats });

  // Next day
  state.day += 1;
  state.slot = 0;
  state.today = freshToday();
  if (state.day > state.termDays) {
    state.finished = true;
    state.event = 'none';
    const report = scoreEndOfTerm(state);
    if (report.degreeClass === 'First') unlock(state, 'first', messages);
    messages.push({ type: 'info', text: '🎒 The term is over! Time for your report card.' });
  } else {
    if (weekdayIndex(state.day) === 0) {
      messages.push({ type: 'info', day: state.day, text: `📅 Week ${weekNumber(state.day)} begins.` });
    }
    rollEvent(state, messages);
  }
}

/* ------------------------------------------------------------------ */
/* Scoring                                                              */
/* ------------------------------------------------------------------ */

export function courseworkMark(progress, grades, wellbeing) {
  const p = Math.max(0, Math.min(100, progress)) / 100;
  return Math.max(0, Math.min(100, Math.round(p * (35 + grades * 0.45 + wellbeing * 0.1))));
}

export function degreeClassFor(academic) {
  if (academic >= 70) return 'First';
  if (academic >= 60) return '2:1';
  if (academic >= 50) return '2:2';
  if (academic >= 40) return 'Third';
  return 'Resit';
}

export function letterFor(score) {
  if (score >= 80) return 'A';
  if (score >= 65) return 'B';
  if (score >= 50) return 'C';
  if (score >= 35) return 'D';
  return 'E';
}

/** Money on a 0-100 scale: £0 is 60, £200+ is 100, -£300 or less is 0. */
export function moneyScore(money) {
  if (money >= 200) return 100;
  return Math.max(0, Math.round(60 + money / 5));
}

/**
 * The end-of-term report. Pure function of the state, so it can also
 * be shown mid-term as a projection.
 */
export function scoreEndOfTerm(state) {
  const s = state.stats;
  const cwMark = state.coursework.mark ?? courseworkMark(state.coursework.progress, s.grades, s.wellbeing);
  const academic = Math.round(s.grades * 0.6 + cwMark * 0.4);
  const life = Math.round((s.wellbeing + s.social + s.fitness) / 3);
  const money = moneyScore(s.money);
  const overall = Math.round(academic * 0.4 + life * 0.4 + money * 0.2);
  const degreeClass = degreeClassFor(academic);

  let ending;
  if (s.wellbeing < 25) ending = 'burnout';
  else if (s.money < 0) ending = 'overdraft';
  else if (academic >= 60 && s.wellbeing >= 60 && s.social >= 50 && s.fitness >= 50) ending = 'balanced';
  else if (academic >= 65 && s.social < 35) ending = 'ghost';
  else if (s.social >= 75 && academic < 55) ending = 'butterfly';
  else if (s.fitness >= 80) ending = 'swimmer';
  else if (state.visited.length >= LOCATIONS.length && s.wellbeing >= 55) ending = 'explorer';
  else ending = 'survivor';

  return {
    academic,
    courseworkMark: cwMark,
    life,
    moneyScore: money,
    overall,
    degreeClass,
    ending,
    endingInfo: ENDINGS[ending],
    letters: {
      grades: letterFor(s.grades),
      coursework: letterFor(cwMark),
      wellbeing: letterFor(s.wellbeing),
      social: letterFor(s.social),
      fitness: letterFor(s.fitness),
      money: letterFor(money),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Persistence                                                          */
/* ------------------------------------------------------------------ */

export function serialize(state) {
  return JSON.stringify(state);
}

/** Parses and validates a save. Throws a readable error if it is unusable. */
export function deserialize(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('Save data is not valid JSON');
  }
  if (!data || typeof data !== 'object') throw new Error('Save data is empty');
  if (data.version !== SAVE_VERSION) throw new Error('Save is from an incompatible version');
  for (const k of STAT_KEYS) {
    if (typeof data.stats?.[k] !== 'number') throw new Error(`Save is missing the ${k} stat`);
    data.stats[k] = clampStat(k, data.stats[k]);
  }
  if (!Number.isInteger(data.day) || data.day < 1) throw new Error('Save has an invalid day');
  if (typeof data.rng !== 'number') throw new Error('Save has no random state');
  return data;
}
