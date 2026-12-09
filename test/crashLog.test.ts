import { describe, expect, it } from 'vitest';
import { crumbText, ENDED_KEY, endedText, KEEP, LIVE_KEY, markClean, openSession, RECENT_MS, REPLAY_KEPT, saveCrumb, type Crumb, type Store } from '../src/crashLog';

function memStore(): Store & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const crumb = (at: number, extra: Partial<Crumb> = {}): Crumb => ({
  at, up: 42, lines: 'Night Factor abc · seed 1', replay: 'CODE', heapMb: 120, geometries: 300, textures: 40, programs: 70, audio: 'bars held 2, contexts made 90', caches: 'numbers 12 (3 MB)', ...extra,
});

describe('crash log', () => {
  it('reports nothing on a first load', () => {
    const s = memStore();
    expect(openSession(s, 1000)).toEqual([]);
    expect(JSON.parse(s.data.get(LIVE_KEY)!)).toEqual({ started: 1000, clean: false, crumb: null });
  });

  it('reports a session that ended without a clean exit, with its last breadcrumb', () => {
    const s = memStore();
    openSession(s, 1000);
    saveCrumb(s, 1000, crumb(5000));
    saveCrumb(s, 1000, crumb(9000));
    const ended = openSession(s, 20000);
    expect(ended).toHaveLength(1);
    expect(ended[0].started).toBe(1000);
    expect(ended[0].crumb.at).toBe(9000);
    // and it stays reported on the load after, with nothing new added
    expect(openSession(s, 30000)).toHaveLength(1);
  });

  it('does not report a clean exit, nor a session with no breadcrumb', () => {
    const s = memStore();
    openSession(s, 1000);
    saveCrumb(s, 1000, crumb(5000));
    markClean(s, 1000, true);
    expect(openSession(s, 20000)).toEqual([]);
    expect(openSession(s, 30000)).toEqual([]);
  });

  it('a page shown again after a clean mark is running again', () => {
    const s = memStore();
    openSession(s, 1000);
    saveCrumb(s, 1000, crumb(5000));
    markClean(s, 1000, true);
    markClean(s, 1000, false);
    expect(openSession(s, 20000)).toHaveLength(1);
  });

  it('does not report a session older than a day', () => {
    const s = memStore();
    openSession(s, 1000);
    saveCrumb(s, 1000, crumb(5000));
    expect(openSession(s, 5000 + RECENT_MS + 1)).toEqual([]);
  });

  it('keeps the last three, newest first', () => {
    const s = memStore();
    for (let i = 0; i < 5; i++) {
      openSession(s, i * 100000);
      saveCrumb(s, i * 100000, crumb(i * 100000 + 50));
    }
    const ended = openSession(s, 999999);
    expect(ended).toHaveLength(KEEP);
    expect(ended.map((e) => e.started)).toEqual([400000, 300000, 200000]);
  });

  it('cuts a long replay code', () => {
    const s = memStore();
    openSession(s, 1000);
    saveCrumb(s, 1000, crumb(5000, { replay: 'x'.repeat(REPLAY_KEPT + 100) }));
    const ended = openSession(s, 6000);
    expect(ended[0].crumb.replay.length).toBe(REPLAY_KEPT + 1);
  });

  it('survives broken or refused storage', () => {
    const s = memStore();
    s.data.set(LIVE_KEY, '{not json');
    s.data.set(ENDED_KEY, '"nope"');
    expect(openSession(s, 1000)).toEqual([]);
    const refusing: Store = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); } };
    expect(() => saveCrumb(refusing, 1, crumb(2))).not.toThrow();
    expect(openSession(refusing, 3)).toEqual([]);
  });

  it('writes the report lines', () => {
    const t = crumbText(crumb(0));
    expect(t).toContain('heap 120 MB · geometries 300 · textures 40 · programs 70 · caches numbers 12 (3 MB) · audio bars held 2, contexts made 90');
    expect(t).toContain('Night Factor abc · seed 1');
    expect(t).toContain('replay CODE');
    expect(crumbText(crumb(0, { heapMb: undefined, audio: undefined, caches: undefined }))).toContain('heap ? · geometries');
    const lines = endedText([{ started: 0, crumb: crumb(1000) }, { started: 0, crumb: crumb(500) }]);
    expect(lines[0]).toMatch(/^Last session ended unexpectedly at \d{4}-\d\d-\d\d \d\d:\d\d:\d\d/);
    expect(lines[1]).toMatch(/^Session before \(2\) ended unexpectedly/);
  });
});
