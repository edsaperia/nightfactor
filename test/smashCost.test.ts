/**
 * A smash costs no more than an ordinary frame (Ed, 2026-12-07, question 479: a friend's iPhone froze
 * before every smash). Two things a smash used to build in its own frame, every time:
 *  - its sound: about 150 Web Audio nodes synthesised on the spot (a smash wall several times that);
 *    now rendered ahead of time into buffers, so a smash plays one node;
 *  - its flashes and rings: new materials whenever the pool ran short; now made up front.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { clearSfxTakes, FIGHT_SHOCK_MAX, FIGHT_STYLE, FIGHT_STYLES, fightDuck, fightLag, fightShock, FORK_TAKE, FORK_TAKES, SPLIT_TAKE, SPLIT_TAKES, FIGHT_HEAVY, FIGHT_SIZES, FIGHT_TAKES, FIGHT_VOICES, type FightSound, FOOTFALL_SIZES, FOOTFALL_TAKES, FOOTFALL_VOICES, footSizeIndex, POLE_CRASHES, POLE_PITCH, POLE_TAKES, prepareSfxTakes, preparedTakes, Sfx, geckoAudio, appleAudio, autoWay, takeBatches, takeKeys, takesOf, BATCH_CHANNELS, SMASH_SIZES, SMASH_TAKES, WALL_PARTS, smashSizeIndex, MARKET_TAKES } from '../src/audio/sfx';
import { Bursts, SPARE_BURSTS, SPARE_RINGS } from '../src/render/bursts';
import { sizeForLevel, type Market } from '../src/sim/sim';
import { fightDistance, fightSize, lostAtFork, lostOffEdge, marketLevel, MARKET_AIR, mechSize } from '../src/audio/audio';
import type { Obstacle } from '../src/sim/sim';
import { POLE_VARIANT_RANGES, POLE_VOICINGS, randomVariant } from '../src/audio/poleSounds';

// --- A stand-in for Web Audio that counts the nodes made ------------------------------------------
class Param {
  value = 0;
  setValueAtTime(): this { return this; }
  linearRampToValueAtTime(): this { return this; }
  exponentialRampToValueAtTime(): this { return this; }
  setTargetAtTime(): this { return this; }
}
class Node {
  gain = new Param();
  frequency = new Param();
  detune = new Param();
  Q = new Param();
  playbackRate = new Param();
  pan = new Param();
  delayTime = new Param();
  type = '';
  buffer: unknown = null;
  curve: unknown = null;
  loop = false;
  connect(): void {}
  disconnect(): void {}
  start(): void {}
  stop(): void {}
}
class FakeBuffer {
  constructor(readonly length: number, readonly numberOfChannels = 1) {}
  getChannelData(): Float32Array { return new Float32Array(this.length); }
  copyFromChannel(): void {}
  copyToChannel(): void {}
}
class FakeContext {
  sampleRate = 8000;
  currentTime = 0;
  destination = new Node();
  nodes = 0;
  private node(): Node { this.nodes++; return new Node(); }
  createGain(): Node { return this.node(); }
  createOscillator(): Node { return this.node(); }
  createBiquadFilter(): Node { return this.node(); }
  createBufferSource(): Node { return this.node(); }
  createWaveShaper(): Node { return this.node(); }
  createStereoPanner(): Node { return this.node(); }
  createDelay(): Node { return this.node(); }
  createConvolver(): Node { return this.node(); }
  createChannelMerger(): Node { return this.node(); }
  createChannelSplitter(): Node { return this.node(); }
  createBuffer(c: number, length: number): FakeBuffer { return new FakeBuffer(length, c); }
}
class FakeOffline extends FakeContext {
  constructor(readonly channels: number, readonly length: number, rate: number) {
    super();
    this.sampleRate = rate;
  }
  startRendering(): Promise<FakeBuffer> { return Promise.resolve(new FakeBuffer(this.length, this.channels)); }
}

const g = globalThis as Record<string, unknown>;
let saved: unknown;
beforeEach(() => {
  saved = g.OfflineAudioContext;
  g.OfflineAudioContext = FakeOffline;
  clearSfxTakes();
});
afterEach(() => {
  g.OfflineAudioContext = saved;
  vi.restoreAllMocks();
});

const make = (): { ctx: FakeContext; sfx: Sfx } => {
  const ctx = new FakeContext();
  const sfx = new Sfx(ctx as unknown as BaseAudioContext, ctx.destination as unknown as AudioNode);
  return { ctx, sfx };
};

describe('the smash sound', () => {
  it('every obstacle size has a take of its own', () => {
    const seen = new Set<number>();
    for (const level of [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 101, 9973]) seen.add(smashSizeIndex(sizeForLevel(level)));
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: SMASH_SIZES }, (_, i) => i));
  });

  it('was about 150 nodes built in the frame of the smash (and still is until the takes are ready)', () => {
    const { ctx, sfx } = make();
    const before = ctx.nodes;
    sfx.smash(sizeForLevel(37));
    expect(ctx.nodes - before).toBeGreaterThan(100);
  });

  it('is one node per smash, and per wall, once the takes are rendered', async () => {
    const { ctx, sfx } = make();
    await prepareSfxTakes();
    // (and a market's stalls going over, and its air: question 597)
    expect(preparedTakes()).toBe(SMASH_SIZES * SMASH_TAKES + WALL_PARTS + POLE_CRASHES.length * POLE_TAKES + MARKET_TAKES + 1 + FOOTFALL_SIZES.length * FOOTFALL_TAKES + FIGHT_HEAVY.length * FIGHT_SIZES.length * FIGHT_TAKES);
    for (const level of [2, 3, 7, 13, 37, 41, 9973]) {
      const before = ctx.nodes;
      sfx.smash(sizeForLevel(level));
      expect(ctx.nodes - before).toBe(1);
    }
    for (let parts = 0; parts <= WALL_PARTS + 2; parts++) {
      const before = ctx.nodes;
      sfx.wallDown(parts);
      expect(ctx.nodes - before).toBe(1);
    }
  });

  it('renders its takes with dice of its own, before any tap (Math.random is not moved on, no live context needed)', async () => {
    const spy = vi.spyOn(Math, 'random');
    await prepareSfxTakes();
    expect(spy).not.toHaveBeenCalled();
  });

  it('renders each take into a buffer long enough for the whole sound', async () => {
    const lengths: number[] = [];
    g.OfflineAudioContext = class extends FakeOffline {
      constructor(c: number, length: number, rate: number) {
        super(c, length, rate);
        lengths.push(length / rate);
      }
    };
    await prepareSfxTakes();
    // The longest smash (size 2.64): its boom ends by 0.84 s, its last clatter by 0.71 s.
    expect(Math.min(...lengths)).toBeGreaterThanOrEqual(1);
  });
});

describe('the pole crash (Ed, 2026-12-09: explosive glass, then the power going down)', () => {
  it('is hundreds of nodes synthesised on the spot, until the takes are ready', () => {
    const { ctx, sfx } = make();
    const before = ctx.nodes;
    sfx.poleCrash('bike');
    expect(ctx.nodes - before).toBeGreaterThan(150);
  });

  it('is one node for a lost bike and a wipeout, two for a rider of a pack (softer), once the takes are rendered', async () => {
    const { ctx, sfx } = make();
    await prepareSfxTakes();
    for (const [crash, nodes] of [['bike', 1], ['wipeout', 1], ['pack', 2]] as const) {
      const before = ctx.nodes;
      sfx.poleCrash(crash);
      expect(ctx.nodes - before).toBe(nodes);
    }
  });

  it('is never the same twice running (Ed, 2026-12-09: "so it\'s not identical every time"): another take, another pitch', async () => {
    const { ctx, sfx } = make();
    await prepareSfxTakes();
    const played: { buffer: unknown; rate: number }[] = [];
    const make1 = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = () => {
      const n = make1();
      queueMicrotask(() => played.push({ buffer: n.buffer, rate: n.playbackRate.value }));
      return n;
    };
    for (const crash of ['bike', 'wipeout'] as const) {
      played.length = 0;
      for (let i = 0; i < 24; i++) sfx.poleCrash(crash);
      await Promise.resolve();
      expect(played).toHaveLength(24);
      expect(new Set(played.map((p) => p.buffer)).size).toBe(POLE_TAKES);
      for (let i = 1; i < played.length; i++) expect(played[i].buffer).not.toBe(played[i - 1].buffer);
      for (const p of played) {
        const cents = 1200 * Math.log2(p.rate || 1);
        expect(Math.abs(cents)).toBeLessThanOrEqual(POLE_PITCH + 1e-9);
      }
      expect(new Set(played.map((p) => p.rate)).size).toBeGreaterThan(20);
    }
  });

  it('draws each variant within its ranges, every voicing among them', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const voicings = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const v = randomVariant(rand);
      voicings.add(v.voicing);
      expect(v.voicing).toBeGreaterThanOrEqual(0);
      expect(v.voicing).toBeLessThan(POLE_VOICINGS.length);
      for (const [key, [lo, hi]] of Object.entries(POLE_VARIANT_RANGES)) {
        const x = v[key as keyof typeof POLE_VARIANT_RANGES];
        expect(x).toBeGreaterThanOrEqual(lo);
        expect(x).toBeLessThanOrEqual(hi);
      }
    }
    expect(voicings.size).toBe(POLE_VOICINGS.length);
  });

  it('renders its takes in stereo, the wipeout longest', async () => {
    await prepareSfxTakes();
    const stereo = POLE_CRASHES.flatMap((c) => takesOf(`pole:${c}`));
    expect(stereo).toHaveLength(POLE_CRASHES.length * POLE_TAKES);
    for (const b of stereo) expect(b.numberOfChannels).toBe(2);
    expect(Math.max(...takesOf('pole:wipeout').map((b) => b.length / 48000))).toBeGreaterThanOrEqual(1.8);
  });

  it('renders its takes in stereo the way before too (?soundchain), each on a context of its own', async () => {
    const made: { channels: number; seconds: number }[] = [];
    g.OfflineAudioContext = class extends FakeOffline {
      constructor(c: number, length: number, rate: number) {
        super(c, length, rate);
        made.push({ channels: c, seconds: length / rate });
      }
    };
    await prepareSfxTakes('chain', 0);
    const stereo = made.filter((m) => m.channels === 2);
    expect(stereo).toHaveLength(POLE_CRASHES.length * POLE_TAKES);
    expect(Math.max(...stereo.map((m) => m.seconds))).toBeGreaterThanOrEqual(1.8);
  });

  it('can still play any take Ed chose from (the debug panel), the bloom before it among them', () => {
    const { ctx, sfx } = make();
    for (const id of ['bloom', 'lightsglass', 'lg075', 'crt', 'no such take']) {
      const before = ctx.nodes;
      sfx.poleTake(id, 1);
      expect(ctx.nodes - before).toBeGreaterThan(10);
    }
  });
});

describe('the smash flashes and rings', () => {
  it('are made up front: a run of smashes makes no new ones', () => {
    const bursts = new Bursts(new THREE.Texture());
    const made = bursts.made;
    expect(made).toEqual({ bursts: SPARE_BURSTS, rings: SPARE_RINGS });
    const children = bursts.group.children.length;
    const c = new THREE.Color(1, 0.5, 0.2);
    // Six smashes inside half a second (a pack of bikes through a smash wall): each three flashes, two rings and debris.
    for (let i = 0; i < 6; i++) {
      bursts.spawn(0, 1.2, 100, c, 11, 0.4);
      bursts.spawn(0, 1.0, 100, c, 7, 0.3, { follow: true });
      bursts.spawn(0, 2.0, 100, c, 5, 0.55, { tall: 2.4 });
      bursts.ring(0, 100, c, 9);
      bursts.ring(0, 100, c, 5, 0.3);
      bursts.debris(0, 0.8, 100, c, 26, 40, 0.16);
      bursts.update(100, 0.05);
    }
    expect(bursts.made).toEqual(made);
    expect(bursts.group.children.length).toBe(children);
  });
});

describe('a market\'s sound (Ed, 2026-12-10, question 597: "appropriate sound")', () => {
  it('a stall going over is one node once its takes are ready, and is not the smash', async () => {
    await prepareSfxTakes();
    const { ctx, sfx } = make();
    const before = ctx.nodes;
    sfx.marketSmash();
    expect(ctx.nodes - before).toBe(1);
  });

  it('its air is one looping node and a gain while you are near it, and none when you are not, nor before its take is ready', async () => {
    const { ctx, sfx } = make();
    const base = ctx.nodes;
    sfx.marketAir(0.4);
    expect(ctx.nodes - base).toBe(0);
    await prepareSfxTakes();
    sfx.marketAir(0);
    expect(ctx.nodes - base).toBe(0);
    sfx.marketAir(0.4);
    expect(ctx.nodes - base).toBe(2);
    for (let i = 0; i < 10; i++) sfx.marketAir(0.3);
    expect(ctx.nodes - base).toBe(2);
    // faded right down, it lets the loop go; the next market starts another
    (sfx as unknown as { air: { gain: { gain: { value: number } } } }).air.gain.gain.value = 0;
    sfx.marketAir(0);
    expect((sfx as unknown as { air: unknown }).air).toBeNull();
  });

  it('swells over the last 120 m before a market, is full through it and fades over 80 m past it', () => {
    const m = { from: 1000, to: 1065 } as Market;
    const at = (dist: number) => marketLevel({ market: m, dist });
    expect(at(800)).toBe(0);
    expect(at(880)).toBe(0);
    expect(at(940)).toBeGreaterThan(0);
    expect(at(940)).toBeLessThan(MARKET_AIR);
    expect(at(1000)).toBeCloseTo(MARKET_AIR, 6);
    expect(at(1060)).toBeCloseTo(MARKET_AIR, 6);
    expect(at(1100)).toBeGreaterThan(0);
    expect(at(1146)).toBe(0);
    expect(marketLevel({ market: null, dist: 1000 })).toBe(0);
  });
});

describe('the mechs\' footfall (Ed, 2026-12-13: "A stomp sound, like metal crushing asphalt")', () => {
  it('is a take and a few nodes for its distance once the takes are rendered (synthesised until then)', async () => {
    const { ctx, sfx } = make();
    let before = ctx.nodes;
    sfx.footfall(1, 30);
    expect(ctx.nodes - before).toBeGreaterThan(100);
    ctx.currentTime = 10;
    await prepareSfxTakes();
    before = ctx.nodes;
    sfx.footfall(1, 30);
    expect(ctx.nodes - before).toBeLessThanOrEqual(5);
  });

  it('has takes of every size, the nearest chosen', () => {
    expect(footSizeIndex(0)).toBe(0);
    expect(footSizeIndex(0.45)).toBe(1);
    expect(footSizeIndex(0.8)).toBe(2);
    expect(footSizeIndex(1)).toBe(FOOTFALL_SIZES.length - 1);
  });

  it('plays at most FOOTFALL_VOICES at once, a quieter one dropped for a louder', async () => {
    const { ctx, sfx } = make();
    await prepareSfxTakes();
    const count = () => {
      const before = ctx.nodes;
      return () => ctx.nodes - before;
    };
    for (let i = 0; i < FOOTFALL_VOICES; i++) sfx.footfall(0.5, 100);
    // a fifth, as far off: nothing
    let made = count();
    sfx.footfall(0.5, 100);
    expect(made()).toBe(0);
    // a fifth, nearer and louder: played
    made = count();
    sfx.footfall(0.5, 20);
    expect(made()).toBeGreaterThan(0);
    // once they have rung out, room again
    ctx.currentTime = 30;
    made = count();
    sfx.footfall(0.5, 100);
    expect(made()).toBeGreaterThan(0);
  });

  it('is sized by the mech: a giant by its lanes, a titan, else a two-lane walker', () => {
    const o = (x: Partial<Obstacle>) => x as Obstacle;
    expect(mechSize(o({ level: 71 }))).toBe(0.25);
    expect(mechSize(o({ level: 71, cls: 'titan' }))).toBe(0.45);
    expect(mechSize(o({ level: 151 }))).toBe(0.45);
    expect(mechSize(o({ giant: 3 }))).toBe(0.75);
    expect(mechSize(o({ giant: 5 }))).toBe(1);
  });
});

describe('the fights\' sounds (Ed, 2026-12-13, the crossfire: "This will all needs sounds")', () => {
  const ALL: FightSound[] = ['aim', 'shell', 'shellHit', 'laser', 'laserHit', 'burst', 'bolt', 'boltHit', 'rocket', 'rocketHit', 'jolt', 'blow', 'block'];

  it('every step of a fight is a few nodes once the takes are rendered: the heavy ones a take, the light ones synthesised small', async () => {
    const { ctx, sfx } = make();
    await prepareSfxTakes();
    for (const kind of ALL) {
      ctx.currentTime += 10;
      const before = ctx.nodes;
      sfx.fight(kind, 0.5, 40, 'mech');
      expect(ctx.nodes - before, kind).toBeLessThanOrEqual(FIGHT_HEAVY.includes(kind) ? 5 : 40);
      expect(ctx.nodes - before, kind).toBeGreaterThan(0);
    }
  });

  it('plays at most FIGHT_VOICES at once, so a busy fight does not pile up', async () => {
    const { ctx, sfx } = make();
    await prepareSfxTakes();
    let played = 0;
    for (let i = 0; i < 30; i++) {
      const before = ctx.nodes;
      sfx.fight('bolt', 0.4, 80, 'mech');
      if (ctx.nodes > before) played++;
    }
    expect(played).toBe(FIGHT_VOICES);
    // a louder one, nearer, takes a quiet one's place
    const before = ctx.nodes;
    sfx.fight('shell', 0.5, 20, 'tank');
    expect(ctx.nodes).toBeGreaterThan(before);
  });

  it('is sized by the chest (a tank about 2 m, the mechs 8 to 21) and placed from the camera', () => {
    expect(fightSize(2)).toBe(0);
    expect(fightSize(20)).toBe(1);
    expect(fightSize(2, 'tank', 'shell')).toBe(0.4);
    expect(fightDistance({ ahead: 94, x: 0 })).toBe(100);
    expect(fightDistance({ ahead: -6, x: 30 })).toBe(30);
  });
});

describe('bikes left off the edge of a narrowing road (the sound review, 2026-12-19: they were silent)', () => {
  it('is heard once, not at a fork, and not over a wipeout', () => {
    expect(lostOffEdge([{ type: 'forcedOff', prime: 7 }, { type: 'forcedOff', prime: 11 }])).toBe(true);
    expect(lostOffEdge([{ type: 'fork', side: 1 }, { type: 'forcedOff', prime: 3, fork: true }])).toBe(false);
    expect(lostOffEdge([{ type: 'forcedOff', prime: 7 }, { type: 'crash', obstacle: null }])).toBe(false);
    expect(lostOffEdge([{ type: 'squeeze', dir: 1 }])).toBe(false);
  });
});

describe('bikes lost at a split or a fork (Ed, 2026-12-14, question 639: "Both, each its own")', () => {
  it('is one sound for all lost at once, on the side not taken', () => {
    expect(lostAtFork([{ type: 'laneChange', dir: 1 } as never])).toBeNull();
    // took the right branch: the lost ones went left
    expect(lostAtFork([{ type: 'fork', side: 1 }, { type: 'forcedOff', prime: 3, fork: true }, { type: 'forcedOff', prime: 5, fork: true }])).toEqual({ side: -1, count: 2 });
    expect(lostAtFork([{ type: 'fork', side: -1 }, { type: 'forcedOff', prime: 7, fork: true }])).toEqual({ side: 1, count: 1 });
    // a bike squeezed off the road's edge is not a fork's
    expect(lostAtFork([{ type: 'forcedOff', prime: 7 }])).toBeNull();
  });

  it('plays Ed\'s picks in the game (2026-12-14: "Split: low shimmer. Fork: distant"), the others kept for the lab', () => {
    expect(SPLIT_TAKES[SPLIT_TAKE]).toBe('Low shimmer');
    expect(FORK_TAKES[FORK_TAKE]).toBe('Distant');
    expect(SPLIT_TAKES.length).toBe(3);
    expect(FORK_TAKES.length).toBe(3);
  });

  it('every take of each plays, a modest handful of nodes (no takes rendered: a rare moment)', () => {
    const { ctx, sfx } = make();
    for (let take = 0; take < SPLIT_TAKES.length; take++) {
      const before = ctx.nodes;
      sfx.splitLoss(-1, 3, take);
      expect(ctx.nodes - before).toBeGreaterThan(5);
      expect(ctx.nodes - before).toBeLessThan(80);
    }
    for (let take = 0; take < FORK_TAKES.length; take++) {
      const before = ctx.nodes;
      sfx.forkLoss(1, 3, take);
      expect(ctx.nodes - before).toBeGreaterThan(5);
      expect(ctx.nodes - before).toBeLessThan(40);
    }
  });
});

describe('the fights made heavier (Ed, 2026-12-14, question 644: "much more pronounced ... deeper and more intense sound")', () => {
  it('the game plays a heavier style, the one before kept (?fights=0)', () => {
    expect(FIGHT_STYLES[FIGHT_STYLE]).toBe('Weapons of war');
    expect(FIGHT_STYLES[3]).toBe('Very big');
    expect(FIGHT_STYLES[1]).toBe('Heavy');
    expect(FIGHT_STYLES[0]).toBe('As before (#447)');
  });

  it('a far fight is heard at most 0.15 s after its flash ("the sound can\'t delay that much"), 0.8 s before', () => {
    expect(fightLag(30, FIGHT_STYLE)).toBeCloseTo(30 / 343);
    expect(fightLag(250, FIGHT_STYLE)).toBe(0.15);
    expect(fightLag(1000, 2)).toBe(0.15);
    expect(fightLag(250, 0)).toBeCloseTo(250 / 343);
  });

  it('the music dips a few dB under a big near hit only: shells, their hits and rockets\' blasts within 90 m', () => {
    // heavy (yesterday's): up to 4 dB within 90 m
    expect(fightDuck('shell', 10, 1)).toBeGreaterThan(3);
    expect(fightDuck('shell', 10, 1)).toBeLessThanOrEqual(4);
    expect(fightDuck('rocketHit', 45, 1)).toBeCloseTo(2);
    expect(fightDuck('shell', 95, 1)).toBe(0);
    // very big (the game's): up to 7 dB within 150 m, never over 8 however strong; half strength about heavy's
    expect(fightDuck('shell', 0, 3)).toBeCloseTo(7);
    expect(fightDuck('shell', 120, 3)).toBeGreaterThan(1);
    expect(fightDuck('shell', 0, 3, 1.5)).toBe(8);
    // weapons of war dip the whole world instead (fightShock), not the music alone
    expect(fightDuck('shell', 0)).toBe(0);
    expect(fightDuck('shell', 10, 3, 0.5)).toBeCloseTo(fightDuck('shell', 10, 1), 0);
    expect(fightDuck('laser', 10)).toBe(0);
    expect(fightDuck('shell', 10, 0)).toBe(0);
  });

  it('a heavier sound synthesised stays within the phone budget, and the game\'s plays from its take', async () => {
    const { ctx, sfx } = make();
    const kinds = ['shell', 'shellHit', 'rocketHit', 'rocket', 'laser', 'laserHit', 'bolt', 'boltHit', 'blow', 'block', 'jolt', 'aim', 'burst'] as const;
    for (const kind of kinds) for (const style of [0, 1, 2, 3, 4]) {
      ctx.currentTime += 10;
      const before = ctx.nodes;
      sfx.fight(kind, 0.8, 30, 'tank', style);
      // (very big's blasts carry their aftermath: synthesised only until the takes are ready, or at another strength)
      const most = style >= 3 && (kind === 'shellHit' || kind === 'rocketHit') ? 140 : style === 4 && kind === 'shell' ? 140 : style === 4 ? 100 : 80;
      expect(ctx.nodes - before, `${kind} style ${style}`).toBeLessThan(most);
    }
    await prepareSfxTakes();
    ctx.currentTime += 10;
    const before = ctx.nodes;
    sfx.fight('shell', 0.8, 30, 'tank');
    expect(ctx.nodes - before).toBeLessThanOrEqual(5);
  });
});

describe('weapons of war (Ed, 2026-12-15, question 660: "I want to hear cannons go "boom" and lasers go "bvvvvvvt"")', () => {
  it('everything else goes quiet and dull under a big near blast, less further off, none past 120 m', () => {
    const near = fightShock('shell', 10);
    expect(near.db).toBeGreaterThan(10);
    expect(near.db).toBeLessThanOrEqual(FIGHT_SHOCK_MAX);
    expect(near.cutoff).toBeLessThan(1000);
    const mid = fightShock('shellHit', 80);
    expect(mid.db).toBeGreaterThan(2);
    expect(mid.db).toBeLessThan(near.db);
    expect(fightShock('rocketHit', 130).db).toBe(0);
    // a laser's beam or a blow, less and nearer only; a bolt none
    expect(fightShock('laser', 10).db).toBeLessThan(near.db);
    expect(fightShock('laser', 60).db).toBe(0);
    expect(fightShock('bolt', 5).db).toBe(0);
    // the older styles: no shock
    expect(fightShock('shell', 10, 3).db).toBe(0);
  });

  it('a very near blast rings in the ears, faintly; never further than 40 m', () => {
    expect(fightShock('shell', 5).ring).toBeGreaterThan(0);
    expect(fightShock('shell', 5).ring).toBeLessThan(0.05);
    expect(fightShock('shell', 45).ring).toBe(0);
    expect(fightShock('laser', 5).ring).toBe(0);
  });

  it('?fights= dials it: half strength half the drop, 0 none, never past the cap', () => {
    expect(fightShock('shell', 30, 4, 0.5).db).toBeCloseTo(fightShock('shell', 30).db / 2);
    expect(fightShock('shell', 30, 4, 0).db).toBe(0);
    expect(fightShock('shell', 0, 4, 1.5).db).toBe(FIGHT_SHOCK_MAX);
  });

  it('plays the laser and the blow from takes too (richer than live), five nodes each', async () => {
    const { ctx, sfx } = make();
    await prepareSfxTakes();
    // (the shared street echo is built at the first fight sound, once)
    sfx.fight('shell', 0.5, 30, 'mech');
    for (const kind of ['laser', 'blow', 'shell', 'rocketHit'] as const) {
      ctx.currentTime += 10;
      const before = ctx.nodes;
      sfx.fight(kind, 0.5, 30, 'mech');
      expect(ctx.nodes - before, kind).toBeLessThanOrEqual(5);
    }
  });
});

describe('the takes rendered in batches (question 697, REPORT 13)', () => {
  it('are a handful of renders, not one a take', async () => {
    let contexts = 0;
    g.OfflineAudioContext = class extends FakeOffline {
      constructor(c: number, length: number, rate: number) {
        super(c, length, rate);
        contexts++;
        expect(c).toBeLessThanOrEqual(BATCH_CHANNELS);
      }
    };
    await prepareSfxTakes();
    expect(preparedTakes()).toBeGreaterThan(80);
    expect(contexts).toBeLessThanOrEqual(10);
  });

  it('are rendered a context a take, at once, in Firefox only (its oscillator tables are shared on a context)', () => {
    expect(geckoAudio('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0')).toBe(true);
    expect(geckoAudio('Mozilla/5.0 (Android 14; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0')).toBe(true);
    expect(geckoAudio('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36')).toBe(false);
    expect(geckoAudio('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe(false);
    expect(geckoAudio('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15')).toBe(false);
  });

  it('are rendered a context a take in WebKit too (the batches froze iPhones in play, question 700), batches in Chrome', () => {
    const ua = {
      safari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      fxios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15',
      crios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
      macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
      android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36',
      edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0',
      headless: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.0.0 Safari/537.36',
      firefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0',
    };
    for (const k of ['safari', 'fxios', 'crios', 'macSafari'] as const) {
      expect(appleAudio(ua[k])).toBe(true);
      expect(autoWay(ua[k])).toBe('parallel');
    }
    for (const k of ['chrome', 'android', 'edge', 'headless'] as const) {
      expect(appleAudio(ua[k])).toBe(false);
      expect(autoWay(ua[k])).toBe('batches');
    }
    expect(appleAudio(ua.firefox)).toBe(false);
    expect(autoWay(ua.firefox)).toBe('parallel');
  });

  it('fall back to a take at a time where a browser refuses a batch, so every take is still rendered', async () => {
    await prepareSfxTakes('chain', 0);
    const all = preparedTakes();
    clearSfxTakes();
    // (a context of more than two channels refused when made, or its render refused)
    for (const refuse of ['make', 'render']) {
      clearSfxTakes();
      g.OfflineAudioContext = class extends FakeOffline {
        constructor(c: number, length: number, rate: number) {
          if (c > 2 && refuse === 'make') throw new Error('too many channels');
          super(c, length, rate);
        }
        override startRendering(): Promise<FakeBuffer> {
          return this.channels > 2 ? Promise.reject(new Error('refused')) : super.startRendering();
        }
      };
      await prepareSfxTakes('batches');
      expect(preparedTakes()).toBe(all);
    }
  });

  it('give every take its own channels, each job once', () => {
    const jobs = [0.5, 1, 1.2, 8, 3, 3.1, 1.1, 2].flatMap((seconds, i) => Array.from({ length: 9 }, () => ({ seconds, channels: i % 3 ? 1 : 2 })));
    const batches = takeBatches(jobs);
    const seen = batches.flat().map((e) => e.job).sort((a, b) => a - b);
    expect(seen).toEqual(jobs.map((_, i) => i));
    for (const b of batches) {
      let next = 0;
      for (const { job, channel } of b) {
        expect(channel).toBe(next);
        next += jobs[job].channels;
      }
      expect(next).toBeLessThanOrEqual(BATCH_CHANNELS);
      const lengths = b.map((e) => jobs[e.job].seconds);
      expect(Math.max(...lengths) / Math.min(...lengths)).toBeLessThanOrEqual(1.6);
    }
  });

  it('come out as the same takes, in the same order and lengths, as the chain, either way', async () => {
    await prepareSfxTakes('chain', 0);
    const chain = takeKeys().map((k) => takesOf(k).map((b) => [b.length, b.numberOfChannels]));
    for (const way of ['batches', 'parallel'] as const) {
      clearSfxTakes();
      await prepareSfxTakes(way);
      expect(takeKeys().map((k) => takesOf(k).map((b) => [b.length, b.numberOfChannels]))).toEqual(chain);
    }
  });
});
