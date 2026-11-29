import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { forAll } from "./prng";
import type { rng } from "./prng";
import type { ProviderId } from "@/lib/providers";
import { rankScores, scoreReadings } from "@/lib/score";
import type { Better, Excluded, Reading, Score } from "@/lib/score";

/**
 * Properties of the 0 to 100 score (lib/score.ts) over generated readings: what the home page
 * says about every score ("twice as slow as the best scores 50", "not measured means no result
 * yet, not a 0") holds for any input, not only the committed data.
 */

type Rng = ReturnType<typeof rng>;

const pool = ["e2b", "daytona", "upstash", "boat", "boxd", "freestyle", "tenki", "modal", "beam", "vercel"] as const satisfies readonly ProviderId[];
const directions = ["lower", "higher"] as const satisfies readonly Better[];

/** A random category: some providers, some with a usable reading, some with junk, some excluded. */
function category(r: Rng) {
  const providers = r.shuffle(pool).slice(0, r.int(1, pool.length));
  const readings: Reading[] = [];
  const excluded: Excluded[] = [];
  for (const provider of providers) {
    const roll = r.next();
    if (roll < 0.6) readings.push({ provider, value: r.next() < 0.1 ? 0 : r.magnitude() });
    else if (roll < 0.7) readings.push({ provider, value: r.pick([Number.NaN, Number.POSITIVE_INFINITY, -1]) });
    else if (roll < 0.8) {
      excluded.push({ provider, why: "test" });
      if (r.next() < 0.5) readings.push({ provider, value: r.magnitude() });
    }
  }
  return { providers, readings, excluded, better: r.pick(directions) };
}

const scored = (scores: readonly Score[]) => scores.flatMap((s) => (s.kind === "scored" ? [s] : []));
const usable = (v: number) => Number.isFinite(v) && v >= 0;
const worse = (a: number, b: number, better: Better) => (better === "lower" ? a > b : a < b);

describe("score properties", () => {
  test("INV-SCORE-1: every score is a whole number from 0 to 100", () => {
    forAll(2000, (r) => {
      for (const s of scored(scoreReadings(category(r)))) assert.ok(Number.isInteger(s.score) && s.score >= 0 && s.score <= 100, `${s.provider} ${s.score}`);
    });
  });

  test("INV-SCORE-2: a score is 100 exactly when the cell is marked best, and at least one measured cell is", () => {
    forAll(2000, (r) => {
      const cells = scored(scoreReadings(category(r)));
      for (const s of cells) assert.equal(s.score === 100, s.best, `${s.provider} ${s.score} best=${s.best}`);
      if (cells.length > 0) assert.ok(cells.some((s) => s.best));
    });
  });

  test("INV-SCORE-3: a worse reading never scores higher", () => {
    forAll(2000, (r) => {
      const c = category(r);
      const cells = scored(scoreReadings(c));
      for (const a of cells) for (const b of cells) if (worse(a.value, b.value, c.better)) assert.ok(a.score <= b.score, `${a.value} scored ${a.score} above ${b.value} at ${b.score}`);
    });
  });

  test("INV-SCORE-4: k times as slow as the best scores floor(100 / k), so twice as slow scores exactly 50", () => {
    forAll(2000, (r) => {
      const best = r.magnitude(1e-3, 1e3);
      const k = r.next() < 0.3 ? 2 : r.int(2, 400);
      const [lower] = scoreReadings({ providers: ["modal"], readings: [{ provider: "e2b", value: best }, { provider: "modal", value: best * k }], better: "lower" });
      const [higher] = scoreReadings({ providers: ["modal"], readings: [{ provider: "e2b", value: best }, { provider: "modal", value: best / k }], better: "higher" });
      for (const s of [lower, higher]) assert.ok(s?.kind === "scored" && s.score === Math.floor(100 / k), `k=${k} best=${best} got ${JSON.stringify(s)}`);
    });
  });

  test("INV-SCORE-5: scores don't depend on the unit: every reading times the same factor scores the same", () => {
    forAll(2000, (r) => {
      const c = category(r);
      const factor = r.pick([1000, 0.001, 60, 1 / 60, 1024, r.magnitude(1e-3, 1e3)]);
      const scaled = { ...c, readings: c.readings.map((x) => ({ ...x, value: x.value * factor })) };
      const before = scoreReadings(c).map((s) => (s.kind === "scored" ? s.score : s.kind));
      const after = scoreReadings(scaled).map((s) => (s.kind === "scored" ? s.score : s.kind));
      assert.deepEqual(after, before, `factor ${factor}`);
    });
  });

  test("INV-SCORE-6: one cell per provider asked for, in that order; not measured exactly when there is no usable reading and no exclusion", () => {
    forAll(2000, (r) => {
      const c = category(r);
      const scores = scoreReadings(c);
      assert.deepEqual(scores.map((s) => s.provider), c.providers);
      for (const s of scores) {
        const isExcluded = c.excluded.some((e) => e.provider === s.provider);
        const first = c.readings.find((x) => x.provider === s.provider);
        const hasReading = first !== undefined && usable(first.value);
        assert.equal(s.kind, isExcluded ? "excluded" : hasReading ? "scored" : "not-measured", s.provider);
      }
    });
  });

  test("INV-SCORE-7: the order readings arrive in doesn't change any score", () => {
    forAll(2000, (r) => {
      const c = category(r);
      const a = scoreReadings(c);
      const b = scoreReadings({ ...c, readings: r.shuffle(c.readings) });
      assert.deepEqual(b, a);
    });
  });

  test("INV-SCORE-8: an excluded provider never sets the best: dropping its reading changes nobody's score", () => {
    forAll(2000, (r) => {
      const c = category(r);
      const left = new Set(c.excluded.map((e) => e.provider));
      assert.deepEqual(scoreReadings({ ...c, readings: c.readings.filter((x) => !left.has(x.provider)) }), scoreReadings(c));
    });
  });

  test("INV-SCORE-9: a new reading no better than the best changes nobody else's score; a better one only lowers them", () => {
    forAll(2000, (r) => {
      const c = category(r);
      const others = pool.filter((p) => !c.providers.includes(p));
      const newcomer = others[0];
      const base = scored(scoreReadings(c));
      if (newcomer === undefined || base.length === 0) return;
      const bestValue = base.find((s) => s.best)?.value ?? 0;
      const value = r.next() < 0.5 ? (c.better === "lower" ? bestValue * (1 + r.next()) : bestValue * r.next()) : c.better === "lower" ? bestValue * r.next() : bestValue * (1 + r.next()) + 1e-6;
      const after = scored(scoreReadings({ ...c, readings: [...c.readings, { provider: newcomer, value }] }));
      const beats = worse(bestValue, value, c.better);
      for (const s of base) {
        const t = after.find((x) => x.provider === s.provider);
        assert.ok(t, s.provider);
        if (beats) assert.ok(t.score <= s.score, `${s.provider} rose from ${s.score} to ${t.score}`);
        else assert.equal(t.score, s.score, `${s.provider} moved from ${s.score} to ${t.score} when a reading of ${value} joined best ${bestValue}`);
      }
    });
  });
});

describe("rank properties", () => {
  const ranked = (r: Rng) => {
    const c = category(r);
    return { c, scores: scoreReadings(c), order: rankScores(scoreReadings(c), c.better) };
  };

  test("INV-RANK-1: ranking reorders the cells and drops or adds none", () => {
    forAll(2000, (r) => {
      const { scores, order } = ranked(r);
      assert.deepEqual([...order].sort((a, b) => a.provider.localeCompare(b.provider)), [...scores].sort((a, b) => a.provider.localeCompare(b.provider)));
    });
  });

  test("INV-RANK-2: measured cells come first, best number first with ties in the given order; excluded and not measured follow in the given order", () => {
    forAll(2000, (r) => {
      const { c, scores, order } = ranked(r);
      const at = (p: ProviderId) => scores.findIndex((s) => s.provider === p);
      const firstUnmeasured = order.findIndex((s) => s.kind !== "scored");
      if (firstUnmeasured !== -1) assert.ok(order.slice(firstUnmeasured).every((s) => s.kind !== "scored"));
      for (let i = 1; i < order.length; i++) {
        const a = order[i - 1];
        const b = order[i];
        assert.ok(a && b);
        if (a.kind === "scored" && b.kind === "scored") {
          assert.ok(!worse(a.value, b.value, c.better), `${a.value} before ${b.value}`);
          if (a.value === b.value) assert.ok(at(a.provider) < at(b.provider));
        } else if (a.kind !== "scored" && b.kind !== "scored") assert.ok(at(a.provider) < at(b.provider));
      }
    });
  });

  test("INV-RANK-3: rank order is score order: scores never rise down the ranking, and the best ranks first", () => {
    forAll(2000, (r) => {
      const { order } = ranked(r);
      const cells = scored(order);
      for (let i = 1; i < cells.length; i++) assert.ok((cells[i - 1]?.score ?? 0) >= (cells[i]?.score ?? 0));
      if (cells.length > 0) assert.ok(cells[0]?.best);
    });
  });

  test("INV-RANK-4: ranking a ranking changes nothing", () => {
    forAll(2000, (r) => {
      const { c, order } = ranked(r);
      assert.deepEqual(rankScores(order, c.better), order);
    });
  });
});
