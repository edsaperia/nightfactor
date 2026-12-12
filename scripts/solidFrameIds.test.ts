/**
 * For scripts/solid-frames.cjs: which obstacle ids wear which catalogue model (build 0), so a scene can stand a chosen
 * machine, arch or colossus. Runs only when asked: `IDS_OUT=ids.json npx vitest run scripts/solidFrameIds.test.ts`.
 */
import { it } from 'vitest';
import { pickVariant } from '../src/render/obstacleCatalogue';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

it.skipIf(!env.IDS_OUT)('writes the ids', async () => {
  const out: Record<string, number> = {};
  const asks: [number, 'industry' | 'war' | 'titan' | 'heavy' | 'truck' | 'cone', 1 | 2 | 3][] = [
    [97, 'industry', 1], [97, 'industry', 2], [127, 'war', 1], [127, 'war', 2], [167, 'titan', 1], [167, 'titan', 2], [167, 'titan', 3],
    [53, 'heavy', 1], [41, 'truck', 2], [53, 'heavy', 2], [2, 'cone', 1], [2, 'cone', 2],
  ];
  const take = (key: string, id: number) => { if (!(key in out)) out[key] = id; };
  for (const [level, kind, lanes] of asks) for (let id = 5000; id < 9000; id++) {
    const p = pickVariant(level, id, lanes, kind);
    if (p && p.build % p.variant.builds === 0) take(p.variant.id, id);
  }
  for (const lanes of [1, 2] as const) for (let id = 5000; id < 9000; id++) {
    const p = pickVariant(1000003, id, lanes, 'colossus');
    if (p && p.build % p.variant.builds === 0) take(`c${lanes}:${p.variant.id}`, id);
  }
  for (let id = 5000; id < 9000; id++) {
    const p = pickVariant(167, id, 3, 'titan', true);
    if (p && p.build % p.variant.builds === 0) take(p.variant.id, id);
  }
  // @ts-ignore: Node's fs, for this helper only
  const fs = await import('node:fs');
  fs.writeFileSync(env.IDS_OUT!, JSON.stringify(out, null, 1));
});
