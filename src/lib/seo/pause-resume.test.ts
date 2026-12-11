import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { agentData } from "@/lib/agent-data";
import { caveats } from "@/lib/seo/copy";
import { answerText, pauseResumeFaqs, pauseTable, revivalPick, revivalText, survivalRows, totalLeaderText } from "@/lib/seo/pause-resume";
import { isExtraTier } from "@/lib/providers";
import { trackIds } from "@/lib/tracks";

describe("pause and resume page", () => {
  test("rows follow the published pause + resume order and skip nothing measured", () => {
    for (const t of trackIds) {
      const published = agentData()
        .tracks[t].metrics.find((m) => m.id === "pause-resume")
        ?.results.filter((r) => r.status === "measured" && r.median !== null)
        .map((r) => r.provider);
      assert.deepEqual(pauseTable(t).rows.map((r) => r.id), published ?? []);
    }
  });

  test("ties are symmetric", () => {
    for (const t of trackIds) {
      const rows = pauseTable(t).rows;
      for (const r of rows) for (const name of r.tiedWith) assert.ok(rows.find((o) => o.name === name)?.tiedWith.includes(r.name), `${name} should tie back with ${r.name}`);
    }
  });

  test("the fastest resume is the site's own Revival pick, with its machine note", () => {
    for (const t of trackIds) {
      const pick = revivalPick(t);
      if (!pick.pick) continue;
      assert.ok(revivalText(t).includes(pick.reason ?? ""));
      if (pick.machine) assert.ok(revivalText(t).includes(pick.machine));
    }
  });

  test("products that kept only files are never counted as keeping processes", () => {
    const { rows } = survivalRows();
    const intactLine = answerText().match(/kept their memory and running processes: ([^.]*)\./)?.[1] ?? "";
    assert.ok(intactLine.length > 0);
    for (const r of rows.filter((x) => x.group !== "intact")) assert.ok(!intactLine.includes(r.name), `${r.name} is not intact`);
  });

  test("no independence claim, and the FAQ answers carry the tie rule", () => {
    const text = [answerText(), ...pauseResumeFaqs().map((f) => f.answer)].join(" ");
    assert.ok(!text.toLowerCase().includes("independent"));
    assert.ok(pauseResumeFaqs().some((f) => f.answer.includes("count as tied")));
  });

  test("the shared pause caveat names Daytona's v2 rerun as the source of its pause times", () => {
    assert.ok(caveats.some((c) => c.includes("Daytona's from its v2 rerun on Dec 10")));
  });

  test("no note claims anything about a product the bench didn't test", () => {
    for (const t of trackIds) for (const n of pauseTable(t).notTimed) assert.ok(!n.why.includes("weren't tested"), n.why);
  });

  test("leader lines count products, not CPU tiers", () => {
    for (const t of trackIds) {
      const table = pauseTable(t);
      const products = table.rows.filter((r) => !isExtraTier(r.id)).length;
      assert.ok(totalLeaderText(table).includes(`of ${products} timed products`));
    }
  });

  test("every timed product appears in the survival table or its not-in-check line", () => {
    const { rows, notRun } = survivalRows();
    const listed = new Set([...rows.map((r) => r.name), ...notRun.map((n) => n.name)]);
    for (const t of trackIds) for (const r of pauseTable(t).rows.filter((x) => !isExtraTier(x.id))) assert.ok(listed.has(r.name), r.name);
  });
});
