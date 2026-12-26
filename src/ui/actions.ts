/**
 * THE PRESIDENCY — playable action mini-games (Grace Wanjiru + Samuel).
 *
 * Four self-contained overlay games. Each renders into `container`,
 * plays in ~10–25 seconds, then resolves and removes itself completely
 * (DOM, timers, animation frames and listeners), restoring focus.
 *
 *   import { playRally, playDebate, playMarket, playHandshake }
 *     from './ui/actions';
 *
 *   const { score, label } = await playRally(appEl, 'Kisumu');
 *   // score: 0..1 — scale it into support/funds however the move requires.
 *   // label: short outcome line, safe to show the player as-is.
 *
 * Closing with the ✕ button or Escape resolves early with the partial
 * score earned so far, so a game can never soft-lock a turn.
 * Keyboard: Space/Enter = main button, 1–3 debate answers, 1–9 market
 * stalls, arrow keys move the handshake slider. All targets ≥ 48px.
 */
import './actions.css';

export type ActionResult = {
  /** 0..1 — 0 = flop, 1 = perfect play. */
  score: number;
  /** Short player-facing outcome, e.g. "Roaring rally in Kisumu". */
  label: string;
};

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const rand = (min: number, max: number): number => min + Math.random() * (max - min);
const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Score for landing `dist` from a zone centre whose half-width is `half`. */
function zoneScore(dist: number, half: number): number {
  if (dist <= half) return 0.7 + 0.3 * (1 - dist / half); // in zone: .7–1
  return clamp01(0.6 * (1 - (dist - half) / 45)); // near miss fades to 0
}

function verdict(score: number): string {
  if (score >= 0.92) return 'Perfect!';
  if (score >= 0.75) return 'Great!';
  if (score >= 0.5) return 'Good';
  if (score >= 0.3) return 'Okay…';
  return 'Missed';
}

type Tone = 'good' | 'great' | 'bad' | '';

interface Stage {
  body: HTMLElement;
  feedback: HTMLElement;
  metaText: HTMLElement;
  dots: HTMLElement;
  /** Register a stop/cleanup callback, run when the game ends. */
  register: (fn: () => void) => void;
  /** setTimeout that is cancelled automatically when the game ends. */
  later: (fn: () => void, ms: number) => void;
  setFeedback: (text: string, tone?: Tone) => void;
  setDots: (done: number, total: number) => void;
  /** Show the result flash, clean up, resolve. Safe to call twice. */
  finish: (result: ActionResult) => void;
  isDone: () => boolean;
}

function createStage(
  container: HTMLElement,
  opts: { kicker: string; title: string; instruction: string },
  onSkip: () => ActionResult,
): { stage: Stage; promise: Promise<ActionResult> } {
  const previouslyFocused = document.activeElement as HTMLElement | null;
  const disposers: Array<() => void> = [];
  let done = false;
  let resolvePromise: (r: ActionResult) => void = () => {};
  const promise = new Promise<ActionResult>((resolve) => {
    resolvePromise = resolve;
  });

  const overlay = el('div', 'act-overlay');
  const panel = el('section', 'act-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', `${opts.kicker}: ${opts.title}`);

  const head = el('div', 'act-head');
  const headText = el('div', 'act-head-text');
  headText.append(
    el('p', 'act-kicker', opts.kicker),
    el('h2', 'act-title', opts.title),
  );
  const instruction = el('p', 'act-instruction');
  instruction.innerHTML = opts.instruction; // authored strings only, never user input
  headText.append(instruction);
  const closeBtn = el('button', 'act-close', '×');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Skip this action');
  head.append(headText, closeBtn);

  const meta = el('div', 'act-meta');
  const dots = el('div', 'act-dots');
  dots.setAttribute('aria-hidden', 'true');
  const metaText = el('span', 'act-meta-text');
  meta.append(dots, metaText);

  const body = el('div', 'act-body');
  const feedback = el('div', 'act-feedback');
  feedback.setAttribute('aria-live', 'polite');
  feedback.setAttribute('role', 'status');

  panel.append(head, meta, body, feedback);
  overlay.append(panel);
  container.append(overlay);

  const stage: Stage = {
    body,
    feedback,
    metaText,
    dots,
    register: (fn) => disposers.push(fn),
    later: (fn, ms) => {
      const id = window.setTimeout(() => {
        if (!done) fn();
      }, ms);
      disposers.push(() => window.clearTimeout(id));
    },
    setFeedback: (text, tone = '') => {
      feedback.textContent = text;
      feedback.className = `act-feedback${tone ? ` act-tone-${tone}` : ''}`;
    },
    setDots: (doneCount, total) => {
      dots.replaceChildren(
        ...Array.from({ length: total }, (_, i) =>
          el(
            'span',
            `act-dot${i < doneCount ? ' act-is-done' : i === doneCount ? ' act-is-now' : ''}`,
          ),
        ),
      );
    },
    isDone: () => done,
    finish: (result) => {
      if (done) return;
      done = true;
      const final: ActionResult = {
        score: clamp01(result.score),
        label: result.label,
      };
      disposers.splice(0).forEach((fn) => {
        try {
          fn();
        } catch {
          /* a stop callback must never block resolution */
        }
      });
      closeBtn.disabled = true;
      meta.remove();
      feedback.remove();
      const resultBox = el('div', 'act-result');
      resultBox.setAttribute('role', 'status');
      resultBox.append(
        el('div', 'act-result-score', `${Math.round(final.score * 100)}%`),
        el('div', 'act-result-label', final.label),
        el('div', 'act-result-sub', 'Back to the map…'),
      );
      body.replaceChildren(resultBox);
      window.setTimeout(() => {
        overlay.remove();
        if (previouslyFocused && document.contains(previouslyFocused)) {
          previouslyFocused.focus({ preventScroll: true });
        }
        resolvePromise(final);
      }, 950);
    },
  };

  closeBtn.addEventListener('click', () => stage.finish(onSkip()));
  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      stage.finish(onSkip());
    }
  });

  return { stage, promise };
}

/** Countdown bar driven by rAF. Returns a stop function. */
function startCountdown(
  fill: HTMLElement,
  durationMs: number,
  onExpire: () => void,
): { stop: () => void; fractionLeft: () => number; penalise: (ms: number) => void } {
  let raf = 0;
  let stopped = false;
  let deadline = performance.now() + durationMs;
  let left = 1;
  const tick = (now: number) => {
    if (stopped) return;
    left = clamp01((deadline - now) / durationMs);
    fill.style.transform = `scaleX(${left})`;
    fill.classList.toggle('act-is-low', left < 0.25);
    if (left <= 0) {
      stopped = true;
      onExpire();
      return;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return {
    stop: () => {
      stopped = true;
      cancelAnimationFrame(raf);
    },
    fractionLeft: () => left,
    penalise: (ms) => {
      deadline -= ms;
    },
  };
}

function timerBar(): { wrap: HTMLElement; fill: HTMLElement } {
  const wrap = el('div', 'act-timer');
  wrap.setAttribute('aria-hidden', 'true');
  const fill = el('div', 'act-timer-fill');
  wrap.append(fill);
  return { wrap, fill };
}

/* ------------------------------------------------------------------ */
/* 1. Rally — tap CHEER when the needle crosses the green zone         */
/* ------------------------------------------------------------------ */

export function playRally(
  container: HTMLElement,
  countyName: string,
): Promise<ActionResult> {
  const ROUNDS = 3;
  const scores: number[] = [];
  const labelFor = (score: number): string =>
    score >= 0.85
      ? `Roaring rally in ${countyName}`
      : score >= 0.65
        ? `Strong rally in ${countyName}`
        : score >= 0.45
          ? `Warm welcome in ${countyName}`
          : `Quiet rally in ${countyName}`;

  const { stage, promise } = createStage(
    container,
    {
      kicker: 'Rally',
      title: countyName,
      instruction:
        'Tap <strong>CHEER</strong> when the needle is in the <strong>green</strong>. Centre = perfect. 3 rounds.',
    },
    () => ({
      score: scores.length
        ? (scores.reduce((a, b) => a + b, 0) / ROUNDS) * 0.9
        : 0,
      label: `Rally cut short in ${countyName}`,
    }),
  );

  // Crowd: CSS bars with heads, no emoji.
  const crowd = el('div', 'act-crowd');
  crowd.setAttribute('aria-hidden', 'true');
  const bars = Array.from({ length: 18 }, () => {
    const bar = el('div', 'act-crowd-bar');
    crowd.append(bar);
    return bar;
  });
  const settleCrowd = (energy: number) => {
    bars.forEach((bar) => {
      const h = 26 + Math.random() * 34 + energy * 26;
      bar.style.height = `${Math.min(84, h)}px`;
      bar.style.transform = `scaleY(${0.75 + Math.random() * 0.25})`;
    });
  };
  settleCrowd(0.2);

  const meter = el('div', 'act-meter');
  meter.setAttribute('aria-hidden', 'true');
  const zone = el('div', 'act-meter-zone');
  const needle = el('div', 'act-meter-needle');
  meter.append(zone, needle);
  const meterLabels = el('div', 'act-meter-labels');
  meterLabels.append(el('span', undefined, 'Quiet'), el('span', undefined, 'Loud'));

  const cheerBtn = el('button', 'act-btn act-btn-gold act-btn-big', 'Cheer!');
  cheerBtn.type = 'button';

  stage.body.append(crowd, meter, meterLabels, cheerBtn);
  stage.setFeedback('Ready…');
  cheerBtn.focus({ preventScroll: true });

  const speeds = [58, 78, 100]; // needle units per second, per round
  const widths = [28, 22, 16]; // green zone width shrinks each round
  let round = 0;
  let pos = rand(0, 30);
  let dir = 1;
  let zoneCentre = 50;
  let raf = 0;
  let last = performance.now();
  let locked = false;

  const startRound = () => {
    locked = false;
    cheerBtn.disabled = false;
    const width = widths[round];
    zoneCentre = rand(24, 76);
    zone.style.left = `${zoneCentre - width / 2}%`;
    zone.style.width = `${width}%`;
    pos = dir > 0 ? 0 : 100;
    stage.setDots(round, ROUNDS);
    stage.metaText.textContent = `Round ${round + 1} / ${ROUNDS}`;
    stage.setFeedback(round === 0 ? 'Wait for green…' : 'Again — faster!');
    last = performance.now();
  };

  const loop = (now: number) => {
    if (stage.isDone()) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!locked) {
      const speed = speeds[round] * (reducedMotion() ? 0.55 : 1);
      pos += dir * speed * dt;
      if (pos >= 100) {
        pos = 100;
        dir = -1;
      } else if (pos <= 0) {
        pos = 0;
        dir = 1;
      }
      needle.style.left = `${pos}%`;
    }
    raf = requestAnimationFrame(loop);
  };
  stage.register(() => cancelAnimationFrame(raf));

  cheerBtn.addEventListener('click', () => {
    if (locked || stage.isDone()) return;
    locked = true;
    cheerBtn.disabled = true;
    const half = widths[round] / 2;
    const score = zoneScore(Math.abs(pos - zoneCentre), half);
    scores.push(score);
    stage.setFeedback(
      verdict(score),
      score >= 0.85 ? 'great' : score >= 0.5 ? 'good' : 'bad',
    );
    crowd.classList.add('act-is-cheering');
    settleCrowd(score);
    bars.forEach((bar, i) => {
      bar.style.transitionDelay = `${i * 18}ms`;
      bar.style.transform = `scaleY(${0.85 + score * 0.45})`;
    });
    stage.later(() => {
      crowd.classList.remove('act-is-cheering');
      bars.forEach((bar) => {
        bar.style.transitionDelay = '0ms';
      });
      settleCrowd(0.25);
      round += 1;
      if (round >= ROUNDS) {
        const avg = scores.reduce((a, b) => a + b, 0) / ROUNDS;
        stage.finish({ score: avg, label: labelFor(avg) });
      } else {
        dir = Math.random() < 0.5 ? 1 : -1;
        startRound();
      }
    }, 750);
  });

  startRound();
  raf = requestAnimationFrame(loop);
  return promise;
}

/* ------------------------------------------------------------------ */
/* 2. Debate — 3 quick TV questions against the clock                  */
/* ------------------------------------------------------------------ */

interface DebateQuestion {
  question: string;
  choices: Array<{ text: string; quality: number }>; // quality 0..1
}

const DEBATE_QUESTIONS: DebateQuestion[] = [
  {
    question: '“Young people need jobs. Your plan?”',
    choices: [
      { text: 'Fund local businesses and skills training', quality: 1 },
      { text: 'Promise a million jobs by Friday', quality: 0.25 },
      { text: 'Blame the last government', quality: 0.45 },
    ],
  },
  {
    question: '“Food prices keep rising. What do you do?”',
    choices: [
      { text: 'Tell families to tighten their belts', quality: 0.1 },
      { text: 'Cut farm costs and boost local supply', quality: 1 },
      { text: 'Freeze every price in every shop', quality: 0.35 },
    ],
  },
  {
    question: '“How will you fight corruption?”',
    choices: [
      { text: 'Form another committee to study it', quality: 0.4 },
      { text: 'Attack the question, not the problem', quality: 0.15 },
      { text: 'Publish every contract, prosecute thieves', quality: 1 },
    ],
  },
  {
    question: '“Roads and water, or hospitals first?”',
    choices: [
      { text: 'Finish stalled projects before new promises', quality: 1 },
      { text: 'Promise everything, everywhere, at once', quality: 0.3 },
      { text: 'Pick the county that cheers loudest', quality: 0.2 },
    ],
  },
];

export function playDebate(
  container: HTMLElement,
  rivalName = 'Your rival',
): Promise<ActionResult> {
  const QUESTIONS = 3;
  const TIME_MS = 8000;
  const deck = shuffle(DEBATE_QUESTIONS).slice(0, QUESTIONS);
  const scores: number[] = [];
  const labelFor = (score: number): string =>
    score >= 0.8
      ? `Debate winner — ${rivalName} rattled`
      : score >= 0.6
        ? 'Strong debate performance'
        : score >= 0.4
          ? 'Held your own on TV'
          : 'Rough night on TV';

  const { stage, promise } = createStage(
    container,
    {
      kicker: 'TV Debate',
      title: `You vs ${rivalName}`,
      instruction:
        'Pick your answer <strong>fast</strong> — keys <strong>1–3</strong> work too. Strong answers win the audience.',
    },
    () => ({
      score: scores.length
        ? (scores.reduce((a, b) => a + b, 0) / QUESTIONS) * 0.9
        : 0,
      label: 'Walked out of the debate',
    }),
  );

  const tv = el('div', 'act-tv');
  const tvTop = el('div', 'act-tv-top');
  tvTop.append(el('span', 'act-live', 'Live'), el('span', 'act-tv-channel', 'National TV'));

  const podiums = el('div', 'act-podiums');
  const podium = (cls: string, initials: string, name: string) => {
    const wrap = el('div', `act-podium ${cls}`);
    wrap.append(
      el('div', 'act-avatar', initials),
      el('div', 'act-podium-name', name),
      el('div', 'act-podium-stand'),
    );
    return wrap;
  };
  const rivalInitials =
    rivalName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || 'R';
  podiums.append(
    podium('act-is-you', 'YOU', 'You'),
    el('div', 'act-vs', 'VS'),
    podium('act-is-rival', rivalInitials, rivalName),
  );

  const questionEl = el('p', 'act-question');
  const timer = timerBar();
  const choicesEl = el('div', 'act-choices');

  const audience = el('div', 'act-audience');
  const audienceTrack = el('div', 'act-audience-track');
  const audienceFill = el('div', 'act-audience-fill');
  audienceTrack.append(audienceFill);
  const audienceLabels = el('div', 'act-meter-labels');
  audienceLabels.append(el('span', undefined, 'You'), el('span', undefined, 'Audience'));
  audience.append(audienceTrack, audienceLabels);

  tv.append(tvTop, podiums, questionEl, timer.wrap, choicesEl, audience);
  stage.body.append(tv);

  let index = 0;
  let answered = false;
  let countdown: ReturnType<typeof startCountdown> | null = null;
  stage.register(() => countdown?.stop());

  const updateAudience = () => {
    const avg = scores.length
      ? scores.reduce((a, b) => a + b, 0) / scores.length
      : 0.5;
    audienceFill.style.width = `${Math.round(15 + avg * 70)}%`;
  };

  const nextQuestion = () => {
    if (index >= QUESTIONS) {
      const avg = scores.reduce((a, b) => a + b, 0) / QUESTIONS;
      stage.finish({ score: avg, label: labelFor(avg) });
      return;
    }
    answered = false;
    const q = deck[index];
    stage.setDots(index, QUESTIONS);
    stage.metaText.textContent = `Question ${index + 1} / ${QUESTIONS}`;
    stage.setFeedback('Your answer?');
    questionEl.textContent = q.question;

    const options = shuffle(q.choices);
    const buttons = options.map((choice, i) => {
      const btn = el('button', 'act-btn act-choice');
      btn.type = 'button';
      btn.append(
        el('span', 'act-choice-key', String(i + 1)),
        el('span', undefined, choice.text),
      );
      btn.addEventListener('click', () => answer(choice.quality, btn));
      return btn;
    });
    choicesEl.replaceChildren(...buttons);
    buttons[0]?.focus({ preventScroll: true });

    countdown?.stop();
    countdown = startCountdown(timer.fill, TIME_MS, () => answer(0, null));
  };

  const answer = (quality: number, picked: HTMLButtonElement | null) => {
    if (answered || stage.isDone()) return;
    answered = true;
    const speedBonus = picked ? (countdown?.fractionLeft() ?? 0) * 0.15 : 0;
    countdown?.stop();
    const score = picked ? clamp01(quality * 0.85 + speedBonus) : 0;
    scores.push(score);
    choicesEl.querySelectorAll('button').forEach((b) => {
      b.disabled = true;
    });
    if (picked) {
      picked.classList.add(quality >= 0.6 ? 'act-is-picked-good' : 'act-is-picked-bad');
    }
    stage.setFeedback(
      !picked
        ? 'Out of time!'
        : quality >= 0.9
          ? 'The audience loves it!'
          : quality >= 0.4
            ? 'A safe answer'
            : 'That landed badly…',
      quality >= 0.9 ? 'great' : quality >= 0.4 ? 'good' : 'bad',
    );
    updateAudience();
    index += 1;
    stage.later(nextQuestion, 850);
  };

  stage.body.addEventListener('keydown', (event) => {
    const n = Number((event as KeyboardEvent).key);
    if (n >= 1 && n <= 3) {
      const btn = choicesEl.querySelectorAll('button')[n - 1];
      if (btn && !btn.disabled) btn.click();
    }
  });

  updateAudience();
  nextQuestion();
  return promise;
}

/* ------------------------------------------------------------------ */
/* 3. Market — tap the glowing stalls, build a combo                   */
/* ------------------------------------------------------------------ */

export function playMarket(
  container: HTMLElement,
  countyName: string,
): Promise<ActionResult> {
  const TARGETS = 5;
  const STALLS = 9;
  const TIME_MS = 14000;
  let hits = 0;
  let combo = 0;
  let bestCombo = 0;
  let target = -1;
  let timeLeftFrac = 0;
  let over = false;

  const scoreNow = (): number =>
    clamp01(
      (hits / TARGETS) * 0.75 +
        timeLeftFrac * 0.15 * (hits / TARGETS) +
        (Math.min(bestCombo, TARGETS) / TARGETS) * 0.1,
    );
  const labelFor = (score: number): string =>
    score >= 0.85
      ? `The market loves you, ${countyName}`
      : score >= 0.6
        ? `Warm market welcome in ${countyName}`
        : score >= 0.35
          ? `A few handshakes in ${countyName}`
          : `Quiet market in ${countyName}`;

  const { stage, promise } = createStage(
    container,
    {
      kicker: 'Market Walk',
      title: `${countyName} Market`,
      instruction:
        'Tap the <strong>glowing stall</strong> — greet <strong>5 traders</strong> before time runs out. Fast taps build your combo. Keys <strong>1–9</strong> work too.',
    },
    () => ({ score: scoreNow() * 0.9, label: `Left ${countyName} Market early` }),
  );

  const timer = timerBar();
  const grid = el('div', 'act-stalls');
  const stalls: HTMLButtonElement[] = [];
  for (let i = 0; i < STALLS; i++) {
    const stall = el('button', 'act-stall');
    stall.type = 'button';
    stall.setAttribute('aria-label', `Stall ${i + 1}`);
    stall.append(
      el('span', 'act-stall-awning'),
      el('span', 'act-stall-person'),
      el('span', 'act-stall-counter'),
      el('span', 'act-stall-num', String(i + 1)),
    );
    stall.addEventListener('click', () => tap(i));
    stalls.push(stall);
    grid.append(stall);
  }
  stage.body.append(timer.wrap, grid);
  stage.setDots(0, TARGETS);
  stage.metaText.textContent = 'Greet 5 traders';
  stage.setFeedback('Find the glow!');

  const finishGame = () => {
    if (over) return;
    over = true;
    countdown.stop();
    const score = scoreNow();
    stage.finish({ score, label: labelFor(score) });
  };

  const countdown = startCountdown(timer.fill, TIME_MS, () => {
    timeLeftFrac = 0;
    stage.setFeedback("Time's up!", 'bad');
    stage.later(finishGame, 500);
  });
  stage.register(() => countdown.stop());

  const pickTarget = () => {
    let next = Math.floor(Math.random() * STALLS);
    if (next === target) next = (next + 1 + Math.floor(Math.random() * (STALLS - 1))) % STALLS;
    target = next;
    stalls.forEach((stall, i) => {
      stall.classList.toggle('act-is-target', i === target);
      stall.setAttribute(
        'aria-label',
        i === target ? `Stall ${i + 1} — glowing, tap now` : `Stall ${i + 1}`,
      );
    });
  };

  const tap = (i: number) => {
    if (over || stage.isDone()) return;
    if (i === target) {
      hits += 1;
      combo += 1;
      bestCombo = Math.max(bestCombo, combo);
      timeLeftFrac = countdown.fractionLeft();
      const stall = stalls[i];
      stall.classList.remove('act-is-target');
      stall.classList.add('act-is-hit');
      stage.later(() => stall.classList.remove('act-is-hit'), 450);
      stage.setDots(hits, TARGETS);
      stage.metaText.textContent =
        combo >= 2 ? `Combo ×${combo}` : `${hits} / ${TARGETS} greeted`;
      stage.metaText.classList.toggle('act-is-hot', combo >= 3);
      stage.setFeedback(
        hits >= TARGETS
          ? 'Everyone greeted!'
          : combo >= 3
            ? `Combo ×${combo}!`
            : 'Karibu! Next one…',
        combo >= 3 || hits >= TARGETS ? 'great' : 'good',
      );
      if (hits >= TARGETS) {
        stage.later(finishGame, 450);
      } else {
        pickTarget();
      }
    } else {
      combo = 0;
      stage.metaText.classList.remove('act-is-hot');
      stage.metaText.textContent = `${hits} / ${TARGETS} greeted`;
      countdown.penalise(1000); // wrong stall costs a second
      const stall = stalls[i];
      stall.classList.add('act-is-wrong');
      stage.later(() => stall.classList.remove('act-is-wrong'), 320);
      stage.setFeedback('Wrong stall — follow the glow!', 'bad');
    }
  };

  stage.body.addEventListener('keydown', (event) => {
    const n = Number((event as KeyboardEvent).key);
    if (n >= 1 && n <= STALLS) tap(n - 1);
  });

  pickTarget();
  stalls[0].focus({ preventScroll: true });
  return promise;
}

/* ------------------------------------------------------------------ */
/* 4. Handshake — slide your offer into the moving deal zone           */
/* ------------------------------------------------------------------ */

export function playHandshake(
  container: HTMLElement,
  region: string,
): Promise<ActionResult> {
  const ROUNDS = 2;
  const TIME_MS = 12000;
  const widths = [26, 18]; // deal zone shrinks in round 2
  const scores: number[] = [];
  const labelFor = (score: number): string =>
    score >= 0.85
      ? `Deal sealed with ${region}`
      : score >= 0.65
        ? `Warm handshake in ${region}`
        : score >= 0.45
          ? `Tense talks in ${region}`
          : `No deal in ${region}`;

  const { stage, promise } = createStage(
    container,
    {
      kicker: 'Negotiation',
      title: region,
      instruction:
        'Slide your offer into the <strong>green deal zone</strong> — it drifts, so time it — then tap <strong>SHAKE</strong>.',
    },
    () => ({
      score: scores.length ? (scores.reduce((a, b) => a + b, 0) / ROUNDS) * 0.9 : 0,
      label: `Talks cut short in ${region}`,
    }),
  );

  const deal = el('div', 'act-deal');
  const side = (initials: string, name: string, you: boolean) => {
    const wrap = el('div', 'act-deal-side');
    const avatar = el('div', 'act-avatar', initials);
    if (you) {
      avatar.style.background = 'var(--gold, #c9a227)';
      avatar.style.color = 'var(--gold-ink, #0b1220)';
      avatar.style.borderColor = 'var(--gold-bright, #e3bc3a)';
    }
    wrap.append(avatar, el('div', 'act-deal-name', name));
    return wrap;
  };
  const centre = el('div', 'act-deal-centre', 'Deal?');
  const regionInitials =
    region
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || 'KE';
  deal.append(side('YOU', 'You', true), centre, side(regionInitials, region, false));

  const timer = timerBar();

  const sliderWrap = el('div', 'act-slider-wrap');
  const track = el('div', 'act-slider-track');
  const zoneEl = el('div', 'act-slider-zone');
  const slider = el('input', 'act-slider');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '100';
  slider.step = '1';
  slider.value = '12';
  slider.setAttribute('aria-label', 'Your offer — slide into the green deal zone');
  track.append(zoneEl, slider);
  const sliderLabels = el('div', 'act-slider-labels');
  sliderLabels.append(
    el('span', undefined, 'You give more'),
    el('span', undefined, 'You take more'),
  );
  sliderWrap.append(track, sliderLabels);

  const shakeBtn = el('button', 'act-btn act-btn-gold act-btn-big', 'Shake on it');
  shakeBtn.type = 'button';

  stage.body.append(deal, timer.wrap, sliderWrap, shakeBtn);

  let round = 0;
  let zoneCentre = 50;
  let baseCentre = 50;
  let raf = 0;
  let locked = false;
  let countdown: ReturnType<typeof startCountdown> | null = null;
  stage.register(() => {
    cancelAnimationFrame(raf);
    countdown?.stop();
  });

  const startRound = () => {
    locked = false;
    shakeBtn.disabled = false;
    slider.disabled = false;
    baseCentre = rand(38, 62);
    slider.value = String(baseCentre > 50 ? 8 : 92); // start far from the zone
    const width = widths[round];
    zoneEl.style.width = `${width}%`;
    stage.setDots(round, ROUNDS);
    stage.metaText.textContent = `Round ${round + 1} / ${ROUNDS}`;
    stage.setFeedback(round === 0 ? 'Meet in the middle…' : 'One more deal — tighter!');
    countdown?.stop();
    countdown = startCountdown(timer.fill, TIME_MS, () => shake(true));
    slider.focus({ preventScroll: true });
  };

  const startedAt = performance.now();
  const loop = (now: number) => {
    if (stage.isDone()) return;
    if (!locked) {
      const t = (now - startedAt) / 1000;
      const driftSpeed = (round === 0 ? 0.9 : 1.35) * (reducedMotion() ? 0.5 : 1);
      zoneCentre = baseCentre + Math.sin(t * driftSpeed) * 8;
      const width = widths[round];
      zoneEl.style.left = `${zoneCentre - width / 2}%`;
      const inZone = Math.abs(Number(slider.value) - zoneCentre) <= width / 2;
      centre.classList.toggle('act-is-close', inZone);
      centre.textContent = inZone ? 'Deal!' : 'Deal?';
    }
    raf = requestAnimationFrame(loop);
  };

  const shake = (timedOut = false) => {
    if (locked || stage.isDone()) return;
    locked = true;
    shakeBtn.disabled = true;
    slider.disabled = true;
    countdown?.stop();
    const half = widths[round] / 2;
    const score = zoneScore(Math.abs(Number(slider.value) - zoneCentre), half);
    scores.push(score);
    stage.setFeedback(
      timedOut ? "Time's up — hands shaken anyway" : verdict(score),
      score >= 0.85 ? 'great' : score >= 0.5 ? 'good' : 'bad',
    );
    centre.classList.toggle('act-is-close', score >= 0.7);
    centre.textContent = score >= 0.7 ? 'Deal!' : 'Hmm…';
    stage.later(() => {
      round += 1;
      if (round >= ROUNDS) {
        const avg = scores.reduce((a, b) => a + b, 0) / ROUNDS;
        stage.finish({ score: avg, label: labelFor(avg) });
      } else {
        startRound();
      }
    }, 800);
  };

  shakeBtn.addEventListener('click', () => shake(false));
  slider.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      shake(false);
    }
  });

  startRound();
  raf = requestAnimationFrame(loop);
  return promise;
}
