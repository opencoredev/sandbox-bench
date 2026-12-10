import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, test } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { buildRealistic, flagsOf as harnessFlags, prepareFailures, sourceName, workloadsFrom } from "../../scripts/realistic-site-data";
import { Columns, axisMax, layout, type Column } from "@/components/columns";
import { CheapestLine, IdleChart, ProviderRows, TaskCost, columnsOf, rowBars } from "@/components/realistic";
import { providersOf } from "@/components/trace-waterfall";
import { taskTimes } from "@/components/real-tasks";

/** Text as React renders it in markup: apostrophes escaped. */
const esc = (s: string) => s.replaceAll("'", "&#x27;");
import { sentence } from "@/components/metric-chart";
import { regionNote } from "@/lib/cost";
import { cpuCaveat, providerBrand } from "@/lib/providers";
import { publishedProviders, siteDescription } from "@/lib/seo/home";
import { readExclusions } from "@/lib/data";
import { iterationRanges, setAside, setAsideSentence } from "@/lib/exclusions";
import { StatStrip, leaders, sustainedLeader } from "@/components/stat-strip";
import { agentData, agentMarkdown, llmsTxt } from "@/lib/agent-data";
import { billingBases, billingLabel, estimateNotCounted } from "@/lib/cost";
import { tracks } from "@/lib/data";
import {
  SCHEMA,
  billingText,
  costCovers,
  coverageGaps,
  headlineRows,
  holdStatuses,
  holdTag,
  idleGroups,
  idleFailed,
  idleOutcome,
  multipleNote,
  multipleText,
  noCostReason,
  parseCoverage,
  parseRealistic,
  pickFor,
  perThousand,
  isCounted,
  notCountedWhy,
  pickLabels,
  pilotLine,
  profileIds,
  readFlag,
  runTrackOf,
  runTracks,
  scopeLine,
  scopeNotes,
  statusTag,
  taskPick,
  wilson,
} from "@/lib/realistic";
import type { Costed, HeldOpen, RealisticRow } from "@/lib/realistic";
import { realistic } from "@/lib/realistic-data";

// The realistic workloads (SBX-94, SBX-103): the data script, coverage, the schema, the pick rule and every export. Run with `bun test`.

const meter = "provisional: meter not reconciled with settled charges: pilot: no settled-charge reconciliation was run";

/** A small coverage: two providers, one workload and track, Upstash in the idle test. */
const coverage = {
  headline: { attempts: 5, providers: ["upstash", "boat"], profiles: ["fix-and-test"], tracks: ["same-machine"] },
  idle: { attempts: 3, profile: "fix-and-test", track: "same-machine", providers: ["upstash"], notTested: [{ provider: "boat", reason: "no per-sandbox billing", short: "no per-sandbox billing" }] },
};

/** A harness summary row, as summary.json writes it. */
const summaryRow = (over: Record<string, unknown> = {}) => ({
  provider: "upstash",
  profile: "fix-and-test",
  track: "same-machine",
  variant: "headline",
  attempts: 5,
  completed: 5,
  incomplete: 0,
  notRun: 0,
  reasons: {},
  medianWallS: 92.1,
  medianCpuS: 216,
  costKind: "billed",
  costPerCompletedUSD: 0.012,
  costNote: null,
  wholeMachinePerCompletedUSD: 0.005,
  billingModel: "bills a fixed size per active hour",
  eligibility: "eligible",
  ...over,
});

const idleRows = (provider: string) => (["zero-wait", "held-10", "held-60"] as const).map((variant) => summaryRow({ provider, variant, attempts: 3, completed: 3, eligibility: "" }));
const heldEntry = (provider: string, idle: string, over: Record<string, unknown> = {}) => ({
  provider,
  idle,
  runs: 3,
  completed: 3,
  costKind: "billed",
  medianCostUSD: 0.016,
  changeVsZeroWait: null,
  status: "settled",
  medianWakeMs: 250,
  transitions: [],
  ...over,
});

const pick = (over: Record<string, unknown> = {}) => ({
  profile: "fix-and-test",
  track: "same-machine",
  verdict: "no-certified-winner",
  label: "no certified winner",
  lowest: "upstash",
  eligible: ["upstash"],
  lowerUnverified: [{ provider: "boat", costPerCompletedUSD: 0.001, reasons: [] }],
  didNotComplete: [],
  ...over,
});

const boatRow = summaryRow({ provider: "boat", costKind: "metered", costPerCompletedUSD: 0.001, eligibility: `unsettled (5 attempts); ${meter}` });

const summary = (over: Record<string, unknown> = {}) => ({
  generatedAt: "2026-11-09T00:00:00.000Z",
  fx: { eurToUsd: 1.08, date: "2026-11-05" },
  rows: [summaryRow(), boatRow, ...idleRows("upstash")],
  picks: [pick()],
  heldOpen: ["zero-wait", "held-10", "held-60"].map((idle) => heldEntry("upstash", idle)),
  dropped: [],
  ...over,
});

type RawSummary = { rows?: Record<string, unknown>[]; heldOpen?: Record<string, unknown>[] };

/** The digest a summary is bound to: SHA-256 of the bytes the command would read. */
const digest = (raw: unknown) => createHash("sha256").update(JSON.stringify(raw)).digest("hex");

/** A parts file built from one summary: each costed row's total, no estimated part unless given, one entry per key. */
const partsFor = (raw: unknown, estimated: Record<string, number> = {}) => {
  const rows = new Map<string, Record<string, unknown>>();
  for (const r of (raw as RawSummary).rows ?? []) {
    const key = `${String(r.provider)}/${String(r.profile)}/${String(r.track)}/${String(r.variant)}`;
    if (!rows.has(key)) rows.set(key, { provider: r.provider, profile: r.profile, track: r.track, variant: r.variant, totalPerCompletedUSD: r.costPerCompletedUSD, estimatedPerCompletedUSD: estimated[key] ?? 0, estimatedLabels: estimated[key] ? ["disk at list price"] : [] });
  }
  const held = new Map<string, Record<string, unknown>>();
  for (const h of (raw as RawSummary).heldOpen ?? []) {
    const key = `${String(h.provider)}/${String(h.idle)}`;
    if (!held.has(key)) held.set(key, { provider: h.provider, idle: h.idle, medianTotalUSD: h.medianCostUSD, medianEstimatedUSD: estimated[key] ?? 0, estimatedLabels: estimated[key] ? ["disk at list price"] : [] });
  }
  return { schema: "realistic-estimated-parts/2", summarySha256: digest(raw), harness: { commit: "test" }, rows: [...rows.values()], heldOpen: [...held.values()] };
};

const build = (summaries: { name: string; raw: unknown }[], attempts: string[] = [], cov: unknown = coverage, parts: unknown[] = summaries.map((s) => partsFor(s.raw))) =>
  buildRealistic({ summaries: summaries.map((s) => ({ ...s, sha256: digest(s.raw) })), coverage: cov, attempts, parts, generatedAt: "2026-11-09T01:00:00.000Z" });

describe("data script", () => {
  test("reads a summary into the site's schema, with flags split from the eligibility text", () => {
    const d = build([{ name: "run/merged", raw: summary() }]);
    assert.equal(d.schema, SCHEMA);
    assert.equal(d.rows.length, 5);
    const boat = d.rows.find((r) => r.provider === "boat");
    assert.ok(boat);
    assert.equal(boat.eligible, false);
    assert.deepEqual(boat.flags, ["unsettled (5 attempts)", meter]);
    assert.deepEqual(d.sources, [{ name: "run/merged", generatedAt: "2026-11-09T00:00:00.000Z", providers: ["upstash", "boat"] }]);
    assert.deepEqual(harnessFlags("n/a"), []);
    assert.deepEqual(harnessFlags(""), []);
  });

  test("a later complete summary replaces every row of the providers it has, and adds new ones", () => {
    const withModal = { ...coverage, headline: { ...coverage.headline, providers: ["upstash", "boat", "modal"] }, idle: { ...coverage.idle, notTested: [...coverage.idle.notTested, { provider: "modal", reason: "later", short: "later" }] } };
    const later = summary({
      rows: [summaryRow({ provider: "modal", costKind: "metered", costPerCompletedUSD: 0.02, eligibility: meter }), summaryRow({ provider: "boat", costKind: "metered", costPerCompletedUSD: 0.0005, eligibility: meter })],
      heldOpen: [],
      picks: [pick({ lowest: null, eligible: [], lowerUnverified: [] })],
    });
    const d = build([{ name: "a/merged", raw: summary() }, { name: "b/summary", raw: later }], [], withModal);
    assert.deepEqual([...new Set(d.rows.map((r) => r.provider))].sort(), ["boat", "modal", "upstash"]);
    assert.equal(d.rows.find((r) => r.provider === "boat")?.cost?.usdPerCompleted, 0.0005);
    assert.deepEqual(d.sources.map((s) => s.name), ["a/merged", "b/summary"]);
  });

  // The four inputs the code review found were published anyway.
  test("refuses a summary missing a provider's rows", () => {
    const noBoat = summary({ rows: [summaryRow(), ...idleRows("upstash")], picks: [pick({ lowerUnverified: [] })] });
    assert.throws(() => build([{ name: "x", raw: noBoat }]), /boat has no fix-and-test \/ same-machine headline row/);
  });

  test("refuses a headline row with a different run count, so the pilot label can't drift", () => {
    assert.throws(() => build([{ name: "x", raw: summary({ rows: [summaryRow({ attempts: 4, completed: 4 }), boatRow, ...idleRows("upstash")] }) }]), /headline has 4 attempts, not 5/);
  });

  test("refuses a summary with no picks, or a missing pick", () => {
    assert.throws(() => build([{ name: "x", raw: summary({ picks: [] }) }]), /has no pick for fix-and-test \/ same-machine/);
    const { picks: _p, ...noPicks } = summary();
    assert.throws(() => build([{ name: "x", raw: noPicks }]), /has no pick/);
  });

  test("needs no pick for a workload and track this summary ran nothing on", () => {
    // Beam's summary: its default machine is too small for both workloads, so the harness writes no pick there.
    const tooSmall = { completed: 0, notRun: 5, reasons: { "default-size-too-small": 5 }, medianWallS: null, medianCpuS: null, costKind: null, costPerCompletedUSD: null, wholeMachinePerCompletedUSD: null, eligibility: "" };
    const raw = summary({ rows: [summaryRow(tooSmall), summaryRow({ ...tooSmall, provider: "boat" }), ...idleRows("upstash")], picks: [] });
    assert.doesNotThrow(() => build([{ name: "x", raw }]));
  });

  test("refuses empty rows, empty held-open entries or empty picks", () => {
    assert.throws(() => build([{ name: "x", raw: summary({ rows: [] }) }]), /has no rows/);
    assert.throws(() => build([{ name: "x", raw: summary({ heldOpen: [] }) }]), /upstash has no zero-wait held-open entry/);
    assert.throws(() => build([{ name: "x", raw: summary({ rows: [], heldOpen: [], picks: [] }) }]), /has no rows/);
  });

  test("a partial later summary replaces nothing", () => {
    const partial = summary({ rows: [summaryRow({ provider: "boat", costKind: "metered", costPerCompletedUSD: 0.0005, eligibility: meter, profile: "build" })], heldOpen: [], picks: [pick()] });
    assert.throws(() => build([{ name: "a", raw: summary() }, { name: "b", raw: partial }]), /b is incomplete for boat, so nothing was replaced/);
  });

  test("refuses a provider or row the coverage doesn't list", () => {
    assert.throws(() => build([{ name: "x", raw: summary({ rows: [...summary().rows, summaryRow({ provider: "e2b" })] }) }]), /e2b, which isn't in the coverage file/);
  });

  test("marks the estimated part from the parts file, and refuses missing or mismatched parts", () => {
    const raw = summary();
    const d = build([{ name: "x", raw }], [], coverage, [partsFor(raw, { "upstash/fix-and-test/same-machine/headline": 0.0001 })]);
    const up = d.rows.find((r) => r.provider === "upstash" && r.variant === "headline");
    assert.deepEqual(up?.estimatedPart, { usd: 0.0001, labels: ["disk at list price"] });
    assert.equal(d.rows.find((r) => r.provider === "boat")?.estimatedPart, null);
    assert.throws(() => buildRealistic({ summaries: [{ name: "x", raw, sha256: digest(raw) }], coverage, parts: [], generatedAt: "t" }), /give at least one --parts file/);
    const wrong = partsFor(raw);
    const [first] = wrong.rows;
    assert.ok(first);
    first.totalPerCompletedUSD = 0.5;
    assert.throws(() => build([{ name: "x", raw }], [], coverage, [wrong]), /doesn't match the summary/);
    const missing = { ...partsFor(raw), rows: [] };
    assert.throws(() => build([{ name: "x", raw }], [], coverage, [missing]), /no estimated-parts entry/);
    assert.throws(() => build([{ name: "x", raw }], [], coverage, [partsFor(summary({ generatedAt: "other" }))]), /no --parts file was built from this summary/);
  });

  // The code review's reproduction: two summaries with equal totals but different parts swapped with the order of the files.
  test("parts are bound to their own summary, so file order can't swap them", () => {
    const a = summary({ generatedAt: "a" });
    const b = summary({ generatedAt: "b" });
    const key = "upstash/fix-and-test/same-machine/headline";
    const pa = partsFor(a, { [key]: 0.00016387 });
    const pb = partsFor(b, { [key]: 0.00166836 });
    const part = (parts: unknown[]) => build([{ name: "a", raw: a }, { name: "b", raw: b }], [], coverage, parts).rows.find((r) => r.provider === "upstash" && r.variant === "headline")?.estimatedPart?.usd;
    assert.equal(part([pa, pb]), 0.00166836);
    assert.equal(part([pb, pa]), 0.00166836);
  });

  test("refuses a held-open total that doesn't match, a key twice in a parts file, and two different parts files for one summary", () => {
    const raw = summary();
    const held = partsFor(raw);
    const [first] = held.heldOpen;
    assert.ok(first);
    first.medianTotalUSD = 0.5;
    assert.throws(() => build([{ name: "x", raw }], [], coverage, [held]), /median for held-open upstash\/zero-wait doesn't match the summary/);
    const twice = partsFor(raw);
    twice.rows = [...twice.rows, ...twice.rows.slice(0, 1)];
    assert.throws(() => build([{ name: "x", raw }], [], coverage, [twice]), /has upstash\/fix-and-test\/same-machine\/headline twice/);
    const other = partsFor(raw, { "upstash/fix-and-test/same-machine/headline": 0.0002 });
    assert.throws(() => build([{ name: "x", raw }], [], coverage, [partsFor(raw), other]), /two different parts files claim summary/);
  });

  // The code review's reproduction: a row with no cost skipped its parts check, so a missing or altered entry passed.
  test("a row with no cost still needs its parts entry, with no total", () => {
    const cov = { ...coverage, headline: { ...coverage.headline, providers: ["upstash", "boat", "superserve"] }, idle: { ...coverage.idle, notTested: [...coverage.idle.notTested, { provider: "superserve", reason: "x", short: "x" }] } };
    const failing = summaryRow({ provider: "superserve", completed: 0, incomplete: 5, reasons: { "check-failed": 5 }, costPerCompletedUSD: null, medianWallS: null, wholeMachinePerCompletedUSD: null, eligibility: "did not complete; 5 incomplete runs (at most 1)" });
    const raw = summary({ rows: [...summary().rows, failing] });
    const key = (r: Record<string, unknown>) => `${String(r.provider)}/${String(r.profile)}/${String(r.track)}/${String(r.variant)}`;
    const isFailing = (r: Record<string, unknown>) => key(r) === "superserve/fix-and-test/same-machine/headline";
    assert.ok(build([{ name: "x", raw }], [], cov).rows.some((r) => r.provider === "superserve"));
    const missing = partsFor(raw);
    missing.rows = missing.rows.filter((r) => !isFailing(r));
    assert.throws(() => build([{ name: "x", raw }], [], cov, [missing]), /no estimated-parts entry for superserve/);
    const altered = partsFor(raw);
    altered.rows = altered.rows.map((r) => (isFailing(r) ? { ...r, totalPerCompletedUSD: 999 } : r));
    assert.throws(() => build([{ name: "x", raw }], [], cov, [altered]), /total for superserve.*doesn't match the summary/);
  });

  test("refuses a duplicate held-open entry or row in a summary", () => {
    const extra = heldEntry("upstash", "held-60", { medianCostUSD: 999 });
    assert.throws(() => build([{ name: "x", raw: summary({ heldOpen: [...summary().heldOpen, extra] }) }]), /x: realistic data: heldOpen has upstash\/held-60 twice/);
    assert.throws(() => build([{ name: "x", raw: summary({ rows: [...summary().rows, summaryRow({ costPerCompletedUSD: 0.5 })] }) }]), /x: realistic data: rows has upstash\/fix-and-test\/same-machine\/headline twice/);
  });

  test("the command refuses a duplicate held-open entry and leaves the existing output file as it was", () => {
    const dir = mkdtempSync(join(tmpdir(), "realistic-dup-"));
    const input = join(dir, "run", "merged", "summary.json");
    mkdirSync(dirname(input), { recursive: true });
    const dup = summary({ heldOpen: [...summary().heldOpen, heldEntry("upstash", "held-60", { medianCostUSD: 999 })] });
    writeFileSync(input, JSON.stringify(dup));
    const coverageFile = join(dir, "coverage.json");
    writeFileSync(coverageFile, JSON.stringify(coverage));
    const partsFile = join(dir, "parts.json");
    writeFileSync(partsFile, JSON.stringify(partsFor(dup)));
    const out = join(dir, "out.json");
    writeFileSync(out, "previous output\n");
    const script = resolve(import.meta.dirname, "../../scripts/realistic-site-data.ts");
    const run = spawnSync(process.execPath, [script, "--summary", input, "--coverage", coverageFile, "--parts", partsFile, "--out", out], { encoding: "utf8" });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /heldOpen has upstash\/held-60 twice/);
    assert.equal(readFileSync(out, "utf8"), "previous output\n");
  });


  test("stops on a certified verdict, which the site can't show without intervals", () => {
    assert.throws(() => build([{ name: "x", raw: summary({ picks: [pick({ verdict: "certified" })] }) }]), /isn't supported/);
  });

  test("stops when two summaries froze different exchange rates", () => {
    assert.throws(() => build([{ name: "a", raw: summary() }, { name: "b", raw: summary({ fx: { eurToUsd: 1.1, date: "2026-11-06" } }) }]), /EUR to USD/);
  });

  test("adds out-of-disk details from attempts, skipping dropped attempts, and checks the count", () => {
    const cov = { ...coverage, headline: { ...coverage.headline, providers: ["upstash", "boat", "superserve"] }, idle: { ...coverage.idle, notTested: [...coverage.idle.notTested, { provider: "superserve", reason: "x", short: "x" }] } };
    const attempt = (id: string, free: number) =>
      JSON.stringify({ attemptId: id, provider: "superserve", profile: "fix-and-test", track: "same-machine", variant: "headline", completion: { kind: "incomplete", reason: "prepare-failed", detail: JSON.stringify({ kind: "insufficient-disk", freeGiB: free, requiredGiB: 4 }) } });
    const failing = summaryRow({ provider: "superserve", completed: 0, incomplete: 5, reasons: { "prepare-failed": 5 }, costPerCompletedUSD: null, medianWallS: null, wholeMachinePerCompletedUSD: null, eligibility: "did not complete; 5 incomplete runs (at most 1)" });
    const raw = summary({ rows: [...summary().rows, failing], dropped: [{ attemptId: "old" }] });
    const five = ["a1", "a2", "a3", "a4", "a5"].map((id, i) => attempt(id, 1.5 - i * 0.01));
    const d = build([{ name: "x", raw }], [...five, attempt("old", 0.1)], cov);
    const row = d.rows.find((r) => r.provider === "superserve");
    assert.ok(row);
    assert.deepEqual(row.prepare, { kind: "insufficient-disk", freeGiB: 1.46, requiredGiB: 4, runs: 5 });
    assert.equal(noCostReason(row), "not enough free disk to start: 1.46 GiB free, 4 GiB needed");
    assert.throws(() => build([{ name: "x", raw }], five.slice(0, 1), cov), /attempts files show 1/);
    assert.equal(prepareFailures([attempt("old", 1)], new Set(["old"])).size, 0);
  });

  test("reads workload footprints from the manifest", () => {
    const run = (cpu: number, peak: number, anon: number) => ({ work: { cpuS: cpu }, memoryPeakGiB: peak, anonPeakGiBSampled: anon });
    const w = workloadsFrom({
      profiles: {
        "fix-and-test": { repo: "r", commit: "c", referenceFootprint: { runs: [run(175, 2.4, 1.4), run(204, 2.5, 1.5)] }, completionChecks: { afterPatchB: { tests: { passed: 4028 } } } },
        build: { repo: "j", commit: "k", referenceFootprint: { runs: [run(170, 8, 4.8), run(162, 8, 5.6)] } },
      },
    });
    assert.deepEqual(w["fix-and-test"], { repo: "r", commit: "c", workCpuS: { min: 175, max: 204 }, memoryGiB: { min: 2.4, max: 2.5 }, tests: 4028 });
    assert.deepEqual(w.build.memoryGiB, { min: 4.8, max: 5.6 });
    assert.equal(w.build.tests, null);
  });

  test("names a source by its run folder, without the home directory", () => {
    assert.equal(sourceName("/home/x/agents/provider-runs/sbx103-vercel/merged/summary.json"), "sbx103-vercel/merged");
  });
});

describe("coverage", () => {
  test("the coverage file reads, and every headline provider is in the idle test or says why not", () => {
    const file: unknown = JSON.parse(readFileSync(resolve(import.meta.dirname, "../../scripts/realistic-coverage.json"), "utf8"));
    const c = parseCoverage(file);
    assert.deepEqual(c, realistic.coverage, "src/data/realistic.json was built from a different coverage file; rerun the script");
    assert.throws(() => parseCoverage({ ...coverage, idle: { ...coverage.idle, notTested: [] } }), /must test boat or say why not/);
  });

  test("the committed data is complete against its coverage", () => {
    assert.deepEqual(coverageGaps(realistic.coverage, realistic.rows, realistic.heldOpen), []);
  });
});

describe("schema", () => {
  const file = () => structuredClone(JSON.parse(JSON.stringify(realistic))) as Record<string, unknown> & { rows: Record<string, unknown>[] };

  test("the committed data parses", () => {
    assert.equal(parseRealistic(JSON.parse(JSON.stringify(realistic))).rows.length, realistic.rows.length);
  });

  test("rejects a wrong schema, counts that don't add up, an eligible row with flags, duplicate and missing rows", () => {
    assert.throws(() => parseRealistic({ ...file(), schema: "realistic-site/0" }), /schema/);
    const bad = file();
    const [first] = bad.rows;
    assert.ok(first);
    bad.rows[0] = { ...first, completed: 99 };
    assert.throws(() => parseRealistic(bad), /add up to attempts/);
    const flagged = file();
    const eligible = flagged.rows.find((r) => r.eligible === true);
    assert.ok(eligible);
    eligible.flags = ["unsettled"];
    assert.throws(() => parseRealistic(flagged), /no flags/);
    const twice = file();
    twice.rows = [...twice.rows, ...twice.rows.slice(0, 1)];
    assert.throws(() => parseRealistic(twice), /twice/);
    const missing = file();
    missing.rows = missing.rows.filter((r) => r.provider !== "vercel");
    assert.throws(() => parseRealistic(missing), /vercel has no/);
  });

  test("the pilot line prints the run count every headline row was checked against", () => {
    assert.match(pilotLine(realistic), new RegExp(`^Pilot: ${realistic.coverage.headline.attempts} runs per provider`));
    assert.ok(realistic.rows.filter((r) => r.variant === "headline").every((r) => r.attempts === realistic.coverage.headline.attempts));
  });

  test("the build refuses a duplicate held-open entry, so a second copy can't replace a chart value", () => {
    const f = structuredClone(JSON.parse(JSON.stringify(realistic))) as Record<string, unknown> & { heldOpen: Record<string, unknown>[] };
    const vercel = f.heldOpen.find((h) => h.provider === "vercel" && h.idle === "held-60");
    assert.ok(vercel);
    f.heldOpen = [...f.heldOpen, { ...vercel, medianCostUsd: 999 }];
    assert.throws(() => parseRealistic(f), /heldOpen has vercel\/held-60 twice/);
  });

  test("an unknown held-open status stops the build instead of being guessed", () => {
    const f = structuredClone(JSON.parse(JSON.stringify(realistic))) as Record<string, unknown> & { heldOpen: Record<string, unknown>[] };
    const [h] = f.heldOpen;
    assert.ok(h);
    h.status = "refunded";
    assert.throws(() => parseRealistic(f), /isn't a status this site can read/);
  });
});

describe("statuses and billing", () => {
  test("each harness reason reads as an eligibility-table status or a qualifier", () => {
    assert.equal(readFlag("unsettled (5 attempts)").status, "unsettled");
    assert.equal(readFlag(meter).status, "unreconciled");
    assert.equal(readFlag(meter).text, "its usage meter hasn't been checked against settled charges: pilot: no settled-charge reconciliation was run");
    assert.equal(readFlag("provisional: meter not reconciled").text, "its usage meter hasn't been checked against settled charges yet");
    // The audit's checked reason, when the harness gives one, is kept for the reader.
    assert.equal(
      readFlag("provisional: meter not reconciled with settled charges: the API key reads no billing").text,
      "its usage meter hasn't been checked against settled charges: the API key reads no billing",
    );
    // A long reason with parentheses and dates, as an audit entry writes it, is kept whole.
    assert.match(
      readFlag("provisional: meter not reconciled with settled charges: a rerun on 2026-11-16 (rw-verify2, 14:00 to 15:30 UTC) wasn't isolated").text,
      /rerun on 2026-11-16 \(rw-verify2, 14:00 to 15:30 UTC\) wasn't isolated/,
    );
    assert.equal(readFlag("provisional: storage coverage of the billing source unknown").status, "provisional");
    assert.equal(readFlag("unverified estimate: missing rules-confirmed-in-writing and isolated-window-reconciliation").status, "estimate");
    assert.equal(readFlag("wrong machine size: 15.64040756225586 GiB memory, not within 10% of 8 GiB").text, "it ran with 15.6 GiB of memory, not the 8 GiB this track asks for");
    assert.equal(readFlag("3 incomplete runs (at most 1)").short, "too many failures");
    assert.deepEqual(readFlag("something new"), { status: null, short: "not eligible", text: "something new" });
  });

  test("tags use the cost charts' words: kind, then statuses, then qualifiers", () => {
    const row = (kind: "billed" | "metered" | "estimate", eligible: boolean, flags: string[]) => ({ provider: "upstash" as const, cost: { kind, usdPerCompleted: 1, wholeMachineUsdPerCompleted: null, wholeMachineBound: "exact" as const }, eligible, flags, estimatedPart: null });
    assert.equal(statusTag({ ...row("billed", true, []), estimatedPart: { usd: 0.1, labels: ["disk at list price"] } }), "compute verified (billed, settled); disk estimated");
    assert.equal(statusTag(row("billed", true, [])), "billed, verified");
    assert.equal(statusTag(row("metered", false, ["unsettled (5 attempts)", meter])), "metered, unsettled, unreconciled");
    assert.equal(statusTag(row("estimate", false, ["unverified estimate: x"])), "estimate");
    assert.equal(statusTag(row("metered", false, [meter, "wrong machine size: 15.6 GiB memory"])), "metered, unreconciled, wrong size");
    for (const r of realistic.rows.filter((x) => x.cost !== null)) assert.match(statusTag(r), r.estimatedPart ? /^compute (verified \((billed|metered|usage cost), (settled|reconciled)\)|billed|metered|usage cost).*; disk estimated/ : /^(billed|metered|estimate|usage cost)\b/);
  });

  test("held-open statuses read into the same words", () => {
    assert.deepEqual(holdStatuses("settled"), []);
    assert.deepEqual(holdStatuses("unsettled; metered, unreconciled (provisional)"), ["unsettled", "unreconciled"]);
    assert.equal(holdTag({ provider: "upstash", costKind: "billed", statuses: [], estimatedPart: null }), "billed, verified");
    assert.equal(holdTag({ provider: "upstash", costKind: "billed", statuses: [], estimatedPart: { usd: 0.001, labels: ["disk at list price"] } }), "compute verified (billed, settled); disk estimated");
    assert.equal(holdTag({ provider: "upstash", costKind: "billed", statuses: ["unsettled"], estimatedPart: { usd: 0.001, labels: ["disk at list price"] } }), "compute billed, unsettled; disk estimated");
    assert.equal(holdTag({ provider: "upstash", costKind: "metered", statuses: ["unreconciled"], estimatedPart: null }), "metered, unreconciled");
    assert.equal(holdStatuses("refunded"), null);
  });

  test("billing comes from the site's one table, so both Upstash products read the same", () => {
    assert.equal(billingText("upstash"), billingLabel(billingBases.upstash));
    assert.equal(billingText("upstash"), billingText("upstash-ephemeral"));
    const md = agentMarkdown();
    assert.doesNotMatch(md, /bills a fixed size per active hour/);
    const exported = agentData().whatATaskCosts.tracks["same-spec"]?.workloads["fix-and-test"].providers ?? [];
    for (const p of exported) assert.equal(p.billing, billingLabel(billingBases[p.provider]));
  });

  test("Wilson interval of 5 of 5 is about 57 to 100%", () => {
    const w = wilson(5, 5);
    assert.ok(Math.abs(w.low - 0.566) < 0.002);
    assert.equal(w.high, 1);
  });

  test("the cost scope names only what the data has, and says what isn't measured", () => {
    const line = scopeLine(realistic);
    assert.match(line, /compute, memory, disk and standby storage/);
    // The one-line summary above each chart and the scope line say the same thing.
    assert.match(costCovers, /setup and failed attempts/);
    assert.match(line, /setup and failed attempts included/);
    assert.match(costCovers, /through confirmed deletion/);
    assert.match(line, /through confirmed deletion/);
    // Upstash bills storage on its own line, apart from the compute charge both products report
    // (harness billing rules), and Daytona v2 is priced as a list-price estimate with disk included.
    assert.match(line, /Upstash Box and Upstash Ephemeral Box's billing leaves disk out, so disk is added at list price/);
    assert.doesNotMatch(line, /isn't known whether the billing source includes disk/);
    assert.match(line, /Daytona.*priced at the machine's list price, disk included/);
    assert.match(line, /Data transfer is counted only in Vercel Sandbox's headline costs, because it bills it; its held-open costs leave it out and are understated/);
    assert.match(line, /Retained snapshots after deletion, and data transfer for every other provider, are outside the task cost; this pilot doesn't measure them/);
  });
});

const costed = (provider: Costed["provider"], usd: number, eligible: boolean, over: Partial<Omit<RealisticRow, "cost">> = {}): Costed => ({
  provider,
  profile: "fix-and-test",
  track: "same-machine",
  variant: "headline",
  attempts: 5,
  completed: 5,
  incomplete: 0,
  notRun: 0,
  reasons: [],
  prepare: null,
  medianWallS: 90,
  medianCpuS: 200,
  cost: { kind: eligible ? "billed" : "metered", usdPerCompleted: usd, wholeMachineUsdPerCompleted: null, wholeMachineBound: "exact" },
  costNote: null,
  estimatedPart: null,
  eligible,
  flags: eligible ? [] : [meter],
  ...over,
});

describe("pick", () => {
  test("the cheapest counted row wins, billed or metered, whatever its billing status", () => {
    const p = taskPick([costed("upstash", 0.012, true), costed("freestyle", 0.009, false), costed("vercel", 0.014, false)]);
    assert.ok(p.kind === "picked");
    assert.equal(p.label, pickLabels.cheapest);
    assert.equal(p.pick.provider, "freestyle");
    assert.deepEqual(p.counted, ["freestyle", "upstash", "vercel"]);
    assert.deepEqual(p.lower, []);
  });

  test("a cheaper row on the wrong machine size isn't counted, and is listed as lower", () => {
    const wrong = costed("boxd", 0.005, false, { flags: ["wrong machine size: 15.6 GiB memory, not within 10% of 8 GiB"] });
    const p = taskPick([costed("e2b", 0.01, true), wrong]);
    assert.ok(p.kind === "picked");
    assert.equal(p.pick.provider, "e2b");
    assert.deepEqual(p.lower.map((r) => r.provider), ["boxd"]);
  });

  test("a cheaper list-price estimate isn't counted, and is listed as lower with why", () => {
    const estimate: Costed = { ...costed("daytona", 0.0005, false), cost: { kind: "estimate", usdPerCompleted: 0.0005, wholeMachineUsdPerCompleted: null, wholeMachineBound: "exact" } };
    const p = taskPick([costed("instabox", 0.0008, false), estimate]);
    assert.ok(p.kind === "picked");
    assert.equal(p.pick.provider, "instabox");
    assert.deepEqual(p.lower.map((r) => r.provider), ["daytona"]);
    assert.deepEqual(notCountedWhy(estimate), ["list-price estimate, not billed or metered by the provider"]);
    assert.equal(taskPick([estimate]).kind, "none", "an estimate alone is no pick");
  });

  test("more than one incomplete run can't be a pick", () => {
    assert.equal(taskPick([costed("upstash", 0.012, true, { completed: 3, incomplete: 2 })]).kind, "none");
  });

  test("nothing counted: no clear winner, every cost listed", () => {
    const p = taskPick([costed("e2b", 0.01, false, { completed: 3, incomplete: 2 })]);
    assert.ok(p.kind === "none");
    assert.equal(p.label, pickLabels.none);
    assert.deepEqual(p.lower.map((r) => r.provider), ["e2b"]);
    assert.equal(taskPick([]).kind, "empty");
  });

  test("every pick in the data is counted, every lower cost is cheaper and not counted, and Boat is in the chart", () => {
    for (const track of runTracks)
      for (const profile of profileIds) {
        assert.ok(headlineRows(realistic, track, profile).costed.some((r) => r.provider === "boat"));
        const p = pickFor(realistic, track, profile);
        if (p.kind !== "picked") continue;
        assert.ok(isCounted(p.pick));
        for (const r of p.lower) assert.ok(!isCounted(r) && r.cost.usdPerCompleted < p.pick.cost.usdPerCompleted);
      }
  });

  test("billing evidence is exported apart from the pick's reasons", () => {
    const boxd = agentData().whatATaskCosts.tracks["same-spec"]?.workloads["fix-and-test"].providers.find((r) => r.provider === "boxd");
    assert.ok(boxd);
    assert.equal(boxd.billingStatus, "metered");
    assert.equal(boxd.counted, false);
    assert.match(boxd.whyNotCounted.join(), /15\.6 GiB/);
  });

  test("Buddy's rows are never a pick: list-price estimates on both tracks, and on Same machine its 4x8 (8 decimal GB, 7.45 GiB) also fails the exact-size rule the harness's 10% tolerance doesn't flag", () => {
    const size = "it ran with 7.45 GiB of memory, not the 8 GiB this track asks for";
    for (const profile of profileIds) {
      const rows = headlineRows(realistic, "same-machine", profile).costed.filter((r) => r.provider === "buddy");
      assert.equal(rows.length, 1, `Buddy has one costed ${profile} row`);
      const [buddy] = rows;
      assert.ok(buddy);
      assert.equal(buddy.cost.kind, "estimate");
      assert.ok(!buddy.flags.some((f) => f.startsWith("wrong machine size")), "the harness doesn't flag the size, so the site's rule must");
      assert.equal(tracks["same-spec"].providers.find((p) => p.id === "buddy")?.equalSpec, false);
      const pick = taskPick([buddy]);
      assert.equal(pick.kind, "none", `a Buddy-only ${profile} input has no pick`);
      assert.deepEqual(notCountedWhy(buddy), [estimateNotCounted, size]);
      // The size rule stands on its own: the same row, billed or metered, still isn't counted.
      assert.deepEqual(notCountedWhy({ ...buddy, cost: { ...buddy.cost, kind: "metered" } }), [size]);
      assert.deepEqual(notCountedWhy({ ...buddy, track: "default" }), [estimateNotCounted], "size only counts on Same machine");
      const exported = agentData().whatATaskCosts.tracks["same-spec"]?.workloads[profile].providers.find((r) => r.provider === "buddy");
      assert.equal(exported?.counted, false);
      assert.deepEqual(exported?.whyNotCounted, [estimateNotCounted, size]);
    }
    // On its default machine the size rule doesn't apply, so its 5 of 5 fix and test row is left out only as an estimate.
    const def = headlineRows(realistic, "default", "fix-and-test").costed.find((r) => r.provider === "buddy");
    assert.ok(def && !isCounted(def));
    assert.deepEqual(notCountedWhy(def), [estimateNotCounted]);
  });

  test("Buddy's realistic scope says its estimate leaves storage out, and never groups it with estimates that include disk", () => {
    const line = scopeLine(realistic);
    assert.match(line, /Buddy's list-price estimate covers CPU and RAM per started minute, for the whole size while the sandbox exists, and leaves out separately billed storage, \$0\.00011 per GB-hour of disk used/);
    const withDisk = /(?:^|\. )([^.]*) (?:is|are) priced at the machine's list price, disk included/.exec(line)?.[1] ?? "";
    assert.ok(withDisk.length > 0 && !withDisk.includes("Buddy"), withDisk);
    assert.match(line, /compute, memory, disk and standby storage, except where an estimate below leaves a charge out\./);
    const notes = scopeNotes(realistic);
    const estimates = notes.find((n) => n.lead === "List-price estimates");
    assert.ok(estimates !== undefined, "missing List-price estimates note");
    assert.ok(!estimates.text.includes("Buddy"), estimates.text);
    assert.match(notes.find((n) => n.lead === "Buddy estimate")?.text ?? "", /CPU and RAM per started minute.*leaves out separately billed storage, \$0\.00011 per GB-hour of disk used/);
    assert.match(notes.find((n) => n.lead === "What a cost includes")?.text ?? "", /except the storage Buddy's estimate leaves out/);
    assert.equal(agentData().whatATaskCosts.costScope, line);
  });

  test("with only a wrong-size row, the chart says no provider meets the rule and why, not that runs failed", () => {
    const wrong = costed("boxd", 0.005, false, { flags: ["wrong machine size: 15.6 GiB memory, not within 10% of 8 GiB"] });
    assert.ok(taskPick([wrong]).kind === "none");
    assert.deepEqual(notCountedWhy(wrong), ["it ran with 15.6 GiB of memory, not the 8 GiB this track asks for"]);
    assert.deepEqual(notCountedWhy({ ...wrong, track: "default" }), [], "size only counts on Same machine");
  });

  test("results.md lists no provider as not priced for a monthly plan", () => {
    assert.doesNotMatch(agentMarkdown(), /Not priced: Boat|bills a monthly plan/);
  });

  test("the published picks, pinned: a change to the rule or the data must change these on purpose", () => {
    const picks = runTracks.flatMap((track) => profileIds.map((profile) => {
      const p = pickFor(realistic, track, profile);
      return `${track}/${profile}: ${p.kind === "picked" ? `${p.pick.provider} [${p.lower.map((r) => r.provider).join()}]` : p.kind}`;
    }));
    assert.deepEqual(picks.sort(), [
      "default/build: agent37 []",
      "default/fix-and-test: agent37 []",
      "same-machine/build: instabox []",
      "same-machine/fix-and-test: instabox []",
    ]);
  });

  test("providers with no completed task are kept apart, never costed as zero", () => {
    for (const track of runTracks)
      for (const profile of profileIds) {
        const { costed: c, uncosted } = headlineRows(realistic, track, profile);
        assert.ok(c.every((r) => r.cost.usdPerCompleted > 0));
        assert.ok(uncosted.every((r) => r.cost === null && noCostReason(r).length > 0));
      }
  });
});

describe("idle", () => {
  const held = (provider: "boat" | "upstash" | "e2b", idle: "zero-wait" | "held-10" | "held-60", completed: number, transitions: string[], usd: number): HeldOpen => ({
    provider,
    idle,
    runs: 3,
    completed,
    costKind: "metered",
    medianCostUsd: usd,
    changeVsZeroWait: null,
    status: "settled",
    statuses: [],
    estimatedPart: null,
    medianWakeMs: 100,
    transitions,
  });

  test("a stop while idle is named, and a failed resume without one is said apart", () => {
    const groups = idleGroups({
      ...realistic,
      heldOpen: [held("e2b", "zero-wait", 3, [], 0.001), held("e2b", "held-60", 0, ["running -> stopped"], 0.03), held("upstash", "zero-wait", 3, [], 0.01), held("upstash", "held-60", 0, [], 0.012)],
    });
    const stopped = groups.find((g) => g.provider === "e2b");
    const upstash = groups.find((g) => g.provider === "upstash");
    assert.ok(stopped && upstash);
    assert.match(idleOutcome(stopped) ?? "", /^stopped the sandbox during the hour, so the work couldn't resume \(0 of 3 resumed\)$/);
    assert.match(idleOutcome(upstash) ?? "", /resume step failed after the hour in all 3 runs, with no stop reported/);
    assert.deepEqual(groups.map((g) => g.provider), ["upstash", "e2b"]);
  });

  test("a pause the work resumed from is not a stop: every run completed", () => {
    const groups = idleGroups({
      ...realistic,
      // As Instabox does: the machine pauses while idle and every run resumes from it.
      heldOpen: [held("e2b", "zero-wait", 3, [], 0.001), held("e2b", "held-60", 3, ["running -> paused"], 0.02)],
    });
    const [g] = groups;
    assert.ok(g);
    assert.equal(g.stoppedAt, null);
    assert.equal(g.resumeFailedAt, null);
    assert.equal(idleOutcome(g), null);
    assert.equal(g.points.find((p) => p.idle === "held-60")?.stopped, false);
  });

  test("Boat is in the idle chart like every other provider", () => {
    const groups = idleGroups({ ...realistic, heldOpen: [held("boat", "zero-wait", 3, [], 0.001), held("upstash", "zero-wait", 3, [], 0.01)] });
    assert.deepEqual(groups.map((g) => g.provider).sort(), ["boat", "upstash"]);
  });

  test("a provider whose billing leaves disk out shows disk estimated in the idle test, as on the cost charts", () => {
    const eph = idleGroups(realistic).find((g) => g.provider === "upstash-ephemeral");
    assert.ok(eph);
    for (const p of eph.points) assert.equal(holdTag(p), "compute verified (billed, settled); disk estimated");
  });
});

describe("exports", () => {
  test("results.json carries the realistic results for both tracks and both workloads, uncertified", () => {
    const d = agentData().whatATaskCosts;
    assert.equal(d.pilot, pilotLine(realistic));
    assert.equal(d.runsPerProvider, realistic.coverage.headline.attempts);
    assert.equal(d.costScope, scopeLine(realistic));
    for (const track of ["same-spec", "default"] as const)
      for (const profile of profileIds) {
        const w = d.tracks[track]?.workloads[profile];
        assert.ok(w, `${track} ${profile}`);
        assert.equal(w.pick.certified, false);
        assert.ok(w.providers.every((p) => p.kind === null || ["billed", "metered", "estimate"].includes(p.kind)));
        assert.ok(w.pick.lowerNotCounted.every((r) => r.whyNotCounted.length > 0));
      }
    assert.ok(d.idle.providers.length > 0);
    for (const g of d.idle.providers) for (const w of g.waits) assert.match(w.status, /^(billed|metered|estimate|compute|usage cost)\b.*, /);
  });

  // The code review's finding: a share rounded to 3 decimals read 0.40% in the export against 0.42% on the page.
  test("an exported estimated share agrees with the percentage its note prints", () => {
    const d = agentData().whatATaskCosts;
    const parts = [
      ...profileIds.flatMap((profile) => (["same-spec", "default"] as const).flatMap((track) => d.tracks[track]?.workloads[profile]?.providers ?? [])),
      ...d.idle.providers.flatMap((g) => g.waits),
    ].flatMap((p) => ("estimatedPart" in p && p.estimatedPart ? [p.estimatedPart] : []));
    assert.ok(parts.length > 0);
    for (const part of parts) {
      const shown = /(\d+\.\d+)%/.exec(part.note)?.[1];
      assert.ok(shown, part.note);
      assert.ok(part.shareOfTotal !== null);
      assert.equal((part.shareOfTotal * 100).toFixed(shown.split(".")[1]?.length ?? 2), shown, part.note);
    }
  });

  test("every export names the providers left out of the idle test, with why", () => {
    const d = agentData().whatATaskCosts;
    assert.deepEqual(d.idle.notTested.map((n) => n.provider), realistic.coverage.idle.notTested.map((n) => n.provider));
    assert.ok(d.idle.providers.some((g) => g.provider === "boat"));
    const md = agentMarkdown();
    const llms = llmsTxt();
    for (const n of d.idle.notTested) {
      assert.ok(md.includes(n.reason), `results.md misses ${n.provider}`);
      assert.ok(llms.includes(n.reason), `llms.txt misses ${n.provider}`);
    }
  });

  test("llms.txt and results.md carry the pilot line, scope and the cheapest per workload", () => {
    const llms = llmsTxt();
    const md = agentMarkdown();
    for (const text of [llms, md]) {
      assert.ok(text.includes(pilotLine(realistic)));
      assert.ok(text.includes(scopeLine(realistic)));
      assert.ok(text.includes("What a task costs"));
    }
    const section = llms.slice(llms.indexOf("## What a task costs"), llms.indexOf("## Quick picks"));
    assert.match(section, /Cheapest: /);
    assert.doesNotMatch(section, /lowest verified|eligible providers/i);
  });

  test("the quick task's pick says it is the quick task", () => {
    const needs = agentData().tracks["same-spec"]?.quickPicks.map((q) => q.need) ?? [];
    assert.ok(needs.some((n) => n.startsWith("Quick task: ")));
  });
});

describe("final review", () => {
  test("a summary's whole-machine bound is read, and a missing one reads as exact", () => {
    const raw = summary({ rows: [summaryRow({ wholeMachineBound: "lower" }), boatRow, ...idleRows("upstash")] });
    const d = build([{ name: "x", raw }]);
    assert.equal(d.rows.find((r) => r.provider === "upstash" && r.variant === "headline")?.cost?.wholeMachineBound, "lower");
    assert.equal(d.rows.find((r) => r.provider === "boat")?.cost?.wholeMachineBound, "exact");
    assert.throws(() => build([{ name: "x", raw: summary({ rows: [summaryRow({ wholeMachineBound: "upper" }), boatRow, ...idleRows("upstash")] }) }]), /wholeMachineBound must be "exact" or "lower"/);
  });

  test("a lower-bound whole-machine figure says so on the page and in both exports", () => {
    const d = structuredClone(JSON.parse(JSON.stringify(realistic))) as { rows: { provider: string; track: string; variant: string; profile: string; cost: { wholeMachineBound: string; wholeMachineUsdPerCompleted: number | null } | null }[] };
    const modal = d.rows.find((r) => r.provider === "modal" && r.track === "default" && r.variant === "headline" && r.cost?.wholeMachineUsdPerCompleted);
    assert.ok(modal?.cost);
    modal.cost.wholeMachineBound = "lower";
    const parsed = parseRealistic(d);
    const row = parsed.rows.find((r) => r.provider === "modal" && r.track === "default" && r.variant === "headline" && r.profile === modal.profile);
    assert.ok(row);
    const html = renderToStaticMarkup(<ProviderRows costed={[row as Costed]} uncosted={[]} track="default" />);
    assert.match(html, /Whole machine at list price: at least \$/);
    assert.match(html, /a lower bound/);
  });

  test("Modal's pinned-region multiplier is said beside it in both charts and in whatATaskCosts", () => {
    const note = regionNote(tracks["same-spec"].providers.find((p) => p.id === "modal") ?? tracks["same-spec"].providers[0]!);
    assert.ok(note, "Modal carries a region multiplier in the site data");
    const task = renderToStaticMarkup(<TaskCost track={tracks["same-spec"]} />);
    assert.match(task, /us-east rate, 1.75× base price/);
    assert.ok(task.includes(esc(sentence(note.replace(/^\w/, (c) => c.toUpperCase())))), "the long note is in Modal's row details");
    assert.match(renderToStaticMarkup(<IdleChart />), /us-east rate, 1.75× base price/);
    const exported = agentData().whatATaskCosts.tracks["same-spec"]?.workloads["fix-and-test"].providers.find((p) => p.provider === "modal");
    assert.equal(exported && "regionNote" in exported ? exported.regionNote : null, note);
    const idleModal = agentData().whatATaskCosts.idle.providers.find((g) => g.provider === "modal");
    assert.equal(idleModal && "regionNote" in idleModal ? idleModal.regionNote : null, note);
  });

  test("the idle chart lists providers whose resume failed or whose sandbox stopped last, and mutes those figures", () => {
    const groups = idleGroups(realistic);
    const firstFailed = groups.findIndex((g) => idleFailed(g));
    assert.ok(firstFailed > 0);
    assert.ok(groups.slice(firstFailed).every((g) => idleFailed(g)), "no provider with a completed resume after a failed one");
    assert.equal(groups.find((g) => g.provider === "upstash-ephemeral") && idleFailed(groups.find((g) => g.provider === "upstash-ephemeral")!), true);
    const html = renderToStaticMarkup(<IdleChart />);
    assert.match(html, /opacity-40/);
    assert.match(html, /text-neutral-6[^"]*">\$13.57/);
  });

  test("the idle chart prints each wait against no wait as ×N, from the harness's ratio", () => {
    assert.equal(multipleText({ changeVsZeroWait: null }), null);
    assert.equal(multipleText({ changeVsZeroWait: 25.6 }), "×26.6");
    assert.equal(multipleText({ changeVsZeroWait: -0.000172 }), "×1.00");
    const html = renderToStaticMarkup(<IdleChart />);
    assert.ok(html.includes(esc(multipleNote)));
    for (const h of realistic.heldOpen.filter((x) => x.changeVsZeroWait !== null && x.provider !== "boat")) assert.ok(html.includes(multipleText(h) ?? ""), `${h.provider} ${h.idle}`);
  });

  test("the idle chart's not-tested note is one sentence, grouped by short reason", () => {
    const html = renderToStaticMarkup(<IdleChart />);
    const text = html.replace(/<[^>]+>/g, "");
    assert.match(text, /Not in this test: Freestyle, Luxor, Baseten, Beam and Buddy \(no billing data we can read\), Superserve and Tesser \(account totals only\), Maritime \(paused disk not in its usage API\), Microsandbox \(stopped disk not in its usage API\) and Daytona \(no org billing key for v2 idle\)\./);
    const task = renderToStaticMarkup(<TaskCost track={tracks.default} />).replace(/<[^>]+>/g, "");
    assert.doesNotMatch(task, /Completed ?not run/, "a provider that wasn't run never reads as completed");
  });

  test("the site description counts and names the published providers", () => {
    const { count, names } = publishedProviders();
    assert.equal(count, new Set(tracks["same-spec"].providers.concat(tracks.default.providers).map((p) => providerBrand(p.id))).size);
    assert.ok(siteDescription.startsWith(`${count} cloud sandbox providers`));
    for (const n of ["Vercel Sandbox", "Modal", "Upstash Box and Ephemeral Box"]) assert.ok(names.includes(n), n);
  });

  test("the trace panel's cost carries its kind and status", () => {
    const priced = providersOf(tracks["same-spec"]).filter((p) => p.costText !== null);
    assert.ok(priced.length > 0);
    for (const p of priced) assert.match(p.costTag ?? "", /^(billed|metered|estimate|usage cost)/);
  });
});

describe("Modal's set-aside runs (item 9)", () => {
  test("the exclusions are read per provider, and a wrong key or entry stops the build", () => {
    const ex = tracks.default.exclusions.modal;
    assert.ok(ex);
    assert.equal(ex.superseded[0]?.iterations.length, 12);
    assert.equal(tracks["same-spec"].exclusions.modal?.superseded[0]?.iterations.length, 11);
    const entry = { provider: "modal", suite: "main", sourceRunId: "r", iterations: [1], rerunSourceRunIds: ["m"], reason: "x" };
    const block = { removed: null, superseded: [entry], notRun: [], replacements: [] };
    assert.throws(() => readExclusions({ track: "t", exclusions: { nimbus: block } }), /unknown provider "nimbus"/);
    assert.throws(() => readExclusions({ track: "t", exclusions: { e2b: block } }), /another provider's entries/);
    assert.throws(() => readExclusions({ track: "t", exclusions: { modal: { ...block, superseded: [{ ...entry, iterations: [] }] } } }), /no iterations/);
  });

  test("one plain sentence on the page, with the data's counts, and the full detail in every export", () => {
    const total = setAside("modal").reduce((n, e) => n + e.runs, 0);
    const sentence = setAsideSentence("modal") ?? "";
    assert.match(sentence, new RegExp(`^${total} Modal main-suite runs \\(11 same machine, 12 default\\) were set aside as our-side failures and rerun: Modal's 200-deployed-App limit`));
    assert.equal(setAsideSentence("e2b"), null);
    assert.equal(iterationRanges([88, 89, 90, 99, 97, 98]), "88–90, 97–99");
    const results = agentData();
    assert.equal(results.tracks.default?.exclusions.modal?.superseded[0]?.sourceRunId, "sbx103m-default-main");
    const md = agentMarkdown();
    assert.match(md, /## Runs set aside and rerun/);
    assert.match(md, /iterations 88–99 of sbx103m-default-main set aside \(12 runs\) and rerun in sbx103m-default-main-makeup/);
    assert.ok(llmsTxt().includes(sentence));
  });

  test("Modal's default-track whole-machine figure reads as at least, from the regenerated summary", () => {
    const modal = realistic.rows.filter((r) => r.provider === "modal" && r.variant === "headline");
    assert.ok(modal.filter((r) => r.track === "default").every((r) => r.cost?.wholeMachineBound === "lower"));
    assert.ok(modal.filter((r) => r.track === "same-machine").every((r) => r.cost?.wholeMachineBound === "exact"));
    const html = renderToStaticMarkup(<TaskCost track={tracks.default} />);
    assert.match(html, /Whole machine at list price: at least \$[\d.]+ per 1,000, a lower bound/);
    const md = agentMarkdown();
    const fixDefault = md.slice(md.indexOf("## Fix and test, Default machines")).split("\n").find((l) => l.startsWith("| Modal |")) ?? "";
    assert.match(fixDefault, /\| ≥ \$[\d.]+ \|$/);
    assert.match(md, /Modal's whole machine at list price is a lower bound \(≥\)/);
    const json = agentData().whatATaskCosts.tracks.default?.workloads["fix-and-test"].providers.find((x) => x.provider === "modal");
    assert.equal(json?.wholeMachineBound, "lower");
  });
});

describe("page", () => {
  test("each workload tab shows the cheapest, and why providers are missing, with no verified wording or stripes", () => {
    const html = renderToStaticMarkup(<TaskCost track={tracks.default} />);
    const text = html.replace(/<[^>]+>/g, "");
    assert.match(html, /Fix and test: cost per 1,000 completed tasks/);
    assert.match(html, /Build: cost per 1,000 completed tasks/);
    assert.match(text, /Cheapest:/);
    assert.ok(html.includes("Includes setup and failed attempts, through confirmed deletion."));
    assert.match(text, /Not in the chart:/);
    assert.match(text, /default machine is too small for this workload/);
    assert.doesNotMatch(text, /monthly plan/);
    for (const gone of [/verified/i, /eligible/i, /never picked/, /monthly minimum/, /unreconciled/, /provisional/, /certified/i]) assert.doesNotMatch(text, gone);
    assert.doesNotMatch(html, /repeating-linear-gradient/, "every bar is solid");
  });

  test("the footprint is in the notes and the cost line is above the chart", () => {
    const html = renderToStaticMarkup(<TaskCost track={tracks["same-spec"]} />);
    assert.match(html, /Workload size: <\/span>About \d+–\d+ CPU-seconds and [\d.–]+ GiB of memory on a 4 vCPU, 8 GiB machine, not counting installation\./);
    assert.doesNotMatch(html, /<p class="mt-xxs text-xs text-neutral-7">Workload CPU/);
    assert.doesNotMatch(html, /install excluded/);
    assert.ok(html.includes(costCovers));
  });

  test("on Same machine, a cheaper bar on the wrong machine size is named as not counted", () => {
    const text = renderToStaticMarkup(<TaskCost track={tracks["same-spec"]} />).replace(/<[^>]+>/g, "");
    // Instabox's metered cost is the lowest bar, so no cheaper bar is named as not counted.
    assert.match(text, /Cheapest: Instabox \$0\.76 per 1,000/);
    assert.doesNotMatch(text, /Not counted: [^.()]+ \$\d/);
    // In the published data boxd's $5.50 is on the wrong size but dearer than Instabox, so it isn't named.
    assert.doesNotMatch(text, /Not counted: boxd/);
    // Without Instabox, Agent 37, Boat and Maritime, boxd and Buddy are among the cheaper bars that don't count: both are named, and the pick
    // is the next counted row, Superserve since its Nov 18 rerun with a 20 GB disk. boxd is caught by the harness's size flag, Buddy by
    // the list-price estimate rule and the track's exact-size rule (equalSpec); Buddy's row isn't left out of the test by hand.
    const { costed } = headlineRows({ rows: realistic.rows.filter((r) => r.provider !== "boat" && r.provider !== "instabox" && r.provider !== "agent37" && r.provider !== "maritime") }, "same-machine", "fix-and-test");
    const line = renderToStaticMarkup(<CheapestLine costed={costed} />).replace(/<[^>]+>/g, "");
    assert.match(line, /Cheapest: Superserve \$7\.49 per 1,000/);
    assert.match(line, /Not counted: boxd \$5\.50 \(it ran with 15\.6 GiB of memory, not the 8 GiB this track asks for\)\./);
    assert.match(line, /Not counted: Buddy \$5\.76 \(list-price estimate, not billed or metered by the provider; it ran with 7\.45 GiB of memory, not the 8 GiB this track asks for\)\./);
  });

  test("only Upstash Box and Ephemeral Box have an estimated part in this data", () => {
    const withPart = new Set([...realistic.rows.filter((r) => r.estimatedPart), ...realistic.heldOpen.filter((h) => h.estimatedPart)].map((r) => r.provider));
    assert.deepEqual([...withPart].sort(), ["upstash", "upstash-ephemeral"]);
  });

  test("Boat is in both charts, with no monthly-plan wording", () => {
    for (const html of [renderToStaticMarkup(<TaskCost track={tracks["same-spec"]} />), renderToStaticMarkup(<IdleChart />)]) {
      assert.match(html, />Boat</);
      assert.doesNotMatch(html, /monthly plan|monthly minimum/);
    }
  });

  // Found on the built page: a provider with no failures drew a bar segment with width NaN%.
  test("a zero-length bar never renders NaN", () => {
    const columns: Column[] = [
      { provider: "modal", label: "0", segments: [{ value: 0, color: "red", fill: "solid" }], detail: [] },
      { provider: "e2b", label: "1", segments: [{ value: 1, color: "red", fill: "solid" }], detail: [] },
    ];
    assert.doesNotMatch(renderToStaticMarkup(<Columns columns={columns} label="x" />), /NaN/);
  });

  test("phone bars follow each tier view's chart scale, so hidden tiers never flatten them and Every CPU tier matches its chart", () => {
    const rows = [costed("e2b", 0.001, false), costed("beam", 0.002, false), costed("beam-spot", 0.003, false)];
    const one = rowBars(rows, "one");
    const all = rowBars(rows, "all");
    assert.equal(one.get("beam-spot"), undefined, "a tier row has no bar in the default view");
    const firsts = columnsOf(rows).filter((c) => c.provider !== "beam-spot");
    const beam = firsts.find((c) => c.provider === "beam");
    assert.ok(beam);
    assert.deepEqual(one.get("beam"), layout(beam, axisMax(firsts)));
    assert.ok((all.get("beam")?.length ?? 0) < (one.get("beam")?.length ?? 0), "Beam's bar is shorter once Spot sets the scale");
    const phone = renderToStaticMarkup(<ProviderRows costed={rows} uncosted={[]} />);
    assert.match(phone, /data-tier-view="one"/);
    assert.match(phone, /data-tier-view="all"/);
  });

  test("phone bars share the chart's axis: lengths follow cost, an outlier is cut and marked the same way", () => {
    const outlier = [costed("boat", 0.001, false), costed("e2b", 0.00999, false), costed("daytona", 0.01049, false), costed("vercel", 0.1, false)];
    const columns = columnsOf(outlier);
    const max = axisMax(columns);
    assert.ok(Math.abs(max - 0.01049 * 1.3) < 1e-12, "a $100 per 1,000 outlier more than 4x the runner-up ends the axis at 1.3x the runner-up");
    const bars = rowBars(outlier);
    for (const c of columns) assert.deepEqual(bars.get(c.provider), layout(c, max));
    assert.equal(bars.get("vercel")?.broken, 0);
    assert.equal(bars.get("vercel")?.length, 1);
    const chart = renderToStaticMarkup(<Columns columns={columns} label="x" />);
    for (const c of columns) assert.ok(chart.includes(`height:${(bars.get(c.provider)?.length ?? 0) * 100}%`), `chart bar for ${c.provider}`);
    const phone = renderToStaticMarkup(<ProviderRows costed={outlier} uncosted={[]} />);
    const shares = [...phone.matchAll(/data-bar-share="([\d.]+)"/g)].map((m) => Number(m[1]));
    assert.deepEqual(shares, columns.map((c) => Number((bars.get(c.provider)?.length ?? 0).toFixed(6))));
    for (let i = 1; i < shares.length; i++) assert.ok((shares[i] ?? 0) >= (shares[i - 1] ?? 0), "bars never reverse cost order");
    assert.match(phone, /-skew-x-\[20deg\]/, "the outlier carries the chart's break mark");
    assert.match(phone, /grid-cols-\[5.25rem_minmax\(0,1fr\)_4rem\]/, "one fixed price column, so every bar track is the same width");
  });

  test("on phones the chart is hidden and each provider row carries its bar instead", () => {
    const html = renderToStaticMarkup(<TaskCost track={tracks["same-spec"]} />);
    assert.match(html, /<div class="hidden sm:block">(<div data-tier-view="one">)?<figure/);
    const costedRows = headlineRows(realistic, "same-machine", "fix-and-test").costed.length;
    const buildRows = headlineRows(realistic, "same-machine", "build").costed.length;
    assert.equal((html.match(/class="flex h-3 items-stretch border-l border-neutral-4 sm:hidden"/g) ?? []).length, costedRows + buildRows);
  });

  test("on phones each task card says which machine it ran on", () => {
    assert.match(renderToStaticMarkup(<TaskCost track={tracks["same-spec"]} />), /<span class="block sm:hidden">Same machine · 4 vCPU, 8 GiB<\/span>/);
    assert.match(renderToStaticMarkup(<TaskCost track={tracks.default} />), /<span class="block sm:hidden">Default machines · sizes vary<\/span>/);
  });

  test("the idle chart says its run count and scope, names who stopped, and isn't ranked", () => {
    const html = renderToStaticMarkup(<IdleChart />);
    assert.match(html, /What leaving the sandbox open costs/);
    assert.match(html, new RegExp(`${realistic.coverage.idle.attempts} runs per provider and wait\\. Median cost per attempt × 1,000, including fix, wait, resume and failed attempts`));
    assert.doesNotMatch(html, /Lower is better/);
    assert.match(html, /couldn&#x27;t resume/);
    assert.match(html, /Not in this test:/);
    for (const gone of [/verified/i, /unreconciled/, /Kind and status/, /repeating-linear-gradient/]) assert.doesNotMatch(html, gone);
    // One fixed value column and outcomes on their own line, so every idle bar track has one width.
    assert.match(html, /grid-cols-\[3.75rem_minmax\(0,1fr\)_4.5rem\] items-center gap-x-2.5 sm:grid-cols-\[3.75rem_minmax\(0,1fr\)_3.25rem_4.5rem\]/);
    assert.doesNotMatch(html, /min-w-\[4.5rem\] items-baseline/);
  });

  test("the stat card shows the cheapest task and its per-1,000 run count", () => {
    const html = renderToStaticMarkup(<StatStrip track={tracks["same-spec"]} />);
    assert.match(html, /Cheapest task/);
    // The run count sits on its own line at the foot of the tile, never cut by the provider's name.
    assert.match(html, />5 runs<\/span>/);
    assert.match(html, />Per 1,000 · 5 runs<\/span>/);
    assert.doesNotMatch(html, /Pilot/);
    assert.doesNotMatch(html, /runs per provider/);
    assert.doesNotMatch(html, /verified/i);
  });

  test("the stat strip shows six distinct workload dimensions on both tracks, with Sustained CPU linked to Same machine", () => {
    const expected = ["Cold start", "Real coding task", "Cheapest task", "Pause + resume", "Save snapshot", "Sustained CPU"];
    for (const track of Object.values(tracks)) {
      const html = renderToStaticMarkup(<StatStrip track={track} />);
      const labels = [...html.matchAll(/text-neutral-7">([^<]+)<svg/g)].map((m) => m[1]);
      assert.deepEqual(labels, expected, track.id);
      const pick = pickFor(realistic, runTrackOf[track.id], "fix-and-test");
      assert.equal(pick.kind, "picked");
      if (pick.kind === "picked") assert.ok(html.includes(perThousand(pick.pick.cost.usdPerCompleted)), `${track.id} fix-and-test cheapest`);
      for (const href of ["#startup/cold", "#real-tasks/fix-and-test", "#task-cost/fix-and-test", "#state/pause-resume", "#state/snapshot"]) {
        assert.ok(html.includes(`href="${href}"`), `${track.id} missing ${href}`);
      }
      if (track.id === "same-spec") {
        assert.ok(html.includes('href="#sustained-cpu/steady"'), "same-spec links in-page to sustained-cpu");
        assert.match(html, />15-min steady<\/span>/);
        assert.doesNotMatch(html, /15-min steady · 4 vCPU/);
      } else {
        assert.ok(html.includes('href="/#sustained-cpu/steady"'), "default switches to same-spec for sustained-cpu");
        assert.match(html, />15-min steady · 4 vCPU<\/span>/);
      }
      const text = html.replace(/<[^>]+>/g, "");
      assert.match(text, /105M ops\/s/);
    }
  });

  test("a tie at the shown value names every tied provider, and extra CPU tiers are excluded", () => {
    const lead = leaders([
      { provider: "instabox", seconds: 82.4 },
      { provider: "superserve", seconds: 81.9 },
      { provider: "e2b", seconds: 90 },
      { provider: "tenki", seconds: 82.1 },
      { provider: "beam-shared", seconds: 10 },
    ]);
    assert.deepEqual(lead, { provider: "superserve", tied: ["tenki", "instabox"], value: "82s" });
    assert.equal(leaders([]), null);
    const steady = sustainedLeader({
      providers: [
        { provider: "beam-shared", run: null, guestVcpus: 4, durationS: 900, segments: [], status: "completed", stopReason: null, first3MinOps: 2e8, last3MinOps: 2e8, retention: 1 },
        { provider: "archil", run: null, guestVcpus: 4, durationS: 900, segments: [], status: "completed", stopReason: null, first3MinOps: 1.04e8, last3MinOps: 104_100_000, retention: 1 },
        { provider: "tenki", run: null, guestVcpus: 4, durationS: 900, segments: [], status: "completed", stopReason: null, first3MinOps: 1.04e8, last3MinOps: 103_800_000, retention: 1 },
        { provider: "e2b", run: null, guestVcpus: 4, durationS: 900, segments: [], status: "completed", stopReason: null, first3MinOps: 8e7, last3MinOps: 80_000_000, retention: 1 },
      ],
    });
    assert.deepEqual(steady, { provider: "archil", tied: ["tenki"], value: "104M" });
    assert.equal(sustainedLeader({ providers: [] }), null);
    // On the published data Tesser (63.3s) and Daytona v2 (63.4s) both print 63s for fix and test on Same machine,
    // ahead of Archil's 67s and Superserve/Instabox's 82s tie.
    const timed = taskTimes(tracks["same-spec"], "fix-and-test").timed.map((t) => ({ provider: t.provider, seconds: t.medianWallS }));
    assert.deepEqual(leaders(timed), { provider: "tesser", tied: ["daytona"], value: "63s" });
    assert.deepEqual(leaders(timed.filter((t) => t.provider !== "tesser" && t.provider !== "daytona")), { provider: "archil", tied: [], value: "67s" });
    assert.deepEqual(leaders(timed.filter((t) => t.provider !== "tesser" && t.provider !== "daytona" && t.provider !== "archil")), { provider: "superserve", tied: ["instabox"], value: "82s" });
    const html = renderToStaticMarkup(<StatStrip track={tracks["same-spec"]} />);
    const fix = html.slice(html.indexOf("Real coding task"), html.indexOf("Cheapest task"));
    assert.match(fix, /63s/);
    assert.match(fix, />Tesser</);
    assert.match(fix.replace(/<[^>]+>/g, ""), /Tied with Daytona/);
    // Tesser and boxd have no 4 vCPU, 8 GiB size, so their leads on Same machine name the machines they measured.
    assert.match(fix, /Machine differs: 4 vCPU, 15 GiB/);
    const pause = html.slice(html.indexOf("Pause + resume"), html.indexOf("Save snapshot"));
    assert.match(pause, /0\.16s/);
    assert.match(pause, />boxd</);
    assert.match(pause, /Machine differs: 4 vCPU, 16 GiB/);
    assert.equal(html.match(/Machine differs/g)?.length, 2);
    assert.doesNotMatch(renderToStaticMarkup(<StatStrip track={tracks.default} />), /Machine differs/);
  });

  test("the published winners all run on dedicated CPU, so no tile shows a CPU caveat, and the metered cheapest has none", () => {
    const html = renderToStaticMarkup(<StatStrip track={tracks["same-spec"]} />);
    const tiles = html.split("<li").slice(1);
    assert.equal(tiles.length, 6);
    for (const id of ["beam-shared", "beam-spot", "microsandbox-shared"] as const) {
      const caveat = cpuCaveat(id);
      assert.ok(caveat, `${id} has a CPU caveat`);
      for (const t of tiles) {
        assert.ok(!t.includes(`title="${esc(caveat.detail)}"`), t);
        assert.ok(!t.replace(/<[^>]+>/g, "").includes(caveat.short), t);
      }
    }
    const cheapest = tiles.filter((t) => t.includes("Cheapest task"));
    assert.equal(cheapest.length, 1);
    for (const t of cheapest) {
      assert.match(t, />Instabox</);
      assert.doesNotMatch(t, /Burstable/);
    }
  });
});
