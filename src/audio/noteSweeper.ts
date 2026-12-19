/**
 * Disconnects the live music's finished notes (issue #538, finding 4). Each note the music plays live (on Apple
 * WebKit, where it is not drawn ahead: `musicDrawnAhead`) builds its own little chain of nodes (oscillators or a
 * buffer source, gains, filters, a shaper) into the music's buses, about 75 nodes a second, and nothing disconnected
 * them. Chromium collects finished nodes that are still connected; whether WebKit does could not be measured, and if
 * it does not, a four-minute ride holds about 18,000 of them.
 *
 * The music is given a stand-in for its context (`sweepNotes(ctx).ctx`) that makes the same nodes, and watches what
 * each connects to. Every node made before `arm()` (the music's buses, reverb, delays, limiter) is kept as it is. A
 * source node made after it, once it has ended and `GRACE_MS` has passed, is disconnected; then, downstream, a node
 * made after `arm()` whose every input has been disconnected that way is disconnected too, and so on down. So a note's
 * chain goes once all of its sources are silent, and a bus fed from anything that is still going is never touched.
 * Nothing that can still sound is cut: the sources have ended, and the wait is far longer than any filter's ring (no
 * note has a delay or a reverb of its own). Should anything connect to or from a node after it was let go (a bus made
 * lazily, after `arm()`, that fell quiet between notes), its connections are put back first, so it is as if it had
 * never been touched.
 *
 * Pure of the page: tested with a fake context (test/noteSweeper.test.ts).
 */

/** how long after a source has ended its chain is let go (ms): far longer than any note's filter rings */
export const GRACE_MS = 2000;

interface Watched {
  /** made after `arm()`: may be let go */
  note: boolean;
  /** a source (oscillator, buffer source, constant source) */
  source: boolean;
  /** its outputs, kept to undo a let-go */
  outs: { dest: AudioNode | AudioParam; args: number[] }[];
  /** the nodes made here that feed it and are not yet let go */
  ins: Set<AudioNode>;
  gone: boolean;
}

export interface NoteSweeper {
  /** the stand-in context to give the music */
  readonly ctx: BaseAudioContext;
  /** from now on, the nodes made are notes */
  arm(): void;
  /**
   * Let every node made here go, the music's buses and reverb with them: for a music the watchdog has replaced, whose
   * output is already disconnected, so nothing heard changes (issue #538, finding 11). Its sources are stopped.
   */
  dispose(): void;
  /** nodes made and let go, for the checks */
  readonly stats: { made: number; letGo: number; restored: number };
}

type Later = (f: () => void, ms: number) => unknown;

export function sweepNotes(real: BaseAudioContext, later: Later = (f, ms) => setTimeout(f, ms)): NoteSweeper {
  const info = new WeakMap<AudioNode, Watched>();
  const stats = { made: 0, letGo: 0, restored: 0 };
  let armed = false;
  /** every node made here and not let go (for `dispose`) */
  const held = new Set<AudioNode>();

  const restore = (node: AudioNode, w: Watched) => {
    if (!w.gone) return;
    w.gone = false;
    stats.restored++;
    for (const o of w.outs) {
      connect.call(node, o.dest as AudioNode, ...o.args);
      if (isNode(o.dest)) info.get(o.dest)?.ins.add(node);
    }
  };

  const letGo = (node: AudioNode) => {
    const w = info.get(node);
    if (!w || w.gone || !w.note) return;
    w.gone = true;
    held.delete(node);
    stats.letGo++;
    node.disconnect();
    for (const o of w.outs) {
      if (!isNode(o.dest)) continue;
      const d = info.get(o.dest);
      if (!d) continue;
      d.ins.delete(node);
      if (d.note && !d.source && d.ins.size === 0) letGo(o.dest);
    }
  };

  const connect = AudioNode.prototype.connect as (this: AudioNode, dest: AudioNode, ...args: number[]) => AudioNode;

  const watch = (node: AudioNode) => {
    const w: Watched = { note: armed, source: 'onended' in node, outs: [], ins: new Set(), gone: false };
    info.set(node, w);
    held.add(node);
    stats.made++;
    node.connect = function (this: AudioNode, dest: AudioNode | AudioParam, ...args: number[]) {
      restore(node, w);
      const d = isNode(dest) ? info.get(dest) : undefined;
      if (d) {
        restore(dest as AudioNode, d);
        d.ins.add(node);
      }
      w.outs.push({ dest, args });
      return connect.call(node, dest as AudioNode, ...args);
    } as AudioNode['connect'];
    if (w.note && w.source) {
      node.addEventListener('ended', () => {
        later(() => letGo(node), GRACE_MS);
      });
    }
    return node;
  };

  const ctx = new Proxy(real, {
    get(target, prop) {
      const v = Reflect.get(target, prop, target) as unknown;
      if (typeof v !== 'function') return v;
      const name = String(prop);
      if (name.startsWith('create') && name !== 'createBuffer' && name !== 'createPeriodicWave') {
        return (...args: unknown[]) => {
          const made = (v as (...a: unknown[]) => unknown).apply(target, args);
          return made && typeof made === 'object' && isNode(made) ? watch(made as AudioNode) : made;
        };
      }
      return (v as (...a: unknown[]) => unknown).bind(target);
    },
  });

  return {
    ctx,
    arm: () => {
      armed = true;
    },
    dispose: () => {
      for (const node of held) {
        const w = info.get(node);
        if (w) w.gone = true;
        try {
          if (w?.source) (node as AudioScheduledSourceNode).stop();
        } catch {
          /* never started, or stopped already */
        }
        node.disconnect();
      }
      stats.letGo += held.size;
      held.clear();
    },
    stats,
  };
}

function isNode(x: unknown): x is AudioNode {
  return typeof AudioNode !== 'undefined' && x instanceof AudioNode;
}
