# Performance reports from other computers

Ed, 2026-12-16: a friend found the game slow in Firefox, and has an AI that can run it. This page is for them (or their AI): how to measure the live game on your own computer and send the report back as a pull request. It needs no account on the game, and changes nothing on your computer beyond a temporary browser download.

## For the person helping

Give your AI (Claude Code, or any agent that can run Node and a browser) this:

> Clone https://github.com/edsaperia/nightfactor and follow docs/OUTSIDE-REPORTS.md, section "For the AI", with the browser I use: **firefox**. Then open a pull request with the report.

Or do it yourself: the same steps, below. It takes about five minutes, three of them the game riding itself in a window. Don't use the computer for anything heavy meanwhile.

## For the AI

1. **Get the tools.** Node 18 or later. In the clone, with no `npm install` needed:
   ```
   npm install --no-save playwright
   npx playwright install firefox
   ```
   (For Chrome or Edge use `--browser chromium --channel chrome` or `--channel msedge` below and skip the install of firefox; for Safari, `--browser webkit`, which is only an approximation of Safari.)
2. **Run it**, in a session where a window can open on the person's screen (not headless: a headless browser may not use the graphics card, and then the numbers are not theirs):
   ```
   node scripts/outside-perf.cjs --browser firefox
   ```
   It opens the live game (https://nightf.actor/) with the performance overlay on (`?perf`) and the autopilot (`&autopilot`: the bikes ride themselves and nothing harms them), waits for the title card, presses Play, records every frame for 180 s, then reloads once to time a second load. It writes `perf-reports/<date>-<browser>-<computer>.md`. Options: `--seconds 300`, `--url <address>`, `--out <file>`.
3. **Fill in by hand** the lines the report marks *add by hand*:
   - the refresh rate of the screen, and the graphics card if the browser hid it (in Firefox, `about:support` → Graphics; or the OS's display settings);
   - what the person saw and felt while it ran, and what made them think it was slow in normal play (slow all the time, stutters, a slow load).
4. **Check the report says what it measured.** Don't change the numbers. If the run failed or was interrupted, say so in the report rather than leaving it out.
5. **Open a pull request** to `edsaperia/nightfactor` adding only that one file under `perf-reports/` (from a fork, if you can't push to the repository). Title: `Perf report: <browser> on <computer>`. The body can be one line. Nothing else in the repository should change.

Don't change any setting on the computer, and don't use the person's own browser profile: the script uses a fresh one each time.

## What happens to it

The Night Factor coordinator reads the report, compares it with the other measurements ([PERFORMANCE](PERFORMANCE.md)), and merges it after Ed agrees. Reports change nothing in the game; they live in [`perf-reports/`](../perf-reports/).
