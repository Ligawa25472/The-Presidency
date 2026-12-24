# QA Checklist — The Presidency (Kenya 2027 prototype)

QA / performance / graphics review. Owner of fixes: coordinator (Felix) + Grace (design veto).
Context: Vanesa rejected the previous graphics as bad. Bar for this build: **great 3D,
professional, not AI-looking, friendly on all devices.** A passing build is not a pass —
every item below is checked on the live preview, phone + desktop, before Vanesa sees it.

**Snapshot reviewed:** 2026-12-24 ~14:47 EAT, `src/main.ts` (269 lines, being actively
integrated while reviewed — re-verify §6 after integration settles), Grace CSS in
`src/ui/grace-design.css` + `src/ui/DESIGN-NOTES.md`, data in `src/data/`.

**Build:** `npm run build` ✅ passes (`tsc --noEmit && vite build`, 2.29s).
`dist/assets/index-*.js` 676.50 kB (gzip 177.94 kB), CSS 22.32 kB (gzip 4.88 kB).
Vite chunk-size warning only. Well under the <5 MB budget; watch parse time on low-end
Android, not download size (Three.js + inlined GeoJSON/counties dominate the JS).

**Data sanity (verified):** 47 counties in `counties.json`, 47 GeoJSON features, codes
1–47 match on both sides, no missing governor/senator/woman-rep names, weights sum 307.
GeoJSON = 142 polygons / 6,828 ring points → **142 extruded meshes + 142 edge-line objects**.

---

## 1. Graphics quality bar (pass/fail, judged on screenshots — desktop + phone)

The 3D Kenya is the interface. If any of these fail, it does not ship to Vanesa.

### 1.1 The map itself
- [ ] Kenya is instantly recognisable at title distance: coastline, Lake Victoria notch,
      northern frontier, no county missing, doubled, or floating detached (check the
      142-polygon counties: islands/coastal fragments sit at the same height as parents).
- [ ] County borders read as one continuous country — no gaps showing ocean between
      neighbours, no overlapping z-fighting shimmer on shared edges while orbiting.
- [ ] Extrusion looks crafted, not extruded-SVG: bevel catches light, side walls darker
      than tops, selected county lifts smoothly (no pop) and is unmistakable.
- [ ] Support colour scale is legible and honest: red → stone → green, 50% reads neutral,
      extremes don't clip to neon or mud. Colour is never the only signal (height + %
      in panel agree).
- [ ] Edge lines are a hairline accent, not a wireframe cage (current opacity 0.20 —
      check at phone size; if it looks like a mesh/Tron grid, cut it).
- [ ] Shadows ground the country on the ocean disc: soft, one direction, no acne/peter-
      panning on bevels, no shadow-map edge visible at max zoom-out (shadow camera ±55).

### 1.2 Scene dressing — the "AI-generated" traps
- [ ] Sky: golden-hour gradient must not band (check 8-bit banding on phone OLED) and
      must not read as a generic purple/orange AI gradient. Horizon line where ocean
      disc (r=150) meets sky is invisible at every orbit angle/zoom.
- [ ] Mt Kenya reads as a mountain, not a 7-sided party hat; snow cap sits on the cone
      with no gap/float at close zoom. Same for Lake Victoria disc: no hard circle edge
      cutting across county tops, no z-fight flicker.
- [ ] Trees (260 instanced cones): none in the lake/ocean, none floating above or sunk
      into county tops, none on Nairobi. Density looks placed, not sprinkled. If they
      read as green party hats at title distance, restyle or remove — fewer, better.
- [ ] Nairobi beacon/glow: subtle pulse, not a lens-flare orb; point light doesn't blow
      out Kiambu/Machakos tops to white.
- [ ] No emoji icons, no glassmorphism, no purple gradients, no boxes-inside-boxes,
      one gold primary per screen (Grace's rules, DESIGN-NOTES.md). Green/red only mean
      support up/down; flag colours never decoration.
- [ ] Typography: title/HUD/panel look editorial with system fonts AND with Archivo/Inter
      if loaded; tabular numbers — funds/% never jitter while changing.
- [ ] Election night actually looks like night: sky, fog, ocean and HUD darken together
      (`.is-broadcast`), declared counties flip green/gold/red crisply, ticker looks like
      a broadcast lower-third. Confetti (win only) is paper-like, not square points.

### 1.3 Motion
- [ ] Camera flights 600–900 ms, ease-out, no overshoot/bounce; drag orbit has no lag,
      rubber-banding, or axis flip at phi limits (0.45–1.25).
- [ ] Panel/sheet 240 ms, fades 320 ms, support bar 500 ms (CSS tokens) — JS camera and
      county lift move in the same tempo, nothing snaps.
- [ ] Title auto-rotate is slow and stops the instant the user drags/taps Start.
- [ ] `prefers-reduced-motion`: no auto-rotate, no beacon pulse, camera cuts, ticker
      still, results advance on tap (CSS handles its half; JS must mirror — see §6).

## 2. Device & performance budgets

| Budget | Target | How to measure |
|---|---|---|
| Frame rate, desktop | 60 fps orbit/zoom/fly-to | DevTools FPS meter, 10 s drag orbit |
| Frame rate, mid Android (e.g. Galaxy A-series) | ≥30 fps sustained, no thermal throttle in 5 min | Real device, title auto-rotate + orbit |
| Frame rate, iPhone (Safari) | 60 fps, no scroll/zoom hijack | Real device, pinch + drag |
| First paint of 3D Kenya | < 2.5 s on 4G, title text readable before scene ready | Lighthouse / throttled reload |
| JS+CSS transfer | < 250 kB gzip total (now ~183 kB ✅) | `npm run build` output |
| Draw calls | < 350 incl. shadow pass (now ~284 scene + shadow casters — tight) | `renderer.info.render.calls` |
| Pixel ratio | ≤2 desktop, ≤1.75 phone, adaptive drop if fps < 30 | Code check + device |
| Shadow map | 2048 desktop, 1024 phone | Code check |
| Memory | No growth over 10 turns + election night; geometries/materials disposed or reused | DevTools heap snapshot ×2 |
| Battery/idle | RAF pauses when tab hidden; no render when nothing moves (or capped) | `visibilitychange` check |

Current risk settings to verify against the table: `antialias:true` + DPR up to 2 +
PCFSoft 2048 shadows + 142 unique materials/geometries + 142 `EdgesGeometry` line sets,
all cast/receive shadow, unconditional `requestAnimationFrame` loop. Fine on desktop;
the phone column is where this build lives or dies. Adaptive quality (DPR → shadow size
→ edge lines → trees) is the expected fix, not removing counties.

## 3. Device / viewport matrix (run §4 core flows on each)

- [ ] Desktop 1920×1080 and 1366×768 (Chrome) — full HUD, right panel, dock centred.
- [ ] Laptop trackpad: two-finger scroll zoom, drag orbit, click county.
- [ ] Tablet 1024×768 / iPad portrait+landscape — panel 340 px, no HUD crowding.
- [ ] Phone 390×844 (iPhone) and 360×800 (Android) portrait — bottom sheet, thumb dock,
      secondary HUD stats hidden, safe-area (notch/home bar) respected.
- [ ] Phone landscape (≤480 px height) — dock usable, sheet doesn't bury the map,
      title fits without scroll.
- [ ] Small/zoomed: 320 px wide and 200% browser zoom — no clipped buttons, no overlap.
- [ ] Slow 4G + cold cache; WebGL unavailable/blocked → graceful message, not black page.

## 4. Functional test matrix

### 4.1 Title
- [ ] Loads over live 3D Kenya; title, 50%+1 / 25%-in-24 rule, Start visible without scroll
      on every §3 viewport; Kenya framed whole in portrait (not cropped E–W).
- [ ] Dragging on the title orbits (or title copy doesn't promise it — see §6 P1).
- [ ] Start Campaign → title fades, HUD + dock appear, Turn 1 event card opens, focus
      lands sensibly, map tappable after card dismissed.

### 4.2 County tap / panel / bottom sheet
- [ ] Tap each of: Nairobi, Mombasa, Vihiga (small), Turkana, Marsabit (large), a coastal
      multi-polygon county, a Lake Victoria county — correct name/region/code, leaders
      (governor/senator/woman rep + party), MPs, MCAs, issues, support % + bar agree
      with map colour/height.
- [ ] Small counties are tappable at default zoom on phone (≥44 px effective target or
      nearest-county snap); a tap between counties does nothing, doesn't deselect wildly.
- [ ] Drag-orbit starting on a county does NOT select it (movement threshold); tap after
      zoom/pinch selects the county under the finger, not an offset one.
- [ ] Desktop: panel slides from right, county recentres left of panel, stays visible.
      Phone: bottom sheet at 62dvh, county visible in strip above sheet, grabber drag /
      tap expands to 88dvh, swipe-down/×/Esc dismisses, camera flies home.
- [ ] Panel scrolls internally (long leader names, e.g. hyphenated) without scrolling
      the page or orbiting the map; rally button in panel always reachable.
- [ ] Selecting a second county while panel open swaps content + lift, no stale data.

### 4.3 Actions: rally / coalition / media
- [ ] Rally with no county selected → toast prompts to tap a county, no funds/actions spent.
- [ ] Rally in selected county: −KSh 18m, −1 action, support up there + small neighbour
      (same-region) lift, colour/height/panel/HUD all update, % shown to 1 decimal max.
- [ ] Coalition: −KSh 25m, lifts selected county's region only; with nothing selected
      behaviour matches the toast copy exactly (see §6 P1 — currently shifts ALL counties
      while saying "weakest region").
- [ ] Media: −KSh 14m, small national lift everywhere; HUD national % moves accordingly.
- [ ] Insufficient funds → blocked with toast, nothing spent. 0 actions left → blocked,
      End Turn still works. Buttons show disabled state where Grace specified it.
- [ ] Support clamps 5–92; repeated rallies show diminishing/clamped gains, colour scale
      doesn't extrapolate past red/green endpoints (see §6 P2).

### 4.4 End turn + event
- [ ] End Turn: turn +1, +KSh 22m, actions reset to 2, rival drift moves counties both
      ways, toast + event card appear, HUD/panel refresh.
- [ ] Each event choice applies its stated cost/effect once (double-tap doesn't double-
      apply); event costs can't drive funds negative without the UI saying so (§6 P2).
- [ ] Events cycle turns 1–10 without repeating back-to-back oddly; card is dismissible
      only by choosing (or Esc behaviour is deliberate), scrim blocks map taps behind it.
- [ ] Turn 10 End Turn → election night (not an 11th turn, no extra event card).

### 4.5 Election night: win / runoff (both paths must be forced and seen)
Needs a dev hook to force outcomes (query param or console function, stripped/gated for
release) — playing 10 honest turns per path is not a test plan. Request from coordinator.
- [ ] Win (>50% AND ≥24 counties ≥25%): 47 declarations, ticker counts 1→47, national %
      and 25%-rule count correct at each step, PRESIDENT-ELECT card, confetti, Play again.
- [ ] Runoff A (>50% but <24 counties): "24-county rule missed" copy, no confetti.
- [ ] Runoff B (≤50%): round-two copy, numbers match final map colours (green ≥50,
      gold 25–49, red <25).
- [ ] Sequence ≈12 s (47 × 260 ms) with a skip/fast-forward; reduced-motion steps on tap;
      dock/panel gone, county taps inert, ticker text never overflows phone width.
- [ ] Play again fully resets (funds/turn/support/camera/title) — reload is acceptable
      only if it lands back on a clean title with no flash of HUD/dock.

### 4.6 Resize / rotate / lifecycle
- [ ] Resize desktop narrow↔wide mid-game, panel open: canvas refits, aspect correct
      (no stretched Kenya), panel switches right↔bottom-sheet at 768 px, selection kept.
- [ ] Rotate phone portrait↔landscape on title, panel open, event card open, election
      night: nothing clipped, dock/sheet/ticker respect safe areas, camera reframes.
- [ ] Browser chrome show/hide on mobile scroll gestures doesn't jump the canvas (dvh).
- [ ] Tab away/back, lock phone mid-election-night: resumes without time-jump or
      duplicated declarations; WebGL context loss shows recovery, not frozen frame.

### 4.7 Accessibility & input parity
- [ ] Keyboard: Tab reaches Start/dock/panel close/rally/event choices, gold focus ring
      visible over map, Esc closes panel/card, Enter/Space activate. County selection
      has a non-pointer path (list/search) or is a documented prototype gap.
- [ ] Screen reader: canvas labelled, panel `aria-hidden` in sync with open state,
      toast `role=status` announces, support bar has text equivalent (not colour-only).
- [ ] Touch: pinch zoom doesn't also orbit/select; two-finger drag, palm touch, and
      `pointercancel` (incoming call, gesture nav) don't stick the camera in drag mode.
- [ ] Forced-colours mode: buttons/panel/support fill still distinguishable (CSS ready).

## 5. Regression sweep (every build Vanesa is shown)

- [ ] §4.1–4.5 happy path once on desktop + once on a real phone, screenshots saved.
- [ ] `npm run build` clean; bundle sizes recorded; no console errors/warnings.
- [ ] No placeholder/lorem/invented names; every leader name spot-checked against roster.
- [ ] Grace veto pass (looks AI-generated/cluttered?) + Felix veto pass (60 fps / budget?).

## 6. Known risks found in code (2026-12-24 snapshot — verify, coordinator integrating)

**P0 — likely visible breakage**
1. `[hidden]` vs CSS `display:flex`: `.hud-top`, `.dock`, `.ticker` set `display:flex`,
   which overrides the UA `[hidden]{display:none}`; no `[hidden]` rule exists in
   `grace-design.css`. HUD/dock/ticker may be visible on the title screen and dock may
   survive into election night despite `hidden` toggling in `main.ts`. Fix: CSS
   `[hidden]{display:none!important}` or class-based hiding everywhere.
2. Canvas/shell contract not wired: `index.html` canvas has no `.scene-canvas` class and
   `#app` is not `.game-shell`/`.hud-layer` → no `touch-action:none` (browser may hijack
   pinch/scroll gestures), stacking/pointer-events rely on DOM order. Absolute HUD
   children position against the viewport, which works until it doesn't.
3. Portrait framing: camera `dist=74`, FOV 42° vertical, `resize()` only sets aspect.
   On a 360×800 phone Kenya will crop east–west. Needs aspect-aware distance/FOV.

**P1 — wrong behaviour or feel**
4. Title screen covers the viewport with `pointer-events:auto`, so "Drag to orbit" on
   the title does nothing (only auto-rotate). Make title pass drags through or fix copy.
5. Bottom-sheet grabber is decorative: no drag/tap handler, `.is-expanded` never toggled;
   sheet open doesn't recentre the county above the sheet (desktop: left of panel).
   `flyTo` centres the county under the panel/sheet.
6. Coalition with no selection shifts **all** counties (`shiftRegion` with no region)
   while the toast says "weakest region". Pick one behaviour; copy must match maths.
7. Pinch zoom fights pointer orbit: `touchmove` pinch and `pointermove` drag both run;
   no `pointercancel` handler, no multi-pointer tracking → camera jumps/sticks.
8. Support shown raw (`${s}%`) after float gains → "48.37291%" in panel and ticker.
   Round to 1 decimal (tabular numbers already in CSS).
9. No reduced-motion handling in JS: auto-rotate, beacon pulse, camera swoops and the
   12 s election sequence ignore `prefers-reduced-motion` (DESIGN-NOTES requires it).
10. No focus management: panel/card open without moving focus, close doesn't return it;
    event card has no Esc path. `aria-hidden` on panel is handled; the rest isn't.

**P2 — polish / robustness**
11. `refreshCounty(code, animate)`: `animate` is a no-op (`animate?target:target`);
    county lift/colour snap instantly. Extrude depth is baked from *initial* support,
    so height stops meaning current support after turn 1 — tween `position.y`/scale.
12. `colorFor` extrapolates outside 20–85% (support clamps 5–92): lerp factors <0 and
    >1 overshoot the red/green endpoints. Clamp the lerp inputs.
13. Event choices can spend funds below zero (no funds check in event handlers).
14. Trees placed by centroid ±0.35° jitter at fixed height — expect some in Lake
    Victoria/ocean/neighbours, floating or sunk vs varying county depth (0.55 + s/55).
15. Election night: sky shader stays sunset while sun/fog darken; ticker is a single
    replaced text node, not Grace's scrolling `.ticker-track`; confetti is square
    `PointsMaterial` points with a sawtooth y-reset (visible pop every 10 s loop);
    no skip; Play again is `location.reload()`.
16. Perf headroom: 284+ draw calls before shadow pass, per-polygon materials/geometries,
    always-on RAF even when idle/hidden, no adaptive quality, no WebGL-fail/context-loss
    fallback, no loading state while the 676 kB bundle parses.
17. Small-county picking: raycast only, no hover highlight, no nearest-county tolerance
    — Nairobi/Mombasa/Vihiga taps on phone will frustrate. Test §4.2 early.

## 7. Sign-off gate before showing Vanesa

- [ ] All P0s fixed and re-tested on phone + desktop; P1s fixed or explicitly waived.
- [ ] §1 graphics bar judged on fresh screenshots (title, county selected, election
      night, win) at phone and desktop sizes — Grace + Felix joint pass.
- [ ] §2 budgets measured on a real mid-range Android, not just desktop DevTools.
- [ ] Win and both runoff paths seen end-to-end via the dev hook.
- [ ] Branch + PR; merge only on Vanesa's approval.
