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

  test("a pick keeps its machine size, CPU caveat and the one-track note of its second measure", () => {
    for (const track of trackIds)
      for (const u of published.tracks[track].useCases) {
        const c = data.cards[track].find((x) => x.id === u.id);
        assert.ok(c, u.id);
        if (!u.pick || !c.pick) continue;
        assert.equal(c.pick.machine !== null, u.machineNotes.some((m) => m.provider === u.pick?.provider), `${track} ${u.id} machine`);
        assert.equal(c.pick.caveat !== null, u.cpuCaveats.some((x) => x.provider === u.pick?.provider), `${track} ${u.id} caveat`);
        if (u.second?.pick && u.second.onlyOn && u.second.onlyOn !== track) assert.match(c.second ?? "", / only\)/, `${track} ${u.id} second`);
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
