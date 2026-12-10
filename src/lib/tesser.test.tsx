import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import expandedFile from "@/data/expanded.json";
import { agentData } from "@/lib/agent-data";
import { costPick, costStatus, wholeMachine, wholeMachineText } from "@/lib/cost";
import { tracks } from "@/lib/data";
import type { TrackId } from "@/lib/data";
import { parseExpanded } from "@/lib/expanded";
import { ordinal } from "@/lib/format";
import { hardware, locationLabel } from "@/lib/hardware";
import { isExtraTier, isProviderId, providerColor } from "@/lib/providers";
import { realtaskBurst } from "@/lib/realtask-burst-data";
import { sdkSetup, sdkSetupRuns } from "@/lib/sdk-setup";
import { providerFaqs, providerResults, realTaskTime, scorecard } from "@/lib/seo/provider";
import { successRate } from "@/lib/status";
import { sustainedRanked } from "@/lib/sustained-cpu";
import { sustainedCpu } from "@/lib/sustained-cpu-data";
import { providerTrace } from "@/lib/traces";
import { updates } from "@/lib/updates";

// Tesser joined on Dec 3 (UTC) with its main suite, pause and resume, snapshots, bursts, SDK setup and quick-task
// cost; its real tasks and every other suite followed from its own runs on Dec 5 (UTC). Every rank, count and
// figure in its post is read back from the standings the provider page shows and from the published data.
// Run with `bun test`.

const tracksBoth = ["default", "same-spec"] as const satisfies readonly TrackId[];

const post = () => {
  const u = updates.find((x) => x.slug === "tesser-added");
  assert.ok(u);
  return { date: u.date, text: u.text, body: u.body.join(" ") };
};

const tesser = (track: TrackId) => {
  const p = tracks[track].providers.find((x) => x.id === "tesser");
  assert.ok(p, track);
  return p;
};

/** Tesser's value on a metric, from the published data. */
const value = (track: TrackId, id: string) => {
  const v = tracks[track].metric(id).values.find((x) => x.provider === "tesser");
  assert.ok(v && v.p50 !== null, `${track} ${id} has a value`);
  return { ...v, p50: v.p50 };
};
const secs = (track: TrackId, id: string, digits: number) => `${value(track, id).p50.toFixed(digits)} s`;

const standing = (provider: "tesser" | "daytona", track: TrackId, id: string) => {
  const t = providerResults(provider).tracks.find((x) => x.id === track);
  const s = t?.groups.flatMap((g) => g.rows).find((r) => r.id === id)?.standing;
  return s?.kind === "ranked" ? s : null;
};
// Daytona's Dec 10 v2 rerun added results where v0 had none (burst-25 on default, pause-resume on both tracks)
// and moved ahead of Tesser on these metrics. On Dec 3 Daytona was absent or behind, so Tesser's post reflects that field.
const daytonaNew = new Set(["default/burst-25", "default/pause-resume", "same-spec/pause-resume"]);
const daytonaPassed = new Set([
  "default/command",
  "same-spec/command",
  "default/tool-replay",
  "same-spec/tool-replay",
  "default/npm-install",
  "same-spec/npm-install",
  "default/snapshot",
]);
const place = (track: TrackId, id: string) => {
  const s = standing("tesser", track, id);
  assert.ok(s, `${track} ${id} is ranked`);
  const d = standing("daytona", track, id);
  if (daytonaNew.has(`${track}/${id}`)) {
    assert.ok(d, `${track} ${id}: Daytona v2 is ranked now`);
    return { ...s, rank: s.rank - (d.rank < s.rank ? 1 : 0), of: s.of - 1 };
  }
  if (daytonaPassed.has(`${track}/${id}`)) {
    assert.ok(d && d.rank < s.rank, `${track} ${id}: Daytona v2 is ahead of Tesser now`);
    return { ...s, rank: s.rank - 1 };
  }
  return s;
};
const placeText = (track: TrackId, id: string) => {
  const s = place(track, id);
  return `${ordinal(s.rank)} of ${s.of}`;
};

/** Tesser's row in the published file, for the fields the site's parsed track leaves out. */
const rawProvider = (track: TrackId): { kernel: string; fingerprints: number; network: unknown; failureReasons: readonly { reason: string; count: number }[] } => {
  const file: unknown = JSON.parse(readFileSync(`src/data/benchmark.${track}.json`, "utf8"));
  assert.ok(typeof file === "object" && file !== null && "providers" in file && Array.isArray(file.providers));
  const row: unknown = file.providers.find((p: unknown) => typeof p === "object" && p !== null && "id" in p && p.id === "tesser");
  assert.ok(typeof row === "object" && row !== null && "hardware" in row && "failureReasons" in row);
  const { hardware: hw, failureReasons } = row;
  assert.ok(typeof hw === "object" && hw !== null && "kernel" in hw && typeof hw.kernel === "string" && "fingerprints" in hw && typeof hw.fingerprints === "number" && "network" in hw);
  assert.ok(Array.isArray(failureReasons));
  const reasons = failureReasons.map((r: unknown) => {
    assert.ok(typeof r === "object" && r !== null && "reason" in r && typeof r.reason === "string" && "count" in r && typeof r.count === "number");
    return { reason: r.reason, count: r.count };
  });
  return { kernel: hw.kernel, fingerprints: hw.fingerprints, network: hw.network, failureReasons: reasons };
};

describe("Tesser's update", () => {
  test("is published and dated the day its runs finished", () => {
    assert.ok(updates.some((u) => u.slug === "tesser-added"));
    assert.equal(post().date, "2026-12-03");
    for (const p of [post().text, post().body]) assert.doesNotMatch(p, /[—–]/);
  });

  test("every quick-test rank and figure in the post matches the live standings on both machines", () => {
    const { body } = post();
    assert.ok(body.includes(`On the default machine it started in ${secs("default", "cold", 2)} (100 of 100), ${placeText("default", "cold")}, ran a command in ${secs("default", "command", 2)}, ${placeText("default", "command")}, and 100 tool calls in ${secs("default", "tool-replay", 0)}, ${placeText("default", "tool-replay")}.`));
    assert.ok(body.includes(`On 4 vCPU it started in ${secs("same-spec", "cold", 2)} (100 of 100), ${placeText("same-spec", "cold")}, ran a command in ${secs("same-spec", "command", 2)}, ${placeText("same-spec", "command")}, and 100 tool calls in ${secs("same-spec", "tool-replay", 0)}, ${placeText("same-spec", "tool-replay")}.`));
    for (const t of tracksBoth) assert.equal(value(t, "cold").n, 100, t);
    // npm install and git clone: the same figure and the same place on both machines.
    for (const id of ["npm-install", "git-clone"]) {
      assert.equal(secs("default", id, 2), secs("same-spec", id, 2), id);
      assert.equal(placeText("default", id), placeText("same-spec", id), id);
    }
    assert.ok(body.includes(`npm install took ${secs("default", "npm-install", 2)} and git clone ${secs("default", "git-clone", 2)}, ${placeText("default", "git-clone")} on both machines.`));
    assert.equal(placeText("default", "npm-install"), placeText("default", "git-clone"));
    assert.ok(body.includes(`Ten at once were all ready in ${secs("default", "burst-10", 2)} on the default machine, ${placeText("default", "burst-10")}, and ${secs("same-spec", "burst-10", 2)} on 4 vCPU, ${placeText("same-spec", "burst-10")}; 25 at once in ${secs("default", "burst-25", 2)}, ${placeText("default", "burst-25")}, and ${secs("same-spec", "burst-25", 1)}, ${placeText("same-spec", "burst-25")}.`));
    // Tool calls lead on both machines, as the hero text says, with no tie.
    for (const t of tracksBoth) {
      const s = place(t, "tool-replay");
      assert.equal(s.rank, 1, t);
      assert.deepEqual(s.tiedWith, [], t);
      assert.equal(s.of, 20, t);
    }
    assert.ok(post().text.includes("It ran 100 tool calls the fastest of 20 on both machines"));
  });

  test("its pause and resume counts, splits and places match the data, its failed wakes disclosed", () => {
    const { body, text } = post();
    const words = { default: "on the default machine", "same-spec": "on 4 vCPU" } as const;
    const expected = { default: [77, 23], "same-spec": [85, 15] } as const;
    for (const t of tracksBoth) {
      const v = value(t, "pause-resume");
      assert.deepEqual([v.n, v.failures], expected[t], t);
      assert.equal(v.n + v.failures, 100, t);
      const split = tesser(t).pauseSplit;
      assert.ok(split, t);
      assert.equal(split.n, v.n, t);
      const reasons = rawProvider(t).failureReasons.find((r) => r.reason === "Tesser: the box was not awake after 60 seconds (timeout)");
      assert.equal(reasons?.count, v.failures, t);
      assert.ok(text.includes(`${v.failures} of 100 wakes from pause ${words[t]}`) || text.includes(`and ${v.failures} of 100 ${words[t]} timed out`), t);
    }
    const d = tesser("default").pauseSplit;
    const s = tesser("same-spec").pauseSplit;
    assert.ok(d && s);
    assert.ok(body.includes(`Pause and resume succeeded 77 times of 100 on the default machine, at a median of ${secs("default", "pause-resume", 2)} (${d.pause.toFixed(2)} s to pause, ${d.resume.toFixed(2)} s to resume), ${placeText("default", "pause-resume")}, and 85 times of 100 on 4 vCPU, at ${secs("same-spec", "pause-resume", 2)} (${s.pause.toFixed(2)} s and ${s.resume.toFixed(2)} s), ${placeText("same-spec", "pause-resume")}.`));
    assert.ok(body.includes("The other 23 and 15 wakes did not come back within our 60-second deadline and count as failures"));
    assert.equal(place("default", "pause-resume").rank, place("default", "pause-resume").of);
  });

  test("its snapshot places match the data on both machines", () => {
    const { body } = post();
    assert.equal(placeText("default", "snapshot"), placeText("same-spec", "snapshot"));
    assert.equal(placeText("default", "create-from-snapshot"), placeText("same-spec", "create-from-snapshot"));
    assert.ok(body.includes(`A snapshot took ${secs("default", "snapshot", 2)} and ${secs("same-spec", "snapshot", 2)}, ${placeText("default", "snapshot")} on both, and a sandbox from one ${secs("default", "create-from-snapshot", 2)} and ${secs("same-spec", "create-from-snapshot", 2)}, ${placeText("default", "create-from-snapshot")} on both`));
    for (const t of tracksBoth) for (const id of ["snapshot", "create-from-snapshot"]) assert.deepEqual([value(t, id).n, value(t, id).failures], [30, 0], `${t} ${id}`);
  });

  test("its attempts are counted as the provider page counts them, with the one command timeout named", () => {
    const counts = { default: [876, 900], "same-spec": [916, 931] } as const;
    for (const t of tracksBoth) {
      const { attempts, succeeded } = successRate(tracks[t], tesser(t));
      assert.deepEqual([succeeded, attempts], counts[t], t);
    }
    assert.ok(post().body.includes("876 of its 900 counted attempts on the default machine succeeded and 916 of 931 on 4 vCPU, snapshots, restores and bursts included; besides the stuck wakes, one write and read of 10 MB on the default machine timed out."));
    assert.doesNotMatch(`${post().text} ${post().body}`, /main-suite/);
    assert.equal(value("default", "files-10mb").failures, 1);
    assert.equal(value("same-spec", "files-10mb").failures, 0);
    assert.equal(rawProvider("default").failureReasons.find((r) => r.reason === "Tesser: a guest command timed out (timeout)")?.count, 1);
  });

  test("its previews are unsupported, disclosed, and their charts stay blank", () => {
    const preview = "Tesser: Tesser has no public preview URLs: its review links need an interactive Tesser sign-in (unsupported)";
    assert.equal(rawProvider("default").failureReasons.find((r) => r.reason === preview)?.count, 26);
    assert.equal(rawProvider("same-spec").failureReasons.find((r) => r.reason === preview)?.count, 28);
    for (const t of tracksBoth) {
      const rows = providerResults("tesser").tracks.find((x) => x.id === t)?.groups.flatMap((g) => g.rows) ?? [];
      for (const id of ["dev-server", "preview-first-byte", "edit-loop"]) assert.equal(rows.find((r) => r.id === id)?.standing.kind, "blank", `${t} ${id}`);
    }
    const { body } = post();
    assert.ok(body.includes("Tesser has no public preview URLs: its review links need an interactive Tesser sign-in."));
    assert.ok(body.includes("its dev server, preview first byte and edit loop stay unmeasured"));
  });

  test("its quick-task costs are list-price estimates, placed as drawn, never the pick", () => {
    const { body } = post();
    const words = { default: "on the default machine", "same-spec": "on 4 vCPU" } as const;
    const usd = (x: number) => `$${(x * 1000).toFixed(2)}`;
    const lead = { default: "per 1,000 quick tasks ", "same-spec": "" } as const;
    for (const t of tracksBoth) {
      const costs = Object.entries(tracks[t].costs).flatMap(([id, c]) => (c && c.kind !== "none" && (!isProviderId(id) || !isExtraTier(id)) ? [{ id, c }] : []));
      costs.sort((a, b) => a.c.usd - b.c.usd);
      const at = costs.findIndex((x) => x.id === "tesser");
      const own = costs[at]?.c;
      assert.ok(own && own.kind === "estimate", t);
      assert.equal(costStatus("tesser", own).kind, "estimate", t);
      // Daytona v0 had a billed default quick-task cost ($0.42) above Tesser's $0.33 (so 19 priced, Tesser 10th);
      // Daytona v2's elastic default size is unpriced (18 priced), so restore Daytona's Dec 3 slot for the historical post check.
      const countThen = costs.length + (t === "default" && tracks.default.costs.daytona?.kind === "none" ? 1 : 0);
      assert.ok(body.includes(`${usd(own.usd)} ${lead[t]}${words[t]}, ${ordinal(at + 1)} lowest of ${countThen}`), t);
    }
    assert.ok(body.includes("each the median of its 10 tasks"));
    // The picks are the ones before Tesser joined: boxd on the default machine and Agent 37 on the same machine.
    const def = costPick(tracks.default);
    const same = costPick(tracks["same-spec"]);
    assert.ok(def.kind === "picked" && same.kind === "picked");
    assert.equal(def.pick.id, "boxd");
    assert.equal(same.pick.id, "agent37");
    assert.ok(body.includes("List-price estimates are shown on the chart but never picked as Cheapest."));
  });

  test("its whole machine at list price is the size's rate, disk included", () => {
    for (const [track, cpu, gib, rate] of [["default", 2, 8, 0.08], ["same-spec", 4, 16, 0.15]] as const) {
      const w = wholeMachine(tesser(track));
      assert.ok(w.kind === "hourly", track);
      assert.equal(w.cpu, cpu, track);
      assert.equal(w.memory.gib, gib, track);
      assert.equal(w.diskGiB, null, track);
      assert.ok(Math.abs(w.usdPerHour - rate) < 1e-9, track);
      assert.ok(!wholeMachineText(w).includes("GiB disk"), track);
      assert.ok(post().body.includes(`$${rate.toFixed(2)}`), track);
    }
  });

  test("its colour is its own", () => {
    assert.equal(providerColor("tesser"), "oklch(0.905 0.11 104)");
  });
});

describe("Tesser's remaining suites, from its own Dec 5 runs", () => {
  test("every suite's data file names it, and its post says none is left out", () => {
    for (const f of ["realistic.json", "realtask-burst.json", "expanded.json", "regions.default.json", "fairness.json", "sustained-cpu.json"]) {
      assert.match(readFileSync(`src/data/${f}`, "utf8"), /tesser/, f);
    }
    const stress = JSON.parse(readFileSync("src/data/benchmark.default.json", "utf8")).stress;
    assert.match(JSON.stringify(stress), /tesser/);
    assert.ok(!post().body.includes("have not run"));
  });

  test("its real tasks are ranked on both machines, with every run completed", () => {
    const expected = {
      default: { "fix-and-test": ["92 s", 2, 15], build: ["144 s", 2, 12], reliability: "10/10", cost: "$2.08" },
      "same-spec": { "fix-and-test": ["63 s", 1, 20], build: ["104 s", 1, 20], reliability: "20/20", cost: "$2.64" },
    } as const;
    for (const t of tracksBoth) {
      for (const profile of ["fix-and-test", "build"] as const) {
        const [value, rank, of] = expected[t][profile];
        assert.deepEqual(realTaskTime(t, "tesser", profile), { kind: "ranked", value, rank, of }, `${t} ${profile}`);
      }
      const cells = scorecard(t, "tesser");
      for (const id of ["real-tasks", "reliability", "cost"]) assert.ok(cells.find((x) => x.category.id === id)?.rank, `${t} ${id}`);
      for (const id of ["reliability", "cost"] as const) {
        const cell = cells.find((x) => x.category.id === id)?.cell;
        assert.equal(cell && "display" in cell ? cell.display : null, expected[t][id], t);
      }
    }
    assert.ok(post().body.includes("On the default machine it finished Fix and test in 92 s, 2nd of 15, and the build in 144 s, 2nd of 12; on 4 vCPU in 63 s and 104 s, the fastest of 20 at both"));
  });

  test("its five-at-once run is its own, after Agent 37's", () => {
    const p = realtaskBurst.providers.at(-2);
    assert.ok(p?.provider === "tesser" && p.status === "ran");
    assert.deepEqual(p.run, { id: "rtb-tesser-1205", sdkCommit: "f699bacb3ba938536fe179166f32724998112f8d", startedAt: "2026-12-05T04:56:24.105Z" });
    assert.equal(p.completed, 10);
    assert.equal(p.attempts, 10);
  });

  test("its JSON parse, SDK file transfer and environment isolation come from the rerun with the published versions of those tests", () => {
    const runs = parseExpanded(expandedFile).providerRuns.tesser ?? [];
    assert.deepEqual(runs.map((r) => [r.sdkCommit, r.metrics.length, r.reason !== null]), [["f699bac", 21, false], ["f699bac", 3, true]]);
    assert.deepEqual(runs[1]?.metrics, ["cpu-json-parse", "fs-sdk-transfer-batch", "runtime-env-isolation"]);
  });

  test("its sustained CPU line matches the published run", () => {
    const p = sustainedCpu.providers.find((x) => x.provider === "tesser");
    assert.ok(p?.status === "completed");
    const { ranked } = sustainedRanked(sustainedCpu);
    const liveRank = ranked.findIndex((r) => r.provider === "tesser") + 1;
    // Daytona's Dec 10 v2 rerun jumped to 1st (105.4M), moving Tesser from 3rd to 4th; its Dec 5 post records 3rd.
    assert.equal(ranked[0]?.provider, "daytona");
    const rankThen = liveRank - 1;
    const ops = (p.last3MinOps / 1e6).toFixed(1);
    const pct = Math.round((p.last3MinOps / p.first3MinOps) * 100);
    assert.ok(post().body.includes(`it ran ${ops}M ops/s, ${pct}% of its first 3 minutes and ${ordinal(rankThen)} of ${ranked.length}`));
  });
});

describe("Tesser's machines, location and hardware", () => {
  test("the default machine is its standard size and the 4 vCPU machine its large size, which differs", () => {
    const def = tesser("default");
    const same = tesser("same-spec");
    assert.deepEqual(def.pricingAllocation, { cpu: 2, memoryGiB: 8 });
    assert.deepEqual(same.pricingAllocation, { cpu: 4, memoryGiB: 16 });
    assert.equal(same.equalSpec, false);
    assert.equal(same.allocationVerification.verified, true);
    assert.equal(Number(def.measuredAllocations[0]?.memoryGiB.toFixed(2)), 7.58);
    assert.equal(Number(same.measuredAllocations[0]?.memoryGiB.toFixed(2)), 15.3);
    assert.equal(Number(def.measuredAllocations[0]?.diskGiB.toFixed(2)), 39.08);
    assert.ok(post().body.includes("which showed 7.58 GiB of memory and 39.08 GiB of disk inside"));
    assert.ok(post().body.includes("so on 4 vCPU it ran its large size, 4 vCPU and 16 GiB (15.30 GiB inside), and shows as machine differs"));
  });

  test("only its outbound IP location is shown, never a hosting location", () => {
    for (const t of tracksBoth) {
      const rows = agentData().tracks[t].providers.filter((p) => p.id === "tesser");
      assert.equal(rows.length, 1, t);
      for (const p of rows) {
        assert.equal(p.ranIn, null);
        assert.equal(p.outboundIpLocation, "Ashburn, US");
      }
    }
    assert.ok(hardware.tesser);
    assert.equal(locationLabel(hardware.tesser, "Runs in"), "Outbound IP in Virginia");
  });

  test("its hardware entry agrees with the runs' fingerprints on both machines", () => {
    // src/data keeps only the 130 ordinary cold-start fingerprints per track in the hardware rollup.
    // The raw runs fingerprinted 265 distinct sandboxes per track (130 cold, 30 restores, 105 burst
    // members), 530 in all, every one AMD EPYC with the same flags, KVM and one Ashburn Amazon IP.
    let rollupFingerprints = 0;
    for (const t of tracksBoth) {
      const p = tesser(t);
      assert.ok(p.hardware, t);
      assert.deepEqual(p.hardware.location, [{ value: "Ashburn, US", count: 130 }]);
      assert.deepEqual(p.hardware.cpuModels, [{ value: "AMD EPYC", count: 130 }]);
      assert.equal(p.hardware.isolation, "kvm");
      const raw = rawProvider(t);
      assert.equal(raw.kernel, "6.8.0-1069-aws");
      assert.deepEqual(raw.network, [{ value: "AS14618 Amazon.com, Inc.", count: 130 }]);
      rollupFingerprints += raw.fingerprints;
    }
    assert.equal(rollupFingerprints, 260);
    assert.match(hardware.tesser?.region ?? "", /all 530 sandboxes fingerprinted on both machines left from one Amazon IP in Ashburn, Virginia/);
    assert.match(hardware.tesser?.family ?? "", /All 530 sandboxes fingerprinted on both machines, counting restores and burst members, showed the same AMD feature set/);
    assert.ok(post().body.includes("All 530 sandboxes fingerprinted on both machines, counting restores and burst members, reported an AMD EPYC CPU with no model number"));
    for (const q of providerFaqs("tesser")) assert.doesNotMatch(q.answer, /Zen|DDR/, q.question);
  });
});

describe("Tesser's SDK setup and traces", () => {
  test("its SDK setup figure is its own 20-create run", () => {
    assert.equal(sdkSetup.ms.tesser, 0.3);
    assert.deepEqual(sdkSetupRuns.tesser, { runId: "sbx57-mx6zo8jb", sdkCommit: "240be56", date: "Dec 3, 2026" });
  });

  test("its traces and SDK ready figures come from the main runs", () => {
    for (const t of tracksBoth) {
      const tr = providerTrace(t, "tesser");
      assert.ok(tr?.cold && tr.pause && tr.replay, t);
      assert.equal(tr.cold.n, 100, t);
      assert.equal(tr.pause.n, value(t, "pause-resume").n, t);
      assert.equal(tr.replay.n, value(t, "tool-replay").n, t);
      assert.equal(tr.replay.sample.length, 100, t);
      const ready = tracks[t].sdkReady.tesser;
      assert.ok(ready, t);
      assert.equal(ready.n, 100, t);
      // SDK-ready is cold start plus SDK setup, a fraction of a millisecond on top.
      assert.ok(ready.setupP50 < 0.001, t);
      assert.ok(Math.abs(ready.p50 - value(t, "cold").p50) < 0.01, t);
    }
  });
});
