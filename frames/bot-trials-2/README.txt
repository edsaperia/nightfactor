Night Factor: puzzle-field bot trials

Needs Node.js 18 or newer (https://nodejs.org). Nothing to install.

  1. Unzip this folder anywhere.
  2. In a terminal, in this folder:   node run.mjs
  3. When it says "All done", send results.jsonl back.

It runs 24 layouts (lanes added per level: 4, 6, 8; chevron run-up: 2, 3, 4, 6 run-ups; extra poles: none
or 0.3 per 100 m) with four bots: Trial (only knows its width by trial and error), Static (never changes
number), Ed (tuned to Ed's recorded run) and Casual, 16 runs each, using all but one of your cores. "node run.mjs 30" runs 30 per bot for firmer numbers.
