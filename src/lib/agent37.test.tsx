import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import { agentData } from "@/lib/agent-data";
import { tracks } from "@/lib/data";
import type { TrackId } from "@/lib/data";
import { ordinal } from "@/lib/format";
import { hardware, locationLabel } from "@/lib/hardware";
import { providerFaqs, providerResults, realTaskTime, scorecard } from "@/lib/seo/provider";
import { successRate } from "@/lib/status";
import { updates } from "@/lib/updates";

// Agent 37 joined on Nov 28 with its main suite, snapshots, bursts and quick-task cost only. Its post's ranks are
// read back from the standings the provider page shows, and every suite it hasn't run stays empty, never filled in.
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

const place = (track: TrackId, id: string) => {
  const t = providerResults("agent37").tracks.find((x) => x.id === track);
  const s = t?.groups.flatMap((g) => g.rows).find((r) => r.id === id)?.standing;
  assert.ok(s?.kind === "ranked", `${track} ${id} is ranked`);
  return s;
};
const placeText = (track: TrackId, id: string) => {
  const s = place(track, id);
  return `${ordinal(s.rank)} of ${s.of}`;
};

describe("Agent 37's update", () => {
  test("every rank in the post matches the live standings on the default machine", () => {
    const { body } = post();
    assert.ok(body.includes(`It started in 1.98 s (100 of 100), ${placeText("default", "cold")}, ran a command in 0.43 s, ${placeText("default", "command")}, and 100 tool calls in 50 s, ${placeText("default", "tool-replay")}.`));
    assert.ok(body.includes(`Ten at once were all ready in 2.43 s, ${placeText("default", "burst-10")}, and 25 at once in 3.94 s, ${placeText("default", "burst-25")}.`));
    assert.ok(body.includes(`Pause and resume took 3.13 s, ${placeText("default", "pause-resume")}.`));
    assert.ok(body.includes(`A snapshot took 24.1 s, ${placeText("default", "snapshot")}`));
    const restore = place("default", "create-from-snapshot");
    assert.equal(restore.rank, restore.of);
    assert.ok(body.includes(`a sandbox from one 24.6 s, the slowest of ${restore.of}`));
  });

  test("its quick-task cost is the second lowest drawn on the default machine, unsettled", () => {
    const costs = Object.entries(tracks.default.costs).flatMap(([id, c]) => (c && c.kind !== "none" ? [{ id, c }] : []));
    costs.sort((a, b) => a.c.usd - b.c.usd);
    const at = costs.findIndex((x) => x.id === "agent37");
    const own = costs[at]?.c;
    assert.ok(own && own.kind === "metered" && !own.settled);
    const first = costs[0];
    assert.ok(first);
    assert.equal(at, 1);
    assert.equal(first.id, "boxd");
    const { body } = post();
    assert.ok(body.includes(`$${(own.usd * 1000).toFixed(2)} per 1,000 quick tasks, the second lowest of ${costs.length} after boxd's $${(first.c.usd * 1000).toFixed(2)}`));
    assert.ok(body.includes("never picked as Cheapest"));
  });

  test("all of its attempts succeeded, counted as the provider page counts them", () => {
    const p = tracks.default.providers.find((x) => x.id === "agent37");
    assert.ok(p);
    const { attempts, succeeded } = successRate(tracks.default, p);
    assert.equal(succeeded, attempts);
    assert.equal(rawProvider("default").reliability.failures, 0);
    const line = `All ${attempts.toLocaleString("en-US")} of its attempts succeeded`;
    assert.ok(post().text.includes(line) && post().body.includes(line));
  });
});

describe("what Agent 37 hasn't run stays empty", () => {
  test("no data file for a suite it hasn't run names it", () => {
    for (const f of ["realistic.json", "realtask-burst.json", "expanded.json", "regions.default.json", "fairness.json", "sustained-cpu.json"]) {
      assert.doesNotMatch(readFileSync(`src/data/${f}`, "utf8"), /agent37/, f);
    }
    const stress = JSON.parse(readFileSync("src/data/benchmark.default.json", "utf8")).stress;
    assert.doesNotMatch(JSON.stringify(stress), /agent37/);
  });

  test("its real tasks, reliability and cost columns are blank, not ranked", () => {
    for (const track of ["default"] as const) {
      assert.equal(realTaskTime(track, "agent37", "fix-and-test").kind, "blank");
      assert.equal(realTaskTime(track, "agent37", "build").kind, "blank");
      const cells = scorecard(track, "agent37");
      for (const id of ["real-tasks", "reliability", "cost"]) {
        const e = cells.find((x) => x.category.id === id);
        assert.ok(e, id);
        assert.equal(e.rank, null, id);
      }
    }
  });
});

describe("Agent 37's location and hardware", () => {
  test("only its outbound IPs are shown, never a hosting location", () => {
    const rows = agentData().tracks.default.providers.filter((p) => p.id === "agent37");
    assert.equal(rows.length, 1);
    for (const p of rows) {
      assert.equal(p.ranIn, null);
      assert.equal(p.outboundIpLocation, "Hillsboro, US");
    }
    assert.ok(hardware.agent37);
    assert.equal(locationLabel(hardware.agent37, "Runs in"), "Outbound IP in US");
    for (const q of providerFaqs("agent37")) assert.doesNotMatch(q.answer, /Hosted on OVH/i, q.answer);
  });

  test("its hardware entry counts the default machine's 265 fingerprints, main, snapshot and burst runs together", () => {
    const p = tracks.default.providers.find((x) => x.id === "agent37");
    assert.ok(p?.hardware);
    assert.deepEqual(p.hardware.location, [{ value: "Hillsboro, US", count: 99 }, { value: "Warrenton, US", count: 31 }]);
    assert.equal(rawProvider("default").hardware.kernel, "4.19.0-gvisor");
    assert.match(hardware.agent37?.region ?? "", /193 of the 265 sandboxes fingerprinted on the default machine and Warrenton, Virginia for 72/);
  });
});
