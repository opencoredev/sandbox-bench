import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { agentData } from "@/lib/agent-data";
import { costCalculatorData, inCostCalculator } from "@/lib/seo/cost-calculator";

describe("sandbox cost calculator", () => {
  const data = costCalculatorData();
  const published = agentData().whatATaskCosts;

  test("covers every track and workload the results publish", () => {
    assert.equal(data.cases.length, Object.keys(published.tracks).length * published.workloads.length);
  });

  test("every cost, count and pick is the published one", () => {
    for (const c of data.cases) {
      const t = Object.entries(published.tracks[c.track]?.workloads ?? {}).find(([id]) => id === c.workload)?.[1];
      assert.ok(t, `${c.track} ${c.workload}`);
      assert.deepEqual(
        c.rows.map((r) => [r.id, r.per1000Usd, r.counted]),
        t.providers.map((p) => [p.provider, p.per1000CompletedUsd, p.counted]),
      );
      assert.deepEqual(
        c.rows.filter((r) => r.pick).map((r) => r.id),
        t.pick.pick ? [t.pick.pick.provider] : [],
      );
      assert.equal(c.pick?.per1000Usd ?? null, t.pick.pick?.per1000CompletedUsd ?? null);
    }
  });

  test("an estimate is never the pick and every cost says its kind", () => {
    for (const c of data.cases)
      for (const r of c.rows) {
        if (r.pick) assert.notEqual(r.kind, "Estimate");
        if (r.per1000Usd !== null) assert.notEqual(r.kind, null);
      }
  });

  test("provider pages link the calculator only for providers it prices", () => {
    const priced = new Set(
      published.workloads.flatMap((w) =>
        Object.values(published.tracks).flatMap((t) =>
          (t?.workloads[w.id]?.providers ?? []).filter((p) => p.per1000CompletedUsd !== null).map((p) => p.provider),
        ),
      ),
    );
    assert.ok(priced.size > 0);
    for (const c of data.cases) for (const r of c.rows) assert.equal(inCostCalculator(r.id), priced.has(r.id), r.id);
  });
});
