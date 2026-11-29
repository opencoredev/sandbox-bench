import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { forAll } from "./prng";
import { statusOf } from "@/lib/agent-data";
import { trackIds, tracks } from "@/lib/data";
import type { TrackId } from "@/lib/data";
import { isExtraTier } from "@/lib/providers";
import { headlineRows, runTrackOf, taskPick } from "@/lib/realistic";
import { realistic } from "@/lib/realistic-data";
import { trackScores } from "@/lib/score-categories";
import { isTie, leadText, placeOf, useCaseList, useCasesData, useCasesFor, weakestOf } from "@/lib/use-cases";
import type { Entry, UseCaseResult, Weakest } from "@/lib/use-cases";

/**
 * "Best for" on the committed data and on generated readings: a pick is the best reading among
 * providers published on the track the card reads, on their first CPU tier, by the card's own rule.
 */

const each = (fn: (r: UseCaseResult, track: TrackId) => void) => {
  for (const track of trackIds) for (const r of useCasesFor(track)) fn(r, track);
};
const worse = (a: number, b: number, better: "lower" | "higher") => (better === "lower" ? a > b : a < b);

describe("Best for on the committed data", () => {
  test("INV-BEST-1: every card has a pick, the first of its ranking, and the ranking runs best first", () => {
    each((r, track) => {
      assert.ok(r.pick, `${track} ${r.useCase.id} has no pick`);
      assert.equal(r.pick, r.ranked[0]);
      for (let i = 1; i < r.ranked.length; i++) assert.ok(!worse(r.ranked[i - 1]?.value ?? 0, r.ranked[i]?.value ?? 0, r.useCase.better), `${track} ${r.useCase.id} at ${i}`);
    });
  });

  test("INV-BEST-2: every ranked provider, the pick included, is published on the track the card reads, on its first CPU tier, once", () => {
    each((r, track) => {
      const published = tracks[r.from].providers.map((p) => p.id);
      const ids = r.ranked.map((e) => e.provider);
      assert.equal(new Set(ids).size, ids.length, `${track} ${r.useCase.id}`);
      for (const p of ids) assert.ok(published.includes(p) && !isExtraTier(p), `${track} ${r.useCase.id} ${p}`);
    });
  });

  test("INV-BEST-3: a card reads its own track unless its data ran on one track only, and then both tracks show the same pick", () => {
    for (const u of useCaseList) {
      const [a, b] = trackIds.map((t) => useCasesFor(t).find((r) => r.useCase.id === u.id));
      assert.ok(a && b);
      if (u.onlyOn === null) {
        assert.deepEqual([a.from, b.from], [...trackIds]);
      } else {
        assert.deepEqual([a.from, b.from], [u.onlyOn, u.onlyOn]);
        assert.deepEqual(a.ranked, b.ranked);
      }
    }
  });

  test("INV-BEST-4: a provider the chart leaves out is never ranked, and so never the pick", () => {
    each((r, track) => {
      for (const s of r.skipped) assert.ok(!r.ranked.some((e) => e.provider === s.provider), `${track} ${r.useCase.id} ${s.provider}`);
    });
  });

  test("INV-BEST-5: a main-suite pick has a measured status by the results file's own rule; none is excluded, unsupported or failed", () => {
    const metricOf: Record<string, string> = { bursty: "burst-25", "cold-start": "cold", "tool-loops": "tool-replay", snapshots: "create-from-snapshot" };
    each((r, track) => {
      const id = metricOf[r.useCase.id];
      if (!id) return;
      const t = tracks[r.from];
      const m = t.findMetric(id);
      for (const e of r.ranked) assert.equal(statusOf(t, id, e.provider, m?.values.find((v) => v.provider === e.provider)), "measured", `${track} ${r.useCase.id} ${e.provider}`);
    });
  });

  test("INV-BEST-6: the tied leaders each tie with the pick by the card's rule, and the next is the best reading that doesn't", () => {
    each((r, track) => {
      const { pick } = r;
      assert.ok(pick);
      const rest = r.ranked.slice(1);
      assert.deepEqual(r.tiedWith, rest.filter((e) => isTie(pick, e, r.useCase.tie)), `${track} ${r.useCase.id}`);
      assert.equal(r.next, rest.find((e) => !isTie(pick, e, r.useCase.tie)) ?? null);
    });
  });

  test("INV-BEST-7: places start at 1 for the pick, never fall down the ranking, and never pass the position", () => {
    each((r, track) => {
      let last = 0;
      r.ranked.forEach((e, i) => {
        const place = placeOf(r.ranked, e.provider, r.useCase.tie);
        assert.ok(place !== null && place >= last && place <= i + 1, `${track} ${r.useCase.id} ${e.provider} ${place}`);
        if (i === 0) assert.equal(place, 1);
        last = place;
      });
    });
  });

  test("INV-BEST-8: a pick's weakest spot counts against the providers that card ranks: 2 ≤ rank ≤ of, of is that card's ranking on its track, and no other card ranks it lower", () => {
    for (const track of trackIds) {
      const all = useCasesFor(track);
      for (const r of all) {
        const w = r.weakest;
        if (!w || !r.pick) continue;
        const other = all.find((o) => o.useCase.id === w.useCase);
        assert.ok(other && other !== r, `${track} ${r.useCase.id}`);
        assert.equal(w.of, other.ranked.length);
        assert.equal(w.track, other.from);
        assert.equal(w.rank, placeOf(other.ranked, r.pick.provider, other.useCase.tie));
        assert.ok(w.rank >= 2 && w.rank <= w.of);
        for (const o of all) {
          const place: number | null = o === r ? null : placeOf(o.ranked, r.pick.provider, o.useCase.tie);
          if (place !== null && place > 1) assert.ok(place / o.ranked.length <= w.rank / w.of, `${track} ${r.useCase.id}: ${o.useCase.id} ranks it ${place} of ${o.ranked.length}`);
        }
      }
    }
  });

  test("INV-BEST-9: the cheapest pick is the cheapest cost the cost chart counts, and every cheaper cost it skips is listed as ahead of it", () => {
    for (const track of trackIds) {
      const r = useCasesFor(track).find((x) => x.useCase.id === "cheapest-task");
      assert.ok(r?.pick);
      const costed = headlineRows(realistic, runTrackOf[track], "fix-and-test").costed.filter((x) => !isExtraTier(x.provider));
      const p = taskPick(costed);
      assert.equal(p.kind, "picked");
      if (p.kind !== "picked") continue;
      const counted = costed.filter((x) => p.counted.includes(x.provider));
      const min = Math.min(...counted.map((x) => x.cost.usdPerCompleted));
      assert.ok(Math.abs(r.pick.value - min * 1000) < 1e-9, `${track}`);
      for (const x of costed) if (!p.counted.includes(x.provider) && x.cost.usdPerCompleted < min) assert.ok(r.skipped.some((s) => s.provider === x.provider && s.ahead), `${track} ${x.provider}`);
    }
  });

  test("INV-BEST-10: where a card and a score column read the same chart, the pick is a best (score 100) in that column", () => {
    for (const track of trackIds) {
      const speed = trackScores(tracks[track]).find((c) => c.category.id === "speed");
      const cold = useCasesFor(track).find((r) => r.useCase.id === "cold-start");
      assert.ok(speed && cold?.pick);
      const cell = speed.scores.find((s) => s.provider === cold.pick?.provider);
      assert.ok(cell?.kind === "scored" && cell.best, `${track}: ${cold.pick.provider} is ${JSON.stringify(cell)}`);
    }
  });

  test("INV-BEST-11: the agent JSON says what the cards say: same pick, ranks from placeOf, and notCounted from the skipped", () => {
    const data = useCasesData();
    for (const track of trackIds) {
      const cards = useCasesFor(track);
      const json = data.tracks[track]?.useCases ?? [];
      assert.equal(json.length, cards.length);
      cards.forEach((r, i) => {
        const j = json[i];
        assert.ok(j);
        assert.equal(j.id, r.useCase.id);
        assert.equal(j.pick?.provider ?? null, r.pick?.provider ?? null);
        assert.deepEqual(j.ranked.map((e) => [e.provider, e.rank]), r.ranked.map((e) => [e.provider, placeOf(r.ranked, e.provider, r.useCase.tie)]));
        assert.deepEqual(j.notCounted.map((s) => s.provider), r.skipped.map((s) => s.provider));
      });
    }
  });
});

describe("Best for rules on generated readings", () => {
  const entry = (r: { next: () => number; magnitude: (lo?: number, hi?: number) => number }, withCi: boolean): Pick<Entry, "value" | "display" | "ci95"> => {
    const value = r.magnitude(0.01, 100);
    const lo = value * (1 - r.next() * 0.3);
    const hi = value * (1 + r.next() * 0.3);
    return { value, display: value.toFixed(r.next() < 0.5 ? 1 : 2), ci95: withCi ? [lo, hi] : null };
  };

  test("INV-BEST-12: a tie is symmetric under both rules, and every reading ties with itself", () => {
    forAll(2000, (r) => {
      const [a, b] = [entry(r, r.next() < 0.7), entry(r, r.next() < 0.7)];
      for (const rule of ["ci95", "shown"] as const) {
        assert.equal(isTie(a, b, rule), isTie(b, a, rule));
        assert.ok(isTie(a, a, rule));
      }
    });
  });

  test("INV-BEST-13: the lead line never reads as the next being ahead: for a worse next it says longer, more or lower, with no minus sign", () => {
    forAll(2000, (r) => {
      const pick = { value: r.magnitude(0.01, 1e6) };
      const unit = r.pick(["s", "ms", "usd-per-1000-tasks", "ops/s"] as const);
      const factor = 1 + r.next() * (r.next() < 0.5 ? 0.2 : 20);
      const next = { value: unit === "ops/s" ? pick.value / factor : pick.value * factor };
      const text = leadText(pick, next, unit);
      assert.ok(text !== null && !text.includes("-"), `${unit} ${pick.value} ${next.value}: ${text}`);
      assert.match(text, unit === "ops/s" ? /lower$/ : /(longer|as long|more|the cost)$/);
    });
  });

  test("CEX-BEST-1: the lead line says '100% lower' for a next that still has a rate: Long-running tasks with a runner-up at 0.4% of the pick", () => {
    // pct rounds 99.6% up to 100%, so a reader is told the runner-up did no work at all.
    assert.equal(leadText({ value: 84.7e6 }, { value: 84.7e6 * 0.004 }, "ops/s"), "100% lower");
  });

  test("INV-BEST-14: the weakest spot is the largest rank over count, and is null only when there are no places", () => {
    forAll(2000, (r) => {
      const places: Weakest[] = Array.from({ length: r.int(0, 8) }, (_, i) => {
        const of = r.int(2, 20);
        return { useCase: `u${i}`, title: `U${i}`, rank: r.int(2, of), of, track: r.pick(trackIds) };
      });
      const w = weakestOf(places);
      if (places.length === 0) return assert.equal(w, null);
      assert.ok(w && places.includes(w));
      for (const p of places) assert.ok(p.rank / p.of <= w.rank / w.of);
    });
  });
});
