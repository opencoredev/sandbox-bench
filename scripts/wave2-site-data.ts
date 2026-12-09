/**
 * Builds `src/data/wave2-benchmarks.json` from the live Wave-2 benchmark runs.
 * Never edit the JSON by hand: update the inputs or wording here and rerun:
 *
 *   bun scripts/wave2-site-data.ts
 *   bun scripts/wave2-site-data.ts --dir /path/to/wave2-live-results --out src/data/wave2-benchmarks.json
 *
 * Reads all 5 live result sources:
 * 1. burst-scale/combined-summary.json (+ 100-vercel / 1000-vercel if ran)
 * 2. worktree-typecheck/summary.json
 * 3. browser-playwright/combined/summary.json
 * 4. fullstack-db/summary-extended.json
 * 5. tesser-blacksmith/tesser/{burst-scale,worktree-typecheck,browser-playwright,fullstack-db}
 *
 * Only registered ProviderIds from src/lib/providers.ts are emitted. Unregistered
 * providers (such as blacksmith or styne) are skipped automatically.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { isProviderId } from "../src/lib/providers";
import type { ProviderId } from "../src/lib/providers";
import { SCHEMA, parseWave2 } from "../src/lib/wave2";
import type {
  BrowserRow,
  BurstPartialKind,
  BurstRow,
  FullstackDbRow,
  NotRunProvider,
  Wave2Data,
  WorktreePhaseA,
  WorktreePhaseB,
  WorktreeRow,
} from "../src/lib/wave2";

type Json = Record<string, unknown>;

const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v: unknown, what: string): Json => {
  if (!isObj(v)) throw new Error(`${what} must be an object`);
  return v;
};
const arr = (v: unknown, what: string): readonly unknown[] => {
  if (!Array.isArray(v)) throw new Error(`${what} must be an array`);
  return v;
};
const num = (v: unknown, what: string): number => {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${what} must be a finite number`);
  return v;
};
const optNum = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const optStr = (v: unknown): string | null => (typeof v === "string" && v.trim().length > 0 ? v.trim() : null);
const round = (v: number, digits = 1) => Number(v.toFixed(digits));

const DEFAULT_DIR = "/home/leo/.t3/scratch/wave2-live-results";
const DEFAULT_OUT = "src/data/wave2-benchmarks.json";

function parseArgs() {
  let dir = DEFAULT_DIR;
  let out = DEFAULT_OUT;
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (value === undefined) throw new Error(`${flag} needs a value`);
    if (flag === "--dir") dir = value;
    else if (flag === "--out") out = value;
    else throw new Error(`unknown flag ${flag}`);
  }
  return { dir, out };
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

// ---------------------------------------------------------------------------
// Public-safe notes (plain, neutral prose matching the site's voice, no raw traces or em dashes).

function classifyBurstPartial(r: {
  requested: number;
  ready: number;
  survived: number;
  quotaLimited: number;
  infraFailed: number;
  timedOut: number;
}): BurstPartialKind {
  if (r.survived === r.requested) return "full";
  if (r.quotaLimited > 0) return "quota";
  if (r.ready === r.requested && r.survived < r.ready) return "survival";
  if (r.timedOut > 0 && r.timedOut >= r.infraFailed) return "timeout";
  return "infra";
}

function burstNote(
  provider: ProviderId,
  requested: 100 | 1000,
  r: {
    created: number;
    ready: number;
    survived: number;
    quotaLimited: number;
    infraFailed: number;
    timedOut: number;
    skippedSlots: number;
    liveAtFirstQuota: number | null;
    blockerSummary: string | null;
  },
): string | null {
  if (r.survived === requested) return null;
  const summary = r.blockerSummary ?? "";
  if (requested === 100) {
    if (provider === "e2b") return "1 of 100 creates hit HTTP 429 rate limiting (first refusal at 79 live); 99 of 100 ready and survived.";
    if (provider === "tenki") return "1 of 100 creates returned QuotaExceededError; 99 of 100 ready and survived.";
    if (provider === "baseten") return "99 of 100 ready and survived; 1 create timed out after 180 s, extending the wave wall time to 180 s.";
    if (provider === "agent37") return "5 of 100 creates hit HTTP 409 instance_limit_reached (account concurrency cap); 95 of 100 ready and survived.";
    if (provider === "vercel") return "19 of 100 creates hit HTTP 429 rate limiting (first refusal at 79 live); 81 of 100 ready and survived.";
    if (provider === "buddy") return "All 100 became ready, then 23 failed the survival exec with HTTP 409 (busy), leaving 77 of 100 survived.";
    if (provider === "microsandbox") return "25 of 100 timed out waiting for the guest agent websocket (10 s); 75 of 100 ready and survived.";
    if (provider === "tesser") return "64 of 100 ready and survived; 36 failed setup or returned HTTP 503 overloaded, and 30 created boxes were left running after the wave and removed manually.";
    if (provider === "instabox") return "Account rate limit (HTTP 429) capped the burst at 50 of 100 live sandboxes; all 50 survived.";
    if (provider === "freestyle") return "Account concurrency limit (HTTP 429 LIMIT_EXCEEDED) capped the burst at 40 of 100 sandboxes; all 40 survived.";
    if (provider === "beam") return "30 of 100 ready and survived; the other 70 creates returned unexpected provider errors (zero explicit quota refusals logged, suspected account cap).";
    if (provider === "maritime") return "Account concurrency limit (HTTP 429 concurrency_limit) capped the burst at 24 of 100 sandboxes (75 refusals, 1 timeout); all 24 survived.";
    if (provider === "daytona") return "10 of 100 ready and survived; the other 90 creates returned HTTP 400 from POST /sandbox (zero explicit quota refusals logged, suspected account quota).";
  }
  if (requested === 1000) {
    if (provider === "upstash") return "998 of 1,000 ready and survived (1 incomplete command output, 1 create timeout extending wave wall time to 180 s).";
    if (provider === "microsandbox-shared") return "623 of 1,000 ready and 619 survived; 377 timed out connecting to the guest agent websocket (10 s), and 4 failed the survival check.";
    if (provider === "archil") return "Account concurrency cap (HTTP 403 concurrent_sandbox_limit_reached) stopped the wave at 259 live sandboxes (61 refusals, 680 slots not dispatched); all 259 survived.";
    if (provider === "modal") return "Account concurrency cap (gRPC RESOURCE_EXHAUSTED) stopped the wave at 255 live sandboxes (53 refusals, 692 slots not dispatched); all 255 survived.";
    if (provider === "boxd") return "Org VM quota (RESOURCE_EXHAUSTED) stopped the wave at 200 live sandboxes (155 refusals, 645 slots not dispatched); all 200 survived.";
    if (provider === "boat") return "Rate limit (HTTP 429 rate_limited) stopped the wave at 195 live sandboxes (295 refusals, 510 slots not dispatched); all 195 survived.";
    if (provider === "baseten") return "Rate limit (HTTP 429) stopped the wave at 179 live sandboxes (51 refusals, 770 slots not dispatched); all 179 survived.";
    if (provider === "buddy") return "Rate limit (HTTP 429) stopped creates at 120 sandboxes (194 refusals, 686 not dispatched); 98 became ready (22 infra failures) and 72 survived (26 failed survival with HTTP 409 busy).";
  }
  if (r.quotaLimited > 0) return `Hit provider limit (${r.quotaLimited} refusals, ${r.survived} of ${requested} survived).`;
  if (r.timedOut > 0) return `${r.timedOut} creates timed out (${r.survived} of ${requested} survived).`;
  if (r.infraFailed > 0) return `${r.infraFailed} infrastructure failures (${r.survived} of ${requested} survived).`;
  return summary ? `${r.survived} of ${requested} survived.` : null;
}

function burstFromSummaryEntry(raw: unknown, requested: 100 | 1000): BurstRow | null {
  const o = obj(raw, `burst-${requested} entry`);
  const id = String(o.provider ?? "");
  if (!isProviderId(id)) return null;
  if (o.status === "skipped") {
    const rawNote = optStr(o.note) ?? optStr(o.blockerSummary) ?? "skipped";
    const reason = rawNote.includes("VERCEL_TOKEN")
      ? "missing VERCEL_TOKEN credentials in the burst-scale runner environment"
      : rawNote;
    return { provider: id, status: "skipped", requested, reason };
  }
  const created = num(o.created, `${id}.created`);
  const ready = num(o.ready, `${id}.ready`);
  const survived = num(o.survived, `${id}.survived`);
  const quotaLimited = num(o.quotaLimited, `${id}.quotaLimited`);
  const infraFailed = num(o.infraFailed, `${id}.infraFailed`);
  const timedOut = num(o.timedOut, `${id}.timedOut`);
  const skippedSlots = num(o.skippedSlots, `${id}.skippedSlots`);
  const liveAtFirstQuota = optNum(o.liveAtFirstQuota);
  const blockerSummary = optStr(o.blockerSummary);
  return {
    provider: id,
    status: "ran",
    requested,
    created,
    ready,
    survived,
    p50ReadyMs: optNum(o.p50ReadyMs) === null ? null : round(num(o.p50ReadyMs, `${id}.p50ReadyMs`), 0),
    p95ReadyMs: optNum(o.p95ReadyMs) === null ? null : round(num(o.p95ReadyMs, `${id}.p95ReadyMs`), 0),
    p99ReadyMs: optNum(o.p99ReadyMs) === null ? null : round(num(o.p99ReadyMs, `${id}.p99ReadyMs`), 0),
    waveWallMs: round(num(o.waveWallMs, `${id}.waveWallMs`), 0),
    quotaLimited,
    infraFailed,
    timedOut,
    skippedSlots,
    liveAtFirstQuota,
    partialKind: classifyBurstPartial({ requested, ready, survived, quotaLimited, infraFailed, timedOut }),
    note: burstNote(id, requested, { created, ready, survived, quotaLimited, infraFailed, timedOut, skippedSlots, liveAtFirstQuota, blockerSummary }),
  };
}

function burstFromSingleProviderFile(path: string, requested: 100 | 1000): BurstRow | null {
  if (!existsSync(path)) return null;
  const raw = obj(readJson(path), path);
  // Single-provider burst-scale.json (like Tesser's) wraps providers in `providers: [...]` with nested `metrics`.
  const entry = Array.isArray(raw.providers) ? obj(raw.providers[0], `${path}.providers[0]`) : raw;
  const id = String(entry.provider ?? "");
  if (!isProviderId(id)) return null;
  if (entry.status === "skipped") {
    const rawNote = optStr(entry.note) ?? "skipped";
    return {
      provider: id,
      status: "skipped",
      requested,
      reason: rawNote.includes("VERCEL_TOKEN") ? "missing VERCEL_TOKEN credentials in the burst-scale runner environment" : rawNote,
    };
  }
  const m = isObj(entry.metrics) ? entry.metrics : entry;
  const created = num(m.created, `${id}.created`);
  const ready = num(m.ready, `${id}.ready`);
  const survived = num(m.survived, `${id}.survived`);
  const quotaLimited = num(m.quotaLimited, `${id}.quotaLimited`);
  const infraFailed = num(m.infraFailed, `${id}.infraFailed`);
  const timedOut = num(m.timedOut, `${id}.timedOut`);
  const skippedSlots = optNum(m.skippedSlots) ?? optNum(m.skipped) ?? 0;
  const liveAtFirstQuota = optNum(m.liveAtFirstQuota);
  const blockerSummary = optStr(m.blockerSummary);
  return {
    provider: id,
    status: "ran",
    requested,
    created,
    ready,
    survived,
    p50ReadyMs: optNum(m.p50ReadyMs) === null ? null : round(num(m.p50ReadyMs, `${id}.p50ReadyMs`), 0),
    p95ReadyMs: optNum(m.p95ReadyMs) === null ? null : round(num(m.p95ReadyMs, `${id}.p95ReadyMs`), 0),
    p99ReadyMs: optNum(m.p99ReadyMs) === null ? null : round(num(m.p99ReadyMs, `${id}.p99ReadyMs`), 0),
    waveWallMs: round(num(m.waveWallMs, `${id}.waveWallMs`), 0),
    quotaLimited,
    infraFailed,
    timedOut,
    skippedSlots,
    liveAtFirstQuota,
    partialKind: classifyBurstPartial({ requested, ready, survived, quotaLimited, infraFailed, timedOut }),
    note: burstNote(id, requested, { created, ready, survived, quotaLimited, infraFailed, timedOut, skippedSlots, liveAtFirstQuota, blockerSummary }),
  };
}

function burst1000NotRunReason(row: BurstRow): string {
  if (row.status === "skipped") return row.reason;
  if (row.quotaLimited > 0 && row.ready < 90) return `capped at ${row.ready}/100 in the 100-way burst (${row.quotaLimited} quota refusals)`;
  if (row.quotaLimited > 0) return `hit ${row.quotaLimited} quota ${row.quotaLimited === 1 ? "refusal" : "refusals"} in the 100-way burst (${row.ready}/100 ready)`;
  return `${row.ready}/100 ready in the 100-way burst (below the 90% threshold for 1,000)`;
}

function worktreePhaseAOf(id: ProviderId, raw: unknown): WorktreePhaseA {
  const o = obj(raw, `${id}.phaseA`);
  const state = String(o.state ?? "");
  if (state === "measured") {
    const completed = num(o.completed, `${id}.phaseA.completed`);
    const attempts = num(o.attempts, `${id}.phaseA.attempts`);
    if (completed > 0 && optNum(o.totalMs) !== null) {
      return {
        kind: "measured",
        bootMs: round(num(o.bootMs, `${id}.phaseA.bootMs`), 0),
        syncMs: round(num(o.syncMs, `${id}.phaseA.syncMs`), 0),
        tscMs: round(num(o.tscMs, `${id}.phaseA.tscMs`), 0),
        totalMs: round(num(o.totalMs, `${id}.phaseA.totalMs`), 0),
        completed,
        attempts,
      };
    }
    const reason =
      id === "upstash"
        ? "Upstash Box /status reported ready after create-from-snapshot before restored files were in place (confirmed by Upstash, fix pending)"
        : "no snapshot restore completed";
    return { kind: "failed", completed, attempts, reason };
  }
  if (state === "snapshot_unsupported") {
    const note = optStr(o.note) ?? "";
    if (note.includes("lacks snapshot capability")) return { kind: "unsupported", reason: "our SDK adapter has no snapshot support for this provider" };
    if (note.includes("no API to delete a memory snapshot")) return { kind: "unsupported", reason: "Beam has no API to delete a memory snapshot" };
    if (note.includes("named-snapshot") || note.includes("tracked save") || note.includes("hooked capture"))
      return { kind: "unsupported", reason: "uses a separate provider-specific snapshot flow not wired into this suite" };
    return { kind: "unsupported", reason: note || "snapshots not supported in this suite" };
  }
  const note = optStr(o.note) ?? "";
  const reason = note.includes("missing-tool=curl")
    ? "sandbox image does not include curl, so workspace setup could not download the repo fixture"
    : note || "setup failed before the timed check";
  return { kind: "failed", completed: 0, attempts: 0, reason };
}

function worktreePhaseBOf(id: ProviderId, raw: unknown): WorktreePhaseB {
  const o = obj(raw, `${id}.phaseB`);
  const state = String(o.state ?? "");
  if (state === "measured" && optNum(o.totalMs) !== null) {
    return {
      kind: "measured",
      syncMs: round(num(o.syncMs, `${id}.phaseB.syncMs`), 0),
      tscMs: round(num(o.tscMs, `${id}.phaseB.tscMs`), 0),
      totalMs: round(num(o.totalMs, `${id}.phaseB.totalMs`), 0),
      completed: num(o.completed, `${id}.phaseB.completed`),
      attempts: num(o.attempts, `${id}.phaseB.attempts`),
    };
  }
  const note = optStr(o.note) ?? "";
  let reason = "setup failed before the warm edit check";
  if (note.includes("missing-tool=curl")) reason = "sandbox image does not include curl, so workspace setup could not download the repo fixture";
  else if (note.includes("/workspace/wt-typecheck/repo")) reason = "Upstash Box /status reported ready after create-from-snapshot before restored files were in place (confirmed by Upstash, fix pending)";
  return { kind: "failed", completed: 0, attempts: 0, reason };
}

function worktreeMachineNote(id: ProviderId, rawMachine: unknown): string | null {
  if (!isObj(rawMachine)) return null;
  if (id === "boxd" || id === "tesser") return "ran on 4 vCPU, 16 GiB (nearest available size to 4 vCPU, 8 GiB)";
  if (rawMachine.arch === "aarch64") return "ran on ARM64 (aarch64) with 4 vCPU quota";
  return null;
}

function worktreeRowOf(raw: unknown): WorktreeRow | null {
  const o = obj(raw, "worktree row");
  const id = String(o.provider ?? "");
  if (!isProviderId(id)) return null;
  const memKb = optNum(o.tscMemoryKb);
  return {
    provider: id,
    phaseA: worktreePhaseAOf(id, o.phaseA),
    phaseB: worktreePhaseBOf(id, o.phaseB),
    tscMemoryMiB: memKb === null ? null : round(memKb / 1024, 0),
    tscFilesChecked: optNum(o.tscFilesChecked),
    machineNote: worktreeMachineNote(id, o.machineMeasured),
  };
}

function browserRowOf(raw: unknown): BrowserRow | null {
  const o = obj(raw, "browser row");
  const id = String(o.provider ?? "");
  if (!isProviderId(id)) return null;
  const attempts = num(o.attempts, `${id}.attempts`);
  const completed = num(o.completed, `${id}.completed`);
  if (completed === 0) {
    let reason = "both attempts failed";
    if (id === "baseten") reason = "Chromium completed the actions, but 4 zombie Chromium processes outlived browser.close() because PID 1 does not reap zombies (unclean shutdown)";
    else if (id === "beam") reason = "every exec call failed with an unexpected error in our Beam adapter";
    else if (id === "daytona") reason = "both sandbox creates returned HTTP 400 (suspected concurrent limit while sibling suites ran; a later retry passed 1 of 1)";
    return { provider: id, status: "failed", completed: 0, attempts, reason };
  }
  const notes: string[] = [];
  if (id === "boxd" || id === "tesser") notes.push("ran on 4 vCPU, 16 GiB (nearest available size to 4 vCPU, 8 GiB)");
  if (completed < attempts) {
    if (id === "boxd") notes.push("1 of 2 attempts completed (the other create hit an account limit)");
    else notes.push(`${completed} of ${attempts} attempts completed`);
  }
  const shm = optNum(o.devShmSizeMb);
  return {
    provider: id,
    status: "completed",
    completed,
    attempts,
    setupMs: round(num(o.setupMs, `${id}.setupMs`), 0),
    launchMs: round(num(o.launchMs, `${id}.launchMs`), 0),
    actionsMs: round(num(o.actionsMs, `${id}.actionsMs`), 0),
    totalWorkMs: round(num(o.totalWorkMs, `${id}.totalWorkMs`), 0),
    peakMemoryMb: round(num(o.peakMemoryMb, `${id}.peakMemoryMb`), 0),
    devShmSizeMb: shm === null ? null : round(shm, 0),
    devShmCrashes: optNum(o.devShmCrashes) ?? 0,
    note: notes.length > 0 ? notes.join(". ") : null,
  };
}

function fullstackRowOf(raw: unknown, extraMeta?: { dataFsType?: string | null; postgresVersion?: string | null }): FullstackDbRow | null {
  const o = obj(raw, "fullstack row");
  const id = String(o.provider ?? "");
  if (!isProviderId(id)) return null;
  const attempts = num(o.attempts, `${id}.attempts`);
  const completed = num(o.completed, `${id}.completed`);
  if (completed === 0) {
    let reason = "both attempts failed";
    if (id === "baseten") reason = "native Postgres and Redis package installation failed during boot (apt exit 100)";
    else if (id === "upstash" || id === "upstash-ephemeral") reason = "file upload to /var/tmp returned HTTP 500 during setup (Upstash tmpfs write bug, confirmed by Upstash)";
    return { provider: id, status: "failed", completed: 0, attempts, reason };
  }
  const notes: string[] = [];
  if (id === "boxd" || id === "tesser") notes.push("ran on 4 vCPU, 16 GiB (nearest available size to 4 vCPU, 8 GiB)");
  if (completed < attempts) {
    if (id === "boxd") notes.push("1 of 2 attempts completed (the other create hit an account limit)");
    else notes.push(`${completed} of ${attempts} attempts completed`);
  }
  const mode = o.serviceMode === "docker" ? "docker" : "native";
  return {
    provider: id,
    status: "completed",
    completed,
    attempts,
    serviceMode: mode,
    setupMs: round(num(o.setupMs, `${id}.setupMs`), 0),
    bootServicesMs: round(num(o.bootServicesMs, `${id}.bootServicesMs`), 0),
    seedMs: round(num(o.seedMs, `${id}.seedMs`), 0),
    testsMs: round(num(o.testsMs, `${id}.testsMs`), 0),
    totalWorkMs: round(num(o.totalWorkMs, `${id}.totalWorkMs`), 0),
    txPerSec: round(num(o.txPerSec, `${id}.txPerSec`), 1),
    dataFsType: optStr(o.dataFsType) ?? extraMeta?.dataFsType ?? null,
    postgresVersion: optStr(o.postgresVersion) ?? extraMeta?.postgresVersion ?? null,
    note: notes.length > 0 ? notes.join(". ") : null,
  };
}

function main() {
  const { dir, out } = parseArgs();

  // 1. Burst scale (100 and 1,000)
  const burstCombined = obj(readJson(join(dir, "burst-scale/combined-summary.json")), "burst combined-summary.json");
  const commit = optStr(burstCombined.commit) ?? "bdf02b02";
  const burst100Map = new Map<ProviderId, BurstRow>();
  for (const item of arr(burstCombined.stage1_100, "stage1_100")) {
    const row = burstFromSummaryEntry(item, 100);
    if (row) burst100Map.set(row.provider, row);
  }
  // Check standalone 100-vercel in case a newer ran result exists on disk.
  const vercel100 = burstFromSingleProviderFile(join(dir, "burst-scale/100-vercel/providers/vercel.json"), 100);
  if (vercel100 && vercel100.status === "ran") burst100Map.set(vercel100.provider, vercel100);

  // Add Tesser 100-way burst
  const tesser100 = burstFromSingleProviderFile(join(dir, "tesser-blacksmith/tesser/burst-scale/size-100/burst-scale.json"), 100);
  if (tesser100) burst100Map.set(tesser100.provider, tesser100);

  const burst1000Map = new Map<ProviderId, BurstRow>();
  for (const item of arr(burstCombined.stage2_1000, "stage2_1000")) {
    const row = burstFromSummaryEntry(item, 1000);
    if (row) burst1000Map.set(row.provider, row);
  }
  const vercel1000 = burstFromSingleProviderFile(join(dir, "burst-scale/1000-vercel/providers/vercel.json"), 1000);
  if (vercel1000 && vercel1000.status === "ran") burst1000Map.set(vercel1000.provider, vercel1000);

  const burst100 = [...burst100Map.values()];
  const burst1000 = [...burst1000Map.values()];
  const burst1000NotRun: NotRunProvider[] = burst100
    .filter((r) => !burst1000Map.has(r.provider))
    .map((r) => ({ provider: r.provider, reason: burst1000NotRunReason(r) }))
    .sort((a, b) => a.provider.localeCompare(b.provider));

  // 2. Worktree typecheck
  const wtMain = obj(readJson(join(dir, "worktree-typecheck/summary.json")), "worktree summary.json");
  const wtTesser = obj(readJson(join(dir, "tesser-blacksmith/tesser/worktree-typecheck/run/summary.json")), "tesser worktree summary.json");
  const worktreeTypecheck: WorktreeRow[] = [];
  for (const item of [...arr(wtMain.rows, "wt.rows"), ...arr(wtTesser.rows, "tesser wt.rows")]) {
    const row = worktreeRowOf(item);
    if (row) worktreeTypecheck.push(row);
  }

  // 3. Browser Playwright
  const bpwMain = obj(readJson(join(dir, "browser-playwright/combined/summary.json")), "browser summary.json");
  const bpwTesser = obj(readJson(join(dir, "tesser-blacksmith/tesser/browser-playwright/run/summary.json")), "tesser browser summary.json");
  const browserPlaywright: BrowserRow[] = [];
  for (const item of [...arr(bpwMain.providers, "bpw.providers"), ...arr(bpwTesser.providers, "tesser bpw.providers")]) {
    const row = browserRowOf(item);
    if (row) browserPlaywright.push(row);
  }

  // 4. Full-stack DB (Postgres + Redis)
  const fsMain = arr(readJson(join(dir, "fullstack-db/summary-extended.json")), "fullstack summary-extended.json");
  const fsTesserFile = obj(readJson(join(dir, "tesser-blacksmith/tesser/fullstack-db/run/tesser.json")), "tesser fullstack tesser.json");
  const tesserAttempts = arr(fsTesserFile.attempts, "tesser attempts");
  const firstTesserAttempt = tesserAttempts[0] ? obj(tesserAttempts[0], "tesser attempt[0]") : null;
  const fullstackDb: FullstackDbRow[] = [];
  for (const item of fsMain) {
    const row = fullstackRowOf(item);
    if (row) fullstackDb.push(row);
  }
  for (const item of arr(fsTesserFile.rows, "tesser fullstack rows")) {
    const row = fullstackRowOf(item, {
      dataFsType: firstTesserAttempt ? optStr(firstTesserAttempt.dataFsType) : null,
      postgresVersion: firstTesserAttempt ? optStr(firstTesserAttempt.postgresVersion) : null,
    });
    if (row) fullstackDb.push(row);
  }

  const file: Wave2Data = {
    schema: SCHEMA,
    generatedAt: optStr(burstCombined.generatedAt) ?? new Date().toISOString(),
    runDate: "2026-12-06",
    sdkCommit: commit,
    burst100,
    burst1000,
    burst1000NotRun,
    worktreeTypecheck,
    browserPlaywright,
    fullstackDb,
  };

  // Validate with the site's own boundary parser before writing.
  parseWave2(file);
  writeFileSync(out, `${JSON.stringify(file)}\n`);
  process.stdout.write(
    `Wrote ${out}: burst100=${burst100.length}, burst1000=${burst1000.length}, worktree=${worktreeTypecheck.length}, browser=${browserPlaywright.length}, fullstack=${fullstackDb.length}\n`,
  );
}

if (import.meta.main) main();
