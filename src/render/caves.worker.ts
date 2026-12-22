/** The caves' rock meshed off the frame's path (caves.ts): given the settings and the roads as they are laid and forgotten, it builds the tiles it is asked for. */
import { buildCaveTile, type CaveTile } from './caveMesh';
import { CaveRock, type CaveRoad, type CaveSettings } from './caveRock';

export type CaveJob =
  | { do: 'start'; settings: CaveSettings; seed: number }
  | { do: 'lay'; road: CaveRoad }
  | { do: 'forget'; id: number }
  | { do: 'build'; turn: number; ix: number; iz: number };
export interface CaveBuilt { turn: number; tile: CaveTile; ms: number }

/** the same work wherever it is done: in the worker, or on the page where a browser allows none */
export function caveWork(send: (b: CaveBuilt) => void): (job: CaveJob) => void {
  let rock: CaveRock | null = null;
  return (job) => {
    if (job.do === 'start') rock = new CaveRock(job.settings, job.seed);
    else if (job.do === 'lay') rock!.lay(job.road);
    else if (job.do === 'forget') rock!.forget(job.id);
    else {
      const t0 = performance.now();
      const tile = buildCaveTile(rock!, job.ix, job.iz);
      send({ turn: job.turn, tile, ms: performance.now() - t0 });
    }
  };
}

declare const WorkerGlobalScope: unknown;
if (typeof WorkerGlobalScope !== 'undefined') {
  const work = caveWork((b) => self.postMessage(b, { transfer: [b.tile.position.buffer, b.tile.normal.buffer, b.tile.line.buffer, b.tile.bed.buffer, b.tile.index.buffer] }));
  self.onmessage = ({ data }: MessageEvent<CaveJob>) => work(data);
}
