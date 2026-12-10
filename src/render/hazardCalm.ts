/**
 * The calm hazard look's numbers, kept apart from the drawing so they can be tested (obstacles.ts draws
 * them on every obstacle model, walls.ts on the smash wall's panel).
 */

/**
 * The calm hazard look (Ed, 2026-12-09, question 539: "toned down highlights in the distance and off when
 * close"), at `look.hazardCalm` 1; 0 is the look before it (every part at 1, nothing fading).
 * Far off only the highlights (the edge strips and the rim), at about half; no chevrons, no wash, a small lift;
 * from `fadeFrom` to `fadeTo` metres they fade out, so up close an obstacle shows only its own paint and lights.
 */
export const HAZARD_CALM = {
  body: 0.2, chevrons: 0, edges: 0.5, rim: 0.5, wash: 0, width: 0.7,
  /** fully gone this near (m) and fully there this far (m) */
  fadeFrom: 50, fadeTo: 120,
  /** the smash wall's striped panel and the glow at its foot, far off (its lamps and strip, which say whether it would hurt you, are left alone) */
  wall: 0.5,
};

/** One part's share at calm `k` (0..1): from the old look's 1 to the calm look's `calm`. */
export function calmShare(calm: number, k: number): number {
  return 1 + (calm - 1) * Math.max(0, Math.min(1, k));
}

/** How much of the calm look's highlights are left at `d` metres (1 far off, 0 close), at calm `k`: 1 with k = 0. */
export function calmFade(d: number, k: number): number {
  const t = Math.max(0, Math.min(1, (d - HAZARD_CALM.fadeFrom) / (HAZARD_CALM.fadeTo - HAZARD_CALM.fadeFrom)));
  return calmShare(t * t * (3 - 2 * t), k);
}
