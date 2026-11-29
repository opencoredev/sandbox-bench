import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { forAll } from "./prng";
import { taskTimes } from "@/components/real-tasks";
import { trackIds, tracks } from "@/lib/data";
import type { Track } from "@/lib/data";
import { formatValue } from "@/lib/format";
import type { Unit } from "@/lib/format";
import { isExtraTier } from "@/lib/providers";
import { rankScores } from "@/lib/score";
import { scoreCategories, trackScores } from "@/lib/score-categories";
import { isTie } from "@/lib/use-cases";

/**
 * Checks over the committed data files: what the Scores by category table shows on each track,
 * against the chart each column links to. Read only: nothing here changes data or methodology.
 */

const firsts = (track: Track) => track.providers.filter((p) => !isExtraTier(p.id)).map((p) => p.id);
const each = (fn: (track: Track, id: (typeof trackIds)[number]) => void) => {
  for (const id of trackIds) fn(tracks[id], id);
};
/** The number a printed value says: "1.00 s" is 1, "84.7M/s" is 84.7e6. */
const printed = (text: string) => {
  const m = /^\$?(-?[\d.]+)([KMBT]?)/.exec(text);
  assert.ok(m, text);
  const scale = { "": 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[m[2] ?? ""] ?? 1;
  return Number(m[1]) * scale;
};

describe("score table on the committed data", () => {
  test("INV-CAT-1: no provider is listed twice on a track, and none is both published and named absent there", () => {
    each((track, id) => {
      const ids = track.providers.map((p) => p.id);
      assert.equal(new Set(ids).size, ids.length, id);
      for (const a of track.absent) assert.ok(!ids.includes(a), `${id} ${a}`);
    });
  });

  test("INV-CAT-2: every column has exactly one cell per first-tier provider of the track, in track order, and no extra tier", () => {
    each((track, id) => {
      for (const { category, scores } of trackScores(track)) assert.deepEqual(scores.map((s) => s.provider), firsts(track), `${id} ${category.id}`);
    });
  });

  test("INV-CAT-3: Speed and Bursts show not measured exactly where the linked chart has no successful median, and score the chart's own median otherwise", () => {
    const metricOf = { speed: "cold", bursts: "burst-10" } as const;
    each((track, id) => {
      for (const { category, scores } of trackScores(track)) {
        if (category.id !== "speed" && category.id !== "bursts") continue;
        const values = track.findMetric(metricOf[category.id])?.values ?? [];
        for (const s of scores) {
          const v = values.find((x) => x.provider === s.provider);
          const has = v !== undefined && v.n > 0 && v.p50 !== null;
          assert.equal(s.kind, has ? "scored" : "not-measured", `${id} ${category.id} ${s.provider}`);
          if (s.kind === "scored") assert.equal(s.value, v?.p50);
        }
      }
    });
  });

  test("INV-CAT-4: Real tasks scores each provider's fix and test median from the real task chart on the same track, and nothing else", () => {
    each((track, id) => {
      const column = trackScores(track).find((c) => c.category.id === "real-tasks");
      assert.ok(column);
      const timed = taskTimes(track, "fix-and-test").timed;
      for (const s of column.scores) {
        const row = timed.find((r) => r.provider === s.provider);
        assert.equal(s.kind, row ? "scored" : "not-measured", `${id} ${s.provider}`);
        if (s.kind === "scored") assert.equal(s.value, row?.medianWallS);
      }
    });
  });

  test("INV-CAT-5: on every track some provider completed every real task run, so 18/20 scores 90 as the page says, and each cell's runs match its score", () => {
    each((track, id) => {
      const column = trackScores(track).find((c) => c.category.id === "reliability");
      assert.ok(column);
      const cells = column.scores.flatMap((s) => (s.kind === "scored" ? [s] : []));
      assert.ok(cells.some((s) => s.value === 1), `${id}: no provider completed every run`);
      for (const s of cells) {
        const m = /^(\d+)\/(\d+)$/.exec(s.display);
        assert.ok(m, `${id} ${s.provider} ${s.display}`);
        const [done, started] = [Number(m[1]), Number(m[2])];
        assert.ok(started > 0 && done <= started);
        assert.equal(s.value, done / started);
        assert.equal(s.score, done === started ? 100 : Math.floor((100 * done) / started));
      }
    });
  });

  test("INV-CAT-6: in every column the ranking and the printed numbers agree: down the list a printed value never gets better", () => {
    each((track, id) => {
      for (const { category, scores } of trackScores(track)) {
        if (category.id === "reliability") continue;
        const shown = rankScores(scores, category.better).flatMap((s) => (s.kind === "scored" || s.kind === "valued" ? [printed(s.display)] : []));
        for (let i = 1; i < shown.length; i++) {
          const [a, b] = [shown[i - 1] ?? 0, shown[i] ?? 0];
          assert.ok(category.better === "lower" ? a <= b : a >= b, `${id} ${category.id}: ${a} ranked above ${b}`);
        }
      }
    });
  });

  test("INV-CAT-7: only the Cost column shows dollars, every priced cell prints as dollars, and score columns never print one", () => {
    each((track, id) => {
      for (const { category, scores } of trackScores(track))
        for (const s of scores) {
          if (s.kind === "valued") assert.ok(category.shows === "value" && s.display.startsWith("$"), `${id} ${category.id} ${s.provider}`);
          if (s.kind === "scored") assert.ok(category.shows === "score" && !s.display.startsWith("$"), `${id} ${category.id} ${s.provider}`);
        }
    });
  });

  test("INV-CAT-8: every scored category on every track has measured providers, so no column is all not measured", () => {
    each((track, id) => {
      for (const { category, scores } of trackScores(track)) assert.ok(scores.some((s) => s.kind === "scored" || s.kind === "valued"), `${id} ${category.id}`);
    });
    assert.equal(scoreCategories.length, 5);
  });
});

describe("printed values", () => {
  const units: Unit[] = ["s", "ms", "ops/s", "MB/s", "IOPS", "files/s"];
  const inGB = (text: string) => (text.includes("GB/s") ? 1000 : 1);

  test("INV-FMT-1: a printed value never goes down as the number goes up, in every unit", () => {
    forAll(2000, (r) => {
      const unit = r.pick(units);
      const a = r.magnitude(1e-3, 1e7);
      const b = a * (1 + r.next() * (r.next() < 0.5 ? 0.01 : 2));
      const [pa, pb] = [formatValue(a, unit), formatValue(b, unit)];
      assert.ok(printed(pa) * inGB(pa) <= printed(pb) * inGB(pb), `${unit}: ${a} prints ${pa}, ${b} prints ${pb}`);
    });
  });

  test("CEX-TIE-1: 'ties at the value shown' is not a numeric tie: 0.997 s and 1.0 s print the same number differently and don't tie, while 1.0 s and 1.04 s, ten times further apart, do", () => {
    // Revival, Production builds and Cheapest real task call ties this way (tie: "shown").
    const at = (value: number) => ({ value, display: formatValue(value, "s"), ci95: null });
    const [a, b, c] = [at(0.997), at(1.0), at(1.04)];
    assert.deepEqual([a.display, b.display, c.display], ["1.00 s", "1.0 s", "1.0 s"]);
    assert.equal(printed(a.display), printed(b.display));
    assert.equal(isTie(a, b, "shown"), false);
    assert.equal(isTie(b, c, "shown"), true);
    assert.ok(Math.abs(c.value - b.value) > 10 * Math.abs(b.value - a.value));
  });
});
