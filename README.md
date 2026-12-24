# The Presidency — Kenya 2027

A 3D Kenyan political campaign game. Win **50% + 1** nationally and at least
**25% in 24 of 47 counties** over 10 turns to the 10 August 2027 election.

Built by the internal team: Felix Mboya (developer), Grace Wanjiru (UI/UX),
and the full team in `../TEAM.md`. Prototype — local only until Vanesa approves
pushing to `Ligawa25472/The-Presidency`.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build to dist/
npm run preview  # preview the build
```

## Play

- Drag to orbit, scroll/pinch to zoom, tap any of the 47 counties.
- County panel shows the real Governor, Senator, Woman Rep, MP and MCA counts.
- Two actions per turn: Rally (selected county), Coalition (region), Media
  (national). End Turn raises funds, the rival campaigns, and an event card lands.
- After turn 10: election night — counties declare one by one on the 3D map,
  with the national total and the 24-county rule tracked live.

## Tech

Vite + TypeScript + Three.js (WebGL). 47 counties extruded from real boundaries
(geoBoundaries gbOpen KEN ADM1, public domain, via RCMRD), golden-hour lighting,
ACES tone mapping, soft shadows. HUD is HTML/CSS per Grace's design system
(`src/ui/grace-design.css`). Leaders data derived from the roster CSVs in
`../` by `scripts/build_counties.py`; only trimmed JSON ships.

Neutral politics: fictional candidate, real leaders in county panels only.
No chart/bitcoin/forex imagery — the map is the chart.
