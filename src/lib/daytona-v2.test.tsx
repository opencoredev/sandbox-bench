import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import expandedFile from "@/data/expanded.json";
import { Burst1000Chart, Burst100Chart } from "@/components/wave2-bursts";
import { agentData } from "@/lib/agent-data";
import { wholeMachine } from "@/lib/cost";
import { tracks } from "@/lib/data";
import type { TrackId } from "@/lib/data";
import { parseExpanded } from "@/lib/expanded";
import { fairness } from "@/lib/fairness-data";
import { hardware, locationLabel } from "@/lib/hardware";
import { realistic } from "@/lib/realistic-data";
import { realtaskBurst } from "@/lib/realtask-burst-data";
import { providerResults, realTaskTime, scorecard } from "@/lib/seo/provider";
import { sustainedRanked } from "@/lib/sustained-cpu";
import { sustainedCpu } from "@/lib/sustained-cpu-data";
import { updates } from "@/lib/updates";
import { rankWorktreePhaseB } from "@/lib/wave2";
import { wave2 } from "@/lib/wave2-data";
import { plainReason } from "../../scripts/fairness-site-data";

const value = (track: TrackId, id: string) => {
  const v = tracks[track].metric(id).values.find((x) => x.provider === "daytona");
  assert.ok(v && v.p50 !== null, `${track} ${id} has a value`);
  return { ...v, p50: v.p50 };
};

const standing = (track: TrackId, id: string) => {
  const t = providerResults("daytona").tracks.find((x) => x.id === track);
  const s = t?.groups.flatMap((g) => g.rows).find((r) => r.id === id)?.standing;
  assert.ok(s?.kind === "ranked", `${track} ${id} is ranked`);
  return s;
};

describe("Daytona v2 rerun", () => {
  test("update post is newest, has no em or en dashes, and matches live v2 figures", () => {
    const u = updates[0];
    assert.ok(u && u.slug === "daytona-v2");
    assert.equal(u.date, "2026-12-10");
    const body = u.body.join(" ");
    for (const text of [u.text, body]) assert.doesNotMatch(text, /[—–]/);

    assert.equal(value("same-spec", "cold").p50.toFixed(2), "0.74");
    assert.equal(value("same-spec", "cold").n, 98);
    assert.equal(value("same-spec", "cold").failures, 2);
    assert.equal(Math.round(value("same-spec", "command").p50 * 1000), 38);
    assert.equal(standing("same-spec", "command").rank, 1);
    assert.equal(value("same-spec", "tool-replay").p50.toFixed(2), "4.77");
    assert.equal(standing("same-spec", "tool-replay").rank, 1);
    assert.equal(value("same-spec", "pause-resume").p50.toFixed(2), "8.04");
    assert.equal(value("same-spec", "snapshot").p50.toFixed(2), "4.69");
    assert.equal(value("same-spec", "create-from-snapshot").p50.toFixed(2), "2.90");
    assert.equal(value("same-spec", "burst-25").p50.toFixed(2), "1.22");

    assert.ok(body.includes("on SDK commit d3e3233 and benchmark harness commit 954fa1b"));
    assert.ok(body.includes("By location and standalone SDK setup still use the earlier runs"));
    assert.ok(body.includes("cold start fell from 1.25 s to 0.74 s (98 of 100; 2 first-command timeouts after create)"));
    assert.ok(body.includes("a shell command from 134 ms to 38 ms (1st of 20)"));
    assert.ok(body.includes("100 tool calls from 12.3 s to 4.77 s (1st of 20)"));
    assert.ok(body.includes("snapshots from 7.35 s to 4.69 s (28 of 30; 2 transient ECONNRESET failures; restore was slower at 2.90 s vs 2.38 s on v0)"));
    assert.ok(body.includes("bursts of 25 from 5.26 s to 1.22 s"));
    assert.ok(body.includes("8.04 s total: 5.27 s pause, 2.56 s resume"));
    assert.ok(body.includes("Fix and test finished 5 of 5 in 63 s"));
    assert.ok(body.includes("Build finished 5 of 5 in 107 s"));
    assert.ok(body.includes("$0.76 per 1,000 quick tasks, $5.88 for Fix and test, and $9.82 for Build"));
  });

  test("real tasks, 5 at once, sustained CPU, fairness and Wave-2 figures match live data", () => {
    assert.deepEqual(realTaskTime("same-spec", "daytona", "fix-and-test"), { kind: "ranked", value: "63 s", rank: 2, of: 20 });
    assert.deepEqual(realTaskTime("same-spec", "daytona", "build"), { kind: "ranked", value: "107 s", rank: 2, of: 20 });
    const sameRel = scorecard("same-spec", "daytona").find((c) => c.category.id === "reliability")?.cell;
    assert.equal(sameRel && "display" in sameRel ? sameRel.display : null, "20/20");

    const rtb = realtaskBurst.providers.find((p) => p.provider === "daytona");
    assert.ok(rtb && rtb.status === "ran");
    assert.equal(rtb.completed, 10);
    assert.equal(rtb.attempts, 10);

    const { ranked } = sustainedRanked(sustainedCpu);
    assert.equal(ranked[0]?.provider, "daytona");
    assert.equal(ranked.length, 17);
    assert.equal(Math.round((ranked[0]?.last3MinOps ?? 0) / 1e6), 105);

    const sec = fairness.securityProbe?.entries.find((e) => e.provider === "daytona");
    assert.ok(sec?.status === "completed");
    assert.equal(sec.result.isolation, "microvm");
    const mem = fairness.memoryHonesty?.entries.find((e) => e.provider === "daytona");
    assert.ok(mem?.status === "completed");
    assert.equal(mem.result.cpusOverReported, false);
    const state = fairness.stateSurvival?.entries.find((e) => e.provider === "daytona");
    assert.ok(state?.status === "completed");
    assert.equal(state.result.suspend.kind, "measured");
    assert.equal(state.result.suspend.verdict, "in-ram");

    const b100 = wave2.burst100.find((r) => r.provider === "daytona");
    assert.ok(b100?.status === "ran" && b100.ready === 100 && b100.survived === 99);
    const b1000 = wave2.burst1000.find((r) => r.provider === "daytona");
    assert.ok(b1000?.status === "ran" && b1000.ready === 100 && b1000.survived === 100 && b1000.partialKind === "quota");
    assert.equal(rankWorktreePhaseB(wave2.worktreeTypecheck).measured[0]?.provider, "daytona");
    const chrome = wave2.browserPlaywright.find((r) => r.provider === "daytona");
    assert.ok(chrome?.status === "completed" && chrome.completed === 2);
    const db = wave2.fullstackDb.find((r) => r.provider === "daytona");
    assert.ok(db?.status === "completed" && Math.round(db.txPerSec) === 3156);
  });

  test("v2 billing stays list-price estimate on same-spec, unpriced on default, and idle is marked not tested", () => {
    assert.equal(tracks["same-spec"].costs.daytona?.kind, "estimate");
    assert.equal(tracks.default.costs.daytona?.kind, "none");
    assert.equal(agentData().tracks["same-spec"].providers.find((p) => p.id === "daytona")?.costPerTask.kind, "estimate");
    assert.equal(agentData().tracks.default.providers.find((p) => p.id === "daytona")?.costPerTask.kind, "none");
    assert.ok(realistic.heldOpen.every((h) => h.provider !== "daytona"));
    assert.ok(realistic.coverage.idle.notTested.some((n) => n.provider === "daytona" && n.short === "no org billing key for v2 idle"));
  });

  test("v2 hardware, location and digest scrubber stay consistent", () => {
    const sameRaw = JSON.parse(readFileSync("src/data/benchmark.same-spec.json", "utf8")).providers.find((p: { id: string }) => p.id === "daytona");
    assert.equal(sameRaw.hardware.kernel, "6.18.57");
    assert.equal(sameRaw.equalSpec, true);
    assert.ok(hardware.daytona);
    assert.equal(locationLabel(hardware.daytona, "Runs in"), "API in Virginia");
    assert.equal(plainReason("layer sha256:0123456789abcdef0123456789abcdef failed"), "layer <digest> failed");

    // Whole machine price on 4 vCPU, 8 GiB includes the 5 billable GiB of its 10 GiB disk ($0.3312 + $0.00054).
    const sameProvider = tracks["same-spec"].providers.find((p) => p.id === "daytona");
    assert.ok(sameProvider);
    const wm = wholeMachine(sameProvider);
    assert.ok(wm.kind === "hourly");
    assert.equal(wm.diskGiB, 10);
    assert.ok(Math.abs(wm.usdPerHour - 0.33174) < 1e-9);

    // Expanded and Wave-2 provenance point to the Dec 10 v2 rerun, and burst-1000 note matches infraFailed.
    const expRuns = parseExpanded(expandedFile).providerRuns.daytona ?? [];
    assert.equal(expRuns.length, 1);
    assert.equal(expRuns[0]?.sdkCommit, "954fa1b");
    assert.equal(expRuns[0]?.metrics.length, 24);
    const b1000 = wave2.burst1000.find((r) => r.provider === "daytona");
    assert.ok(b1000?.status === "ran" && b1000.infraFailed === 2 && b1000.timedOut === 0);
    assert.match(b1000.note ?? "", /2 infra failures/);
    for (const html of [renderToStaticMarkup(<Burst100Chart data={wave2} />), renderToStaticMarkup(<Burst1000Chart data={wave2} />)]) {
      assert.match(html, /Daytona ran on Dec 10, 2026 on v2/);
    }
  });
});
