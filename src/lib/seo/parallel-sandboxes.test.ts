import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { agentData } from "@/lib/agent-data";
import { isExtraTier } from "@/lib/providers";
import { answerText, bigBurst, burstTable, burstyPick, burstyText, notPublishedText, parallelFaqs, smallBurst, spreadText } from "@/lib/seo/parallel-sandboxes";
import { faqJsonLd } from "@/lib/seo/provider";
import { trackIds } from "@/lib/tracks";

const published = (t: (typeof trackIds)[number]) => agentData().tracks[t].metrics.find((m) => m.id === "burst-25")?.results ?? [];

describe("parallel sandboxes page", () => {
  test("rows follow the published 25-at-once order and skip nothing measured", () => {
    for (const t of trackIds) {
      const measured = published(t)
        .filter((r) => r.status === "measured" && r.median !== null)
        .map((r) => r.provider);
      assert.deepEqual(
        burstTable(t).rows.map((r) => r.id),
        measured,
      );
    }
  });

  test("every unpublished burst of 25 is listed with why, except tiers never meant to burst", () => {
    for (const t of trackIds) {
      const table = burstTable(t);
      const listed = new Set([...table.rows.map((r) => r.id), ...table.notPublished.map((n) => n.id)]);
      for (const r of published(t)) {
        if (isExtraTier(r.provider) && r.status === "unsupported") continue;
        assert.ok(listed.has(r.provider), `${r.provider} missing on ${t}`);
      }
      for (const n of table.notPublished) assert.ok(n.why.length > 0);
    }
  });

  test("a failed tier stays visible: no burst failure is hidden", () => {
    for (const t of trackIds) {
      const failed = published(t).filter((r) => r.status === "all-failed");
      const listed = burstTable(t).notPublished.map((n) => n.id);
      for (const r of failed) assert.ok(listed.includes(r.provider), `${r.provider} all-failed on ${t} should be listed`);
    }
  });

  test("burst sizes come from the published metric labels", () => {
    assert.equal(bigBurst, 25);
    assert.equal(smallBurst, 10);
  });

  test("ranks and ties count first CPU tiers only; extra tiers are listed unranked", () => {
    for (const t of trackIds) {
      const rows = burstTable(t).rows;
      const products = rows.filter((r) => !isExtraTier(r.id));
      assert.deepEqual(
        products.map((r) => r.rank),
        products.map((_, i) => i + 1),
      );
      const tierNames = new Set(rows.filter((r) => isExtraTier(r.id)).map((r) => r.name));
      for (const r of rows) {
        if (isExtraTier(r.id)) {
          assert.equal(r.rank, null);
          assert.deepEqual(r.tiedWith, []);
        }
        for (const name of r.tiedWith) assert.ok(!tierNames.has(name), `${r.name} ties with extra tier ${name}`);
      }
    }
  });

  test("no published small-burst median is dropped", () => {
    for (const t of trackIds) {
      const table = burstTable(t);
      const small = agentData().tracks[t].metrics.find((m) => m.id === "burst-10")?.results.filter((r) => r.status === "measured" && r.median !== null) ?? [];
      for (const r of small) {
        const row = table.rows.find((x) => x.id === r.provider);
        const missing = table.notPublished.find((x) => x.id === r.provider);
        assert.ok(row?.small ?? missing?.small, `${r.provider} 10-at-once median missing on ${t}`);
        if (missing) assert.ok(notPublishedText(missing).includes(missing.small ?? "?"));
      }
    }
  });

  test("ties are symmetric", () => {
    for (const t of trackIds) {
      const rows = burstTable(t).rows;
      for (const r of rows) for (const name of r.tiedWith) assert.ok(rows.find((o) => o.name === name)?.tiedWith.includes(r.name), `${name} should tie back with ${r.name}`);
    }
  });

  test("the fastest burst is the site's own Best for pick and leads the products", () => {
    for (const t of trackIds) {
      const pick = burstyPick(t);
      if (!pick.pick) continue;
      assert.ok(burstyText(t).includes(pick.reason ?? ""));
      assert.equal(burstTable(t).rows.find((r) => !r.extraTier)?.id, pick.pick.provider);
    }
  });

  test("the answer carries every track's spread and the FAQ JSON-LD matches the visible text", () => {
    for (const t of trackIds) assert.ok(answerText().includes(spreadText(burstTable(t))));
    const faqs = parallelFaqs();
    const ld = faqJsonLd(faqs);
    assert.equal(ld.mainEntity.length, faqs.length);
    faqs.forEach((f, i) => {
      assert.equal(ld.mainEntity[i]?.name, f.question);
      assert.equal(ld.mainEntity[i]?.acceptedAnswer.text, f.answer);
    });
  });
});
