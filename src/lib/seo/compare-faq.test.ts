import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { providerName } from "@/lib/providers";
import { compareResults, rowOf } from "@/lib/seo/compare";
import { compareFaqs } from "@/lib/seo/compare-faq";
import { comparePages } from "@/lib/seo/pages";
import { faqJsonLd } from "@/lib/seo/provider";

// The comparison pages' FAQ and its FAQPage JSON-LD answer from the published model. Run with `bun test`.

describe("compareFaqs", () => {
  for (const p of comparePages) {
    test(`${p.slug}: four answered questions that name both providers`, () => {
      const faqs = compareFaqs(p);
      assert.equal(faqs.length, 4);
      for (const f of faqs) {
        assert.ok(f.question.includes(providerName(p.a)) && f.question.includes(providerName(p.b)), f.question);
        assert.ok(f.answer.includes(providerName(p.a)) && f.answer.includes(providerName(p.b)), f.answer);
        assert.doesNotMatch(f.answer, /undefined|NaN|null|\[object|\.\.|;\s*;|: :/, f.answer);
        assert.match(f.answer, /\.$/);
        // The rails: no superlatives the site's own picks don't make.
        assert.doesNotMatch(f.answer, /\b(best|fastest|independent|neutral)\b/i, f.answer);
      }
    });

    test(`${p.slug}: the speed answer repeats each track's tally and cold start verdict`, () => {
      const [faster] = compareFaqs(p);
      assert.ok(faster);
      for (const t of compareResults(p.a, p.b).tracks) {
        assert.ok(faster.answer.includes(`ahead on ${t.tally.a} of the ${t.tally.compared} tests`), t.id);
        const cold = rowOf(t, "cold");
        if (cold?.a.kind !== "ranked" || cold.b.kind !== "ranked") continue;
        const verdict = cold.verdict.kind === "ahead" ? `${providerName(cold.verdict.leader)} ahead` : "tied within their 95% intervals";
        assert.ok(faster.answer.includes(`median cold start is ${cold.a.median} on ${providerName(p.a)} and ${cold.b.median} on ${providerName(p.b)}, ${verdict}`), t.id);
      }
    });

    test(`${p.slug}: FAQPage JSON-LD mirrors the questions and serialises cleanly`, () => {
      const faqs = compareFaqs(p);
      const ld = faqJsonLd(faqs);
      assert.equal(ld["@type"], "FAQPage");
      assert.deepEqual(
        ld.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]),
        faqs.map((f) => [f.question, f.answer]),
      );
      assert.doesNotThrow(() => JSON.parse(JSON.stringify(ld)));
    });
  }
});
