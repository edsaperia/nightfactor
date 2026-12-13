import { buildGroveShape, type GroveShape, type TreeOptions } from './crystalTree';

export interface RequestTree { ticket: number; options: TreeOptions }
export interface BuiltTree { ticket: number; shape: GroveShape; ms: number }

self.onmessage = ({ data }: MessageEvent<RequestTree>) => {
  const start = performance.now();
  const shape = buildGroveShape(data.options);
  const reply: BuiltTree = { ticket: data.ticket, shape, ms: performance.now() - start };
  self.postMessage(reply, { transfer: [
    shape.position.buffer, shape.base.buffer, shape.dir.buffer, shape.when.buffer, shape.bary.buffer, shape.facet.buffer,
  ] });
};
