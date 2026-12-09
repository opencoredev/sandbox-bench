import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { agentData } from "@/lib/agent-data";
import { isExtraTier, providerName } from "@/lib/providers";
import { caveats } from "@/lib/seo/copy";
import { attemptsOf, coldLeaderText, coldStartTable, methodologyFaqs } from "@/lib/seo/methodology";
import { trackIds } from "@/lib/tracks";

const data = agentData();

describe("methodology page", () => {
  test("cold start tables list the published ranked results in order, first CPU tiers only", () => {
    for (const id of trackIds) {
      const published = data.tracks[id].metrics.find((m) => m.id === "cold")?.results ?? [];
      const expected = published.filter((r) => r.status === "measured" && r.median !== null && !isExtraTier(r.provider)).map((r) => r.provider);
      assert.deepEqual(
        coldStartTable(id).rows.map((r) => r.id),
        expected,
      );
    }
  });

  test("the lowest median matches the site's own fastest cold start pick", () => {
    for (const id of trackIds) {
      const pick = data.tracks[id].quickPicks.find((p) => p.need === "Fastest cold start")?.pick ?? "";
      const leader = coldStartTable(id).rows[0];
      assert.ok(leader && pick.startsWith(providerName(leader.id)), `${id}: ${pick} vs ${leader?.name}`);
      assert.ok(coldLeaderText(coldStartTable(id)).includes(leader.median));
    }
  });

  test("attempt counts come from the data", () => {
    const cold = attemptsOf("cold");
    const all = trackIds.flatMap((id) => data.tracks[id].metrics.find((m) => m.id === "cold")?.results.map((r) => r.attempts) ?? []);
    assert.equal(cold.most, Math.max(...all));
    assert.ok(cold.fewest > 0 && cold.fewest <= cold.most);
  });

  test("FAQ answers are full sentences and never call the bench independent", () => {
    const faqs = methodologyFaqs();
    assert.ok(faqs.length >= 3 && faqs.length <= 5);
    for (const f of faqs) {
      assert.match(f.answer, /[.!?]$/);
      assert.doesNotMatch(f.answer, /\b(is|are) (an )?independent\b/i);
      assert.doesNotMatch(f.answer, /\d[A-Za-z]{3,}/, `glued words in: ${f.answer}`);
    }
  });
});

describe("shared caveats", () => {
  test("Tesser's stuck wakes come from the published pause and resume counts", () => {
    const pause = caveats.find((c) => c.startsWith("Pause and resume")) ?? "";
    for (const id of trackIds) {
      const r = data.tracks[id].metrics.find((m) => m.id === "pause-resume")?.results.find((x) => x.provider === "tesser");
      if (r) assert.ok(pause.includes(`${r.failed} of ${r.attempts}`), `${id}: ${r.failed} of ${r.attempts}`);
    }
  });
});
