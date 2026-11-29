import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { tracks } from "@/lib/data";
import { allocationNotes } from "@/lib/notes";
import { isExtraTier } from "@/lib/providers";
import { useCasesFor } from "@/lib/use-cases";

/**
 * The same-machine track on the committed data: "Every provider asked for Boat's machine, 4 vCPU
 * and 8 GiB, or its nearest size", and any provider whose machine differs says so wherever it shows.
 */

const same = tracks["same-spec"];
const is4x8 = (a: { cpu: number; memoryGiB: number } | null | undefined) => a?.cpu === 4 && a.memoryGiB === 8;
/** What a guest reports for 8 GiB: the kernel keeps a slice, so 7.5 to 8 GiB inside. */
const sees4x8 = (a: { cpu: number; memoryGiB: number }) => a.cpu === 4 && a.memoryGiB >= 7.5 && a.memoryGiB <= 8;

describe("same machine track on the committed data", () => {
  test("INV-SPEC-1: a provider marked as the same machine asked for 4 vCPU, 8 GiB and every sandbox measured inside saw 4 vCPU and 7.5 to 8 GiB", () => {
    for (const p of same.providers) {
      if (!p.equalSpec) continue;
      assert.ok(is4x8(p.requestedAllocation?.compute), `${p.id} asked for ${JSON.stringify(p.requestedAllocation?.compute)}`);
      assert.ok(p.measuredAllocations.length > 0, `${p.id} has no measured machine`);
      for (const a of p.measuredAllocations) assert.ok(sees4x8(a), `${p.id} measured ${a.cpu} vCPU, ${a.memoryGiB} GiB`);
    }
  });

  test("INV-SPEC-2: a provider not marked as the same machine either asked for another size or measured one", () => {
    for (const p of same.providers) {
      if (p.equalSpec) continue;
      const differs = !is4x8(p.requestedAllocation?.compute) || p.measuredAllocations.some((a) => !sees4x8(a));
      assert.ok(differs, `${p.id} is marked as a different machine but asked for and measured 4 vCPU, 8 GiB`);
    }
  });

  test("INV-SPEC-3: the machine notes name exactly the same-machine providers whose machine differs, and the default track carries none", () => {
    const notes = allocationNotes(same);
    assert.deepEqual(Object.keys(notes).sort(), same.providers.filter((p) => !p.equalSpec).map((p) => p.id).sort());
    for (const text of Object.values(notes)) assert.ok(text && text.length > 0);
    assert.deepEqual(allocationNotes(tracks.default), {});
  });

  test("INV-SPEC-4: a Best-for leader or runner-up on the same machine whose machine differs carries its machine note on the card", () => {
    const notes = allocationNotes(same);
    for (const r of useCasesFor("same-spec")) {
      if (r.from !== "same-spec") continue;
      const shown = [r.pick, ...r.tiedWith, r.next].flatMap((e) => (e ? [e.provider] : []));
      for (const p of shown) if (notes[p]) assert.ok(r.machine.some((m) => m.provider === p && m.note === notes[p]), `${r.useCase.id} ${p}`);
      for (const m of r.machine) assert.ok(shown.includes(m.provider));
    }
  });

  test("INV-SPEC-5: every first-tier provider on the default track also ran on the same machine, and the same machine adds only CPU tiers", () => {
    const sameIds = same.providers.map((p) => p.id);
    const defIds = tracks.default.providers.map((p) => p.id);
    for (const p of defIds) assert.ok(sameIds.includes(p), `${p} ran default only`);
    for (const p of sameIds) if (!defIds.includes(p)) assert.ok(isExtraTier(p), `${p} ran same machine only`);
  });
});
