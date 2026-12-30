# In a headset

**Ride in VR** on the pause screen shows the game from inside its world (Ed, 2026-12-30, questions 766 and 767). The button is there only when the browser says it has a headset (`src/vr/there.ts`, asked as the page loads; an ordinary Android phone, which says so for a cardboard viewer, is left out). A browser lets no page go into VR by itself: it takes a press.

## Riding

You go in with the ride paused, a panel ahead of you: **up** rides on, **down** leaves VR. The way you face as you ride on is straight ahead.

| | |
| --- | --- |
| Left, right | a lane over |
| Up, down | the number up or down by one |
| Trigger or grip | pause |

Each of the left stick, the right stick, the D-pad and A, B, X, Y does all four (`src/vr/input.ts`). A flick of a stick counts once, and again when it has come back. Which number a headset's controller gives each button is its maker's own; a Steam Frame may give itself out as a Quest's Touch, with two buttons a hand (then the lower is down and the upper up). The panel names the last button pressed, to put a wrong one right in `meaning`.

## What is different

- The camera is level and only travels: no shake, no roll, no swing round a crash, no shot from the side. The top's road rolls under you.
- No lens (grain, streaks, vignette), and no reflections in the wet road unless asked (`?vrquality=2`).
- The dial stands in the air ahead. The High Score is on the pause panel. The rest of the page (cards, credits, choices) is not seen.
- **Behind you the world glitches out** (`src/render/glitch.ts`): from 22 m back to 88, where the road ends, whatever is there slips sideways in slices, snaps to a coarser grid, has its colours put in each other's places and is gone a block at a time. Nothing is kept longer or added for it. It is in the shaders only where there is a headset, so nobody else's game has any of it.

## How it is drawn

The frame is worked out once and the whole picture, bloom and all, drawn twice from the two eyes, into the headset's own buffer (`Vr.draw`). So the look is the game's own and nothing is compiled anew. Each eye begins at 0.8 of the headset's picture, and a quarter of two seconds' frames being late makes it smaller, down to 0.4 (`Pace`); the panel says the frames a second and the share. `?vrscale=` sets the start.

## Trying it without one

Meta's emulator, `iwer`, put into the page before it loads, gives a browser a headset (`new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }).installRuntime()`): both eyes on the page's canvas, the head and the buttons moved by script. While it runs it covers the page.
