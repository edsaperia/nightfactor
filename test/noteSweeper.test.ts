/**
 * The live music's finished notes are disconnected (src/audio/noteSweeper.ts; issue #538, finding 4), with a fake
 * Web Audio graph: nothing still sounding, and no bus, is ever let go.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GRACE_MS, sweepNotes } from '../src/audio/noteSweeper';

class FakeNode {
  outs = new Set<FakeNode | FakeParam>();
  disconnects = 0;
  connect(dest: FakeNode | FakeParam): FakeNode | FakeParam {
    this.outs.add(dest);
    return dest;
  }
  disconnect(): void {
    this.disconnects++;
    this.outs.clear();
  }
  addEventListener(type: string, f: () => void): void {
    if (type === 'ended') (this as unknown as { ends: (() => void)[] }).ends.push(f);
  }
}
class FakeParam {}
class FakeSource extends FakeNode {
  onended: (() => void) | null = null;
  ends: (() => void)[] = [];
  gain = new FakeParam();
  end(): void {
    for (const f of this.ends) f();
  }
}
class FakeGain extends FakeNode {
  gain = new FakeParam();
}
class FakeContext {
  currentTime = 1.5;
  createOscillator = () => new FakeSource();
  createBufferSource = () => new FakeSource();
  createGain = () => new FakeGain();
  createBiquadFilter = () => new FakeGain();
  createBuffer = () => ({ buffer: true });
}

const g = globalThis as unknown as { AudioNode?: unknown };
let had: unknown;
beforeAll(() => {
  had = g.AudioNode;
  g.AudioNode = FakeNode;
});
afterAll(() => {
  g.AudioNode = had;
});

/** a sweeper whose timers run when told */
function setUp() {
  const timers: { at: number; f: () => void }[] = [];
  let now = 0;
  const s = sweepNotes(new FakeContext() as unknown as BaseAudioContext, (f, ms) => timers.push({ at: now + ms, f }));
  const wait = (ms: number) => {
    now += ms;
    for (const t of timers.splice(0).filter((t) => (t.at <= now ? (t.f(), false) : true))) timers.push(t);
  };
  return { s, ctx: s.ctx as unknown as FakeContext, wait };
}

describe('the live music\'s notes are let go once silent (#538, finding 4)', () => {
  it('a note\'s chain goes after its source ends and the grace has passed; the bus it fed stays', () => {
    const { s, ctx, wait } = setUp();
    const bus = ctx.createGain();
    s.arm();
    const osc = ctx.createOscillator() as FakeSource;
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    osc.end();
    wait(GRACE_MS - 1);
    expect(osc.disconnects + filter.disconnects + gain.disconnects).toBe(0);
    wait(1);
    expect([osc.disconnects, filter.disconnects, gain.disconnects]).toEqual([1, 1, 1]);
    expect(bus.disconnects).toBe(0);
    expect(s.stats.letGo).toBe(3);
  });

  it('a node fed by two sources goes only when both have ended', () => {
    const { s, ctx, wait } = setUp();
    const bus = ctx.createGain();
    s.arm();
    const a = ctx.createOscillator() as FakeSource;
    const b = ctx.createBufferSource() as FakeSource;
    const mix = ctx.createGain();
    a.connect(mix);
    b.connect(mix);
    mix.connect(bus);
    a.end();
    wait(GRACE_MS * 3);
    expect(a.disconnects).toBe(1);
    expect(mix.disconnects).toBe(0);
    b.end();
    wait(GRACE_MS);
    expect(mix.disconnects).toBe(1);
  });

  it('nothing made before arm() is let go, nor a note node also fed from one', () => {
    const { s, ctx, wait } = setUp();
    const bus = ctx.createGain();
    const lfo = ctx.createOscillator() as FakeSource;
    s.arm();
    const osc = ctx.createOscillator() as FakeSource;
    const shaped = ctx.createGain();
    osc.connect(shaped);
    lfo.connect(shaped);
    shaped.connect(bus);
    osc.end();
    lfo.end();
    wait(GRACE_MS);
    expect(osc.disconnects).toBe(1);
    expect(lfo.disconnects).toBe(0);
    expect(shaped.disconnects).toBe(0);
  });

  it('a node let go that is connected again (a bus made after arm, quiet between notes) has its outputs put back', () => {
    const { s, ctx, wait } = setUp();
    const out = ctx.createGain();
    s.arm();
    const lateBus = ctx.createGain();
    lateBus.connect(out);
    const first = ctx.createOscillator() as FakeSource;
    first.connect(lateBus);
    first.end();
    wait(GRACE_MS);
    expect(lateBus.disconnects).toBe(1);
    expect(lateBus.outs.size).toBe(0);
    const next = ctx.createOscillator() as FakeSource;
    next.connect(lateBus);
    expect(lateBus.outs.has(out)).toBe(true);
    expect(s.stats.restored).toBe(1);
  });

  it('dispose lets every node go, buses and all, and stops the sources (a music the watchdog replaced: #538, 11)', () => {
    const { s, ctx } = setUp();
    const bus = ctx.createGain();
    const drone = ctx.createOscillator() as FakeSource & { stopped?: number; stop?: () => void };
    drone.stop = () => (drone.stopped = (drone.stopped ?? 0) + 1);
    drone.connect(bus);
    s.arm();
    const note = ctx.createOscillator() as FakeSource & { stop?: () => void };
    note.stop = () => {
      throw new Error('never started');
    };
    note.connect(bus);
    s.dispose();
    expect([bus.disconnects, drone.disconnects, note.disconnects]).toEqual([1, 1, 1]);
    expect(drone.stopped).toBe(1);
    expect(s.stats.letGo).toBe(3);
  });

  it('passes everything else through to the real context', () => {
    const { ctx } = setUp();
    expect(ctx.currentTime).toBe(1.5);
    expect(ctx.createBuffer()).toEqual({ buffer: true });
  });
});
