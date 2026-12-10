import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { RealTasks } from "@/components/real-tasks";
import { UpdateCharts } from "@/components/update-charts";
import { Burst1000Chart, Burst100Chart } from "@/components/wave2-bursts";
import { BrowserPlaywrightChart, FullstackDbChart, WorktreeTypecheckChart } from "@/components/wave2-workflows";
import { tracks } from "@/lib/data";
import { isProviderId } from "@/lib/providers";
import { updates } from "@/lib/updates";
import {
  SCHEMA,
  hasWave2,
  parseWave2,
  rankBrowser,
  rankBursts,
  rankFullstackDb,
  rankWorktreePhaseA,
  rankWorktreePhaseB,
} from "@/lib/wave2";
import { wave2 } from "@/lib/wave2-data";

const textOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("wave2 schema boundary validation", () => {
  test("accepts the published wave2 dataset", () => {
    assert.equal(wave2.schema, SCHEMA);
    assert.equal(hasWave2(wave2), true);
  });

  test("rejects unregistered providers such as blacksmith or styne", () => {
    for (const bad of ["blacksmith", "styne"] as const) {
      const copy = structuredClone(wave2) as unknown as Record<string, unknown>;
      copy.burst100 = [{ provider: bad, status: "skipped", requested: 100, reason: "test" }];
      assert.throws(() => parseWave2(copy), /unregistered provider/);
    }
  });

  test("rejects duplicate providers and impossible counts", () => {
    const dup = structuredClone(wave2) as unknown as Record<string, unknown>;
    dup.burst100 = [wave2.burst100[0], wave2.burst100[0]];
    assert.throws(() => parseWave2(dup), /twice/);

    const impossible = structuredClone(wave2) as unknown as Record<string, unknown>;
    impossible.burst100 = [
      {
        provider: "modal",
        status: "ran",
        requested: 100,
        created: 10,
        ready: 10,
        survived: 11,
        p50ReadyMs: 1000,
        p95ReadyMs: 1200,
        p99ReadyMs: 1300,
        waveWallMs: 1500,
        quotaLimited: 0,
        infraFailed: 0,
        timedOut: 0,
        skippedSlots: 0,
        liveAtFirstQuota: null,
        partialKind: "infra",
        note: null,
      },
    ];
    assert.throws(() => parseWave2(impossible), /cannot exceed ready/);
  });

  test("rejects overlapping burst1000 and burst1000NotRun entries", () => {
    const overlap = structuredClone(wave2) as unknown as Record<string, unknown>;
    overlap.burst1000NotRun = [{ provider: "superserve", reason: "should fail" }];
    assert.throws(() => parseWave2(overlap), /already in burst1000/);
  });
});

describe("published wave2 data integrity", () => {
  test("every suite uses only registered providers, excludes blacksmith and styne, and includes tesser", () => {
    const allIds = [
      ...wave2.burst100.map((r) => r.provider),
      ...wave2.burst1000.map((r) => r.provider),
      ...wave2.burst1000NotRun.map((r) => r.provider),
      ...wave2.worktreeTypecheck.map((r) => r.provider),
      ...wave2.browserPlaywright.map((r) => r.provider),
      ...wave2.fullstackDb.map((r) => r.provider),
    ];
    for (const id of allIds) {
      assert.equal(isProviderId(id), true, id);
      assert.notEqual(id as string, "blacksmith");
      assert.notEqual(id as string, "styne");
    }
    assert.ok(wave2.burst100.some((r) => r.provider === "tesser"), "tesser in burst100");
    assert.ok(wave2.worktreeTypecheck.some((r) => r.provider === "tesser"), "tesser in worktreeTypecheck");
    assert.ok(wave2.browserPlaywright.some((r) => r.provider === "tesser"), "tesser in browserPlaywright");
    assert.ok(wave2.fullstackDb.some((r) => r.provider === "tesser"), "tesser in fullstackDb");
  });

  test("key live benchmark figures match the generated dataset", () => {
    const b1000 = rankBursts(wave2.burst1000).ran;
    assert.equal(b1000.length, 11);
    assert.equal(b1000[0]?.provider, "superserve");
    assert.equal(b1000[0]?.survived, 1000);
    assert.equal(b1000[1]?.provider, "upstash-ephemeral");
    assert.equal(b1000[1]?.survived, 1000);

    const tesserBurst = wave2.burst100.find((r) => r.provider === "tesser");
    assert.ok(tesserBurst && tesserBurst.status === "ran");
    assert.equal(tesserBurst.ready, 64);

    const wtA = rankWorktreePhaseA(wave2.worktreeTypecheck);
    assert.equal(wtA.measured[0]?.provider, "tenki");
    const wtB = rankWorktreePhaseB(wave2.worktreeTypecheck);
    assert.equal(wtB.measured[0]?.provider, "daytona");
    assert.equal(wtB.measured[1]?.provider, "tesser");

    const bpw = rankBrowser(wave2.browserPlaywright);
    assert.equal(bpw.completed[0]?.provider, "archil");
    assert.ok(bpw.failed.some((f) => f.provider === "baseten"));
    assert.ok(bpw.failed.some((f) => f.provider === "beam"));

    const fsdb = rankFullstackDb(wave2.fullstackDb);
    assert.equal(fsdb.completed[0]?.provider, "microsandbox-shared");
    const tesserDb = fsdb.completed.find((r) => r.provider === "tesser");
    assert.ok(tesserDb && Math.round(tesserDb.txPerSec) === 4491);
  });
});

describe("wave2 chart rendering", () => {
  test("Bursts 100 and 1,000 render full finishers, quota caps, and caveats", () => {
    const html100 = renderToStaticMarkup(<Burst100Chart data={wave2} />);
    const text100 = textOf(html100);
    assert.match(text100, /100 sandboxes at once/);
    assert.match(text100, /Superserve/);
    assert.match(text100, /Tesser/);
    assert.match(text100, /quota cap/);

    const html1000 = renderToStaticMarkup(<Burst1000Chart data={wave2} />);
    const text1000 = textOf(html1000);
    assert.match(text1000, /1,000-sandbox wave/);
    assert.match(text1000, /Up to 1,000 slots queued with up to 200 creates in flight at once/);
    assert.match(text1000, /before the 3 s hold and survival check/);
    assert.match(text1000, /Superserve/);
    assert.match(text1000, /7\.2 s/);
    assert.match(text1000, /38 s/);
    assert.match(text1000, /Microsandbox/);
    assert.match(text1000, /Not run at 1,000:/);

    assert.match(text100, /6 local Tesser adapter commits/);
    assert.match(text100, /suspected account cap/);
    assert.match(text100, /All 100 became ready in 2\.9 s/);
    assert.match(text1000, /HTTP 429 LIMIT_EXCEEDED/);
  });

  test("Real tasks keeps Fix and test first and includes all three Wave-2 tabs with exact subtitles", () => {
    const html = renderToStaticMarkup(<RealTasks track={tracks["same-spec"]} />);
    const text = textOf(html);
    const fixIdx = text.indexOf("Fix and test");
    const buildIdx = text.indexOf("Build");
    const wtIdx = text.indexOf("Push code &amp; typecheck");
    const chromeIdx = text.indexOf("Run Chrome (Playwright)");
    const dbIdx = text.indexOf("App + database tests");
    assert.ok(fixIdx >= 0 && buildIdx > fixIdx && wtIdx > buildIdx && chromeIdx > wtIdx && dbIdx > chromeIdx, "tab order");

    const wtHtml = renderToStaticMarkup(<WorktreeTypecheckChart data={wave2} />);
    const wtText = textOf(wtHtml);
    assert.match(wtText, /Send local edits to a warm sandbox and run TypeScript checks · Median seconds · Lower is better/);
    assert.match(wtText, /From snapshot \(full tsc\)/);
    assert.match(wtText, /reported ready after create-from-snapshot before restored files were in place/);
    assert.doesNotMatch(wtText, /lost \/workspace/);
    assert.match(wtText, /curl/);
    assert.match(wtText, /6 local Tesser adapter commits/);
    // Extra-tier unsupported snapshot note stays mounted with data-tier-extra for the home page tier toggle.
    assert.match(wtHtml, /data-tier-extra=""[^>]*>.*Microsandbox.*Shared.*From snapshot not run/);

    const chromeText = textOf(renderToStaticMarkup(<BrowserPlaywrightChart data={wave2} />));
    assert.match(chromeText, /Open real Chrome, click through an app, take screenshots &amp; PDF · Median seconds · Lower is better/);
    assert.match(chromeText, /zombie Chromium/);
    assert.match(chromeText, /No result for/);

    const dbText = textOf(renderToStaticMarkup(<FullstackDbChart data={wave2} />));
    assert.match(dbText, /Start Postgres &amp; Redis, seed 100k rows, run 50 parallel tests · Median seconds · Lower is better/);
    assert.match(dbText, /tx\/s/);
    assert.match(dbText, /4,491 tx\/s/);
    assert.match(dbText, /file upload to \/var\/tmp returned HTTP 500/);
    assert.doesNotMatch(dbText, /transient Upstash API outage/);
  });

  test("Wave-2 update entry is published and its update page shows all tiers without broken toggle copy", () => {
    const wave2 = updates.find((u) => u.slug === "wave-2-scale-and-real-workflows");
    assert.ok(wave2);
    assert.equal(wave2.date, "2026-12-06");
    assert.equal(wave2.charts.kind, "wave2");
    assert.match(wave2.body.join(" "), /6 local Tesser adapter commits/);
    assert.match(wave2.body.join(" "), /up to 200 creates in flight at once/);
    const html = renderToStaticMarkup(<UpdateCharts charts={{ kind: "wave2" }} />);
    const text = textOf(html);
    assert.match(text, /1,000-sandbox wave/);
    assert.match(text, /Push code &amp; typecheck/);
    assert.match(text, /Run Chrome \(Playwright\)/);
    assert.match(text, /App \+ database tests/);
    assert.doesNotMatch(html, /data-tier-extra/);
    assert.doesNotMatch(text, /toggle Every CPU tier below/);
  });
});
