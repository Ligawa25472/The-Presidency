// Pure campaign logic for The Presidency — shared by the game (src/main.ts)
// and the balance simulation (scripts/simulate-balance.mjs) so the simulated
// numbers are the shipped numbers, not a copy that can drift.
//
// Balance intent (P0, Dec 2026 review):
//  - Doing nothing must lose: events alone no longer win.
//  - The 25%-in-24-counties rule must bind: 16 counties start below 25%.
//  - Coalition requires a selected county (it used to hit all 47 by default).
//  - Media/Coalition/Rally all have diminishing returns, so spam decays and
//    a mixed, county-spreading campaign is the winning line.
//  - The rival campaigns back: drift plus targeted pressure on your
//    weakest counties each turn.
// Support figures are fictional gameplay numbers (see in-game disclaimer).

export const seeded = (n) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
export const clamp = (v, a = 5, b = 92) => Math.max(a, Math.min(b, v));

export const BALANCE = {
  turns: 10,
  actionsPerTurn: 2,
  startFunds: 120, // KSh m
  fundraisingPerTurn: 22,
  costs: { rally: 18, coalition: 25, media: 14 },
  // Starting support, by seeded rank: the 16 most rival-leaning counties
  // start at 18–24% (below the constitutional 25% line), the rest 40–64%.
  // National start ≈ 40.4%, with 31/47 counties at or above 25%.
  start: { weakCount: 16, weakLo: 18, weakHi: 24, lo: 40, hi: 64 },
  mediaGain: 2.0, // national, before saturation; decays per use
  mediaDecay: 0.82,
  coalitionGain: 5.2, // selected county's region; decays per repeat in a region
  coalitionDecay: 0.72,
  rallyGainLo: 11.5, // selected county, + up to rallyGainSpan; decays per repeat
  rallyGainSpan: 4,
  rallyDecay: 0.8,
  rallyNeighbourGain: 1.4, // other counties in the rally county's region
  rivalDrift: -0.25, // mean per county per turn, ±0.7 jitter
  rivalMarginalPressure: -0.25, // extra on counties sitting at 25–42%
  rivalWeakestAttack: -0.9, // extra on your 8 weakest counties
  rivalWeakestCount: 8,
};

// Diminishing returns by current support: weak counties move more,
// strongholds saturate. 1.1 at ≤24%, ~0.83 at 40%, 0.5 at 60%.
export const saturation = (s) => clamp((90 - s) / 60, 0.35, 1.1);

export function initialSupport(counties) {
  const { weakCount, weakLo, weakHi, lo, hi } = BALANCE.start;
  const ranked = [...counties].sort((a, b) => seeded(a.code) - seeded(b.code));
  const support = new Map();
  ranked.forEach((c, r) => {
    support.set(
      c.code,
      r < weakCount
        ? Math.round(weakLo + (r * (weakHi - weakLo)) / (weakCount - 1))
        : Math.round(lo + ((r - weakCount) * (hi - lo)) / (counties.length - 1 - weakCount)),
    );
  });
  return support;
}

export function createGame(counties) {
  return {
    support: initialSupport(counties),
    turn: 1,
    funds: BALANCE.startFunds,
    actionsLeft: BALANCE.actionsPerTurn,
    mediaUses: 0,
    coalitionUses: new Map(), // region -> count
    rallyUses: new Map(), // county code -> count
  };
}

export const national = (counties, support) => {
  let s = 0, w = 0;
  for (const c of counties) { s += (support.get(c.code) ?? 50) * c.weight; w += c.weight; }
  return s / w;
};
export const counties25 = (counties, support) =>
  counties.filter((c) => (support.get(c.code) ?? 0) >= 25).length;
export const isWin = (counties, support) =>
  national(counties, support) > 50 && counties25(counties, support) >= 24;

function shift(state, county, delta) {
  const s = state.support.get(county.code) ?? 50;
  state.support.set(county.code, clamp(s + delta * saturation(s)));
}
export function shiftAll(state, counties, delta) {
  for (const c of counties) {
    const s = state.support.get(c.code) ?? 50;
    // Small deterministic per-county jitter so a national move is not uniform.
    const jitter = (seeded(c.code + state.turn * 31) - 0.5) * 0.3;
    state.support.set(c.code, clamp(s + delta * saturation(s) + jitter));
  }
}
export function shiftRegion(state, counties, region, delta) {
  for (const c of counties) if (c.region === region) shift(state, c, delta);
}
export function weakestRegion(state, counties) {
  const regions = new Map();
  for (const c of counties) {
    if (!regions.has(c.region)) regions.set(c.region, []);
    regions.get(c.region).push(c);
  }
  let best = null, bestAvg = Infinity;
  for (const [region, list] of regions) {
    const avg = national(list, state.support);
    if (avg < bestAvg) { bestAvg = avg; best = region; }
  }
  return best;
}

// Event cards: modest effects with real trade-offs. Choice A is never free
// when it costs funds — applyEvent refuses an unaffordable A (no free benefit).
export const EVENTS = [
  {
    title: 'Youth registration drive',
    body: 'Young voters queue at Huduma centres. Back the drive or save funds?',
    a: { label: 'Fund it · KSh 10m', cost: 10, national: 0.55 },
    b: { label: 'Save funds', cost: 0, funds: 8 },
  },
  {
    title: 'Cost of living debate',
    body: 'A televised debate on unga, fuel and rent. Go bold or stay measured?',
    a: { label: 'Bold plan', cost: 0, national: 0.65 },
    b: { label: 'Measured', cost: 0, national: 0.25 },
  },
  {
    title: 'County tour invitation',
    body: 'Governors invite you to a devolution summit in your weakest region. Attend or send your deputy?',
    a: { label: 'Attend · KSh 8m', cost: 8, region: 1.6 },
    b: { label: 'Send deputy', cost: 0, region: 0.64 },
  },
  {
    title: 'Viral clip',
    body: 'A rally clip is everywhere. Amplify it or let it ride?',
    a: { label: 'Amplify · KSh 6m', cost: 6, national: 0.5 },
    b: { label: 'Let it ride', cost: 0, national: 0.2 },
  },
  {
    title: 'Integrity pledge',
    body: 'Civil society asks candidates to sign an integrity charter.',
    a: { label: 'Sign publicly', cost: 0, national: 0.6 },
    b: { label: 'Decline quietly', cost: 0, national: -0.5 },
  },
];
export const eventForTurn = (turn) => EVENTS[(turn - 1) % EVENTS.length];

export function applyEvent(state, counties, choice) {
  const ev = eventForTurn(state.turn);
  const opt = choice === 'a' ? ev.a : ev.b;
  if (state.funds < opt.cost) return { ok: false, reason: 'funds' };
  state.funds -= opt.cost;
  if (opt.funds) state.funds += opt.funds;
  if (opt.national) shiftAll(state, counties, opt.national);
  if (opt.region) shiftRegion(state, counties, weakestRegion(state, counties), opt.region);
  return { ok: true };
}

// kind: 'rally' | 'coalition' | 'media'. Rally and Coalition require a
// selected county — with none selected they are refused, never nationwide.
export function applyAction(state, counties, kind, county = null) {
  const cost = BALANCE.costs[kind];
  if (cost === undefined) return { ok: false, reason: 'unknown' };
  if (state.actionsLeft <= 0) return { ok: false, reason: 'actions' };
  if ((kind === 'rally' || kind === 'coalition') && !county) {
    return { ok: false, reason: 'select-county' };
  }
  if (state.funds < cost) return { ok: false, reason: 'funds' };
  state.funds -= cost;
  state.actionsLeft -= 1;

  if (kind === 'media') {
    const gain = BALANCE.mediaGain * BALANCE.mediaDecay ** state.mediaUses;
    state.mediaUses += 1;
    shiftAll(state, counties, gain);
    return { ok: true, gain };
  }
  if (kind === 'coalition') {
    const uses = state.coalitionUses.get(county.region) ?? 0;
    const gain = BALANCE.coalitionGain * BALANCE.coalitionDecay ** uses;
    state.coalitionUses.set(county.region, uses + 1);
    shiftRegion(state, counties, county.region, gain);
    return { ok: true, gain, region: county.region };
  }
  // rally
  const uses = state.rallyUses.get(county.code) ?? 0;
  const raw =
    (BALANCE.rallyGainLo + seeded(county.code + state.turn * 7) * BALANCE.rallyGainSpan) *
    BALANCE.rallyDecay ** uses;
  const before = state.support.get(county.code) ?? 50;
  shift(state, county, raw);
  const gain = (state.support.get(county.code) ?? 50) - before;
  state.rallyUses.set(county.code, uses + 1);
  for (const c of counties) {
    if (c.region === county.region && c.code !== county.code) {
      shift(state, c, BALANCE.rallyNeighbourGain);
    }
  }
  return { ok: true, gain, region: county.region };
}

// End of turn: fundraising, then the rival campaigns — general drift,
// pressure on marginal (25–42%) counties, and a targeted push in your
// weakest counties. Returns false when the campaign is over (turn 10 done).
export function endTurn(state, counties) {
  if (state.turn >= BALANCE.turns) return false;
  state.turn += 1;
  state.actionsLeft = BALANCE.actionsPerTurn;
  state.funds += BALANCE.fundraisingPerTurn;
  const weakest = new Set(
    [...counties]
      .sort((a, b) => (state.support.get(a.code) ?? 50) - (state.support.get(b.code) ?? 50))
      .slice(0, BALANCE.rivalWeakestCount)
      .map((c) => c.code),
  );
  for (const c of counties) {
    const s = state.support.get(c.code) ?? 50;
    let delta = BALANCE.rivalDrift + (seeded(c.code * 3 + state.turn) - 0.5) * 1.4;
    if (s >= 25 && s <= 42) delta += BALANCE.rivalMarginalPressure;
    if (weakest.has(c.code)) delta += BALANCE.rivalWeakestAttack;
    state.support.set(c.code, clamp(s + delta));
  }
  return true;
}
