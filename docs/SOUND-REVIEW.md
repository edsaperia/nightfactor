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

## Music

Ed, 2026-12-20, question 706: a loop through the night of render, measure, critique, vary, re-measure, keeping only
variations that measurably improve without breaking a ruling. Overnight rule (question 706): nothing heard in the game
changes; every proposal is behind a switch, `?musicvar=name`, off by default. The listening page is the **music lab for
the loop**, `/music-lab.html` (`src/musicVarLab.ts`; [DEVELOPING](DEVELOPING.md#the-music-lab-for-the-improvement-loop-music-labhtml)):
each state as it is now and with each variation that touches it, the measures beside each. `node scripts/music-loop.cjs`
measures everything headless.

**How it was measured.** Eleven states, each rendered offline through the music's own graph and the master limiter, laid
a second at a time as the game lays it, Math.random and the song seeded, so every render of a state is the same: the
title card's city at 2 (4 min), the city at 50 (3 min), the switch to drum & bass (1 min), Liquid held at a million (5
min), Liquid with three wipeouts and climbs back past 100 as the cruise bot climbed (6 min), into hyperspace, through
it (5 min), the starfield (5 min), out again, the ending, and **a whole run of 15 minutes as the cruise bot rode it**
(`?cruise=max`, seed 1, real hits, recorded headless through the rules' own step: `src/musicLabRun.ts`). The bot spent
1.5 to 4.5 minutes below 100 (the synthwave), 2 to 10 minutes in Liquid and 7 to 8 minutes past the starfield over three
seeds, so the long stays are what a player hears most. Measured: loudness (integrated, range, the largest step from one
second to the next), the bands, repetition (each bar's sixteenths' spectra and pitch classes; how many bars are as close
to an earlier bar as the drum & bass's own repeats, the longest stretch of those, and **how new each bar is**: its
distance from the nearest bar before it, on average), the melody (the share of bars with the hook or the starfield lead,
different bars of it a minute), clashes (from the music's own trace of chords and notes, `MUSIC_TRACE`: melody a semitone
over a note of the chord under it, a minor ninth; the city's chord and hyperspace's unrelated at a crossing) and the
cost (render time and sound sources a second).

**The default is unchanged, proved.** Every call the music makes to lay its sound (each node made, each start and stop,
each automation and value set, with its numbers) is hashed while it renders. With no variation on, all eleven states give
the same hash on this branch as on main (`--hash`, then `--compare`), and the same level in every 50 ms. (The samples
cannot be compared bit for bit: two renders of the same build differ by about −125 dB, the browser's reverb running on
threads of its own.)

### The music as it is, in one table

| State | Loudness (LUFS) | Range (LU) | Largest 1 s step (LU) | With a melody | How new each bar is | Longest with nothing new | Melody clashing (s a min) | Render (ms a s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Title, the city at 2 | −15.1 | 1.5 | 2.8 | 35% | 7.4 | 24 s | 0 | 270 |
| The city at 50 | −15.0 | 1.4 | 3.3 | 34% | 10.0 | 14 s | 0 | 280 |
| The switch to drum & bass | −15.3 | 2.7 | 2.8 | 12% | 17.7 | 0 | 0 | 150 |
| **Liquid, held** | −15.4 | 1.7 | 2.1 | **10%** | 7.9 | 10 s | 0 | 300 |
| Liquid with wipeouts | −15.2 | 1.5 | 2.5 | 24% | 12.5 | 4 s | 0 | 340 |
| Into hyperspace | −15.5 | 1.8 | 2.2 | 2% | 18.0 | 0 | 0 (**chords 1.4 s a min**) | 180 |
| Hyperspace, held | −15.5 | 0.9 | 1.7 | 0% | 10.0 | 13 s | 0 | 320 |
| **The starfield** | −14.6 | 0.8 | 1.7 | 76% | 11.0 | **26 s** | **1.4** | **580** |
| Out of hyperspace | −15.5 | 1.3 | 2.0 | 7% | 18.7 | 0 | 0 | 165 |
| The ending | −16.3 | 13.0 | 11.4 (its fade) | | | | 0 | 190 |
| A whole run (15 min) | −15.0 | 1.7 | 4.4 | 45% | 10.7 | 26 s | 0.5 | |

(Render time: Chromium's offline render on the build machine, three at once; a phone is several times slower. Only the
ratios between states mean much.)

### Findings, ranked

#### M1. Liquid, most of a run, has a melody in a tenth of its bars (proposed: `hookall`, or `hookfirst`)

Liquid plays the synthwave's hook in half time only in the second half of every 32 bars (`dnb.ts`), and the hook's own
plan leaves bars empty, so held at a million only **10%** of its bars have a melody; the rest is drums, bass, keys and
pad on a 32-bar loop (35% of bars as close to an earlier one as its own repeats). Liquid starts again from its bar 0 at
every change of gear, so after each wipeout and climb back past 100 the first 16 bars (about 23 s) have none either.
**`hookall`**: the hook in both halves, the second carrying on the first's hook, changed a little or new, as the
synthwave's sections do: a melody in **19%** of bars (24% just after the switch, 12% now), how new each bar is 7.9 →
**8.8** (+12%), bars heard before 35% → **24%**, the longest with nothing new 10 → **6 s**; over the whole run, a melody in
45% → 49% of bars. **`hookfirst`** is the smaller step: the hook in the first half instead of the second, so it comes in
with the drop (18% of bars just after the switch, 12% held). Neither changes the bass, the drums or the keys (Ed's
rulings: Liquid carries the synthwave's bassline; his mix). The hook brings its rare clash with it (C over G, 0.3 s a
minute with wipeouts: M6).

#### M2. The starfield lead holds a minor ninth over its chord 3% of the time (proposed: `starfit`)

The starfield is where a player stays longest, and its lead is the most exposed melody in the game. Its generated
phrases climb in steps of one or two scale notes from a chord note to a chord note (Ed's rules, 2026-12-12), so the notes
between can fall a semitone over a note of the chord: **C over Em** (over its B) and **F over Am** (over its E), 4.3 s and
2.7 s in five minutes, 1.4 s a minute, 3.4% of the lead's time; each is a held note of six or eight sixteenths. **`starfit`**:
of the ways the climb can place its steps of two, the one holding such a note shortest; when every way still clashes,
another of the phrase's allowed last notes (on the chord, three to six steps up, higher than the last phrase ended, room
left for the next); the fourth phrase's two steps the other way round when that is cleaner. Every rule Ed set holds
(checked in `test/musicMeasure.test.ts` over 60 seeds: the same rhythm and first notes, steps of one or two, ends on the
chord and climbing, the fourth's resolve unchanged). Measured: the lead's clashes **1.4 → 0 s a minute** in the starfield (and over the whole run, 0.5 → 0.1, the rest
being the city's hook, M6). The cost: fewer choices make the tune a little less varied (how new each bar is 11.0 → 10.7,
different bars of melody 4.8 → 4.6 a minute, the longest with nothing new 26 → 29 s); `seqvary` more than makes that up
if both are taken. A first version, choosing only where the 2s fall, changed nothing: most clashes sit in climbs of three
single steps, which have no choice to make.

#### M3. Into hyperspace, two unrelated chords at once (proposed: `crossfit`)

Hyperspace's song always starts on Am, whatever chord Liquid is playing, and through its two bars in both are heard
(the lift, then the city fading): on Em or Dm under Am, two harmonies at once, **1.4 s a minute** of the crossing state,
about two bars each time. **`crossfit`**: hyperspace starts where its own song has the city's chord, and its next if it can
(its chords are the city's in the same order, four bars a chord instead of two), so the crossing is on one chord: 0 s.
Nothing else changes (the same tempo, levels, lift and arrival). The way out was measured too: in these renders it landed
on related chords already; a matching fix for it measured no gain and moved Liquid's hook onto a clash, so it was dropped.

#### M4. Hyperspace and the starfield repeat on a short loop (proposed: `seqvary`)

The Sequencer's bass plays one 16-step figure (a turn on every fourth bar) on a chord every four bars, and its chords go
round every 64 bars; with the drums' own variety the starfield goes up to **26 s** with nothing new. **`seqvary`**: every
16 bars the sequence takes another of three shapes on the same notes (the third and seventh changing places; the octave
jumping on the offbeats), and every other 32 bars the arpeggio moves in eighths: how new each bar is 10.0 → **11.0** in
hyperspace and 11.0 → **12.0** in the starfield (+9%), the starfield's longest with nothing new 26 → **20 s**. Ed chose
the Sequencer and Liquid's kit under it (2026-12-07, 08); its figure is not his ruling.

#### M5. Liquid over long runs (proposed, weakly: `liquidvary`)

**`liquidvary`**: every other 32 bars the ride cymbal in place of the quiet sixteenth hats (as a drum & bass tune moves to
its next section), the keys' voicing changing every 32 bars and their stabs pushed every other 32, the pad's filter
breathing over 64 bars. Measured: how new each bar is 7.9 → 8.2 (+4%), the rest unchanged. Kept for Ed to hear, ranked
last: the measure moves less than for the others.

#### M6. The city's hook (noted)

The synthwave's hook is pentatonic and anchored on the bar's chord; a note a semitone over the chord can only be C over
Em or G (over their B). Measured: none in the title's four minutes, the city at 50 or Liquid held; over the whole run 1.1 s
of C over G in fifteen minutes. A fix (moving such a note to the next scale note) was written and dropped: nothing to fix
in the renders.

#### M7. Level and transitions (noted: no problems)

Every state sits at −14.6 to −15.5 LUFS integrated with a range of 0.8 to 2.7 LU, and no state or crossing steps more than
3.3 LU from one second to the next (4.4 over the whole run, at the wipeouts' muffle; the ending's 11 LU is its fade).
Every change of gear, hyperspace and the lead lands on a downbeat by construction (`Music.scheduleBar`). This agrees with
finding 12 above.

#### M8. Where the effects sit against the music (noted, for the effects' proposals B and C)

The music's energy is in the sub and bass (60 Hz and under is 1 to 5 dB of the whole) and the city's music leaves the
presence band, 2 to 6 kHz, nearly empty (−25 to −28 dB of the whole); the starfield's lead fills it (−14.5). The city's
lane change is a sub and bass sound (its bands −3 and −4 dB) and its near miss a low-mid one: both where the music is
heaviest, which is part of why they are lost (findings 4, B and C). A little presence in them would carry further than
level alone. The light riders' sounds are presence sounds, clear in hyperspace but competing with the lead in the
starfield. Effects are not this loop's; noted for whoever takes B and C.

#### M9. Cost (noted)

The starfield costs about twice the rest (its render 580 ms a second against 270 to 340 for the city, Liquid and
hyperspace without the lead; sound sources 25 a second in the synthwave, 46 in Liquid, 37 in the starfield). iPhones play
the music live (Ed, 2026-12-10), so the starfield is their heaviest stretch of music. The variations add at most a few
sources a second (`hookall` doubles the hook's stabs, about 2 a second).

#### M10. What the music does not follow (noted)

The music reads the speed, hyperspace, the starfield, the muffle after a wipeout and the ending's level, and nothing
else: forks, rivers, the moods and the palettes are not heard in it. Nothing proposed without Ed's direction. The pause
cannot be rendered (it suspends the whole context): finding 9 above stands.
