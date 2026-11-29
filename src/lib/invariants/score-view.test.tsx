import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import type { ScoreColumn, ScoreRow } from "@/components/score-parts";
import { ScoreTable } from "@/components/score-table";
import { trackIds, tracks } from "@/lib/data";
import type { TrackId } from "@/lib/data";
import { isExtraTier, providerName } from "@/lib/providers";
import { rankScores } from "@/lib/score";
import { trackScores } from "@/lib/score-categories";

/**
 * The Scores table as rendered from the committed data: what a reader sees in each cell matches the
 * cell it came from. Rows are built the way components/scores.tsx builds them.
 */

function grid(id: TrackId) {
  const track = tracks[id];
  const byCategory = trackScores(track);
  const columns: ScoreColumn[] = byCategory.map(({ category: { id: cid, label, measure, better, shows, link } }) => ({ id: cid, label, measure, better, shows, link }));
  const rows: ScoreRow[] = track.providers
    .filter((p) => !isExtraTier(p.id))
    .map((p) => ({ provider: p.id, mark: null, cells: byCategory.map(({ scores }) => scores.find((s) => s.provider === p.id) ?? { kind: "not-measured", provider: p.id }) }));
  return { columns, rows, html: renderToStaticMarkup(<ScoreTable columns={columns} rows={rows} label="Scores" />) };
}

const body = (html: string) => html.slice(html.indexOf("<tbody>"));
const bodyRows = (html: string) => [...body(html).matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((m) => m[1] ?? "");
const cellsOf = (row: string) => [...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((m) => m[1] ?? "");

describe("Scores table rendered from the committed data", () => {
  test("INV-VIEW-1: a cell with no result reads Not measured, to the eye and to a screen reader, and never shows a number or a bar", () => {
    for (const id of trackIds) {
      const { rows, html } = grid(id);
      const missing = rows.flatMap((r) => r.cells.filter((c) => c.kind === "not-measured"));
      assert.equal(body(html).split(">Not measured<").length - 1, missing.length, id);
      assert.equal(body(html).split(": not measured. Open the chart.").length - 1, missing.length, id);
      for (const row of bodyRows(html))
        for (const cell of cellsOf(row)) if (cell.includes(">Not measured<")) assert.ok(!/width:\d/.test(cell) && !cell.includes("out of 100"), `${id}: ${cell.slice(0, 200)}`);
    }
  });

  test("INV-VIEW-2: a scored cell prints its score, fills its bar to that score, and says the same number to a screen reader", () => {
    for (const id of trackIds) {
      const { rows, html } = grid(id);
      const rendered = bodyRows(html);
      for (const r of rows) {
        const row = rendered.find((x) => x.includes(`>${providerName(r.provider)}<`) || x.includes(`${providerName(r.provider)}, `));
        assert.ok(row, `${id} ${r.provider}`);
        const tds = cellsOf(row);
        r.cells.forEach((c, i) => {
          if (c.kind !== "scored") return;
          const td = tds[i] ?? "";
          assert.ok(td.includes(`: ${c.score} out of 100, from ${c.display}.`), `${id} ${r.provider} ${i}`);
          assert.ok(td.includes(`width:${c.score}%`), `${id} ${r.provider} ${i}`);
          assert.ok(td.includes(`>${c.score}</span>`), `${id} ${r.provider} ${i}`);
        });
      }
    }
  });

  test("INV-VIEW-3: the table opens in Real tasks order, best first, with every provider once", () => {
    for (const id of trackIds) {
      const { columns, rows, html } = grid(id);
      const index = columns.findIndex((c) => c.id === "real-tasks");
      const column = columns[index];
      assert.ok(column);
      const expected = rankScores(rows.flatMap((r) => (r.cells[index] ? [r.cells[index]] : [])), column.better).map((c) => providerName(c.provider));
      const seen = bodyRows(html).map((row) => expected.find((name) => row.includes(`${name}, Speed:`)) ?? "?");
      assert.deepEqual(seen, expected, id);
    }
  });
});
