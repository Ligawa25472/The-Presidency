/**
 * v2meta.ts — pure meta-game data & helpers for The Presidency (v2).
 *
 * No imports, no side effects: missions, upgrades, grading, combo
 * multiplier, day phase and weather. Everything is deterministic —
 * the same week always yields the same missions / phase / weather.
 *
 * Conventions:
 *  - Weeks are 1-based. The campaign runs 10 weeks; mission lookup
 *    clamps into 1..10, while day phase / weather cycle beyond it.
 *  - Mission `target` is the numeric threshold named in `desc`
 *    (a national %, a county count, an action count, …).
 *  - Mission `reward` and Upgrade `cost` are in KSh millions,
 *    matching the campaign economy.
 */

/* ------------------------------------------------------------------ */
/* Missions                                                            */
/* ------------------------------------------------------------------ */

export type Mission = {
  id: string;
  title: string;
  desc: string;
  target: number;
  reward: number;
};

/** Three objectives per week, weeks 1–10 (index 0 = week 1). */
const MISSIONS_BY_WEEK: readonly (readonly Mission[])[] = [
  // Week 1 — launch
  [
    { id: "w1-national", title: "Make Some Noise", desc: "Reach 42% national support", target: 42, reward: 10 },
    { id: "w1-counties", title: "Plant the Flag", desc: "Lead in 10 counties", target: 10, reward: 8 },
    { id: "w1-rallies", title: "Hit the Road", desc: "Hold 3 rallies this week", target: 3, reward: 6 },
  ],
  // Week 2 — build a base
  [
    { id: "w2-national", title: "Momentum", desc: "Reach 44% national support", target: 44, reward: 12 },
    { id: "w2-counties", title: "Home Turf", desc: "Hold 25%+ support in 32 counties", target: 32, reward: 10 },
    { id: "w2-media", title: "Own the Headlines", desc: "Run 2 media pushes this week", target: 2, reward: 8 },
  ],
  // Week 3 — expand
  [
    { id: "w3-national", title: "Closing In", desc: "Reach 45% national support", target: 45, reward: 14 },
    { id: "w3-counties", title: "Coast to Coast", desc: "Lead in 16 counties", target: 16, reward: 12 },
    { id: "w3-combo", title: "On a Roll", desc: "Reach a x3 action combo", target: 3, reward: 10 },
  ],
  // Week 4 — first clash
  [
    { id: "w4-national", title: "Neck and Neck", desc: "Reach 46% national support", target: 46, reward: 16 },
    { id: "w4-counties", title: "Swing Counties", desc: "Hold 25%+ support in 36 counties", target: 36, reward: 14 },
    { id: "w4-rallies", title: "Ground Game", desc: "Hold 4 rallies this week", target: 4, reward: 10 },
  ],
  // Week 5 — halfway
  [
    { id: "w5-national", title: "Halfway Hero", desc: "Reach 47% national support", target: 47, reward: 18 },
    { id: "w5-counties", title: "Map Maker", desc: "Lead in 20 counties", target: 20, reward: 16 },
    { id: "w5-media", title: "Air War", desc: "Run 3 media pushes this week", target: 3, reward: 12 },
  ],
  // Week 6 — push past the rival
  [
    { id: "w6-national", title: "Take the Lead", desc: "Reach 48% national support", target: 48, reward: 20 },
    { id: "w6-counties", title: "Broad Church", desc: "Hold 25%+ support in 40 counties", target: 40, reward: 18 },
    { id: "w6-combo", title: "Unstoppable", desc: "Reach a x4 action combo", target: 4, reward: 14 },
  ],
  // Week 7 — consolidate
  [
    { id: "w7-national", title: "Front Runner", desc: "Reach 49% national support", target: 49, reward: 22 },
    { id: "w7-counties", title: "Strongholds", desc: "Lead in 24 counties", target: 24, reward: 20 },
    { id: "w7-rallies", title: "Every Town", desc: "Hold 5 rallies this week", target: 5, reward: 14 },
  ],
  // Week 8 — the 50% line in sight
  [
    { id: "w8-national", title: "Touching Distance", desc: "Reach 50% national support", target: 50, reward: 25 },
    { id: "w8-counties", title: "Constitutional Map", desc: "Hold 25%+ support in 24 counties at once", target: 24, reward: 20 },
    { id: "w8-media", title: "Saturation", desc: "Run 4 media pushes this week", target: 4, reward: 16 },
  ],
  // Week 9 — final stretch
  [
    { id: "w9-national", title: "Over the Line", desc: "Reach 51% national support", target: 51, reward: 28 },
    { id: "w9-counties", title: "Landslide Map", desc: "Lead in 28 counties", target: 28, reward: 24 },
    { id: "w9-combo", title: "Fever Pitch", desc: "Reach a x5 action combo", target: 5, reward: 18 },
  ],
  // Week 10 — election week
  [
    { id: "w10-national", title: "Win It Outright", desc: "Reach 52% national support", target: 52, reward: 35 },
    { id: "w10-counties", title: "Every County Counts", desc: "Hold 25%+ support in 44 counties", target: 44, reward: 30 },
    { id: "w10-rallies", title: "Final Whistle", desc: "Hold 6 rallies this week", target: 6, reward: 20 },
  ],
];

/** Normalise any input to a 1-based integer week (NaN / <1 → 1). */
function normWeek(week: number): number {
  if (!Number.isFinite(week)) return 1;
  return Math.max(1, Math.floor(week));
}

/**
 * The 3 missions for a campaign week. Weeks clamp into 1..10.
 * Returns fresh copies, so callers may mutate them freely.
 */
export function missionsForWeek(week: number): Mission[] {
  const w = Math.min(10, normWeek(week));
  return MISSIONS_BY_WEEK[w - 1].map((m) => ({ ...m }));
}

/* ------------------------------------------------------------------ */
/* Upgrades                                                            */
/* ------------------------------------------------------------------ */

export type Upgrade = {
  id: "bus" | "team" | "media";
  name: string;
  level: number;
  cost: number;
  desc: string;
};

/** Three upgrade tracks, three levels each (buy in level order). */
export const UPGRADES: Upgrade[] = [
  { id: "bus", name: "Campaign Bus", level: 1, cost: 15, desc: "Rallies reach neighbouring counties for a small spillover gain." },
  { id: "bus", name: "Convoy Fleet", level: 2, cost: 35, desc: "Bigger spillover: rally gains spread further and hit harder." },
  { id: "bus", name: "National Roadshow", level: 3, cost: 70, desc: "Every rally lifts the whole region — maximum spillover." },

  { id: "team", name: "County Coordinators", level: 1, cost: 12, desc: "Local organisers slow support decay in counties you lead." },
  { id: "team", name: "Ground Machine", level: 2, cost: 30, desc: "Decay slows further and weak counties recover on their own." },
  { id: "team", name: "47-County Machine", level: 3, cost: 60, desc: "A coordinator in every county: minimal decay, steady recovery." },

  { id: "media", name: "Radio Spots", level: 1, cost: 18, desc: "Media pushes gain +25% national support." },
  { id: "media", name: "TV Blitz", level: 2, cost: 40, desc: "Media pushes gain +50% and decay more slowly with repeat use." },
  { id: "media", name: "Media Empire", level: 3, cost: 85, desc: "Media pushes gain +100% — you set the national conversation." },
];

/* ------------------------------------------------------------------ */
/* Grading & combo                                                     */
/* ------------------------------------------------------------------ */

/**
 * End-of-campaign grade: "S" | "A" | "B" | "C" | "D" | "F".
 * Blends final national support (%) with the run score (0–100 scale;
 * scores above 100 are clamped). National support weighs more —
 * it is what wins elections.
 */
export function gradeFor(score: number, national: number): string {
  const s = Number.isFinite(score) ? Math.min(100, Math.max(0, score)) : 0;
  const n = Number.isFinite(national) ? Math.min(100, Math.max(0, national)) : 0;
  const blended = n * 0.7 + s * 0.3;
  if (blended >= 55) return "S";
  if (blended >= 50) return "A";
  if (blended >= 45) return "B";
  if (blended >= 40) return "C";
  if (blended >= 35) return "D";
  return "F";
}

/**
 * Reward multiplier for chained actions.
 * Combo 0–1 → x1.0, then +0.15 per extra link, capped at x2.5
 * (reached at combo 11). Rounded to 2 decimals for clean display.
 */
export function comboMultiplier(combo: number): number {
  if (!Number.isFinite(combo) || combo <= 1) return 1;
  const mult = Math.min(2.5, 1 + (Math.floor(combo) - 1) * 0.15);
  return Math.round(mult * 100) / 100;
}

/* ------------------------------------------------------------------ */
/* Day phase & weather                                                 */
/* ------------------------------------------------------------------ */

export type DayPhase = {
  name: "dawn" | "day" | "golden" | "dusk";
  sunColor: number;
  sunIntensity: number;
  /** 0 = full daylight sky, 1 = full night sky (lerp factor). */
  skyNight: number;
};

const DAY_PHASES: readonly DayPhase[] = [
  { name: "dawn", sunColor: 0xffb37a, sunIntensity: 1.1, skyNight: 0.35 },
  { name: "day", sunColor: 0xfff2d9, sunIntensity: 1.8, skyNight: 0 },
  { name: "golden", sunColor: 0xffc46b, sunIntensity: 1.4, skyNight: 0.15 },
  { name: "dusk", sunColor: 0xff7e5f, sunIntensity: 0.7, skyNight: 0.65 },
];

/**
 * Lighting phase for a week, cycling dawn → day → golden → dusk
 * (week 1 = dawn, week 2 = day, …). Returns a fresh copy.
 */
export function dayPhaseForWeek(week: number): DayPhase {
  const phase = DAY_PHASES[(normWeek(week) - 1) % DAY_PHASES.length];
  return { ...phase };
}

export type Weather = "sun" | "cloud" | "rain";

/** Fixed 10-week weather pattern; cycles for weeks beyond 10. */
const WEATHER_PATTERN: readonly Weather[] = [
  "sun", "sun", "cloud", "sun", "rain",
  "cloud", "sun", "rain", "cloud", "sun",
];

/** Deterministic weather for a week (week 1 = sun; cycles every 10). */
export function weatherForWeek(week: number): Weather {
  return WEATHER_PATTERN[(normWeek(week) - 1) % WEATHER_PATTERN.length];
}
