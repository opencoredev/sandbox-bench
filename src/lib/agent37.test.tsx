import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { TierTable, tieredWithData } from "@/components/cpu-tiers";
import expandedFile from "@/data/expanded.json";
import { agentData } from "@/lib/agent-data";
import { costPick, wholeMachine, wholeMachineText } from "@/lib/cost";
import { tracks } from "@/lib/data";
import type { TrackId } from "@/lib/data";
import { parseExpanded } from "@/lib/expanded";
import { ordinal } from "@/lib/format";
import { cpuCaveat, isExtraTier, isProviderId } from "@/lib/providers";
import { hardware, locationLabel } from "@/lib/hardware";
import { realistic } from "@/lib/realistic-data";
import { realtaskBurst } from "@/lib/realtask-burst-data";
import { providerFaqs, providerResults, realTaskTime, scorecard } from "@/lib/seo/provider";
import { successRate } from "@/lib/status";
import { sustainedRanked } from "@/lib/sustained-cpu";
import { sustainedCpu } from "@/lib/sustained-cpu-data";
import { updates } from "@/lib/updates";

// Agent 37 joined on Nov 28 with its main suite, snapshots, bursts and quick-task cost. Its real tasks (fix and test,
// build, five at once, held open), stress tests, expanded benchmarks, By location batches, like-for-like checks and
// 15-minute sustained CPU test came from its own runs on Nov 30. Its post's ranks are read back from the standings
// the provider page shows.
// Run with `bun test`.

const post = () => {
  const u = updates.find((x) => x.slug === "agent37-added");
  assert.ok(u);
  return { text: u.text, body: u.body.join(" ") };
};

/** Agent 37's row in the published file, for the fields the site's parsed track leaves out. */
const rawProvider = (track: TrackId): { reliability: { successes: number; failures: number }; hardware: { kernel: string } } => {
  const file: unknown = JSON.parse(readFileSync(`src/data/benchmark.${track}.json`, "utf8"));
  assert.ok(typeof file === "object" && file !== null && "providers" in file && Array.isArray(file.providers));
  const row: unknown = file.providers.find((p: unknown) => typeof p === "object" && p !== null && "id" in p && p.id === "agent37");
  assert.ok(typeof row === "object" && row !== null && "reliability" in row && "hardware" in row);
  const { reliability, hardware: hw } = row;
  assert.ok(typeof reliability === "object" && reliability !== null && "successes" in reliability && "failures" in reliability);
  assert.ok(typeof reliability.successes === "number" && typeof reliability.failures === "number");
  assert.ok(typeof hw === "object" && hw !== null && "kernel" in hw && typeof hw.kernel === "string");
  return { reliability: { successes: reliability.successes, failures: reliability.failures }, hardware: { kernel: hw.kernel } };
};

const standing = (provider: "agent37" | "tesser" | "daytona", track: TrackId, id: string) => {
  const t = providerResults(provider).tracks.find((x) => x.id === track);
  const s = t?.groups.flatMap((g) => g.rows).find((r) => r.id === id)?.standing;
  return s?.kind === "ranked" ? s : null;
};
// Daytona v2 (Dec 10) added results here where v0 had none (burst-25 on default, pause-resume on both tracks)
// and moved ahead of Agent 37 on same-spec burst-25 (v0 5.26 s -> v2 1.22 s, vs Agent 37's 3.23 s).
const daytonaNew = new Set(["default/burst-25", "default/pause-resume", "same-spec/pause-resume"]);
const daytonaPassed = new Set(["same-spec/burst-25"]);
/** Agent 37's place as the field stood when its post went out: Tesser (Dec 3) and Daytona v2's Dec 10 changes are taken back out. */
const place = (track: TrackId, id: string) => {
  const s = standing("agent37", track, id);
  assert.ok(s, `${track} ${id} is ranked`);
  const d = standing("daytona", track, id);
  const later = [standing("tesser", track, id), daytonaNew.has(`${track}/${id}`) ? d : null].filter((x): x is NonNullable<typeof x> => x !== null);
  let rank = s.rank - later.filter((l) => l.rank < s.rank).length;
  if (daytonaPassed.has(`${track}/${id}`)) {
    assert.ok(d && d.rank < s.rank, `${track} ${id}: Daytona v2 is ahead of Agent 37 now`);
    rank -= 1;
  }
  return { ...s, rank, of: s.of - later.length };
};
const placeText = (track: TrackId, id: string) => {
  const s = place(track, id);
  return `${ordinal(s.rank)} of ${s.of}`;
};

describe("Agent 37's update", () => {
  test("every rank in the post matches the live standings on both machines", () => {
    const { body } = post();
    assert.ok(body.includes(`On the default machine it started in 1.98 s (100 of 100), ${placeText("default", "cold")}, ran a command in 0.43 s, ${placeText("default", "command")}, and 100 tool calls in 50 s, ${placeText("default", "tool-replay")}.`));
    assert.ok(body.includes(`On 4 vCPU it started in 2.08 s (100 of 100), ${placeText("same-spec", "cold")}, ran a command in 0.46 s, ${placeText("same-spec", "command")}, and 100 tool calls in 52 s, ${placeText("same-spec", "tool-replay")}.`));
    assert.ok(body.includes(`Ten at once were all ready in 2.43 s on the default machine, ${placeText("default", "burst-10")}, and 3.00 s on 4 vCPU, ${placeText("same-spec", "burst-10")}; 25 at once in 3.94 s, ${placeText("default", "burst-25")}, and 3.23 s, ${placeText("same-spec", "burst-25")}.`));
    assert.ok(body.includes(`Pause and resume took 3.13 s and 3.14 s, ${placeText("default", "pause-resume")} on the default machine and ${placeText("same-spec", "pause-resume")} on 4 vCPU.`));
    assert.ok(body.includes(`A snapshot took 24.1 s (${placeText("default", "snapshot")}) and 24.3 s (${placeText("same-spec", "snapshot")})`));
    const restores = (["default", "same-spec"] as const).map((t) => place(t, "create-from-snapshot"));
    for (const r of restores) assert.equal(r.rank, r.of);
    assert.equal(restores[0]?.of, restores[1]?.of);
    assert.ok(body.includes(`a sandbox from one 24.6 s and 24.8 s, the slowest of ${restores[0]?.of} on both`));
  });

  test("its quick-task cost is the second lowest drawn on both machines, behind boxd, and settled", () => {
    const { body } = post();
    for (const [track, words] of [["default", "on the default machine"], ["same-spec", "on 4 vCPU"]] as const) {
      // As the field stood when the post went out: Tesser (Dec 3) and extra CPU tiers (Agent 37 VM, Dec 6) are left out,
      // and Daytona v0 had a billed default-track cost (v2's elastic default size is unpriced, so default had 19 not 18).
      const costs = Object.entries(tracks[track].costs).flatMap(([id, c]) => (c && c.kind !== "none" && id !== "tesser" && (!isProviderId(id) || !isExtraTier(id)) ? [{ id, c }] : []));
      costs.sort((a, b) => a.c.usd - b.c.usd);
      const at = costs.findIndex((x) => x.id === "agent37");
      const own = costs[at]?.c;
      assert.ok(own && own.kind === "metered", track);
      assert.ok(own.settled, track);
      const first = costs[0];
      assert.ok(first);
      assert.equal(at, 1, track);
      assert.equal(first.id, "boxd", track);
      const usd = (x: number) => `$${(x * 1000).toFixed(2)}`;
      const countThen = costs.length + (track === "default" && tracks.default.costs.daytona?.kind === "none" ? 1 : 0);
      assert.ok(body.includes(`${usd(own.usd)} per 1,000 quick tasks ${words}, the second lowest of ${countThen} after boxd's ${usd(first.c.usd)}`) || body.includes(`${usd(own.usd)} ${words}, the second lowest of ${countThen} after boxd's ${usd(first.c.usd)}`), track);
    }
    // The quick-task pick counts billed and metered costs on a machine of the asked-for size, so on Same machine
    // Agent 37's metered figure is the pick, with boxd's cheaper 16 GiB figure listed as not counted.
    const pickOf = (track: TrackId) => costPick(tracks[track]);
    const def = pickOf("default");
    const same = pickOf("same-spec");
    assert.ok(def.kind === "picked" && same.kind === "picked");
    assert.equal(def.pick.id, "boxd");
    assert.equal(same.pick.id, "agent37");
    assert.deepEqual(same.lower.map((t) => t.id), ["boxd"]);
    assert.equal(same.runnerUp?.id, "upstash-ephemeral");
    assert.ok(same.runnerUp);
    assert.ok(body.includes(`Agent 37 becomes the quick task's Cheapest on the same machine, ahead of Upstash Ephemeral Box at $${(same.runnerUp.cost.usd * 1000).toFixed(2)}`));
  });

  test("its post counts the metered minutes and calls each figure the median", () => {
    const { body } = post();
    assert.ok(body.includes("all 10 quick tasks on the default machine metered one minute of their instance, and 9 of the 10 on 4 vCPU did, the tenth, up for 69 s, metering two. Each figure is the median of its 10 tasks"));
    assert.ok(!body.includes("under a minute long"));
    assert.ok(body.includes("Both figures are from settled usage records.") && !body.includes("unsettled"));
  });

  test("its whole machine at list price includes the disk each size bills", () => {
    // $0.80 per vCPU-month, $0.70 per GB-month of memory and $0.09 per GB-month of disk, over 730 hours.
    for (const [track, cpu, gib, disk] of [["default", 2, 4, 4], ["same-spec", 4, 8, 6]] as const) {
      const p = tracks[track].providers.find((x) => x.id === "agent37");
      assert.ok(p, track);
      const w = wholeMachine(p);
      assert.ok(w.kind === "hourly", track);
      assert.equal(w.diskGiB, disk, track);
      assert.ok(Math.abs(w.usdPerHour - (0.8 * cpu + 0.7 * gib + 0.09 * disk) / 730) < 1e-9, track);
      assert.ok(wholeMachineText(w).includes(`and its ${disk} GiB disk`), track);
    }
  });

  test("all of its attempts succeeded on each machine, counted as the provider page counts them", () => {
    for (const track of ["default", "same-spec"] as const) {
      const p = tracks[track].providers.find((x) => x.id === "agent37");
      assert.ok(p, track);
      const { attempts, succeeded } = successRate(tracks[track], p);
      assert.equal(succeeded, attempts, track);
      assert.equal(attempts, 1076, track);
      assert.equal(rawProvider(track).reliability.failures, 0, track);
    }
    const line = "All 1,076 of its main-suite attempts on each machine succeeded";
    assert.ok(post().text.includes(line) && post().body.includes(line));
  });

  test("its rows carry the shared CPU label its post states", () => {
    assert.equal(cpuCaveat("agent37")?.cpu, "shared");
    assert.ok(post().body.includes("which runs on shared CPU"));
  });
});

describe("Agent 37's remaining suites, from its own Nov 30 runs", () => {
  test("every suite's data file names it, and its post says none is left out", () => {
    for (const f of ["expanded.json", "regions.default.json", "fairness.json", "sustained-cpu.json"]) {
      assert.match(readFileSync(`src/data/${f}`, "utf8"), /agent37/, f);
    }
    const stress = JSON.parse(readFileSync("src/data/benchmark.default.json", "utf8")).stress;
    assert.match(JSON.stringify(stress), /agent37/);
    assert.ok(!post().body.includes("have not run"));
  });

  test("its JSON parse, SDK file transfer and environment isolation come from the rerun with the published versions of those tests", () => {
    const runs = parseExpanded(expandedFile).providerRuns.agent37 ?? [];
    assert.deepEqual(runs.map((r) => [r.sdkCommit, r.metrics.length, r.reason !== null]), [["82affc0", 21, false], ["82affc0", 3, true]]);
    assert.deepEqual(runs[1]?.metrics, ["cpu-json-parse", "fs-sdk-transfer-batch", "runtime-env-isolation"]);
  });

  test("its sustained CPU line matches the published run", () => {
    const p = sustainedCpu.providers.find((x) => x.provider === "agent37");
    assert.ok(p?.status === "completed");
    const { ranked } = sustainedRanked(sustainedCpu);
    assert.equal(ranked.at(-1)?.provider, "agent37");
    const ops = (p.last3MinOps / 1e6).toFixed(1);
    const pct = Math.round((p.last3MinOps / p.first3MinOps) * 100);
    assert.ok(post().body.includes(`it ran ${ops}M ops/s, ${pct}% of its first 3 minutes and the lowest of ${ranked.filter((r) => r.provider !== "tesser").length}`), "its Nov 30 post counts the providers ranked before Tesser joined");
  });
});

describe("Agent 37's real tasks, from its own Nov 30 runs", () => {
  test("fix and test and build are ranked on both machines, with every run completed", () => {
    const expected = {
      default: { "fix-and-test": ["239 s", 14, 15], build: ["367 s", 11, 12], reliability: "10/10", cost: "$0.52" },
      "same-spec": { "fix-and-test": ["213 s", 20, 20], build: ["330 s", 20, 20], reliability: "20/20", cost: "$0.94" },
    } as const;
    for (const track of ["default", "same-spec"] as const) {
      for (const profile of ["fix-and-test", "build"] as const) {
        const [value, rank, of] = expected[track][profile];
        assert.deepEqual(realTaskTime(track, "agent37", profile), { kind: "ranked", value, rank, of }, `${track} ${profile}`);
      }
      const cells = scorecard(track, "agent37");
      for (const id of ["real-tasks", "reliability", "cost"]) assert.ok(cells.find((x) => x.category.id === id)?.rank, `${track} ${id}`);
      for (const id of ["reliability", "cost"] as const) {
        const cell = cells.find((x) => x.category.id === id)?.cell;
        assert.equal(cell && "display" in cell ? cell.display : null, expected[track][id], track);
      }
    }
  });

  test("its five-at-once run is its own, after Archil's", () => {
    const p = realtaskBurst.providers.at(-3);
    assert.ok(p?.provider === "agent37" && p.status === "ran");
    assert.deepEqual(p.run, { id: "rtb-agent37-1130", sdkCommit: "82affc0dd5177ad874e92853eea051f81a911d4f", startedAt: "2026-11-30T05:16:27.072Z" });
    assert.equal(p.completed, 10);
    assert.equal(p.attempts, 10);
  });

  test("its held-open runs are in the idle test, the failed zero-wait run counted as incomplete", () => {
    const held = realistic.heldOpen.filter((h) => h.provider === "agent37").map((h) => [h.idle, h.runs, h.completed]);
    assert.deepEqual(held, [["zero-wait", 3, 2], ["held-10", 3, 3], ["held-60", 3, 3]]);
  });
});

describe("Agent 37's location and hardware", () => {
  test("only its outbound IPs are shown, never a hosting location", () => {
    for (const track of ["default", "same-spec"] as const) {
      const rows = agentData().tracks[track].providers.filter((p) => p.id === "agent37");
      assert.equal(rows.length, 1, track);
      for (const p of rows) {
        assert.equal(p.ranIn, null);
        assert.equal(p.outboundIpLocation, "Hillsboro, US");
      }
    }
    assert.ok(hardware.agent37);
    assert.equal(locationLabel(hardware.agent37, "Runs in"), "Outbound IP in US");
    for (const q of providerFaqs("agent37")) assert.doesNotMatch(q.answer, /Hosted on OVH/i, q.answer);
  });

  test("its hardware entry agrees with the runs' fingerprints on both machines", () => {
    const expected = { default: [{ value: "Hillsboro, US", count: 99 }, { value: "Warrenton, US", count: 31 }], "same-spec": [{ value: "Hillsboro, US", count: 113 }, { value: "Warrenton, US", count: 17 }] } as const;
    for (const track of ["default", "same-spec"] as const) {
      const p = tracks[track].providers.find((x) => x.id === "agent37");
      assert.ok(p?.hardware, track);
      assert.deepEqual(p.hardware.location, expected[track]);
      assert.equal(rawProvider(track).hardware.kernel, "4.19.0-gvisor");
    }
    assert.match(hardware.agent37?.region ?? "", /417 of the 530 sandboxes fingerprinted on both machines and Warrenton, Virginia for 113/);
  });
});

describe("Agent 37 VM CPU tier", () => {
  test("update post is published, has no em or en dashes, and matches live VM figures", () => {
    const u = updates.find((x) => x.slug === "agent37-vm");
    assert.ok(u);
    const body = u.body.join(" ");
    for (const text of [u.text, body]) assert.doesNotMatch(text, /[—–]/);
    assert.ok(body.includes("2.22 s (100 of 100)"));
    assert.ok(body.includes("0.32 s against 0.46 s"));
    assert.ok(body.includes("29.9 s against 52 s"));
    assert.ok(body.includes("2.66 s to save and 2.59 s to start from one"));
    assert.ok(body.includes("11.6 s (8.46 s to pause, 2.73 s to resume)"));
    assert.ok(body.includes("Fix and test in 136 s at $1.54 per 1,000"));
    assert.ok(body.includes("Build in 230 s at $2.16"));
    assert.ok(body.includes("$0.52 per 1,000 (settled)"));
  });

  test("VM is an extra dedicated tier on Same machine with disk included in whole-machine price and outbound IP only", () => {
    assert.equal(isExtraTier("agent37-vm"), true);
    assert.equal(cpuCaveat("agent37-vm"), null);
    assert.ok(tieredWithData(tracks["same-spec"]).includes("agent37"));
    const vm = tracks["same-spec"].providers.find((x) => x.id === "agent37-vm");
    assert.ok(vm);
    const w = wholeMachine(vm);
    assert.ok(w.kind === "hourly");
    assert.equal(w.diskGiB, 6);
    assert.ok(Math.abs(w.usdPerHour - 22.54 / 730) < 1e-9);
    const agentVm = agentData().tracks["same-spec"].providers.find((p) => p.id === "agent37-vm");
    assert.ok(agentVm);
    assert.equal(agentVm.ranIn, null);
    assert.equal(agentVm.outboundIpLocation, "Ashburn, US");
    assert.equal(tracks["same-spec"].costs["agent37-vm"]?.kind, "metered");
    const html = renderToStaticMarkup(<TierTable brand="agent37" track={tracks["same-spec"]} realistic={realistic} burst={realtaskBurst} />);
    assert.ok(html.includes("6 GiB disk"), "tier header includes the 6 GiB disk");
    assert.ok(html.includes("$0.013") && html.includes("$0.031"), "tier header shows Default and VM hourly prices");
    assert.ok(html.includes("2.4× more"), "tier header shows VM multiplier");
    assert.ok(html.includes("Fix and test, 5 at once"), "tier table includes 5-at-once row");
  });
});
