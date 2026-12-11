// Concrete pavers from one delivery still differ: a stone comes out a little
// lighter or darker, warmer or cooler. Every paving builder colours a stone
// from its seed with this, so whole, cut and instanced stones vary alike.
// The tint is baked into vertex or instance colours and costs nothing per frame.
const LIGHTNESS = .1, WARMTH = .02;
const fract = x => x - Math.floor(x);

export const stoneLightness = seed => 1 - LIGHTNESS / 2 + LIGHTNESS * seed;

export function stoneTint(seed, lightness = stoneLightness(seed), shade = 1, out = [0, 0, 0]) {
  const warmth = (2 * fract(seed * 31.4159 + .27) - 1) * WARMTH, value = lightness * shade;
  out[0] = value * (1 + warmth);
  out[1] = value * (1 + warmth * .3);
  out[2] = value * (1 - warmth);
  return out;
}
