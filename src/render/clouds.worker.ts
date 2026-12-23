/** The clouds meshed off the frame's path (clouds.ts): given the settings and the roads as they are laid and forgotten, it builds the tiles it is asked for. */
import type { CaveRoad } from './caveRock';
import { buildCloudTile, type CloudTile } from './cloudMesh';
import type { BuildJob, Built } from './tileStore';
import { CloudSolid, type CloudSettings, type Front } from './cloudSolid';

export type CloudJob =
  | { do: 'start'; settings: CloudSettings; seed: number; cloudy: boolean }
  | { do: 'lay'; road: CaveRoad }
  | { do: 'forget'; id: number }
  | { do: 'front'; front: Front }
  | { do: 'pass' };
export type CloudBuilt = Built<CloudTile>;

/**
 * What a job makes of those kept in case the worker fails (tileStore.ts Said): a new start does away with all before it, a road forgotten
 * with itself, and a front passed with itself, the sky being from its start on what that front made it.
 */
export function cloudUndo(job: CloudJob, jobs: CloudJob[]): boolean {
  if (job.do === 'start') jobs.length = 0;
  if (job.do !== 'forget' && job.do !== 'pass') return false;
  const i = jobs.findIndex((j) => (job.do === 'forget' ? j.do === 'lay' && j.road.id === job.id : j.do === 'front')), was = jobs[i], first = jobs[0];
  if (i >= 0) jobs.splice(i, 1);
  if (was?.do === 'front' && first.do === 'start') jobs[0] = { ...first, cloudy: was.front.cloudy };
  return true;
}

/** the same work wherever it is done: in the worker, or on the page where a browser allows none */
export function cloudWork(send: (b: CloudBuilt) => void): (job: CloudJob | BuildJob) => void {
  let solid: CloudSolid | null = null;
  return (job) => {
    if (job.do === 'start') { solid = new CloudSolid(job.settings, job.seed); solid.start = job.cloudy; }
    else if (job.do === 'lay') solid!.lay(job.road);
    else if (job.do === 'forget') solid!.forget(job.id);
    else if (job.do === 'front') solid!.front(job.front);
    else if (job.do === 'pass') solid!.passFront();
    else {
      const t0 = performance.now();
      const tile = buildCloudTile(solid!, job.ix, job.iz, job.ox, job.oz);
      send({ turn: job.turn, tile, ms: performance.now() - t0 });
    }
  };
}

declare const WorkerGlobalScope: unknown;
if (typeof WorkerGlobalScope !== 'undefined') {
  const work = cloudWork((b) => self.postMessage(b, { transfer: [b.tile.position.buffer, b.tile.normal.buffer, b.tile.open.buffer, b.tile.index.buffer] }));
  self.onmessage = ({ data }: MessageEvent<CloudJob | BuildJob>) => work(data);
}
