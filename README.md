# Night Factor: Riemann's Revenge

A lane-runner where you ride a whole number and your bikes are its prime factors. Your score is the highest number you reach. It is one long run: a wipeout does not end the game, a new 2 rides in and you carry on, your score kept. The run ends only at the top: reach 2⁵³ − 1, the largest number the game holds, and the Riemann hypothesis is proved (the ending: everything fades into the vortex's white, and a fresh run begins).

Play it at <https://nightf.actor/> (the old address, edsaperia.github.io/nightfactor, redirects there). Look at each model in the game, and comment on it, in the workshop: <https://nightf.actor/workshop> ([DEVELOPING](docs/DEVELOPING.md#the-workshop)). Play two copies side by side on the same run, the default against a change, and answer OK or NO: <https://nightf.actor/compare.html> ([DEVELOPING](docs/DEVELOPING.md#the-compare-page-comparehtml)). Watch the cruise bot ride from 2 up to near the top and back, for ever: <https://nightf.actor/cruise> ([DEVELOPING](docs/DEVELOPING.md#the-cycle-nightfactorcruise)).

## How to play

- You start on 2. Swipe up for +1 and down for −1 (one change every 0.5 s). Your bikes are the number's prime factors, one lane each: 7 is one bike, 10 is a 5 and a 2, 30 is 5-3-2. A prime's power is armour: 9 is a 3-bike that can take two hits.
- **Your speed follows the number:** the bigger the number, the faster you ride.
- Everything in the road carries a prime. A bike smashes anything below its own prime and is hit by anything else; a hit divides your number by that bike's prime. Reaching 1 is a wipeout: a new 2 rides in and you carry on, your score kept.
- Now and then a **column** runs down a lane or two: cones (2s), a traffic jam or a tank platoon (each vehicle its own class's prime): a bike bigger than them ploughs straight through.
- Enemy riders and some cars move: they travel your way more slowly, and indicate before changing lane (a car never pulls into your lane within a second of you).
- Smash walls fill the road with small primes: swipe to a number whose every prime is bigger. Jump ramps add one to the bikes in their lane. The road forks; you take the branch whose bikes leave the larger number, and bikes on the other side ride off up the other branch, lost.
- Past ten billion the city goes out and you ride the critical strip of the Riemann zeta function, in **hyperspace**. There the road splits and merges, and over the wider half of each split stands an **arch**, 4 to 7 lanes: fill it exactly, a bike in every lane and none outside, and every bike gets +1. An arch is never the width you last scored.

The rules in full are in [docs/RULES.md](docs/RULES.md).

## Controls

Controls, one action per swipe: a swipe within 40° of flat changes lane, within 20° of upright changes the number, and anything between is a diagonal:

| Swipe | Keys | Does |
| --- | --- | --- |
| left / right | arrows, A / D | move the formation one lane |
| up / down | arrows, W / S | score +1 / -1 |
| up-left / up-right | Q / E | score +1, new bikes line up to that side of the lead bike |
| down-left / down-right | Z / C | score -1, same |
| pause button (the gear, bottom right) | Space, Esc | pause and resume; sound on or off is the pause screen's Sound switch (holding the key does not repeat; Enter, the pause screen's Resume button or a tap anywhere on it also resume; on the title card Space starts the game instead); see [The pause screen](docs/SCREENS.md#the-pause-screen) |

## Install it and play offline

The game installs like an app and then plays with no network at all (flight mode, the underground): the whole game, the whisper's lines and the ending's voice are kept on the device the first time it loads (Ed, question 716, 2026-12-21).

- **iPhone or iPad (Safari):** open [nightf.actor](https://nightf.actor/) and wait for the title card to say *Ready to play offline* (a few seconds after it appears, on wifi). Tap the Share button, then *Add to Home Screen*, then *Add*. Start it from its icon: it opens full screen, and from then on plays in flight mode too.
- **Desktop Chrome or Edge:** the install button at the right of the address bar (or the menu's *Cast, save and share* › *Install page as app*). Once the title card has said *Ready to play offline*, the game opens with no network, installed or in a tab.
- **Desktop Firefox:** it cannot install the game as an app, but once the title card has said *Ready to play offline*, nightf.actor opens and plays offline in a tab like any other browser.

**Updates** download in the background when the game is opened online; the copy you are playing never changes under you. When a new version is ready, the title card says *New version: tap to update*: tap it, or ignore it and the new version starts the next time the game is launched afresh. The pause screen's debug text says which version is running (`Night Factor ae017cb`) and, on its last line, how the offline copy stands. How it works: [DEVELOPING](docs/DEVELOPING.md#playing-offline-the-service-worker).

## Run it

```
npm install
npm run dev        # then open the address it prints (also works from a phone on the same wifi)
npm test           # rules tests, no browser needed
npm run typecheck  # type check (vitest does not type-check)
npm run build      # site in dist/ (game, garage, workshop, showroom, compare page and /cruise)
npm run build:single   # one self-contained file: dist-single/index.html
node scripts/bench.cjs # performance benchmark (see docs/PERFORMANCE.md)
node scripts/soak.cjs  # an hour of riding on the benchmark's harness, charted (see docs/PERFORMANCE.md)
npm run zfight         # the z-fight sweep: every place two surfaces fight over pixels, ranked (see docs/PERFORMANCE.md, Z-fighting)
```

## Credits

The whisper heard during play reads *The Riemann Hypothesis for humans* by Olga Holtz (arXiv:2612.03144, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), with each change from the original noted in `src/audio/reading/lines.json`. Text: Olga Holtz, The Riemann Hypothesis for humans, arXiv:2612.03144, CC BY 4.0. It opens with an added line ("It's a proof of the Riemann Hypothesis..."), starts from the introduction's "All sums over j use positive integers", reads every equation aloud in words, says some critical phrases twice, and leaves out the paper's acknowledgements and a few lines Ed cut. On the pause screen (its Credits card) the credit is in Japanese: ささやきの原文：オルガ・ホルツ「The Riemann Hypothesis for humans」（人間のためのリーマン予想）arXiv:2612.03144・CC BY 4.0. The test voice is [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0), whispered offline (`scripts/whisper-render.py`).

## Documentation

- [docs/RULES.md](docs/RULES.md): the rules of play in full: numbers and bikes, speed, obstacles and size classes, two- and three-lane pieces, forks, broken decks, enemy riders and moving traffic, wipeouts and the respawn, jump ramps, smash walls, mixed walls and rows, the zeta range, the sky, huge numbers, the lead bike.
- [docs/RULINGS.md](docs/RULINGS.md): every decision Ed has made about the game, by topic, with dates and question numbers.
- [docs/GLOSSARY.md](docs/GLOSSARY.md): the names for the parts of the game.
- [docs/HYPERSPACE.md](docs/HYPERSPACE.md): hyperspace, past ten billion, its rhythm-game test page, and the crystal trees (scenery for it, on a test page of their own).
- [docs/HYPERSPACE-IDEAS.md](docs/HYPERSPACE-IDEAS.md): the hyperspaces before today's, how each idea in them played, and the last commit that had it.
- [docs/SCREENS.md](docs/SCREENS.md): the dial and the score, the pause screen, the riders' numbers, the loading screen, the title card and the tutorial.
- [docs/VR.md](docs/VR.md): the game in a headset: the controls, what is different there, and how it is drawn.
- [docs/LOOK.md](docs/LOOK.md): lighting, the city, the road, the lens, the bike ladder, flyovers, river crossings, palettes, riders and running cars.
- [docs/CODE.md](docs/CODE.md): how the code is organised (the rules in `src/sim/`, kept apart from the drawing in `src/render/`), file by file.
- [docs/PERFORMANCE.md](docs/PERFORMANCE.md): the frame budget, the quality ladder, the perf report and overlay, shaders, the benchmark, the soak and z-fighting.
- [docs/DEVELOPING.md](docs/DEVELOPING.md): the debug panel, URL switches, frame scripts, the garage pages and the workshop.
- [docs/SOUND-REVIEW.md](docs/SOUND-REVIEW.md): the sound review (2026-12-19): every sound and the music measured through the game's mix, the findings ranked, and the sound lab (`/sounds.html`) to hear them.
- [docs/FIGHTS-REVIEW.md](docs/FIGHTS-REVIEW.md): the fights review (2026-12-20): the fights between machines measured over many seeds and numbers, filmed, the findings ranked, and the proposals (`?fightvar=`, `/fightvars.html`) and rules ideas for Ed.
- [docs/OUTSIDE-REPORTS.md](docs/OUTSIDE-REPORTS.md): measuring the live game on your own computer and browser, and sending the report as a pull request (`scripts/outside-perf.cjs`, reports in `perf-reports/`).
- [CLAUDE.md](CLAUDE.md): how the project is run, for the agents that build it.
