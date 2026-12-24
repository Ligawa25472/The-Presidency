# Design Notes — The Presidency UI

Grace Wanjiru → Felix Mboya. Companion to `grace-design.css` (same folder).
Import the CSS once in `main.ts`: `import "./ui/grace-design.css";`
Do not override tokens locally — change the token in the CSS file so every
screen moves together. No JS is specified here beyond the state classes noted.

## Rules that keep it from looking AI-generated

- The 3D Kenya is the interface. HUD is a thin frame: top bar, bottom dock,
  one context panel. No permanent sidebars, no card grids over the map,
  no boxes inside boxes.
- One gold primary action per screen. Gold = "this matters". Green/red only
  ever mean support rising/falling. Kenya-flag colours are never decoration.
- Panels are solid ink-navy (88–96% opacity), hairline borders, one soft
  shadow. No glassmorphism, no purple gradients, no emoji icons — drawn SVG
  icons only, 22px in the dock / 16px in chips, `stroke="currentColor"`.
- Numbers are tabular everywhere (already set in the CSS) so votes, funds and
  percentages never jitter while counting. Count once, then hold still.

## Fonts

Stacks are system-safe; nothing external is required. Optional upgrade: load
Archivo (700/800) + Inter (400/500/600/700) from Google Fonts in `index.html`
with `display=swap` — the stacks pick them up automatically, and the game
must look right if they never load. Test both states before merge.

## HTML structure

```html
<body>
  <div class="game-shell" id="shell">            <!-- add .is-broadcast on election night -->
    <canvas class="scene-canvas" id="scene"></canvas>

    <div class="hud-layer">
      <!-- Top HUD -->
      <header class="hud-top">
        <div class="hud-brand">
          <span class="hud-brand-name">The <em>Presidency</em></span>
          <span class="hud-turn num">Turn 3 of 10 · 14 May 2027</span>
        </div>
        <div class="hud-stats">
          <div class="hud-stat">
            <span class="hud-stat-label">Funds</span>
            <span class="hud-stat-value">KSh 42.5M</span>
          </div>
          <div class="hud-stat">
            <span class="hud-stat-label">National support</span>
            <span class="hud-stat-value hud-stat-value--gold">47.2%</span>
          </div>
          <div class="hud-stat hud-stat--secondary">  <!-- hidden on phone -->
            <span class="hud-stat-label">Counties ≥25%</span>
            <span class="hud-stat-value">19 / 24</span>
          </div>
        </div>
      </header>

      <!-- Bottom action dock -->
      <nav class="dock" aria-label="Campaign actions">
        <button class="dock-btn">
          <svg class="dock-icon" aria-hidden="true">…</svg>
          <span class="dock-label">Rally</span>
          <span class="dock-cost">KSh 4.2M</span>
        </button>
        <button class="dock-btn">… Coalition …</button>
        <button class="dock-btn">… Media …</button>
        <span class="dock-sep" aria-hidden="true"></span>
        <button class="dock-btn dock-btn--primary">
          <svg class="dock-icon" aria-hidden="true">…</svg>
          <span class="dock-label">End Turn</span>
        </button>
      </nav>
    </div>

    <div class="scrim" id="scrim"></div>

    <!-- County panel: right slide-in (desktop) / bottom sheet (mobile) -->
    <aside class="county-panel" id="county-panel" aria-hidden="true"
           aria-labelledby="county-name">
      <span class="panel-grabber" aria-hidden="true"></span>
      <div class="panel-head">
        <div class="panel-head-row">
          <div>
            <p class="kicker">Rift Valley</p>
            <h2 class="panel-title" id="county-name">Nakuru</h2>
            <p class="panel-subtitle num">1,054,856 registered voters</p>
          </div>
          <button class="panel-close" aria-label="Close county panel">
            <svg aria-hidden="true">… × …</svg>
          </button>
        </div>
      </div>

      <div class="panel-body">
        <section class="panel-section">
          <p class="kicker kicker--muted panel-section-title">Support</p>
          <div class="support-bar" role="img"
               aria-label="Your support 54 percent, rival 46 percent">
            <div class="support-fill" style="width:54%"></div>
            <span class="support-marker"></span>
          </div>
          <div class="support-legend">
            <span class="is-you">You <strong>54%</strong></span>
            <span class="is-rival">Rival <strong>46%</strong></span>
          </div>
        </section>

        <section class="panel-section">
          <div class="panel-stats">
            <div class="stat"><span class="stat-label">MPs</span>
              <span class="stat-value num">11</span></div>
            <div class="stat"><span class="stat-label">MCAs</span>
              <span class="stat-value num">55</span></div>
            <div class="stat"><span class="stat-label">Turnout ’22</span>
              <span class="stat-value num">63%</span></div>
          </div>
        </section>

        <section class="panel-section">
          <p class="kicker kicker--muted panel-section-title">Leaders</p>
          <ul class="leader-list">
            <li class="leader-row">
              <span class="leader-role">Governor</span>
              <span class="leader-name">— from roster —</span>
            </li>
            <li class="leader-row">
              <span class="leader-role">Senator</span>
              <span class="leader-name">— from roster —</span>
            </li>
            <li class="leader-row">
              <span class="leader-role">Woman Rep</span>
              <span class="leader-name">— from roster —</span>
            </li>
          </ul>
        </section>

        <section class="panel-section">
          <p class="kicker kicker--muted panel-section-title">Top issues</p>
          <div class="chip-row">
            <span class="chip chip--issue">Cost of living</span>
            <span class="chip chip--issue">Water</span>
            <span class="chip chip--issue">Youth jobs</span>
          </div>
        </section>
      </div>

      <div class="panel-foot">
        <button class="btn btn-gold btn-block">
          Hold rally here <span class="btn-cost">· KSh 4.2M · +2–4%</span>
        </button>
        <p class="panel-foot-note">Cost and expected effect, before you commit.</p>
      </div>
    </aside>

    <!-- Title screen, over the live 3D Kenya -->
    <section class="title-screen" id="title">
      <p class="kicker title-kicker">Kenya · 10 August 2027</p>
      <h1 class="title-name">The <em>Presidency</em></h1>
      <hr class="title-rule">
      <p class="title-sub">Fifty percent plus one. Twenty-five percent in
        twenty-four counties. Ten turns to get there.</p>
      <div class="title-actions">
        <button class="btn btn-gold">Start Campaign</button>
        <button class="btn btn-ghost">How to Play</button>
      </div>
      <p class="title-meta">47 counties · One republic</p>
    </section>

    <!-- Election night (hidden until then) -->
    <div class="results-bar">… national total + .threshold …</div>
    <div class="ticker" aria-label="County results">
      <span class="ticker-label">Results</span>
      <div class="ticker-viewport">
        <div class="ticker-track">
          <span class="ticker-item"><strong>Nairobi</strong>
            <span class="is-you">52.1%</span> · <span class="is-rival">47.9%</span></span>
          <span class="ticker-sep" aria-hidden="true">·</span>
          <!-- …then duplicate the whole sequence once for the seamless loop,
               and mark the duplicate aria-hidden="true" … -->
        </div>
      </div>
    </div>

    <div class="toast" role="status" aria-live="polite"></div>
  </div>
</body>
```

Campaign/event choices use `.card` over `.scrim`: `.card-head` (kicker +
`.card-title`), `.card-body`, `.card-actions` with `.card-choice` buttons;
put the effect on the right in `.card-choice-effect` with `.delta-up` /
`.delta-down`. Candidate setup fields: `.field` + `.field-label` +
`.field-input`; party-colour pick is a row of `button.chip` with
`.is-selected` on the chosen one.

## State classes Felix toggles (no other styling hooks needed)

| Class | On | Effect |
|---|---|---|
| `.is-open` | `.county-panel`, `.scrim`, `.toast` | slides/fades in |
| `.is-expanded` | `.county-panel` (mobile) | sheet grows 62dvh → 88dvh |
| `.is-hidden` | `.title-screen` | fades out, stops taking taps |
| `.is-active` | `.dock-btn` | current mode highlighted |
| `.is-selected` | `.chip` | gold-ringed choice |
| `.is-broadcast` | `.game-shell` | election-night darkened HUD |
| `[disabled]` | any button | dimmed, untappable |

Keep `aria-hidden` in sync with `.is-open` / `.is-hidden`, move focus into the
panel/card when it opens, return focus to the map control when it closes,
and close on `Esc`. Support is never colour-only: bar width + % legend +
county height on the map all say the same thing.

## Mobile rules (≤768px, already in the CSS — Felix keeps the behaviour)

- Dock becomes a full-width thumb bar, four equal targets, costs hidden
  (cost lives in the panel/card where the decision is made).
- County panel is a bottom sheet: opens at 62dvh so the county stays visible
  above it; drag on `.panel-grabber`/`.panel-head` or tap the grabber to
  toggle `.is-expanded`; swipe down / close button / `Esc` dismisses.
  When the sheet opens, recentre the camera so the selected county sits in
  the visible strip above the sheet (desktop: recentre left of the panel).
- HUD keeps brand + turn + funds + national support; secondary stats hide.
- Title actions stack full-width; primary first. Inputs are 16px so iOS
  doesn't zoom on focus. Safe-area insets are handled — don't add padding
  that fights them.
- Every tap target ≥44px (`.btn`, `.dock-btn`, `.panel-close`,
  `button.chip` already are). Test at 360px wide and in landscape.

## Motion

Panel/sheet 240ms, fades 320ms, support bar 500ms, press feedback 140ms —
tokens in the CSS; camera flights 600–900ms in Three.js to match. Nothing
bounces. `prefers-reduced-motion` is handled in CSS (ticker holds still);
Felix mirrors it in JS: camera cuts instead of swoops, no pulsing, results
advance on tap. Ticker pauses on hover/focus; set its
`animation-duration` from content width so speed is constant.

## Before Vanesa sees a preview

Joint check, phone + desktop, live preview: title over 3D Kenya, county tap →
panel/sheet, dock actions, election-night ticker. Grace can veto anything
that looks AI-generated or cluttered; Felix can veto anything breaking the
60fps / <5MB budget. Then we solve it together — branch + PR, merge only on
Vanesa's approval.
