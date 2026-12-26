// Balance simulation for The Presidency.
// Imports the exact game logic shipped in src/game/logic.mjs (same module
// src/main.ts uses) and plays full 10-turn games under fixed strategies.
// Run: node scripts/simulate-balance.mjs   (exits non-zero if a P0
// balance invariant regresses)
import { readFileSync } from 'node:fs';
import {
  createGame, applyAction, applyEvent, endTurn, national, counties25, isWin,
} from '../src/game/logic.mjs';

const counties = JSON.parse(
  readFileSync(new URL('../src/data/counties.json', import.meta.url), 'utf8'),
).counties;

const bySupport = (g) => [...counties].sort(
  (a, b) => g.support.get(a.code) - g.support.get(b.code),
);

// --- strategies: called once per action slot, may act or pass -------------
const strategies = {
  'Do nothing (generous events)': () => {},
  'Media spam': (g) => applyAction(g, counties, 'media'),
  'Coalition, no county selected': (g) => applyAction(g, counties, 'coalition', null),
  'Rally weakest county': (g) => applyAction(g, counties, 'rally', bySupport(g)[0]),
  'Sensible mixed': (g) => {
    // Early national media while it is still strong (diminishing returns).
    if (g.mediaUses < 4 && g.turn <= 6 && applyAction(g, counties, 'media').ok) return;
    // Coalition deals in the largest not-yet-worked regions (max 3).
    const regions = new Map();
    for (const c of counties) {
      if (!regions.has(c.region)) regions.set(c.region, []);
      regions.get(c.region).push(c);
    }
    const coalitionsDone = [...g.coalitionUses.values()].reduce((a, b) => a + b, 0);
    if (coalitionsDone < 3) {
      const candidates = [...regions.entries()]
        .filter(([region, list]) =>
          !g.coalitionUses.has(region) &&
          list.reduce((a, c) => a + c.weight, 0) >= 40)
        .sort(([, a], [, b]) => {
          const score = (list) => {
            const w = list.reduce((x, c) => x + c.weight, 0);
            const avg = list.reduce((x, c) => x + g.support.get(c.code) * c.weight, 0) / w;
            return w * (52 - avg);
          };
          return score(b) - score(a);
        });
      if (candidates.length && applyAction(g, counties, 'coalition', candidates[0][1][0]).ok) return;
    }
    // Otherwise rally where weakness and votes overlap (fixes sub-25%
    // counties and moves the national number), avoiding repeats.
    const target = [...counties].sort((a, b) => {
      const score = (c) =>
        (34 - g.support.get(c.code)) + c.weight * 1.2 - (g.rallyUses.get(c.code) ?? 0) * 8;
      return score(b) - score(a);
    })[0];
    if (applyAction(g, counties, 'rally', target).ok) return;
    applyAction(g, counties, 'media');
  },
};

function play(strategy, eventChoice = 'a') {
  const g = createGame(counties);
  const start = { national: national(counties, g.support), counties25: counties25(counties, g.support) };
  for (let t = 0; t < 10; t++) {
    applyEvent(g, counties, eventChoice);
    applyActionSlot(strategy, g);
    applyActionSlot(strategy, g);
    endTurn(g, counties);
  }
  return {
    start,
    national: national(counties, g.support),
    counties25: counties25(counties, g.support),
    fundsLeft: g.funds,
    win: isWin(counties, g.support),
  };
}
function applyActionSlot(strategy, g) { strategy(g); }

const rows = Object.entries(strategies).map(([name, s]) => [name, play(s, 'a')]);
rows.push(['Do nothing (frugal events)', play(strategies['Do nothing (generous events)'], 'b')]);
rows.push(['Sensible mixed (frugal events)', play(strategies['Sensible mixed'], 'b')]);

const start = rows[0][1].start;
console.log(
  `Start: ${start.national.toFixed(1)}% national, ${start.counties25}/47 counties ≥25% ` +
  `(${47 - start.counties25} below the line)`,
);
console.log('| Strategy | Final national | Counties ≥25% | Funds left | Result |');
console.log('|---|---:|---:|---:|---|');
for (const [name, r] of rows) {
  console.log(
    `| ${name} | ${r.national.toFixed(1)}% | ${r.counties25}/47 | KSh ${r.fundsLeft}m | ` +
    `${r.win ? 'WIN' : 'runoff'} |`,
  );
}

// P0 invariants — fail loudly if balance regresses.
const get = (name) => rows.find(([n]) => n === name)[1];
const checks = [
  ['some counties start below 25%', start.counties25 < 47],
  ['do-nothing does not win', !get('Do nothing (generous events)').win],
  ['media spam does not win / dominate', !get('Media spam').win &&
    get('Media spam').national < get('Sensible mixed').national],
  ['coalition with no selection is refused (equals do-nothing)',
    Math.abs(get('Coalition, no county selected').national -
      get('Do nothing (generous events)').national) < 1e-9],
  ['rally-weakest alone does not win', !get('Rally weakest county').win],
  ['sensible mixed wins narrowly (50–55%)',
    get('Sensible mixed').win && get('Sensible mixed').national < 55],
];
let failed = false;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed = true;
}
if (failed) process.exit(1);
