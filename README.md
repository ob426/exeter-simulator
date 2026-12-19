# Exeter Simulator

A browser game about surviving, and ideally enjoying, one university term in Exeter.

**Play it here: https://ob426.github.io/exeter-simulator/**

![Exeter Simulator: an illustrated map of Exeter with stats, goals and activities](docs/screenshot.jpg)

Each day you choose where to go and what to do: lectures on campus, lengths at the pool, coffee at the Quay, a run round the old city wall, a café shift on the high street or a train down the estuary to Exmouth. Every choice moves six stats: **Energy, Wellbeing, Money, Grades, Social and Fitness**. Rent is due every Sunday, the coursework deadline gets closer, and the weather, train strikes and friends' birthdays keep changing what's worth doing.

At the end of term you get a report card, one of eight endings and a set of achievements to chase next time.

I built it because I wanted something that combined my two subjects. I studied Psychology and I'm now doing an MSc in Human-Centred AI at Exeter, so the game quietly runs on a simple model of student wellbeing taken from the research I've read, wrapped in something that's fun to play for five minutes.

## How to play

1. Choose a term length (2 or 4 weeks) and a seed: random, today's **daily seed**, or your own text.
2. Pick a place on the map (click it, or press <kbd>1</kbd>–<kbd>8</kbd>) and choose an activity. Each day has a **daytime** and an **evening** slot.
3. Every button shows its effects before you commit, including modifiers such as "diminishing returns", "rain" or "birthday boost".
4. Keep an eye on the coursework bar, your bank balance before Sunday, and the four term goals.
5. When the term ends you get your report card. "Replay this seed" lets you try the same term again with a different strategy.

Progress autosaves after every action, and **Save** and **Load** give you a separate manual save slot.

## Design

### Game loop

```
start of day → roll today's event (seeded)
  └─ daytime activity → evening activity
       └─ overnight: sleep, living costs, wellbeing model, rent (Sundays),
                     coursework deadline, achievements, history snapshot
            └─ next day … until the term ends → report card
```

### Engine and UI are separate

- `js/engine.js` is the whole game: data (places, activities, events, tips, achievements, endings), the rules, the seeded RNG, scoring and save validation. It has no DOM access and never mutates its input: `performActivity(state, id)` returns a **new** state plus a list of messages. This makes the engine easy to test and every game replayable.
- `js/ui.js` renders that state and turns clicks and key presses into engine calls. It is the only file that touches the DOM or `localStorage`.
- `js/map.js` builds the illustrated SVG map. It's a stylised impression of the city drawn by hand in SVG paths, not traced from any map product.

Because the button previews call the same `computeEffects` function the engine uses for the real outcome, what you see on a button is what you get (apart from a small, seeded chance of a bonus, such as a personal best at the pool).

### Seeded randomness

All randomness comes from a 32-bit Mulberry32 generator whose state lives in the game state itself (`state.rng`). Seeds are text, hashed with FNV-1a. That means:

- the **daily seed** (`daily-YYYY-MM-DD`) gives everyone the same weather, events and luck that day;
- a saved game resumes exactly where its random sequence left off;
- the tests can replay a whole term and check it comes out byte-for-byte identical.

### The psychology bit

I wanted the mechanics to reflect findings that are broadly well supported, without overstating them. The model is deliberately simple:

| Mechanic | What it reflects |
| --- | --- |
| Each extra study session in one day is worth less (100%, 60%, 35%…) | Spacing effect: spread-out practice beats massed practice |
| Studying when exhausted (low Energy) or after a short night is less effective | Fatigue and sleep loss reduce attention and memory consolidation |
| An early night restores more energy; all-nighters and nights out restore less | Sleep and recovery |
| Exercise and time outdoors lift wellbeing | Exercise and mood; restorative green and blue spaces |
| Going three days without seeing friends lowers wellbeing | Social connection as a predictor of wellbeing |
| Being overdrawn drags on wellbeing | Financial stress uses up mental bandwidth |
| Grades slowly fade without review, and each extra grade point is harder to earn | Forgetting curve; diminishing returns at the top |
| Wellbeing, Social and Fitness drift back towards the middle every night | Habits need maintaining, not just achieving once |

When an activity touches one of these ideas, a **"Did you know?"** card explains it in a sentence and names the general area of research it comes from (for example "Sleep and memory consolidation research"). I kept the tips general on purpose: no made-up percentages or study claims, just the direction of the evidence. The numbers in the game are tuning values for gameplay, not estimates from any paper.

### Accessibility

- Everything works with the keyboard: map pins are focusable buttons, <kbd>1</kbd>–<kbd>8</kbd> jump to a place and move focus to its first available activity, <kbd>?</kbd> opens help and dialogs use the native `<dialog>` element (focus is contained and <kbd>Esc</kbd> closes them).
- Stat bars have `role="meter"` with readable values; goal and achievement states have text, not just icons; locked activities say why ("Evenings only", "Too tired", "Train strike today").
- I picked the palette for strong text contrast in both light and dark mode (it follows `prefers-color-scheme`), and there is a `forced-colors` fallback for high-contrast modes.
- `prefers-reduced-motion` turns off the rain animation, the spinning selection ring and other transitions.
- On narrow screens the layout reflows to a single column with a row of place buttons under the map.

## Tests

Open [`tests.html`](https://ob426.github.io/exeter-simulator/tests.html) to run the engine tests in your browser. It's a small hand-written runner (no framework) with 41 tests, grouped into:

- **Stat bounds**: clamping, and 12 complete randomly played terms checked after every single action.
- **Seeded RNG**: identical sequences from identical seeds, different seeds diverge, uniformity sanity check, and full-term replay determinism.
- **Rent and money**: rent is charged on Sundays only (days 7, 14, 21 and 28 of a full term), overdraft flagging, and the cheaper living costs after a food shop.
- **Rules and the psychology model**: diminishing returns, fatigue and sleep penalties, loneliness, slot and weekday rules, strikes, the coursework deadline.
- **End-of-term scoring**: degree class boundaries, specific endings (balanced, burnout, overdraft, library ghost), coursework marks and the money score.
- **Save and load**: round-tripping, resuming deterministically and rejecting broken saves.

## Run it locally

There is no build step and there are no dependencies. ES modules need to be served over HTTP rather than opened as a file, so from the project folder run:

```bash
python3 -m http.server
```

then visit http://localhost:8000 for the game and http://localhost:8000/tests.html for the tests.

## Project structure

```
exeter-simulator/
├── index.html        # game page and dialogs
├── tests.html        # in-browser test runner page
├── css/
│   └── style.css     # layout, theme, map styling, reduced-motion and dark mode
├── js/
│   ├── engine.js     # pure game logic: data, rules, RNG, scoring, save validation
│   ├── ui.js         # rendering, input, autosave and manual save
│   ├── map.js        # the illustrated SVG map
│   └── tests.js      # engine tests
├── docs/
│   └── screenshot.jpg
├── LICENSE
└── README.md
```

## What I'd do next

- A second term with new places, and stats that carry over.
- A small "insights" screen after the report that charts how each habit related to your wellbeing across the term.
- Sound effects with a mute toggle, and a few hand-drawn character illustrations.
- A shareable results link for daily-seed runs so friends can compare scores.
- An optional "coach" mode that explains, after each week, which habits helped or hurt the most.

## Licence

MIT © 2026 Olivia Bevan. All artwork is drawn in SVG and CSS for this project; there are no external assets, fonts or libraries.
