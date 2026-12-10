import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import raw from "@/data/fairness.json";
import { FairnessSection, IsolationTable } from "@/components/fairness";
import { agentData, agentMarkdown, llmsTxt } from "@/lib/agent-data";
import { dockerStartText, servicesRanked, completed, hasFairness, hasVerdict, readableReason, verdictNote, heldShare, memoryOutcomeText, parseFairness, pressureOutcomeText, reachedText, SCHEMA, scopeText, servingText, suspendText, uptimeText } from "@/lib/fairness";
import type { FairnessData, MemoryResult, SecurityResult } from "@/lib/fairness";
import { fairnessAbout, fairnessData, fairnessLlms, fairnessMarkdown } from "@/lib/fairness-agent";
import { fairness } from "@/lib/fairness-data";
import { addLaterRun, addNotRun, archFrom, servicesCheck, checkFromReport, gvisorDiskWhy, markGvisorDisk, plainReason } from "../../scripts/fairness-site-data";

// The like-for-like checks: the file's parser, the site-data script, the section and the exports. Run with `bun test`.

const run = { id: "r", sdkCommit: "137e55f0000000", startedAt: "2026-11-24T05:00:00.000Z" };
const machine = { cpu: 4, memoryGiB: 8, sameSize: true };
const big = { cpu: 4, memoryGiB: 16, sameSize: false };

const cpu = (allCoreOps: number, retention = 1) => ({
  cpuModel: "AMD EPYC",
  guestVcpus: 4,
  singleOps: allCoreOps / 4,
  allCoreOps,
  scaling: 1,
  first3MinOps: allCoreOps,
  last3MinOps: allCoreOps * retention,
  retention,
  sustained: Array.from({ length: 30 }, (_, i) => ({ minute: (i + 1) / 2, opsPerS: i < 24 ? allCoreOps : allCoreOps * retention })),
});

const disk = (fsType: string, comparable: boolean, why: string | null = null) => ({
  fsType,
  memoryBacked: fsType === "tmpfs",
  comparable,
  notComparableWhy: why,
  directory: "/root",
  sizeMiB: 2048,
  seqWriteMiBps: 900,
  seqReadMiBps: 1800,
  randWriteIops: 9000,
  randWriteP99Us: 300,
  randReadIops: 12000,
  randReadP99Us: 150,
  direct: { seqWrite: true, seqRead: true, randWrite: true, randRead: true },
});

const memory = (visibleCpus: number, outcome: object) => ({
  visibleCpus,
  usableCpus: 4,
  quotaCpus: visibleCpus > 4 ? 4 : null,
  cpusOverReported: visibleCpus > 4,
  memTotalGiB: visibleCpus > 4 ? 247 : 7.8,
  memLimitGiB: 8,
  swapTotalGiB: 0,
  memoryMiB: 6144,
  fileMiB: 2048,
  outcome,
});

const security = (isolation: string, extra: object = {}) => ({
  isolation,
  evidence: ["DMI: Cloud Hypervisor"],
  insideVm: null,
  kernel: "Linux 6.1 x86_64",
  cpu: { vendor: "AuthenticAMD", family: 25, model: 33, modelName: "AMD EPYC", mhz: 3400 },
  weakeningFlags: [],
  notableFlags: [],
  vulnerable: [],
  vulnerabilityFiles: 17,
  uid: 0,
  passwordlessSudo: false,
  createS: 0.4,
  uptimeS: 3.1,
  bootedBeforeCreateS: 2.5,
  ...extra,
});

const measured = (verdict: string, extra: object = {}) => ({
  kind: "measured",
  verdict,
  reason: null,
  holdMs: 60_000,
  pauseMs: 300,
  resumeMs: 400,
  firstCommandMs: 150,
  servingMs: 450,
  serverRestarted: false,
  coldServeMs: null,
  bootSame: true,
  ...extra,
});

const state = (samplesMs: number[], suspend: object) => {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  return { restart: { medianMs: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null, samplesMs, failures: 0, startsOnly: 0 }, suspend };
};

const pressure = (outcome: object, reached: { evidence: string; mib: number } | null, extra: object = {}) => {
  const advertisedMiB = (extra as { advertisedMiB?: number }).advertisedMiB ?? 8192;
  return {
    advertisedMiB,
    targetMiB: advertisedMiB * 1.5,
    reached: reached === null ? null : { ...reached, fraction: Number((reached.mib / advertisedMiB).toFixed(3)) },
    outcome,
    scope: "process",
    usableAfter: true,
    swapTotalGiB: 0,
    ...extra,
  };
};

const fixture = () => ({
  schema: SCHEMA,
  generatedAt: "2026-11-24T06:00:00.000Z",
  track: "same-machine",
  arch: { e2b: "x86_64", upstash: "aarch64", "microsandbox-shared": "x86_64" },
  checks: {
    "cpu-native": {
      run,
      entries: [
        { provider: "e2b", machine, status: "completed", reason: null, result: cpu(3e9) },
        { provider: "microsandbox-shared", machine, status: "completed", reason: null, result: cpu(5e9, 0.16) },
        { provider: "upstash", machine, status: "completed", reason: null, result: cpu(5.5e9) },
        { provider: "superserve", machine, status: "failed", reason: "Created 0 of 1 sandboxes: HTTP 402 billing_ineligible", result: null },
      ],
    },
    "disk-real": {
      run,
      entries: [
        { provider: "e2b", machine, status: "completed", reason: null, result: disk("ext4", true) },
        { provider: "modal", machine, status: "completed", reason: null, result: disk("overlay", false, gvisorDiskWhy) },
        { provider: "boxd", machine: big, status: "completed", reason: null, result: disk("ext4", true) },
      ],
    },
    "memory-honesty": {
      run,
      entries: [
        { provider: "upstash", machine, status: "completed", reason: null, result: memory(64, { kind: "completed", fillGiBps: 3, verifyGiBps: 4, fileMiBps: 1200, swapUsedMiB: 0 }) },
        { provider: "e2b", machine, status: "completed", reason: null, result: memory(4, { kind: "killed", lastPhase: "file", exitCode: 137, oomKills: 1 }) },
      ],
    },
    "security-probe": {
      run,
      entries: [
        { provider: "microsandbox-shared", machine, status: "completed", reason: null, result: security("cloud-hypervisor", { weakeningFlags: ["spec_rstack_overflow=off"], notableFlags: ["cpuidle_haltpoll.force=1"], vulnerable: [{ name: "tsa", status: "Vulnerable: No microcode" }], uptimeS: 83000, bootedBeforeCreateS: 82999 }) },
        { provider: "boat", machine, status: "completed", reason: null, result: security("vm", { weakeningFlags: ["spec_rstack_overflow=off", "init_on_free=0"] }) },
        { provider: "modal", machine, status: "completed", reason: null, result: security("gvisor", { vulnerabilityFiles: 0 }) },
      ],
    },
    "state-survival": {
      run,
      entries: [
        { provider: "e2b", machine, status: "completed", reason: null, result: state([130, 160, 117, 122, 113], measured("in-ram")) },
        { provider: "upstash", machine, status: "completed", reason: null, result: state([86, 92, 87, 88, 87.6], measured("cold-restart", { servingMs: null, serverRestarted: true, coldServeMs: 220 })) },
        { provider: "tenki", machine, status: "completed", reason: null, result: state([101, 87, 68, 92, 88], measured("in-ram", { bootSame: false, servingMs: 358, reason: "the boot id changed, but the original processes kept their memory" })) },
        { provider: "daytona", machine, status: "completed", reason: null, result: state([101, 102, 100, 105, 98], { kind: "unsupported" }) },
        { provider: "freestyle", machine, status: "completed", reason: null, result: state([161, 175, 136, 168, 122], measured("inconclusive", { reason: "no heartbeat count across the hold" })) },
        { provider: "archil", machine, status: "completed", reason: null, result: state([57, 65, 59, 56, 61], { kind: "failed", stage: "resume", error: "resume timed out after 300 s" }) },
        { provider: "beam", machine, status: "failed", reason: "Process cancellation could not be confirmed", result: null },
      ],
    },
    "memory-pressure": {
      run,
      entries: [
        { provider: "e2b", machine, status: "completed", reason: null, result: pressure({ kind: "process-killed" }, { evidence: "log", mib: 7744 }) },
        { provider: "modal", machine, status: "completed", reason: null, result: pressure({ kind: "sandbox-lost" }, { evidence: "last-poll", mib: 640 }, { scope: "sandbox", usableAfter: false }) },
        { provider: "freestyle", machine, status: "completed", reason: null, result: pressure({ kind: "inconclusive", reason: "the hog and its supervisor are gone with no status" }, { evidence: "last-poll", mib: 7616 }, { scope: null, usableAfter: null }) },
        { provider: "boxd", machine: big, status: "completed", reason: null, result: pressure({ kind: "process-killed" }, { evidence: "log", mib: 16640 }, { advertisedMiB: 16384, swapTotalGiB: 1 }) },
      ],
    },
  },
});

const parsed = () => parseFairness(fixture());

describe("parse", () => {
  test("the committed file parses", () => {
    assert.doesNotThrow(() => parseFairness(raw));
    assert.equal(typeof hasFairness(fairness), "boolean");
  });

  test("a full fixture parses, and an empty one shows nothing", () => {
    const d = parsed();
    assert.equal(hasFairness(d), true);
    assert.equal(completed(d.cpuNative).length, 3);
    const empty = parseFairness({ schema: SCHEMA, generatedAt: "2026-11-24T00:00:00.000Z", track: "same-machine", arch: {}, checks: {} });
    assert.equal(hasFairness(empty), false);
    assert.equal(renderToStaticMarkup(<FairnessSection data={empty} />), "");
  });

  const broken = (change: (f: ReturnType<typeof fixture>) => void) => {
    const f = fixture();
    change(f);
    return () => parseFairness(f);
  };

  test("refuses data that contradicts itself", () => {
    assert.throws(broken((f) => (f.checks["cpu-native"].entries[0]!.result!.retention = 0.5)), /retention/);
    assert.throws(
      broken((f) => {
        f.checks["cpu-native"].entries[0]!.result!.sustained = f.checks["cpu-native"].entries[0]!.result!.sustained.map((x, i) => ({ ...x, minute: ((i + 1) * 33) / 60 }));
      }),
      /scheduled minute/,
    );
    assert.throws(
      broken((f) => {
        const r = f.checks["cpu-native"].entries[0]!.result!;
        r.last3MinOps = r.first3MinOps / 2;
        r.retention = 0.5;
      }),
      /last six windows/,
    );
    assert.throws(broken((f) => ((f.checks["disk-real"].entries[0]!.result as { sizeMiB: number }).sizeMiB = 1024)), /2048/);
    assert.throws(broken((f) => ((f.checks["disk-real"].entries[1]!.result as { comparable: boolean; notComparableWhy: string | null }) = Object.assign(f.checks["disk-real"].entries[1]!.result!, { comparable: true, notComparableWhy: null }))), /gVisor/);
    assert.throws(broken((f) => (f.checks["cpu-native"].entries[0]!.result!.scaling = 0.5)), /scaling/);
    assert.throws(broken((f) => ((f.checks["disk-real"].entries[1]!.result as { comparable: boolean }).comparable = true)), /notComparableWhy/);
    assert.throws(broken((f) => ((f.checks["memory-honesty"].entries[0]!.result as { cpusOverReported: boolean }).cpusOverReported = false)), /cpusOverReported/);
    assert.throws(broken((f) => (f.checks["disk-real"].entries[2]!.machine = { cpu: 4, memoryGiB: 16, sameSize: true })), /sameSize/);
    assert.throws(broken((f) => (f.checks["cpu-native"].entries[3]!.result = cpu(1))), /must be null/);
    assert.throws(broken((f) => f.checks["cpu-native"].entries.push(f.checks["cpu-native"].entries[0]!)), /twice/);
    assert.throws(broken((f) => ((f.checks["security-probe"].entries[0]!.result as { vulnerable: object[] }).vulnerable = [{ name: "x", status: "Mitigation: y" }])), /Vulnerable/);
    assert.throws(broken((f) => ((f.arch as Record<string, string>).e2b = "riscv64")), /arch/);
  });
});

describe("rules", () => {
  test("memory outcomes read in plain words", () => {
    const base = parsed().memoryHonesty!;
    const [upstash, e2b] = completed(base);
    assert.match(memoryOutcomeText(upstash!.result), /^Held 6 GiB and wrote 2 GiB$/);
    assert.match(memoryOutcomeText(e2b!.result), /Killed after writing the file by the out-of-memory killer/);
    const failed: MemoryResult = { ...e2b!.result, outcome: { kind: "file-failed", errno: 28, writtenMiB: 900, swapUsedMiB: 0 } };
    assert.match(memoryOutcomeText(failed), /stopped at 900 MiB \(no space left\)/);
  });

  test("held compares the last 3 minutes with the four-core run, so an early drop still shows", () => {
    const shared = completed(parsed().cpuNative!).find((e) => e.provider === "microsandbox-shared")!.result;
    assert.equal(Number(heldShare(shared).toFixed(2)), 0.16);
    const dropped = { ...shared, first3MinOps: shared.last3MinOps, retention: 1 };
    assert.equal(Number(heldShare(dropped).toFixed(2)), 0.16);
  });

  test("uptime says whether the sandbox booted for the create", () => {
    const s = completed(parsed().securityProbe!);
    const pooled = s.find((e) => e.provider === "microsandbox-shared")!.result;
    const boat = s.find((e) => e.provider === "boat")!.result;
    assert.match(uptimeText(pooled), /23.1 h at first command, at least 23 h before the create began: likely a pool or snapshot/);
    assert.match(uptimeText(boat), /3.1 s at first command, at least 2.5 s before the create began/);
    assert.match(uptimeText({ ...boat, bootedBeforeCreateS: -0.8 }), /boot timing undetermined/);
    assert.match(uptimeText({ ...boat, uptimeS: 0.2, createS: 0.4, bootedBeforeCreateS: -0.5 }), /booted during the create/);
    assert.match(uptimeText({ ...boat, uptimeS: 60, bootedBeforeCreateS: 59.9 }), /at least 59 s before/);
    assert.match(uptimeText({ ...boat, isolation: "container", uptimeS: 900_000 }), /host's uptime \(10 days\)/);
    const unreadable: SecurityResult = { ...boat, uptimeS: null };
    assert.equal(uptimeText(unreadable), "Uptime not readable");
  });
});

describe("site-data script", () => {
  const report = (check: string, providers: object[]) => ({ schema: "fairness.v1", check, track: "same-machine", generatedAt: "x", run, providers });

  test("marks gVisor disks not comparable from the probe, and reads each arch", () => {
    const checks: Record<string, unknown> = {
      "security-probe": { run, entries: [{ provider: "modal", result: { isolation: "gvisor", kernel: "Linux 4.4.0 x86_64" } }, { provider: "upstash", result: { isolation: "container", kernel: "Linux 7.0 aarch64" } }] },
      "disk-real": { run, entries: [{ provider: "modal", result: { comparable: true, notComparableWhy: null } }, { provider: "upstash", result: { comparable: true, notComparableWhy: null } }] },
    };
    markGvisorDisk(checks);
    const entries = (checks["disk-real"] as { entries: { provider: string; result: { comparable: boolean; notComparableWhy: string | null } }[] }).entries;
    assert.deepEqual(entries.map((e) => e.result.comparable), [false, true]);
    assert.equal(entries[0]!.result.notComparableWhy, gvisorDiskWhy);
    assert.deepEqual(archFrom(checks), { modal: "x86_64", upstash: "aarch64" });
  });

  test("converts a harness report and keeps no sandbox ids or home paths", () => {
    const { check, data } = checkFromReport(
      report("disk-real", [
        {
          provider: "e2b",
          status: "completed",
          reason: null,
          machine,
          sandboxes: [{ id: "secret-sandbox-id", createS: 1 }],
          result: { ...disk("ext4", true), directory: "/home/leo/work", seqWriteDirect: true, seqReadDirect: true, randWriteDirect: true, randReadDirect: true, raw: { seed: 1 } },
        },
        { provider: "baseten", status: "failed", reason: "Created 0 of 1\n  sandboxes", machine, result: null },
      ]),
    );
    assert.equal(check, "disk-real");
    const text = JSON.stringify(data);
    assert.doesNotMatch(text, /secret-sandbox-id|\/home\/leo|"raw"/);
    assert.match(text, /"directory":"~\/work"/);
    assert.match(text, /Created 0 of 1 sandboxes/);
    const probe = checkFromReport(
      report("security-probe", [
        { provider: "e2b", status: "completed", reason: null, machine, result: { ...security("microvm"), isolation: { kind: "microvm", evidence: ["mounted /tmp/sbx-6f1b0698aa214acf57847da555 by user leo-secret"], insideVm: null }, cpu: { vendor: "x", family: 1, model: 1, modelName: "CPU 0f8fad5b-d9cb-469f-a165-70867728950e", mhz: 1 }, vulnerabilities: [], uptimeAtFirstCommandS: 1, bootedBeforeCreateS: 0 } },
      ]),
    );
    assert.doesNotMatch(JSON.stringify(probe.data), /6f1b0698aa214acf57847da555|0f8fad5b-d9cb/);
    assert.equal(plainReason("word ".repeat(80)).length, 240);
    const scrubbed = plainReason("Create failed for /home/leo/work/x (sandbox sb-01M8604F365C5Q09VVMZWH58H2, attempt 610c6d1847fc, boot 0f8fad5b-d9cb-469f-a165-70867728950e, seed 2654435760): HTTP 400");
    assert.doesNotMatch(scrubbed, /leo|01M8604F|610c6d1847fc|0f8fad5b|2654435760/);
    assert.match(scrubbed, /HTTP 400/);
    assert.throws(() => checkFromReport({ ...report("disk-real", []), track: "default" }), /same-machine/);
  });

  test("a failure on our side is published as not run, never as the provider's", () => {
    const keyRejected = "Created 0 of 1 sandboxes, fewer than the 1 this check needs: Baseten request failed: the credentials are missing or were rejected. Check Baseten and retry.";
    const billing = "Created 0 of 1 sandboxes, fewer than the 1 this check needs: Superserve POST /sandboxes failed (HTTP 402 billing_ineligible).";
    const entries = [
      { provider: "baseten", status: "failed", reason: `${keyRejected} sentinel-x9Q`, machine, sandboxes: [], result: null },
      { provider: "superserve", status: "failed", reason: billing, machine, sandboxes: [], result: null },
      { provider: "daytona", status: "failed", reason: "Created 1 of 10 sandboxes, fewer than the 2 this check needs: Daytona POST /sandbox failed (HTTP 400).", machine, sandboxes: [{ id: "d1", createS: 0.3 }], result: null },
    ];
    const thrown = (f: () => unknown) => {
      try {
        f();
      } catch (err) {
        return (err as Error).message;
      }
      assert.fail("expected a throw");
    };
    const ours = thrown(() => checkFromReport(report("cpu-native", entries)));
    assert.match(ours, /baseten in cpu-native: its reason reads as a problem on our side; mark it --not-run baseten=/);
    assert.doesNotMatch(ours, /sentinel|credentials|Check Baseten/);
    assert.throws(() => checkFromReport(report("cpu-native", entries), new Map([["baseten", "our API key was rejected"]])), /superserve in cpu-native: its reason reads as a problem on our side/);
    assert.throws(() => checkFromReport(report("cpu-native", entries), new Map([["baseten", "x"], ["superserve", "y"], ["daytona", "z"]])), /--not-run daytona: cpu-native.sandboxes lists 1 created, so it ran/);
    assert.throws(() => checkFromReport(report("cpu-native", [{ ...entries[1]!, sandboxes: undefined }]), new Map([["superserve", "x"]])), /--not-run superserve: cpu-native.sandboxes is missing/);
    const notRun = new Map([
      ["baseten", "our API key was rejected"],
      ["superserve", "our account wasn't eligible for billing (HTTP 402)"],
    ]);
    const { data } = checkFromReport(report("cpu-native", entries), notRun);
    assert.deepEqual(
      (data.entries as { provider: string; status: string; reason: string }[]).map((e) => [e.provider, e.status, e.reason]),
      [
        ["baseten", "not-run", "our API key was rejected"],
        ["superserve", "not-run", "our account wasn't eligible for billing (HTTP 402)"],
        ["daytona", "failed", "Created 1 of 10 sandboxes, fewer than the 2 this check needs: Daytona POST /sandbox failed (HTTP 400)."],
      ],
    );
    assert.throws(() => checkFromReport(report("cpu-native", [{ provider: "baseten", status: "completed", reason: null, machine, result: cpu(4e9) }]), notRun), /--not-run baseten: it completed cpu-native/);

    const f = fixture();
    f.checks["cpu-native"].entries = [
      ...f.checks["cpu-native"].entries.filter((e) => e.provider !== "superserve"),
      { provider: "baseten", machine, status: "not-run", reason: "our API key was rejected", result: null },
      { provider: "daytona", machine, status: "failed", reason: "Daytona POST /sandbox failed (HTTP 400).", result: null },
    ] as (typeof f.checks)["cpu-native"]["entries"];
    const d = parseFairness(f);
    const text = renderToStaticMarkup(<FairnessSection data={d} />).replace(/<[^>]+>/g, "");
    assert.ok(text.includes("Baseten: not run (our API key was rejected)."));
    assert.ok(text.includes("Daytona: no result (Daytona POST /sandbox failed (HTTP 400).)."));
    assert.match(text, /Not run: Baseten\. Notes says why\./);
    assert.match(text, /No result for Daytona\. Notes says why\./);
    assert.doesNotMatch(text, /Baseten: no result|No result for Baseten/);
    assert.deepEqual(fairnessData(d).cpuNative?.noResult.find((m) => m.provider === "baseten"), { provider: "baseten", name: "Baseten", status: "not-run", why: "our API key was rejected" });
    for (const out of [fairnessMarkdown(d).join("\n"), fairnessLlms(d)]) {
      assert.match(out, /Baseten: not run \(our API key was rejected\)/);
      assert.match(out, /Daytona: no result/);
      assert.doesNotMatch(out, /Baseten: no result/);
    }
  });

  test("a provider added from its own later run carries that run, and the section and exports name it", () => {
    const later = { id: "cpu-native-later", sdkCommit: "27f304a8c8db", startedAt: "2026-11-24T08:23:48.000Z" };
    const f = fixture();
    const checks = f.checks as unknown as Record<string, unknown>;
    addLaterRun(checks, checkFromReport({ ...report("cpu-native", [{ provider: "maritime", status: "completed", reason: null, machine, result: { ...cpu(4e9), single: { medianOps: 1e9 }, allCore: { medianOps: 4e9 }, sustained: { first3MinOps: 4e9, last3MinOps: 4e9, segments: cpu(4e9).sustained.map((s) => ({ minute: s.minute, opsPerSec: s.opsPerS })) } } }]), run: later }), "later.json");
    assert.throws(() => addLaterRun(checks, checkFromReport({ ...report("cpu-native", [{ provider: "maritime", status: "failed", reason: "x", machine, result: null }]), run: later }), "again.json"), /already in cpu-native/);
    assert.throws(() => addLaterRun({}, checkFromReport({ ...report("cpu-native", []), run: later }), "none.json"), /no --report for cpu-native/);
    const d = parseFairness(f);
    const added = d.cpuNative?.entries.find((e) => e.provider === "maritime");
    assert.deepEqual(added?.run, later);
    assert.ok(d.cpuNative?.entries.every((e) => e.provider === "maritime" || e.run === null));
    const html = renderToStaticMarkup(<FairnessSection data={d} />);
    assert.match(html, /Maritime on Nov 24, 2026 in its own run \(cpu-native-later, SDK commit 27f304a\)/);
    assert.deepEqual(fairnessData(d).cpuNative?.results.find((r) => r.provider === "maritime")?.run, later);
    const own = structuredClone(f);
    Object.assign(own.checks["cpu-native"].entries.at(-1) ?? {}, { run });
    assert.throws(() => parseFairness(own), /run is the check's own/);
  });
});

describe("section", () => {
  const d: FairnessData = parsed();
  const html = renderToStaticMarkup(<FairnessSection data={d} />);

  test("draws a tab per check with results, comparable rows first", () => {
    for (const tab of ["Native CPU", "Held 15 min", "Disk read", "Disk synced writes", "CPUs and memory"]) assert.match(html, new RegExp(tab));
    assert.doesNotMatch(html, /10 at once/);
  });

  test("names every caveat neutrally", () => {
    assert.match(html, /runs on ARM \(aarch64\)/);
    assert.match(html, /asked for 4 vCPU, 16 GiB, its nearest size/);
    assert.match(html, /gVisor/);
    assert.match(html, /Superserve/);
    assert.doesNotMatch(html, /\b(cheat|gaming|fake|lying|dishonest)\b/i);
  });

  test("the isolation table asks every provider the same questions", () => {
    const table = renderToStaticMarkup(<IsolationTable data={d} />);
    for (const name of ["Microsandbox", "Boat", "Modal"]) assert.match(table, new RegExp(name));
    // Mitigation flags show for every provider that has them, not one.
    assert.equal((table.match(/spec_rstack_overflow=off/g) ?? []).length >= 2, true);
    assert.match(table, /not listed by the kernel/);
    assert.doesNotMatch(table, /\b(cheat|gaming|fake|lying)\b/i);
  });
});

describe("exports", () => {
  const d = parsed();

  test("results.json, results.md and llms.txt carry the checks", () => {
    const json = fairnessData(d);
    assert.equal(json.cpuNative?.results[0]?.provider, "upstash");
    assert.equal(json.cpuNative?.results[0]?.arch, "aarch64");
    assert.equal(json.diskReal?.results.at(-1)?.provider, "modal");
    assert.deepEqual(json.cpuNative?.noResult.map((m) => m.provider), ["superserve"]);
    const md = fairnessMarkdown(d).join("\n");
    assert.match(md, /# Like-for-like checks/);
    assert.match(md, /\| Upstash Box \(ARM\) \|/);
    assert.match(md, /no: the sandbox runs under gVisor/);
    const llms = fairnessLlms(d);
    assert.match(llms, /## Like-for-like checks/);
    assert.match(llms, /`likeForLike` in results.json/);
  });

  test("the live exports include the section exactly when the file has results", () => {
    const has = hasFairness(fairness);
    assert.equal("likeForLike" in agentData(), has);
    assert.equal(agentMarkdown().includes("# Like-for-like checks"), has);
    assert.equal(llmsTxt().includes("## Like-for-like checks"), has);
  });
});

describe("state survival and memory pressure", () => {
  const d = parsed();
  const report = (check: string, providers: object[]) => ({ schema: "fairness.v1", check, track: "same-machine", generatedAt: "x", run, providers });
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
  const broken = (change: (f: ReturnType<typeof fixture>) => void) => {
    const f = fixture();
    change(f);
    return () => parseFairness(f);
  };
  const stateAt = (f: ReturnType<typeof fixture>, i: number) => f.checks["state-survival"].entries[i]!.result as unknown as Record<string, Record<string, unknown>>;
  const pressureAt = (f: ReturnType<typeof fixture>, i: number) => f.checks["memory-pressure"].entries[i]!.result as unknown as Record<string, unknown>;

  test("both checks parse, and contradictions stop the build", () => {
    assert.equal(completed(d.stateSurvival).length, 6);
    assert.equal(completed(d.memoryPressure).length, 4);
    assert.throws(broken((f) => (stateAt(f, 0).restart!.medianMs = 999)), /not the median/);
    assert.throws(broken((f) => (stateAt(f, 0).restart!.samplesMs = [])), /no restart was timed/);
    assert.throws(broken((f) => (stateAt(f, 4).suspend!.reason = null)), /must say why the verdict is inconclusive/);
    assert.throws(broken((f) => (stateAt(f, 0).suspend!.holdMs = 30_000)), /60000/);
    assert.throws(broken((f) => (stateAt(f, 1).suspend!.coldServeMs = null)), /started again/);
    assert.throws(broken((f) => (stateAt(f, 0).suspend!.verdict = "survived")), /verdict/);
    assert.throws(broken((f) => (pressureAt(f, 0).targetMiB = 16384)), /1.5/);
    assert.throws(broken((f) => ((pressureAt(f, 0).reached as { fraction: number }).fraction = 0.5)), /fraction/);
    assert.throws(broken((f) => (pressureAt(f, 1).scope = "process")), /must be sandbox for sandbox-lost/);
    assert.throws(broken((f) => (f.checks["memory-pressure"].entries[3]!.machine = machine)), /advertises 16384 MiB, not its machine's 8 GiB/);
    assert.throws(broken((f) => (pressureAt(f, 0).outcome = { kind: "reached-target" })), /whole target/);
    assert.throws(broken((f) => (f.checks["memory-pressure"].entries[0]!.provider = "acme")), /not a known provider: acme/);
  });

  test("an inconclusive or failed pause is no verdict, never the provider's failure", () => {
    const by = (id: string) => completed(d.stateSurvival).find((e) => e.provider === id)!.result;
    assert.equal(suspendText(by("e2b")), "Memory and processes intact, frozen during the pause");
    assert.equal(suspendText(by("upstash")), "Files kept, running processes gone");
    assert.equal(suspendText(by("tenki")), "Memory and processes intact, frozen during the pause");
    assert.equal(verdictNote(by("tenki")), "the boot id changed, but the original server kept its memory and the same worker came back", "the harness's words name what was checked");
    assert.equal(verdictNote(by("freestyle")), null, "an inconclusive reason is no verdict, not a note");
    assert.match(suspendText(by("daytona")), /^Not tested: our SDK adapter has no pause/);
    assert.equal(suspendText(by("freestyle")), "No verdict: no heartbeat count across the hold");
    assert.equal(suspendText(by("archil")), "No verdict: the resume didn't complete (resume timed out after 300 s)");
    for (const id of ["freestyle", "archil", "daytona"]) assert.equal(hasVerdict(by(id)), false);
    assert.equal(servingText(by("e2b")), "450 ms");
    assert.equal(servingText(by("upstash")), "about 220 ms, started again");
    assert.equal(servingText(by("daytona")), null);
  });

  test("a last-poll figure reads as at least, a logged one as exact", () => {
    const by = (id: string) => completed(d.memoryPressure).find((e) => e.provider === id)!.result;
    assert.equal(reachedText(by("e2b")), "7.6 GiB (95% of 8 GiB)");
    assert.equal(reachedText(by("modal")), "at least 640 MiB (7% of 8 GiB)");
    assert.equal(pressureOutcomeText(by("freestyle")), "No verdict: the hog and its supervisor are gone with no status");
    assert.equal(scopeText(by("freestyle")), "Not determined");
    assert.match(pressureOutcomeText(by("modal")), /provider reported it gone/);
    assert.match(pressureOutcomeText(by("e2b")), /killed \(SIGKILL\)/);
    assert.equal(reachedText(by("freestyle")), "at least 7.4 GiB (92% of 8 GiB)", "7616 MiB is 7.44 GiB and 92.97%, so the bound rounds down");
    const f = fixture();
    (pressureAt(f, 2).reached as object) = { evidence: "last-poll", mib: 6848, fraction: 6848 / 8192 };
    assert.equal(reachedText(completed(parseFairness(f).memoryPressure).find((e) => e.provider === "freestyle")!.result), "at least 6.6 GiB (83% of 8 GiB)");
  });

  test("what the hog took down is judged from one canary, and a lost sandbox names no cause", () => {
    const by = (id: string) => completed(d.memoryPressure).find((e) => e.provider === id)!.result;
    assert.equal(scopeText(by("e2b")), "The canary process stayed alive");
    assert.equal(scopeText(by("modal")), "The provider reported the sandbox gone; the cause isn't known");
    const t = text(renderToStaticMarkup(<FairnessSection data={d} />));
    assert.doesNotMatch(t, /the rest kept running/);
    assert.match(t, /Judged from one canary process, not every process in the sandbox/);
  });

  test("a refused allocation with the canary alive never reads as a kill", () => {
    const f = fixture();
    pressureAt(f, 0).outcome = { kind: "refused", reason: "malloc failed" };
    const refused = completed(parseFairness(f).memoryPressure).find((e) => e.provider === "e2b")!.result;
    assert.equal(refused.scope, "process");
    assert.equal(pressureOutcomeText(refused), "The allocation was refused (malloc failed)");
    assert.equal(scopeText(refused), "The canary process stayed alive");
    const all = text(renderToStaticMarkup(<FairnessSection data={parseFairness(f)} />)) + fairnessMarkdown(parseFairness(f)).join("\n") + fairnessLlms(parseFairness(f));
    assert.doesNotMatch(all, /hog was killed/i, "a refusal never reads as a kill");
  });

  test("a harness \"no answer for N ms\" reads in minutes, or seconds under 90 s", () => {
    assert.equal(readableReason("no answer for 242146 ms"), "the sandbox didn't answer for about 4 min");
    assert.equal(readableReason("no answer for 45000 ms"), "the sandbox didn't answer for about 45 s");
    assert.equal(readableReason("no answer for 89400 ms"), "the sandbox didn't answer for about 89 s");
    assert.equal(readableReason("the hog and its supervisor are gone with no status"), "the hog and its supervisor are gone with no status");
    const f = fixture();
    (f.checks["memory-pressure"].entries[2]!.result as unknown as { outcome: object }).outcome = { kind: "inconclusive", reason: "no answer for 242146 ms" };
    const freestyle = completed(parseFairness(f).memoryPressure).find((e) => e.provider === "freestyle")!.result;
    assert.equal(pressureOutcomeText(freestyle), "No verdict: the sandbox didn't answer for about 4 min");
  });

  test("the site-data script keeps only the figures the page uses, scrubbed", () => {
    const raw = {
      runtime: "node",
      workdir: "/home/leo/sandbox/attempt-610c6d1847fc",
      fileMiB: 16,
      setupMs: 900,
      restart: { samplesMs: [130, 160, 117], medianMs: 130, failures: 0, startsOnly: 0 },
      suspend: { ...measured("inconclusive", { reason: "pid file /home/leo/x unreadable" }), filesystem: true, worker: { same: true }, server: { answered: true } },
      stopStart: { kind: "not-run", reason: "no portable call" },
    };
    const { check, data } = checkFromReport(report("state-survival", [{ provider: "e2b", status: "completed", reason: null, machine, sandboxes: [{ id: "sb-01M8604F365C5Q09VVMZWH58H2" }], result: raw }]));
    assert.equal(check, "state-survival");
    const out = JSON.stringify(data);
    assert.doesNotMatch(out, /\/home\/leo|610c6d1847fc|01M8604F|workdir|worker|stopStart|setupMs/);
    assert.match(out, /pid file <path> unreadable/);
    const hog = {
      runtime: "node",
      limits: { memTotalGiB: 7.8, memLimitGiB: null, swapTotalGiB: 4, overcommit: 0 },
      advertisedMiB: 8192,
      targetMiB: 12288,
      reachedMiB: 640,
      reachedEvidence: "last-poll",
      reachedFraction: 0.078,
      progress: [{ mib: 512, ms: 900 }],
      outcome: { kind: "sandbox-lost", detail: "modal:native-exact-get: terminal" },
      scope: "sandbox",
      usableAfter: false,
      health: { answered: false },
      maxPollGapMs: 17982,
    };
    const mem = checkFromReport(report("memory-pressure", [{ provider: "modal", status: "completed", reason: null, machine, result: hog }]));
    assert.deepEqual((mem.data.entries as { result: unknown }[])[0]!.result, {
      advertisedMiB: 8192,
      targetMiB: 12288,
      reached: { evidence: "last-poll", mib: 640, fraction: 0.078 },
      outcome: { kind: "sandbox-lost" },
      scope: "sandbox",
      usableAfter: false,
      swapTotalGiB: 4,
    });
    assert.throws(() => checkFromReport({ ...report("memory-pressure", []), track: "default" }), /same-machine/);
  });

  test("the section draws a pause table, a restart chart lowest first and a memory table", () => {
    const html = renderToStaticMarkup(<FairnessSection data={d} />);
    const t = text(html);
    for (const s of ["Survives a pause", "Restart speed", "Memory runs out", "Survives a pause with memory intact", "How fast a killed process restarts", "What happens when memory runs out"]) assert.ok(t.includes(s), s);
    assert.ok(t.includes("No verdict: no heartbeat count across the hold"));
    assert.ok(t.includes("at least 640 MiB (7% of 8 GiB)"));
    assert.ok(t.includes("16.3 GiB (102% of 16 GiB), with 1 GiB swap"));
    assert.ok(t.includes("No result for Beam"));
    assert.match(t, /Luxor\s*: the boot id changed, but the original server kept its memory and the same worker came back\./);
    assert.doesNotMatch(t, /original processes kept their memory/);
    assert.doesNotMatch(t, /New boot ID, yet/);
    assert.doesNotMatch(t, /Freestyle: failed|Archil: failed|\b(cheat|gaming|fake|lying)\b/i);
    const restart = html.slice(html.indexOf("How fast a killed process restarts"));
    const order = ["Archil", "Upstash Box", "Luxor", "Daytona", "E2B", "Freestyle"].map((n) => restart.indexOf(`>${n}<`));
    assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > (order[i - 1] ?? 0))), `restart columns lowest first: ${order.join(",")}`);
  });

  test("the C-build ARM note shows only on the charts that ran the C build", () => {
    const html = renderToStaticMarkup(<FairnessSection data={d} />);
    const at = html.indexOf("Survives a pause with memory intact");
    assert.ok(at > 0);
    assert.match(html.slice(0, at), /runs on ARM \(aarch64\)/);
    assert.doesNotMatch(html.slice(at), /runs on ARM \(aarch64\)|ARM build of the same C source/);
  });

  test("the restart chart counts timed restarts out of attempts, and the pause note splits server and worker", () => {
    const f = fixture();
    stateAt(f, 0).restart = { samplesMs: [130, 160, 117], medianMs: 130, failures: 2, startsOnly: 0 };
    const t = text(renderToStaticMarkup(<FairnessSection data={parseFairness(f)} />));
    assert.match(t, /5 attempts · Median milliseconds of the timed restarts/);
    assert.match(t, /3 of 5 timed/);
    assert.doesNotMatch(t, /5 of 5 timed/, "only a bar with fewer timed restarts is tagged");
    assert.match(t, /the server's process ID, start time, token and memory digest are checked; and, separately, the worker's process ID, start time and heartbeat/);
    assert.doesNotMatch(t, /each process's ID, start time, token and memory digest/);
  });

  test("not-run providers are added per check, and only beside a machine another check names", () => {
    const checks = { "security-probe": { run, entries: [{ provider: "boat", machine, status: "completed", reason: null, result: {} }] }, "state-survival": { run, entries: [] } };
    addNotRun(checks, { check: "state-survival", provider: "boat", why: "our Boat account was busy with another benchmark run" });
    assert.deepEqual(checks["state-survival"].entries, [{ provider: "boat", machine, status: "not-run", reason: "our Boat account was busy with another benchmark run", result: null }]);
    assert.throws(() => addNotRun(checks, { check: "state-survival", provider: "boat", why: "x" }), /already in state-survival/);
    assert.throws(() => addNotRun(checks, { check: "memory-pressure", provider: "boat", why: "x" }), /no --report for memory-pressure/);
    assert.throws(() => addNotRun(checks, { check: "state-survival", provider: "acme", why: "x" }), /no other check names its machine/);
    const scrubbed = { "security-probe": checks["security-probe"], "memory-pressure": { run, entries: [] as object[] } };
    addNotRun(scrubbed, { check: "memory-pressure", provider: "boat", why: "key at /home/leo/.config/boat/key.json   was\n rejected" });
    assert.equal((scrubbed["memory-pressure"].entries[0] as { reason: string }).reason, "key at <path> was rejected", "the reason is scrubbed like every other");
    const f = fixture();
    f.checks["memory-pressure"].entries.push({ provider: "microsandbox-shared", machine, status: "not-run", reason: "our Boat account was busy with another benchmark run", result: null } as never);
    const t = text(renderToStaticMarkup(<FairnessSection data={parseFairness(f)} />));
    assert.match(t, /Microsandbox Shared\s*: not run \(our Boat account was busy with another benchmark run\)/);
    assert.doesNotMatch(t, /Microsandbox Shared\s*: no result/);
  });

  test("results.json, results.md and llms.txt carry both checks", () => {
    const json = fairnessData(d);
    assert.equal(json.stateSurvival?.results.find((r) => r.provider === "freestyle")?.summary, "No verdict: no heartbeat count across the hold");
    assert.equal(json.memoryPressure?.results.find((r) => r.provider === "modal")?.held, "at least 640 MiB (7% of 8 GiB)");
    assert.deepEqual(json.stateSurvival?.noResult.map((m) => m.provider), ["beam"]);
    const md = fairnessMarkdown(d).join("\n");
    assert.match(md, /## Survives a pause with memory intact/);
    assert.match(md, /\| Upstash Box \| Files kept, running processes gone \| about 220 ms, started again \| 88 ms \|/);
    assert.match(md, /## What happens when memory runs out/);
    const llms = fairnessLlms(d);
    assert.match(llms, /Restart after a kill \(median, lowest first\):\n1\. Archil: 59 ms/);
    assert.match(llms, /Survives a pause, Beam: no result/);
    for (const out of [md, llms, JSON.stringify(json)]) {
      assert.match(out, /the pause ran on 5 providers \(our SDK adapter has no pause for 1 more\), restart speed on 6 and memory pressure on 4/);
      assert.match(out, /A provider listed for a check without a result is in that check's `noResult`, with why; providers not listed for a check weren't run in it/);
      assert.doesNotMatch(out, /every provider's same-machine sandbox|each provider's same-machine sandbox|the rest are listed/);
    }
    assert.match(md + llms + JSON.stringify(json), /both processes confirmed gone with the file intact, where a changed boot ID alone is not enough/);
    assert.doesNotMatch(md + llms + JSON.stringify(json), /processes gone or a new boot ID/);
  });
});

describe("Docker and services", () => {
  const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length === 0 ? null : s.length % 2 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
  };
  const svcPath = (upS: number[], extra: object = {}) => {
    const m = median(upS);
    return { attempts: 3, green: upS.length, upS, medianUpS: m, medianToGreenS: m === null ? null : m + 6, medianDaemonS: null, medianPullS: null, failures: [], ...extra };
  };
  const composePath = (upS: number[], extra: object = {}) => svcPath(upS, { medianDaemonS: upS.length ? 5 : null, medianPullS: upS.length ? 6 : null, ...extra });
  const unshare = "failed to register layer: unshare: operation not permitted";
  const pullFailed = [1, 2, 3].map((attempt) => ({ attempt, stage: "image-pull", reason: "image-pull exited 1", detail: unshare }));
  const svc = (isolation: string, docker: object | null, compose: object, native: object, runtime: string | null = null) => ({ runtime, isolation, docker, compose, native });
  const staticDocker = (config: string) => ({ method: "static-rootful", config, started: 3 });
  const servicesData = () => ({
    run: { id: "svc", sdkCommit: "ee24ded0000000", startedAt: "2026-11-27T00:25:19.628Z" },
    entries: [
      { provider: "e2b", machine, status: "completed", reason: null, result: svc("vm", staticDocker("default"), composePath([14, 17.3, 30.6]), svcPath([3.7, 3.6, 3.7])) },
      { provider: "boxd", machine: big, status: "completed", reason: null, result: svc("container", { method: "preinstalled-running", config: "as-found", started: 3 }, composePath([8.4, 8.7, 8.4]), svcPath([5.6, 4.8, 4])) },
      { provider: "daytona", machine, status: "completed", reason: null, result: svc("container", staticDocker("vfs"), composePath([45.8, 37.4, 49.1], { medianDaemonS: 17.1, medianPullS: 24 }), svcPath([4.5, 2.9, 3.5])) },
      { provider: "beam", machine, status: "completed", reason: null, result: svc("gvisor", staticDocker("no-bridge-vfs"), composePath([], { failures: pullFailed }), svcPath([4.8, 3.8, 3.9])) },
      { provider: "modal", machine, status: "completed", reason: null, result: svc("vm", staticDocker("no-iptables"), composePath([10.5, 10.7, 10.4]), svcPath([7.3, 3.3, 2.2]), "vm") },
      { provider: "upstash", machine, status: "not-run", reason: "our pinned test artifacts are x86_64 only, and its sandbox is aarch64", result: null },
    ],
  });
  const withServices = (change: (s: ReturnType<typeof servicesData>) => void = () => {}) => {
    const f = fixture();
    const s = servicesData();
    change(s);
    (f.checks as Record<string, unknown>).services = s;
    return f;
  };
  const d = parseFairness(withServices());
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
  const at = (s: ReturnType<typeof servicesData>, i: number) => s.entries[i]!.result as unknown as Record<string, Record<string, unknown>>;

  test("the committed file's services check parses, with Upstash not run on our side and Beam failed at the image pull", () => {
    const real = fairness.services;
    if (!real) throw new Error("the committed file has no services check");
    assert.equal(completed(real).length, 14);
    const entryOf = new Map(real.entries.map((x) => [x.provider as string, x]));
    for (const id of ["upstash", "upstash-ephemeral"]) {
      const e = entryOf.get(id);
      assert.equal(e?.status, "not-run", id);
      assert.match(e?.reason ?? "", /^our pinned test artifacts are x86_64 only/);
    }
    const beam = completed(real).find((e) => e.provider === "beam")!.result;
    assert.equal(beam.isolation, "gvisor");
    assert.equal(beam.compose.green, 0);
    assert.deepEqual([...new Set(beam.compose.failures.map((f) => `${f.stage}: ${f.detail}`))], [`image-pull: ${unshare}`]);
    assert.equal(beam.native.green, 3);
    assert.deepEqual(servicesRanked(real, "compose").slice(0, 2).map((e) => e.provider), ["tesser", "instabox"]);
    assert.deepEqual(servicesRanked(real, "native").slice(0, 2).map((e) => e.provider), ["tesser", "daytona"]);
    assert.ok(!servicesRanked(real, "compose").some((e) => e.provider === "beam"));
    assert.ok(servicesRanked(real, "native").some((e) => e.provider === "beam"));
    assert.doesNotMatch(JSON.stringify(real), /\/home|\/var\/|attemptId|runId|evo-|bx_|controlPlane|sha256/);
  });

  test("contradictions stop the build", () => {
    assert.throws(() => parseFairness(withServices((s) => (at(s, 0).compose!.medianUpS = 9))), /not the median of upS/);
    assert.throws(() => parseFairness(withServices((s) => (at(s, 0).native!.upS = [3]))), /one time per green attempt/);
    assert.throws(() => parseFairness(withServices((s) => (at(s, 3).compose!.failures = []))), /every attempt that didn't go green/);
    assert.throws(() => parseFairness(withServices((s) => ((at(s, 0) as Record<string, unknown>).runtime = "vm"))), /only Modal has a runtime/);
    assert.throws(() => parseFairness(withServices((s) => ((at(s, 0) as Record<string, unknown>).docker = { method: "static-rootful", config: "default", started: 2 }))), /can't exceed the attempts whose daemon started/);
    assert.throws(() => parseFairness(withServices((s) => ((at(s, 1) as Record<string, unknown>).docker = { method: "preinstalled-running", config: "default", started: 3 }))), /as-found exactly/);
    assert.throws(() => parseFairness(withServices((s) => (at(s, 0).native!.medianPullS = 2))), /no daemon or image pull without Docker/);
  });

  test("the two ways are ranked apart, and a provider with no green attempt sits off that chart only", () => {
    assert.deepEqual(servicesRanked(d.services, "compose").map((e) => e.provider), ["boxd", "modal", "e2b", "daytona"]);
    assert.deepEqual(servicesRanked(d.services, "native").map((e) => e.provider), ["modal", "daytona", "e2b", "beam", "boxd"]);
    const html = renderToStaticMarkup(<FairnessSection data={d} />);
    const from = html.indexOf("Docker Compose: Postgres and Redis up");
    const between = html.indexOf("Without Docker: Postgres and Redis up");
    const table = html.indexOf("How Docker ran");
    assert.ok(from > 0 && between > from && table > between);
    const composeChart = html.slice(from, html.indexOf("No green attempt with Docker", from));
    const order = ["boxd", "Modal", "E2B", "Daytona"].map((n) => composeChart.indexOf(`>${n}<`));
    assert.ok(order.every((x, i) => x > 0 && (i === 0 || x > (order[i - 1] ?? 0))), `compose lowest first: ${order.join(",")}`);
    assert.doesNotMatch(composeChart, />Beam</);
    const nativeChart = html.slice(between, table);
    const nativeOrder = ["Modal", "Daytona", "E2B", "Beam", "boxd"].map((n) => nativeChart.indexOf(`>${n}<`));
    assert.ok(nativeOrder.every((x, i) => x > 0 && (i === 0 || x > (nativeOrder[i - 1] ?? 0))), `no-Docker lowest first: ${nativeOrder.join(",")}`);
    const t = text(html);
    assert.match(t, /No green attempt with Docker: Beam/);
    assert.doesNotMatch(t, /No green attempt without Docker/);
  });

  test("the page says how Docker ran, and words each limit as it was", () => {
    const html = renderToStaticMarkup(<FairnessSection data={d} />);
    const t = text(html.slice(html.indexOf("Docker Compose: Postgres and Redis up")));
    const by = (id: string) => completed(d.services).find((e) => e.provider === id)!.result;
    assert.equal(dockerStartText(by("boxd")), "The provider's Docker, already running in the sandbox");
    assert.equal(dockerStartText(by("e2b")), "Our static Docker, started as root");
    assert.equal(dockerStartText(by("beam")), "Our static Docker, started as root, no bridge network, iptables off, vfs storage");
    assert.match(t, /Upstash Box\s*: not run \(our pinned test artifacts are x86_64 only, and its sandbox is aarch64\)/);
    assert.match(t, /Not run: Upstash Box/);
    assert.doesNotMatch(t, /Upstash Box\s*: (no result|failed)/);
    assert.match(t, /Beam\s*: with Docker, failed at the image pull in 3 of 3: “failed to register layer: unshare: operation not permitted”/);
    assert.match(t, /Daytona\s*: Docker needed vfs storage, the fallback our harness uses when a daemon can't use overlay storage; vfs copies every image layer in full, so of its 45\.8 s with Docker, getting a daemon took 17\.1 s and the image pull 24\.0 s \(medians\)\./);
    assert.match(t, /Modal\s*: ran on Modal's VM runtime \(runtime=vm\), the only Modal runtime that runs Docker/);
    assert.match(t, /downloads Docker itself only when no daemon was already running there/);
    assert.match(t, /the flags used by the daemon that answered/);
    assert.doesNotMatch(t, /downloads Docker and its images|flags the daemon needed/);
    assert.match(t, /boxd\s*: asked for 4 vCPU, 16 GiB/);
    assert.doesNotMatch(t, /runs on ARM/);
  });

  test("results.json, results.md and llms.txt carry the check, rankings apart", () => {
    const json = fairnessData(d);
    assert.deepEqual(json.services?.rankings.compose?.map((r) => r.provider), ["boxd", "modal", "e2b", "daytona"]);
    assert.deepEqual(json.services?.rankings.native?.map((r) => r.provider), ["modal", "daytona", "e2b", "beam", "boxd"]);
    assert.deepEqual(json.services?.noResult.map((m) => [m.provider, m.status]), [["upstash", "not-run"]]);
    assert.equal(json.services?.results.find((r) => r.provider === "beam")?.compose.failures[0]?.detail, unshare);
    const md = fairnessMarkdown(d).join("\n");
    assert.match(md, /## Docker and services inside the sandbox/);
    assert.match(md, /\| Beam \| gVisor \| Our static Docker, started as root, no bridge network, iptables off, vfs storage \| 0 of 3 \| – \| 3 of 3 \| 3\.9 s \|/);
    const llms = fairnessLlms(d);
    assert.match(llms, /Postgres and Redis up with Docker Compose \(median, lowest first; ranked apart from the no-Docker list\):\n1\. boxd: 8\.4 s\n2\. Modal: 10\.5 s/);
    assert.match(llms, /Postgres and Redis up without Docker \(median, lowest first\):\n1\. Modal: 3\.3 s/);
    assert.match(llms, /- Docker and services, Upstash Box: not run \(our pinned test artifacts are x86_64 only, and its sandbox is aarch64\)/);
    assert.match(fairnessAbout(d), /Eight checks/);
    assert.match(fairnessAbout(d), /memory pressure on 4 and Docker and services on 5/);
  });

  describe("site-data script", () => {
    const sample = (servicesUpS: number, i: number) => ({ runId: "svc", attempt: i + 1, attemptId: `a-${i}`, servicesUpS });
    const path = (status: string, ups: number[], extra: object = {}) => {
      const m = median(ups);
      return { status, unsupportedReason: null, attempts: 3, green: ups.length, failures: [], unsupported: [], cleanupUnconfirmed: [], samples: ups.map(sample), medians: { servicesUpS: m, readyToGreenS: m === null ? null : m + 6, daemonReadyS: m === null ? null : 5, imagePullS: m === null ? null : 6 }, ...extra };
    };
    const arm = "no pinned artifacts for aarch64: Node 22.23.5, the no-Docker bundle (Postgres 16, Redis 7) and Docker's static binaries are pinned for x86_64 only, so neither path can run here";
    const capability = (isolation: string, arch: string, dockerMethods: object[]) => ({ isolation: [{ value: isolation, count: 6 }], arch, dockerMethods });
    const beamFailures = [1, 2, 3].map((attempt) => ({ runId: "svc", attempt, attemptId: `beam-compose-${attempt}`, stage: "image-pull", reason: "image-pull exited 1" }));
    const summary = (change: (s: Record<string, unknown> & { providers: Record<string, unknown>[] }) => void = () => {}) => {
      const s = {
        schema: 1,
        runs: [{ id: "svc", sdkCommit: "ee24ded0000000", startedAt: "2026-11-27T00:25:19.628Z", location: "evo-1", settings: { modal: "runtime=vm" }, artifacts: { node: "c54118104acc524633b5abe106bbf44a" } }],
        tracks: ["same-machine"],
        fixture: { name: "services-api", postgres: "16.16", redis: "7.4.12", tests: 9 },
        partial: null,
        notRun: [],
        providers: [
          { provider: "e2b", track: "same-machine", settings: "", capability: capability("VM (kvm)", "x86_64", [{ value: "static-rootful/default", count: 3 }]), compose: path("measured", [14, 17.3, 30.6]), native: path("measured", [3.7, 3.6, 3.7]) },
          { provider: "beam", track: "same-machine", settings: "", capability: capability("gVisor", "x86_64", [{ value: "static-rootful/no-bridge-vfs", count: 3 }]), compose: path("failed", [], { failures: beamFailures }), native: path("measured", [4.8, 3.8, 3.9]) },
          { provider: "upstash", track: "same-machine", settings: "", capability: capability("container (dockerenv)", "aarch64", []), compose: path("unsupported", [], { unsupportedReason: arm }), native: path("unsupported", [], { unsupportedReason: arm }) },
        ],
        rankings: { compose: [{ track: "same-machine", entries: [{ provider: "e2b" }] }], native: [{ track: "same-machine", entries: [{ provider: "e2b" }, { provider: "beam" }] }] },
      };
      change(s);
      return s;
    };
    const attempts = [1, 2, 3].map((n) => ({ runId: "svc", attemptId: `beam-compose-${n}`, sandboxIds: ["bx_t7rs43jb"], outcome: { kind: "failed", stage: "image-pull", detail: ` Image postgres:16@sha256:3950ad7c3148ca2175ef1b6c36c9efbf78957ae8fbe8b3a5d7c35af50500382f Pulling \nfailed to register layer: unshare: operation not permitted in /home/leo/.cache/x\n` } }));
    const machines = new Map<string, unknown>([["e2b", machine], ["beam", machine], ["upstash", machine], ["modal", machine]]);

    test("converts the summary: our missing ARM artifacts are not run, a failure quotes its last line scrubbed, and nothing private stays", () => {
      const data = servicesCheck(summary(), attempts, machines);
      const entries = data.entries as { provider: string; status: string; reason: string | null; result: { compose: { failures: { detail: string }[] } } | null }[];
      assert.deepEqual(entries.find((e) => e.provider === "upstash"), { provider: "upstash", machine, status: "not-run", reason: "our pinned test artifacts are x86_64 only, and its sandbox is aarch64", result: null });
      assert.equal(entries.find((e) => e.provider === "beam")?.result?.compose.failures[0]?.detail, "failed to register layer: unshare: operation not permitted in <path>");
      assert.doesNotMatch(JSON.stringify(data), /evo-1|bx_|attemptId|runId|location|sha256|\/home/);
      const f = fixture();
      (f.checks as Record<string, unknown>).services = data;
      const parsedServices = parseFairness(f).services;
      assert.equal(completed(parsedServices).length, 2);
      assert.equal(completed(parsedServices).find((e) => e.provider === "beam")?.result.docker?.config, "no-bridge-vfs");
    });

    test("a failure line keeps no Compose project name or harness path", () => {
      const leaky = attempts.map((a) => ({ ...a, outcome: { ...a.outcome, detail: "Pulling\nfailed to mount /var/lib/sbx-docker/tools-c5 for project sbx-beam-compose-1-8e6aa2 (sbx-sa5zhe4m3by3bcsa)\n" } }));
      const data = servicesCheck(summary(), leaky, machines);
      const beam = (data.entries as { provider: string; result: { compose: { failures: { detail: string }[] } } | null }[]).find((e) => e.provider === "beam");
      assert.equal(beam?.result?.compose.failures[0]?.detail, "failed to mount <path> for project <name> (<name>)");
      assert.doesNotMatch(JSON.stringify(data), /sbx-|\/var\/lib|8e6aa2|sa5zhe4m/);
    });

    test("refuses what the page has no words for, and a failure it can't quote", () => {
      assert.throws(() => servicesCheck(summary(), [], machines), /pass --services-attempts/);
      assert.throws(() => servicesCheck(summary((s) => (s.providers[0]!.settings = "runtime=gvisor")), attempts, machines), /no wording on the page/);
      assert.throws(() => servicesCheck(summary((s) => (s.providers[0]!.compose = path("unsupported", [], { unsupportedReason: "no daemon" }))), attempts, machines), /unsupported row other than our missing/);
      assert.throws(() => servicesCheck(summary((s) => ((s.rankings as { native: { entries: object[] }[] }).native[0]!.entries.reverse())), attempts, machines), /isn't the medians' order/);
      assert.throws(() => servicesCheck(summary(), attempts, new Map([["e2b", machine]])), /no other check names its machine/);
      assert.throws(() => servicesCheck(summary((s) => (s.fixture = { name: "services-api", postgres: "17.1", redis: "7.4.12", tests: 9 })), attempts, machines), /Postgres 16/);
    });
  });
});
