/**
 * Filling the gaps in a road ribbon's strip of edge samples (world.ts), kept apart from the drawing so the
 * tests can reach it without Three.js.
 *
 * Each sample is four numbers: the left edge, the right edge, how high the road is, and whether it exists
 * there (0 where it does not). The graphics card reads the strip blending neighbouring samples, so a road's
 * first and last metres blend with the samples beside them where it does not exist. Those used to hold 0
 * for everything: a road starting in mid-air (the other branch's joining road, which begins halfway down
 * your ramp right over your lanes, or a broken deck's far side) was dragged down from its height to the
 * bikes' over its last sample, its surface, barriers and deck sloping through the camera's view, and since
 * the samples slide with the distance ridden the slope came and went from frame to frame: the overpasses
 * flickered as you rode down a ramp (Ed, 2026-12-06).
 *
 * So a sample where the road does not exist copies the edges and height of the nearest sample where it
 * does, keeping its 0 for existence. The road then ends where it should, at its own height and width.
 */

/** Fill, in place, the first three numbers of every absent sample (fourth number 0) from the nearest present one. */
export function fillEdgeGaps(data: { length: number; [i: number]: number }): void {
  const n = data.length / 4;
  let prev = -1;
  for (let i = 0; i < n; i++) {
    if (data[i * 4 + 3] !== 0) {
      // Fill the run of absent samples before this one: the nearer half from here, the rest from the last present one.
      for (let j = prev + 1; j < i; j++) {
        const from = prev >= 0 && j - prev <= i - j ? prev : i;
        for (let k = 0; k < 3; k++) data[j * 4 + k] = data[from * 4 + k];
      }
      prev = i;
    }
  }
  if (prev < 0) return;
  for (let j = prev + 1; j < n; j++) for (let k = 0; k < 3; k++) data[j * 4 + k] = data[prev * 4 + k];
}
