import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { providerPageOf } from "@/lib/provider-pages";
import { untested } from "@/lib/seo/copy";
import { sandboxPickerData } from "@/lib/seo/sandbox-picker";
import { trackIds } from "@/lib/tracks";
import { useCasesData } from "@/lib/use-cases";

describe("sandbox picker", () => {
  const data = sandboxPickerData();
  const published = useCasesData();

  test("every card is a published Best for pick, with its ties, on both tracks", () => {
    for (const track of trackIds) {
      const want = published.tracks[track].useCases;
      assert.deepEqual(
        data.cards[track].map((c) => [c.id, c.pick?.id ?? null, c.pick?.display ?? null, c.tiedWith.map((t) => t.id), c.reason, c.chart]),
        want.map((u) => [u.id, u.pick?.provider ?? null, u.pick?.display ?? null, [...u.tiedWith], u.reason, u.chart]),
      );
    }
  });

  test("offers one need per use case", () => {
    assert.deepEqual(
      data.needs.map((n) => n.id),
      published.tracks[trackIds[0]].useCases.map((u) => u.id),
    );
  });

  test("links a provider only to a page it has, and names no untested provider", () => {
    for (const track of trackIds)
      for (const c of data.cards[track])
        for (const p of [...(c.pick ? [c.pick] : []), ...c.tiedWith]) {
          assert.equal(p.page, providerPageOf(p.id));
          assert.ok(!(untested as readonly string[]).includes(p.name), p.name);
        }
  });
});
