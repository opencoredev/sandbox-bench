/** A seeded random source for property tests: mulberry32, so every run checks the same cases and a failure names its seed. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)] as T,
    /** A positive float spread over several orders of magnitude. */
    magnitude: (lo = 1e-4, hi = 1e4) => Math.exp(Math.log(lo) + next() * (Math.log(hi) - Math.log(lo))),
    shuffle: <T>(xs: readonly T[]): T[] => {
      const out = [...xs];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j] as T, out[i] as T];
      }
      return out;
    },
  };
}

/** Runs `check` on `cases` seeds; the seed is in the message of any failure. */
export function forAll(cases: number, check: (r: ReturnType<typeof rng>, seed: number) => void) {
  for (let seed = 1; seed <= cases; seed++) {
    try {
      check(rng(seed), seed);
    } catch (e) {
      throw new Error(`seed ${seed}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
