/**
 * Unevenness for the scenery: lane markings that look hand-painted and worn,
 * and street furniture that is not laid with a ruler. Everything comes from a
 * hash of what an item is (which lamp along the road, which dash on which
 * line), never from a running random generator, so the same stretch of road
 * always looks the same however many times its meshes are recycled.
 *
 * One number, `look.uneven`, scales it all: 0 is the old perfectly regular
 * road, exactly.
 */

/** A number in [0, 1) that depends only on the item and what is being decided about it. */
export function itemHash(item: number, salt: number): number {
  let h = Math.imul((item | 0) ^ Math.imul(salt | 0, 0x9e3779b9), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** The same, spread over -1..1. */
export const itemSigned = (item: number, salt: number) => itemHash(item, salt) * 2 - 1;

/** Position of a repeating thing: slides toward the camera, then wraps far ahead. */
export function wrapZ(index: number, spacing: number, count: number, dist: number, behind: number): number {
  const span = spacing * count;
  const rel = (((index * spacing - dist) % span) + span) % span;
  return behind - rel;
}

/**
 * Where recycled mesh `index` stands (z, as `wrapZ` gives it), and which item
 * along the road it is showing. Items are nominally `spacing` apart; each is
 * moved along the road by its own fixed share of a spacing, between `lo` and
 * `hi` (negative is nearer the bikes), times `uneven`. `base` is where the
 * regular layout would put it: anything that fades in and out as meshes wrap
 * (the real streetlights) keys off that, so the fade is exactly as smooth as
 * before.
 */
export function placeRecycled(
  index: number, spacing: number, count: number, dist: number, behind: number,
  uneven: number, lo: number, hi: number, salt: number,
): { z: number; base: number; item: number } {
  const base = wrapZ(index, spacing, count, dist, behind);
  const item = Math.round((dist - base) / spacing);
  const along = uneven > 0 ? (lo + (hi - lo) * itemHash(item, salt)) * spacing * uneven : 0;
  return { z: base - along, base, item };
}

/** How one streetlight stands: present or not, knocked askew, leaning, sunk lower, its arm turned. Radians and metres. */
export function lampLook(item: number, side: number, uneven: number) {
  const salt = side < 0 ? 0 : 100;
  const missing = itemHash(item, 10 + salt) < 0.035 * uneven;
  const damaged = !missing && itemHash(item, 11 + salt) < 0.03 * uneven;
  return {
    missing,
    damaged,
    // Leaning outward, away from the road, when knocked; otherwise a slight lean either way.
    lean: damaged ? -side * (0.1 + 0.06 * itemHash(item, 12 + salt)) : itemSigned(item, 13 + salt) * 0.03 * uneven,
    tilt: itemSigned(item, 14 + salt) * 0.02 * uneven,
    sink: itemHash(item, 15 + salt) * 0.7 * uneven,
    swing: itemSigned(item, 16 + salt) * 0.07 * uneven,
    /** the two lamps of a pair are not quite opposite each other */
    stagger: itemSigned(item, 17 + salt) * 1.5 * uneven,
  };
}

/**
 * How a streetlight is getting on: 1 normal, less when dim, 0 when dead, and a
 * stutter when it flickers. `time` in seconds.
 */
export function lampGlow(item: number, side: number, uneven: number, time: number): number {
  if (uneven <= 0) return 1;
  const look = lampLook(item, side, uneven);
  if (look.missing || look.damaged) return 0;
  const salt = 40 + (side < 0 ? 0 : 1);
  const roll = itemHash(item, salt);
  if (roll < 0.05 * uneven) return 0; // dead
  if (roll < 0.10 * uneven) {
    // Flickering: mostly on, with bursts of stutter every few seconds.
    const phase = itemHash(item, salt + 10) * 50;
    const t = time + phase;
    const burst = itemHash(Math.floor(t / 2.7) + item * 977, salt + 20) < 0.35;
    if (!burst) return 1;
    return itemHash(Math.floor(t * 14) + item * 977, salt + 30) < 0.5 ? 0.12 : 1;
  }
  if (roll < 0.22 * uneven) return 0.55 + 0.3 * itemHash(item, salt + 50); // dim
  return 1 - 0.12 * uneven * itemHash(item, salt + 60);
}

/**
 * GLSL for the painted markings. `uUneven` is the same number as
 * `look.uneven`; every function returns exactly the regular value at 0.
 */
export const MARKING_GLSL = /* glsl */ `
  uniform float uUneven;
  float mkHash(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }
  float mkHash2(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float mkNoise(float x, float seed) {
    float i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mkHash(i + seed * 17.0), mkHash(i + 1.0 + seed * 17.0), f);
  }
  float mkNoise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mkHash2(i), mkHash2(i + vec2(1.0, 0.0)), f.x),
               mix(mkHash2(i + vec2(0.0, 1.0)), mkHash2(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  /** How far line \`line\` has wandered sideways, D metres along: a few centimetres at most. */
  float mkWobble(float D, float line) {
    return uUneven * ((mkNoise(D / 23.0, line + 3.0) - 0.5) * 0.05 + (mkNoise(D / 4.5, line + 9.0) - 0.5) * 0.015);
  }
  /**
   * A dash of lane line \`line\`, D metres along, x across: 1 on paint, 0 off.
   * Nominally 9 m cells, 40% painted; each dash starts a little late or early
   * and runs a little long or short, and its ends are ragged.
   */
  float mkDash(float D, float x, float line) {
    float cell = floor(D / 9.0);
    float u = fract(D / 9.0);
    float id = cell * 7.31 + line * 131.7;
    float start = uUneven * mkHash(id + 1.0) * 0.08;
    float len = 0.4 + uUneven * (mkHash(id + 2.0) - 0.5) * 0.12;
    // Now and then a dash has lost a chunk at one end, but never most of it.
    float chunk = step(mkHash(id + 3.0), 0.07 * uUneven) * (0.25 + 0.3 * mkHash(id + 4.0)) * 0.4;
    if (mkHash(id + 5.0) < 0.5) start += chunk; else len -= chunk;
    float rag = uUneven * (mkNoise(x * 31.0, id) - 0.5) * 0.006;
    return step(start + rag, u) * step(u, start + len - rag);
  }
  /**
   * How much paint is left on a marking at D, x (1 = all of it). Long faded
   * runs, scuffs where tyres cross, and now and then a freshly repainted run.
   * Never below about half, so a line is always there to read.
   */
  float mkWear(float D, float x, float line, float strength) {
    if (uUneven <= 0.0) return 1.0;
    float fresh = step(0.86, mkHash(floor(D / 70.0) * 3.7 + line * 57.1));
    float fade = mkNoise(D / 38.0, line + 21.0);
    float run = mix(0.95, 0.65, smoothstep(0.35, 0.9, fade));
    float dashFade = 1.0 - 0.18 * mkHash(floor(D / 9.0) * 7.31 + line * 131.7 + 6.0);
    // Fine scuffing: only where it can be seen, or it would shimmer in the distance.
    // (how many noise cells one pixel spans, across or along the line)
    float fine = max(fwidth(D) * 2.3, fwidth(x) * 9.0);
    float scuff = mkNoise2(vec2(D * 2.3, x * 9.0 + line * 5.0)) * 0.7 + mkNoise2(vec2(D * 6.1, x * 23.0)) * 0.3 * (1.0 - smoothstep(0.1, 0.25, fine * 2.6));
    float scuffed = mix(1.0 - 0.4 * smoothstep(0.55, 0.85, scuff), 0.88, smoothstep(0.25, 0.6, fine));
    float paint = fresh > 0.5 ? mix(1.0, scuffed, 0.3) : run * dashFade * scuffed;
    return mix(1.0, clamp(paint, 0.0, 1.0), clamp(uUneven * strength, 0.0, 1.0));
  }
`;

/**
 * The neon strip along a barrier, broken into dashes so it flickers past at
 * speed: nominally 7 m cells, 72% lit. Each tube is a little longer or shorter
 * than the last, and now and then one is dim or dead. Needs MARKING_GLSL.
 */
export const NEON_GLSL = /* glsl */ `
  float neonDash(float D, float side) {
    float cell = floor(D / 7.0);
    float u = fract(D / 7.0);
    float id = cell * 3.17 + side * 71.3 + 500.0;
    float len = 0.72 + uUneven * (mkHash(id) - 0.5) * 0.2;
    float roll = mkHash(id + 9.0);
    float lit = roll < 0.04 * uUneven ? 0.0 : roll < 0.13 * uUneven ? 0.5 : 1.0;
    return 0.3 + 0.7 * step(u, len) * lit;
  }
`;
