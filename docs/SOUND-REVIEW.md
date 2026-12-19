# Sound review (2026-12-19)

Ed, question 701: a full review of the sounds and the music. Every sound and every state of the music was rendered
offline through the game's own chain (the music's bus, the world's low-pass and level, the master, the master limiter:
`GameAudio.prepare`) and measured as it leaves for the speakers: the peak before and after the limiter, how much the
limiter took off, and the loudness (EBU R128 / ITU BS.1770: the loudest 400 ms, the loudest 3 s, the gated integrated).
The page that does it is the **sound lab**, `/sounds.html` (`src/soundLab.ts`); `node scripts/sound-review.cjs` prints the
same table (see [DEVELOPING](DEVELOPING.md#the-sound-lab-soundshtml)). The numbers below are from that table
(`--beds none,city,hyper`).

Findings are ranked by how much they matter to a player. **Fixed** means fixed in the PR that brought this review (a bug,
or a silent event wired to a sound that already exists); **proposed** means a change to a sound Ed has heard and chosen,
offered as a before and after pair at the top of the sound lab, for Ed to pick; **noted** means nothing done.

## The mix in one table

The music sits at about **−15 LUFS** integrated (−12 at its loudest moment) in every state: the city at 2 and at 50,
the switch to drum & bass, Liquid at a million, hyperspace (−15.5), the starfield (−14.8), in and out of hyperspace. No
state of the music jumps in level at a transition (the loudest moments of the crossings are within 1 LU of the states
either side). The music alone peaks at −3 to −5 dBFS and the limiter barely touches it.

Loudest moment of each sound alone, against the music's −15 LUFS (LU; above 0 it stands over the music, under −10 it is
easily lost under it):

| Sound | Loudest moment (LUFS) | Against the music | Peak into the limiter | Limiter took off |
| --- | ---: | ---: | ---: | ---: |
| A rocket salvo, near (30 m) | −4.1 | **+10.8** | **+10.4 dBFS** | **9.9 dB** |
| A tank's shell and its hit, near | −5.2 | **+9.7** | **+5.5 dBFS** | **5.0 dB** |
| A burst of bolts, near | −6.4 | +8.6 | −0.2 | 0.5 |
| A blow and a block, near | −7.2 | +7.8 | −0.3 | 0.3 |
| A laser, near | −7.7 | +7.3 | +1.0 | 1.1 |
| The ending's voice (over the music at 0.2) | −7.5 | (the music under it is at 0.2) | +2.4 | 2.3 to 4.5 |
| Wipeout | −9.1 | +5.8 | +4.2 | 4.0 |
| A wall down | −11.0 | +4 | +1.3 | 1.2 |
| A rocket salvo, far (220 m) | −11.0 | +4 | −3.5 | 0 |
| A giant's footfall, near | −12.8 | +2 | +1.1 | 2.2 |
| Smashes (all sizes) | −13 to −14 | +2 | +1.2 to +4.3 | 2.7 to 4.3 |
| Pole crash, wipeout / lost bike | −12.7 / −13.7 | +2 / +1 | −1.5 | 2.2 |
| A hit (city) | −14 to −15 | 0 | +2.2 | 2.8 |
| Burnt through | −15.5 | 0 | −2.7 | 2.1 |
| Shell far (220 m) | −15.9 | −1 | −7 | 0 |
| The new 2's long rev | −17.9 | −3 | −12 | 0 |
| Speed up / down | −19 | −4 | −11 | 1 to 2 |
| Thunder, near | −19 | −4 | −11 | 0 |
| A cone's bomp | −19 | −4 | −1 | 2 |
| Touchdown (the bigger jump) | −22 | −7 | −6 | 2 |
| Obliterating a block (hyperspace) | −22 | −7 | −10 | 2 |
| Through an arch (+1 and the chime) | −21 | −6 | −9 | 2 |
| Swipe up / down (hyperspace) | −23 | −8 | −11 | 2 |
| A market stall | −23 | −8 | −10 | 2 |
| Bikes lost at a split / a fork | −24 | −9 | −10 / −13 | 1 |
| Off a ramp (+1) | −28 | −13 | −18 | 0 |
| A lone rider's trick | −28 | −13 | −19 | 0 |
| Thunder, far | −29 | −14 | −22 | 0 |
| A giant's footfall, far | −29 | −14 | −19 | 1 |
| Guns turning to aim | −31 | −16 | −18 | 0 |
| Blocked steer (city) | −34 | −19 | −23 | 0 |
| **Lane change (city)** | **−36** | **−21** | −21 | 0 |
| Blocked steer / lane change (hyperspace) | −39 / −40 | −24 / −25 | −24 | 0 |
| **Near miss (hyperspace)** | **−40** | **−25** | −26 | 0 |
| **Near miss (city)** | **−49** | **−34** | −32 | 0 |

(The limiter's last column reads about 2 dB for anything peaking above −6 dBFS: that is its soft knee, not work; above
3 dB it is really holding a peak down.)

## Findings, ranked

### 1. The world never went quiet under a big blast (fixed)

Ed's *Weapons of war* (question 660): under a big near blast "everything else goes quiet and dull for a moment, with an
ear-ring very near". In the game it never happened: in `GameAudio.fight` the world's drop and the ear-ring sat inside
the music's dip (`if (db > 0.1 …)`), and with *Weapons of war* the music's dip is always 0 (the world's drop replaces
it). The fight lab, where Ed heard and chose it, applies the drop on its own, so it was right there and missing in play.
Checked in a browser on the game's own `GameAudio`: a tank's shell 30 m off now drops the world to 0.35 (−9 dB) and
dulls it to 2.5 kHz, back to 1 over about 1.5 s; before the fix the world's level stayed at 1 and its filter at 20 kHz.
This changes what is heard in play: the near fights now stand out by the contrast Ed chose (and the music dips under
them), as in the lab.

### 2. Near fights are the loudest thing in the game, and drive the limiter hard (proposed: A)

A near rocket salvo or tank shell is the loudest sound in the game by far: −4.5 to −5.2 LUFS at its loudest moment, 10
LU over the music and 4 LU over your own wipeout, peaking at +6 to +9 dBFS into the limiter, which takes 6 to 9 dB off
(thousands of samples over full scale before it). The fights go out in front of the world (to the master), so nothing
else ducks them; with finding 1 fixed the world also drops 9 to 14 dB under them. A limiter holding 9 dB with a 120 ms
release pumps whatever plays with it (the whisper, the other effects), and on phone speakers the result is mostly
distortion. `FIGHT_BUS`'s own comment says the fights are "the background: never over the music or the whisper".
**Proposal A**: the near heavy blasts 6 dB down (in the lab: the fights' path at 0.5). Measured: the limiter takes 4 dB
off instead of 10, and the salvo still stands 9 LU over the music (11 now); the world's drop keeps the contrast Ed asked
for. Lasers, bolts and blows peak near 0 dBFS and are left.

### 3. Some events are still silent (fixed)

Every `SimEvent` now has a sound but two, and both were silent:
- **A bike left off the edge of a narrowing road** (`forcedOff` not at a fork): the bike is lost, the screen shakes
  hardest of anything but a wipeout (0.6) and a burst of its colour flies, in silence. Now the lost bike's crunch
  (`hit(true)`, the light's pole crash in hyperspace), once for all lost at once, not over a wipeout (`lostOffEdge`).
- **The squeeze** (`squeeze`: the narrowing road shoving the formation over a lane, a 0.35 shake): now the edge's touch
  of brakes (`blocked`), as an edge bump already is.
`fork` and `proved` are silent by design (the fork's lost bikes and the ending have their own). Every `FightEvent` type
has a sound. `View.onDuel` (the duels' three old sounds) is no longer wired, and LOOK.md still said they "stay": fixed in
LOOK.md.

### 4. The near miss and the lane change cannot be heard over the music (proposed: B and C)

The near miss, the reward for skill, is 34 LU under the music in the city (−49 LUFS) and 25 under it in hyperspace:
inaudible in play, on any speakers. The lane change (Ed's "very small and short throttle sound") is 21 LU under, the
blocked steer 19; their hyperspace voices 24 to 25. Ed chose them on new headphones, where a sound 20 LU down in a quiet
moment can just be caught; over the music they are effectively silent.
**Proposal B**: the near miss 18 dB up in the city and 12 in hyperspace: measured, 12 LU under the music instead of 34
(a rush of air you can catch, not a cue that competes). **Proposal C**: the lane change and blocked steer 6 dB up (0.3 of
the full rev to 0.6): 12 LU under the music instead of 18 to 21.

### 5. The ending's voice drives the limiter (proposed: D)

The ending's voice (`ENDING_VOICE`, level 0.5) over the music at 0.2 reaches −7.5 LUFS at its loudest moment and +2.4
dBFS into the limiter, which takes 2 to 4 dB off it: the loudest thing in the game after the near fights. It reads very
clearly, and Ed chose the voice (George, no hiss) but not its level. **Proposal D**: 0.3 (−4.4 dB): measured, −10.9 LUFS at its loudest, peaking at −1.8 dBFS, the limiter untouched.

### 6. Smashes come round as ABAB (proposed: E)

A smash plays one of two rendered takes for its size, never the same twice running, at the same pitch: a row of
obstacles of one size is A, B, A, B. The pole crashes are pitched up to 200 cents at random, the footfalls 80 and the
fights 120; the smashes not at all. **Proposal E**: each smash's take pitched up to 60 cents either way
(`SFX_VARIATION.smashCents`, 0 until Ed picks).

### 7. A late tail laid by a timer (fixed)

The wipeout's second thump and its long scrape were laid 0.35 and 0.5 s late by `setTimeout`, which a busy frame or a
hidden tab delays, and which offline (a lab, a rendered take) put on top of the crash. Now they are laid at once on the
audio clock (`Sfx.later`). Heard the same in play, but exactly on time.

### 8. The limiter on the effects (noted)

Smashes, hits, the wipeout, a wall and a near giant's footfall peak at +1 to +4 dBFS into the limiter, which takes 2.7
to 4.3 dB off for a few milliseconds. That is the limiter doing its job (it was put in for this, Ed, 2026-12-08), and short
enough not to be heard as pumping. Only the near fights (2) and the ending's voice (5) make it work for long.

### 9. Pausing cuts the sound mid-note (noted)

Pausing suspends the whole context at once (`setPaused`), which can click on loud music; resuming carries on mid-bar.
A 20 ms fade before the suspend and after the resume would take the click away, but the suspend would then have to wait
for the fade, and a resume could come before it lands; with the iPhone sound builder working on the start of sound, left
for later.

### 10. Pitches that don't follow the key (noted)

The music is in A minor (hyperspace brightens it to Dorian or Lydian on A). Most pitched effects fit: the jump's A5 and
E6, the ring's chime (E and B), the light touchdown's A to E. A few are pitched at random across a few semitones every
time: the light lane change (1.9 to 2.2 kHz), the light jump (E6 up to a semitone sharp), the obliteration's root (A4 to
about B4) and the data burst. They are short and bright, and over hyperspace's sustained chords the obliteration (the
most frequent of them) can sound a little out. Snapping them to A minor's notes would cost nothing; not proposed until
Ed has heard A to E.

### 11. Repetition (noted)

Off a ramp (+1) and the touchdowns play the same notes every time (by design: a musical cue). The lane change and the
blocked steer vary only with the number. The rest vary each time (random detail, several takes, pitch for the poles,
footfalls and fights; smashes in proposal E).

### 12. Music transitions (noted: no problems found)

Title card and play: the same music, no transition. City to drum & bass at 100: a bar of riser, no level step. Into and
out of hyperspace: two bars each way at the same tempo, levels within 1 LU. The starfield's lead: in on a downbeat, the
level 0.7 LU up. A wipeout: the music muffled until the new 2 rides in (its rev sits 3 LU under the music, heard through
the muffle). Pause: the context suspended (9). The ending: the music fades as the riser climbs, peaking at −5.7 dBFS,
then the voice over the music at 0.2 (5).

## Cost

- **Memory**: the rendered takes are 87 buffers held for the whole session, about **33 MB** (48 kHz, 32-bit): the
  fights 11.8 MB, smashes 6.6, poles 4.9 (stereo), footfalls 4.7, walls 2.8, the market 2.1. The fights' tank shells
  and blasts are the bulk (rings up to 3.8 s). Rendering the far, low sounds (footfalls, fights) at 24 kHz would halve
  their share; the take path is the iPhone sound builder's (`prepareSfxTakes`), so this is for them.
- **OfflineAudioContexts**: the takes in a few batches (#534); the music drawn ahead, one per bar, on desktops and
  Android only (on iPhones the music plays live: Ed, 2026-12-10). Nothing else in play.
- **Live nodes**: a smash synthesised on the spot is about 150 nodes, a pole crash about 300, so they play from takes;
  the rest are built per sound (5 to 40 nodes each) and freed when they end.
- **Load**: the takes render behind the loading screen (Ed, 2026-12-17); the ending's voice is fetched only when the
  ending begins; the whisper's lines one at a time as they come.
