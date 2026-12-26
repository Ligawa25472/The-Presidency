# The Presidency — President Simulator

You are already President of Kenya. **Govern for five years** (20 quarters):
economy, cabinet, Parliament, 47 counties, resources & minerals, military &
security, health, education, housing, energy, trade, justice — and the
crises in between. Earn re-election, retire with a legacy, or lose the
country. There is no campaign mode.

The 3D country fills the top of the screen and your decision cards sit in
a hand along the bottom — Neema's note on the left, End Quarter on the
right. Tap a card (or flick it up) to play it. Tap any county to visit
it: the camera flies there and Peter brings the presidential bus round.
There is no driving. Hold barazas, face the press, walk markets, and
meet governors.
County panels show the real Governor, Senator, Woman Rep, MP and MCA
counts; governing numbers are fictional and no real leader is endorsed.
Fictional staff/citizens (chief of staff Neema Barasa, driver Peter
Njoroge, journalist Zawadi Muthoni…) guide and challenge you.

## Run

```bash
npm install
npm run dev                # http://localhost:5173
npm run build              # production build to dist/
npm run simulate           # legacy balance invariants
npm run simulate:president # governing balance (winnable + losable)
```

## Tech

Vite + TypeScript + Three.js (WebGL). 47 counties from real boundaries
(geoBoundaries gbOpen KEN ADM1), hand-painted poster UI, handcrafted
variation in crowd/bus/stalls/flags, procedural sound, auto-save in
localStorage. Internal team personas operated by Jewel; design in
`../design/DESIGN.md`.
