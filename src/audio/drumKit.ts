/**
 * The drum kits' samples (ported from Ed's game witch, branch claude/drumkits, platform/audio/drumKits.ts; Ed, 2026-12-08,
 * questions 532/533): every WAV in src/audio/drumkits/, named by kit and slot (drumKitNames.ts), bundled by Vite as URLs
 * (fetched only when the new kit is switched on: ?kit=A), fetched and decoded once a context.
 */
import { kitSample, readKits, type DrumKits } from './drumKitNames';

const FOUND = import.meta.glob('./drumkits/*.{wav,WAV}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export interface KitFile {
  path: string;
  url: string;
}

/** The folder's files as kits, and what's wrong with their names. */
export const drumKitFiles: DrumKits<KitFile> = readKits(
  Object.entries(FOUND).map(([k, url]) => ({ path: k.replace(/^\.\//, ''), url })),
  (f) => f.path,
);

/** The kits' samples decoded: `sample(kit, slot)` the buffer to play (kit A's where the kit has none), once `ready` resolves. */
export class DrumKitSamples {
  private buffers = new Map<string, AudioBuffer>();
  /** What couldn't be used: names that don't fit, and files that wouldn't decode (each also on the console). */
  readonly problems: string[] = [...drumKitFiles.problems];
  readonly ready: Promise<void>;

  constructor(ctx: BaseAudioContext, private kits: DrumKits<KitFile> = drumKitFiles) {
    this.ready = Promise.all(
      kits.files.flat().filter((f): f is KitFile => !!f).map(async (f) => {
        try {
          const r = await fetch(f.url);
          if (!r.ok) throw new Error(`${r.status}`);
          this.buffers.set(f.path, await ctx.decodeAudioData(await r.arrayBuffer()));
        } catch (e) {
          this.problems.push(`${f.path}: couldn't be decoded (${(e as Error).message || e})`);
        }
      }),
    ).then(() => {
      for (const p of this.problems) console.warn(`drum kits: ${p}`);
    });
  }

  /** The decoded sample for kit `kit`'s slot `slot` (0-15 each: A is 0), kit A's in its place, or null. */
  sample(kit: number, slot: number): AudioBuffer | null {
    const f = kitSample(this.kits, kit, slot);
    return (f && this.buffers.get(f.path)) ?? null;
  }
}
