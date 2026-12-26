/**
 * THE PRESIDENCY — presidential action mini-games (Grace Wanjiru + Samuel).
 *
 * You are already President, governing. Four self-contained overlay games:
 * a county baraza (playRally), a press briefing (playDebate), a market
 * visit (playMarket) and a governors' meeting (playHandshake). Function
 * names are kept for compatibility; everything the player reads is
 * governing. Each renders into `container`,
 * plays in ~10–25 seconds, then resolves and removes itself completely
 * (DOM, timers, animation frames and listeners), restoring focus.
 *
 *   import { playRally, playDebate, playMarket, playHandshake }
 *     from './ui/actions';
 *
 *   const { score, label } = await playRally(appEl, 'Kisumu'); // county baraza
 *   // score: 0..1 — scale it into support/funds however the move requires.
 *   // label: short outcome line, safe to show the player as-is.
 *
 * Closing with the ✕ button or Escape resolves early with the partial
 * score earned so far, so a game can never soft-lock a turn.
 * Keyboard: Space/Enter = main button, 1–3 briefing answers, 1–9 market
 * stalls, arrow keys move the handshake slider. All targets ≥ 48px.
 */
import './actions.css';
import {
  JOURNALIST,
  PRESS_QUESTIONS,
  chantFor,
  chiefOfStaffLine,
  consequenceFor,
  countyFlavour,
  headlineFor,
  journalistLine,
  momentLine,
  radioLine,
  regionFlavour,
  resultLabelFor,
  socialPost,
  traderGreeting,
  variedPick,
} from '../game/human';

export type ActionResult = {
  /** 0..1 — 0 = flop, 1 = perfect play. */
  score: number;
  /** Short player-facing outcome, e.g. "Kisumu roared — the chant followed the bus". */
  label: string;
  /** Optional consequence story line, shown under the label. */
  story?: string;
  /** Optional headline/radio/social line, shown small under the story. */
  sub?: string;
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

function verdict(score: number, seed = 'moment'): string {
  return momentLine(score, seed);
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
  closeBtn.setAttribute('aria-label', 'Leave early — Neema will reschedule');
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
        story: result.story,
        sub: result.sub,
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
      );
      if (final.story) {
        const story = el('div', 'act-result-sub', final.story);
        // A story sentence, not a label: undo the small-caps label styling.
        story.style.textTransform = 'none';
        story.style.letterSpacing = 'normal';
        story.style.fontSize = '15px';
        story.style.fontWeight = '500';
        story.style.lineHeight = '1.45';
        story.style.maxWidth = '42ch';
        resultBox.append(story);
      }
      resultBox.append(
        el('div', 'act-result-sub', final.sub ?? 'Peter is warming up the motorcade…'),
      );
      body.replaceChildren(resultBox);
      window.setTimeout(() => {
        overlay.remove();
        if (previouslyFocused && document.contains(previouslyFocused)) {
          previouslyFocused.focus({ preventScroll: true });
        }
        resolvePromise(final);
      }, 2100); // long enough to read the story line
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
/* 1. County baraza — answer the crowd when the needle crosses green  */
/* ------------------------------------------------------------------ */

export function playRally(
  container: HTMLElement,
  countyName: string,
): Promise<ActionResult> {
  const ROUNDS = 3;
  const scores: number[] = [];
  const flavour = countyFlavour(countyName);
  const labelFor = (score: number): string =>
    resultLabelFor('baraza', countyName, score);

  const { stage, promise } = createStage(
    container,
    {
      kicker: `County Baraza · ${flavour.region}`,
      title: countyName,
      instruction:
        `${flavour.scene} People here keep raising ${flavour.localIssue}. ` +
        `${chiefOfStaffLine('baraza', countyName)} ` +
        'Tap <strong>ANSWER THE CROWD</strong> when the needle crosses the <strong>green</strong> — ride the applause, three times.',
    },
    () => ({
      score: scores.length
        ? (scores.reduce((a, b) => a + b, 0) / ROUNDS) * 0.9
        : 0,
      label: `You left the ${countyName} baraza early — Neema’s team stayed to listen`,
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
  meterLabels.append(el('span', undefined, 'A murmur'), el('span', undefined, 'Full chant'));

  const cheerBtn = el('button', 'act-btn act-btn-gold act-btn-big', 'Answer the crowd!');
  cheerBtn.type = 'button';

  stage.body.append(crowd, meter, meterLabels, cheerBtn);
  stage.setFeedback(chantFor(countyName));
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
    stage.metaText.textContent = `Baraza moment ${round + 1} of ${ROUNDS}`;
    stage.setFeedback(
      round === 0
        ? 'Wait for the applause to rise…'
        : round === 1
          ? 'Again — they are warmed up now'
          : 'One more — make it count',
    );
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
      score >= 0.85 ? chantFor(countyName) : verdict(score, `baraza:${countyName}`),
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
        stage.finish({
          score: avg,
          label: labelFor(avg),
          story: consequenceFor('baraza', countyName, avg),
          sub: headlineFor(countyName, avg),
        });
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
/* 2. Press briefing — 3 quick questions from Zawadi, against the clock */
/* ------------------------------------------------------------------ */

export function playDebate(
  container: HTMLElement,
  journalistName = JOURNALIST.name,
): Promise<ActionResult> {
  const QUESTIONS = 3;
  const TIME_MS = 8000;
  const deck = shuffle(PRESS_QUESTIONS).slice(0, QUESTIONS);
  const scores: number[] = [];
  const labelFor = (score: number): string =>
    resultLabelFor('press', 'State House', score);

  const { stage, promise } = createStage(
    container,
    {
      kicker: 'Presidential Press Briefing',
      title: 'State House Briefing Room',
      instruction:
        `${journalistLine()} ${chiefOfStaffLine('press', 'State House')} ` +
        'Pick your answer <strong>before Zawadi taps her stopwatch</strong> — keys <strong>1–3</strong> work too.',
    },
    () => ({
      score: scores.length
        ? (scores.reduce((a, b) => a + b, 0) / QUESTIONS) * 0.9
        : 0,
      label: 'You ended the briefing early — Zawadi raised an eyebrow',
    }),
  );

  const tv = el('div', 'act-tv');
  const tvTop = el('div', 'act-tv-top');
  tvTop.append(el('span', 'act-live', 'Live'), el('span', 'act-tv-channel', `With ${JOURNALIST.name}`));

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
  const journalistInitials =
    journalistName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || 'R';
  podiums.append(
    podium('act-is-you', 'RAIS', 'You, the President'),
    el('div', 'act-vs', 'Q&A'),
    podium('act-is-rival', journalistInitials, journalistName),
  );

  const questionEl = el('p', 'act-question');
  const timer = timerBar();
  const choicesEl = el('div', 'act-choices');

  const audience = el('div', 'act-audience');
  const audienceTrack = el('div', 'act-audience-track');
  const audienceFill = el('div', 'act-audience-fill');
  audienceTrack.append(audienceFill);
  const audienceLabels = el('div', 'act-meter-labels');
  audienceLabels.append(el('span', undefined, 'Press room confidence'), el('span', undefined, ''));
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
      stage.finish({
        score: avg,
        label: labelFor(avg),
        story: consequenceFor('press', 'State House', avg),
        sub: radioLine('State House'),
      });
      return;
    }
    answered = false;
    const q = deck[index];
    stage.setDots(index, QUESTIONS);
    stage.metaText.textContent = `Question ${index + 1} of ${QUESTIONS} · Zawadi is watching`;
    stage.setFeedback('Your answer, Rais?');
    questionEl.style.whiteSpace = 'pre-line';
    questionEl.textContent = `${q.context}\n${q.question}`;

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
        ? 'Zawadi moves on: “Time.”'
        : quality >= 0.9
          ? variedPick(
              [
                'Zawadi nods. Pens are moving',
                'A clear answer — the room feels it',
                'That answer will lead the bulletin',
              ],
              'press:great',
            )
          : quality >= 0.4
            ? 'A safe answer — Zawadi taps her stopwatch'
            : 'That raised more questions than it answered',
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
/* 3. Market visit — greet traders, hear prices, build a combo         */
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

  const flavour = countyFlavour(countyName);
  const scoreNow = (): number =>
    clamp01(
      (hits / TARGETS) * 0.75 +
        timeLeftFrac * 0.15 * (hits / TARGETS) +
        (Math.min(bestCombo, TARGETS) / TARGETS) * 0.1,
    );
  const labelFor = (score: number): string =>
    resultLabelFor('market', countyName, score);

  const { stage, promise } = createStage(
    container,
    {
      kicker: `Presidential Market Visit · ${flavour.region}`,
      title: `${countyName} Market`,
      instruction:
        `You are at ${flavour.market}. Someone presses ${flavour.food} on you before you can refuse. ` +
        `${chiefOfStaffLine('market', countyName)} ` +
        'Tap the <strong>glowing stall</strong> to greet <strong>five traders</strong> and hear real prices before the market closes. Keys <strong>1–9</strong> work too.',
    },
    () => ({ score: scoreNow() * 0.9, label: `You slipped out of ${countyName} market early` }),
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
  stage.metaText.textContent = 'Five traders to greet';
  stage.setFeedback('Karibu! Find who is waving');

  const finishGame = () => {
    if (over) return;
    over = true;
    countdown.stop();
    const score = scoreNow();
    stage.finish({
      score,
      label: labelFor(score),
      story: consequenceFor('market', countyName, score),
      sub: socialPost(countyName),
    });
  };

  const countdown = startCountdown(timer.fill, TIME_MS, () => {
    timeLeftFrac = 0;
    stage.setFeedback('Market is closing — asante for coming', 'bad');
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
        i === target ? `Stall ${i + 1} — trader waving you over, tap now` : `Stall ${i + 1}`,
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
        combo >= 2
          ? `On a roll — ${combo} greetings in a row`
          : `${hits} of ${TARGETS} traders greeted`;
      stage.metaText.classList.toggle('act-is-hot', combo >= 3);
      stage.setFeedback(
        hits >= TARGETS
          ? 'Everyone greeted — asante sana!'
          : traderGreeting(countyName, hits - 1),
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
      stage.metaText.textContent = `${hits} of ${TARGETS} traders greeted`;
      countdown.penalise(1000); // wrong stall costs a second
      const stall = stalls[i];
      stall.classList.add('act-is-wrong');
      stage.later(() => stall.classList.remove('act-is-wrong'), 320);
      stage.setFeedback(
        variedPick(
          [
            'Pole! That trader just wanted a sale',
            'Wrong stall — follow the wave',
            'That stall was not waving at you',
          ],
          `market:wrong:${countyName}`,
        ),
        'bad',
      );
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
/* 4. Governors' meeting — slide the agreement into the moving zone    */
/* ------------------------------------------------------------------ */

export function playHandshake(
  container: HTMLElement,
  region: string,
): Promise<ActionResult> {
  const ROUNDS = 2;
  const TIME_MS = 12000;
  const widths = [26, 18]; // deal zone shrinks in round 2
  const scores: number[] = [];
  const flavour = regionFlavour(region);
  const labelFor = (score: number): string =>
    resultLabelFor('governors', region, score);

  const { stage, promise } = createStage(
    container,
    {
      kicker: 'Governors’ Meeting',
      title: `${region} Governors`,
      instruction:
        `${flavour.scene} The governors keep raising ${flavour.localIssue}. ` +
        `${chiefOfStaffLine('governors', region)} ` +
        'Slide the national–county agreement into the <strong>green zone</strong> both sides can live with, then <strong>shake on it</strong>.',
    },
    () => ({
      score: scores.length ? (scores.reduce((a, b) => a + b, 0) / ROUNDS) * 0.9 : 0,
      label: `You left the ${region} governors early — the tea went cold`,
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
  const centre = el('div', 'act-deal-centre', 'Tea?');
  const regionInitials =
    region
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || 'KE';
  deal.append(side('YOU', 'You', true), centre, side(regionInitials, `${region} governors`, false));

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
  slider.setAttribute('aria-label', 'National–county agreement — slide into the green zone');
  track.append(zoneEl, slider);
  const sliderLabels = el('div', 'act-slider-labels');
  sliderLabels.append(
    el('span', undefined, 'National govt funds more'),
    el('span', undefined, 'Counties carry more'),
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
    stage.metaText.textContent =
      round === 0 ? 'First round — listen to the governors' : 'Second round — the tea is getting cold';
    stage.setFeedback(
      round === 0 ? 'Meet where both sides can live…' : 'One more round — closer this time',
    );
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
      centre.textContent = inZone ? 'Sawa!' : 'Tea?';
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
      timedOut
        ? 'Time — hands shaken anyway, tea poured'
        : verdict(score, `governors:${region}`),
      score >= 0.85 ? 'great' : score >= 0.5 ? 'good' : 'bad',
    );
    centre.classList.toggle('act-is-close', score >= 0.7);
    centre.textContent = score >= 0.7 ? 'Sawa!' : 'Hmm…';
    stage.later(() => {
      round += 1;
      if (round >= ROUNDS) {
        const avg = scores.reduce((a, b) => a + b, 0) / ROUNDS;
        stage.finish({
          score: avg,
          label: labelFor(avg),
          story: consequenceFor('governors', region, avg),
          sub: headlineFor(region, avg),
        });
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
