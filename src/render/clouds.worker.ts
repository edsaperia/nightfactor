/** The clouds meshed off the frame's path (clouds.ts): given the settings and the roads as they are laid and forgotten, it builds the tiles it is asked for. */
import type { CaveRoad } from './caveRock';
import { buildCloudTile, type CloudTile } from './cloudMesh';
import { CloudSolid, type CloudSettings, type Front } from './cloudSolid';

export type CloudJob =
  | { do: 'start'; settings: CloudSettings; seed: number; cloudy: boolean }
  | { do: 'lay'; road: CaveRoad }
  | { do: 'forget'; id: number }
  | { do: 'front'; front: Front }
  | { do: 'pass' }
  | { do: 'build'; turn: number; ix: number; iz: number };
export interface CloudBuilt { turn: number; tile: CloudTile; ms: number }

/** the same work wherever it is done: in the worker, or on the page where a browser allows none */
export function cloudWork(send: (b: CloudBuilt) => void): (job: CloudJob) => void {
  let solid: CloudSolid | null = null;
  return (job) => {
    if (job.do === 'start') { solid = new CloudSolid(job.settings, job.seed); solid.start = job.cloudy; }
    else if (job.do === 'lay') solid!.lay(job.road);
    else if (job.do === 'forget') solid!.forget(job.id);
    else if (job.do === 'front') solid!.front(job.front);
    else if (job.do === 'pass') solid!.passFront();
    else {
      const t0 = performance.now();
      const tile = buildCloudTile(solid!, job.ix, job.iz);
      send({ turn: job.turn, tile, ms: performance.now() - t0 });
    }
  };
}

declare const WorkerGlobalScope: unknown;
if (typeof WorkerGlobalScope !== 'undefined') {
  const work = cloudWork((b) => self.postMessage(b, { transfer: [b.tile.position.buffer, b.tile.normal.buffer, b.tile.open.buffer, b.tile.index.buffer] }));
  self.onmessage = ({ data }: MessageEvent<CloudJob>) => work(data);
}
