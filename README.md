# The Presidency — Kenya 2027

A 3D Kenyan political campaign game. Win **50% + 1** nationally and at least
**25% in 24 of 47 counties** over 10 turns to the 10 August 2027 election.

Built by the internal team: Felix Mboya (developer), Grace Wanjiru (UI/UX),
Faith Njeri (3D graphics), and the full team in `../TEAM.md`. Grace's design
(approved by Vanesa 26 Dec 2026) is in `../design/DESIGN.md` with a visual
board; this build follows it.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build to dist/
npm run preview  # preview the build
npm run simulate # balance simulation (exact shipped logic, invariants must PASS)
```

## Play

- Name your campaign, pick a party colour, then Start. How to Play explains the rules.
- Drag to orbit, scroll/pinch/double-tap to zoom, tap any of the 47 counties
  (tap-near snapping helps tiny counties; `/` or the pin button finds a county
  by name; arrow keys cycle counties).
- County panel shows the real Governor, Senator, Woman Rep, MP and MCA counts.
- Two actions per turn: Rally (selected county), Coalition (region), Media
  (national). End Turn raises funds, the rival campaigns, and an event card lands.
- After turn 10: election night — counties declare one by one on the 3D map,
  with the national total and the 24-county rule tracked live.

## Tech

Vite + TypeScript + Three.js (WebGL). 47 counties extruded from real boundaries
(geoBoundaries gbOpen KEN ADM1, public domain, via RCMRD), golden-hour lighting,
ACES tone mapping, soft shadows, two-material bevelled counties, zoom-tiered
labels, Lake Victoria shoreline, sculpted Mt Kenya, Nairobi pin, regional
acacias, adaptive pixel-ratio/shadows. HUD is HTML/CSS per Grace's design system
(`src/ui/grace-design.css`). Leaders data derived from the roster CSVs in
`../` by `scripts/build_counties.py`; only trimmed JSON ships.

Neutral politics: fictional candidate, real leaders in county panels only.
No chart/bitcoin/forex imagery — the map is the chart.

## Driving game + President Simulator

Campaign: drive the real campaign bus yourself — **W/↑** accelerate,
**S/↓** brake/reverse, **A/D** steer, **Space** handbrake/drift,
**Shift** boost, **C** camera (chase/top/close), **H** horn, mouse-drag
orbit, wheel zoom. Mobile: joystick + GAS/BRAKE pedals. Roads connect all
47 county towns; follow the gold arrow/minimap and drive into the ring to
unlock rally/market/coalition actions.

Win the election (or tap **President Simulator** on the title screen) to
govern Kenya for 5 years / 20 quarters: economy, budget, tax, debt,
cabinet, parliament bills and impeachment risk, 47-county devolution,
resources & minerals (Turkana oil, Kwale titanium, soda ash, gold,
geothermal, water, forests, wildlife/tourism, agriculture, fisheries),
KDF/police/border/intelligence/disaster/peacekeeping security, health,
education, housing, transport, energy, trade/foreign and justice — all
connected, with crises, approval by group/region, legacy grade and
re-election. Progress auto-saves in localStorage.

Balance: `npm run simulate` (campaign) and `npm run simulate:president`
(governing). Support/governing numbers are invented; no real candidate is
endorsed. Real county leaders are shown for information only.
