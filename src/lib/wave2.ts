import { isProviderId } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";

/**
 * Wave-2 live benchmark suites: burst scale (100 at once and 1,000-sandbox wave), push code
 * and typecheck, headless Chrome (Playwright), and full-stack Postgres + Redis
 * integration tests.
 *
 * Regenerate `src/data/wave2-benchmarks.json` with `bun scripts/wave2-site-data.ts`.
 */

export const SCHEMA = "wave2-benchmarks/1";

export const burstPartialKinds = ["full", "quota", "timeout", "infra", "survival"] as const;
export type BurstPartialKind = (typeof burstPartialKinds)[number];

export type BurstRow =
  | {
      provider: ProviderId;
      status: "ran";
      requested: 100 | 1000;
      created: number;
      ready: number;
      survived: number;
      p50ReadyMs: number | null;
      p95ReadyMs: number | null;
      p99ReadyMs: number | null;
      waveWallMs: number;
      quotaLimited: number;
      infraFailed: number;
      timedOut: number;
      skippedSlots: number;
      liveAtFirstQuota: number | null;
      partialKind: BurstPartialKind;
      note: string | null;
    }
  | {
      provider: ProviderId;
      status: "skipped";
      requested: 100 | 1000;
      reason: string;
    };

export type BurstRan = Extract<BurstRow, { status: "ran" }>;
export type BurstSkipped = Extract<BurstRow, { status: "skipped" }>;

export interface NotRunProvider {
  provider: ProviderId;
  reason: string;
}

export type WorktreePhaseA =
  | {
      kind: "measured";
      bootMs: number;
      syncMs: number;
      tscMs: number;
      totalMs: number;
      completed: number;
      attempts: number;
    }
  | {
      kind: "unsupported";
      reason: string;
    }
  | {
      kind: "failed";
      completed: number;
      attempts: number;
      reason: string;
    };

export type WorktreePhaseB =
  | {
      kind: "measured";
      syncMs: number;
      tscMs: number;
      totalMs: number;
      completed: number;
      attempts: number;
    }
  | {
      kind: "failed";
      completed: number;
      attempts: number;
      reason: string;
    };

export interface WorktreeRow {
  provider: ProviderId;
  phaseA: WorktreePhaseA;
  phaseB: WorktreePhaseB;
  tscMemoryMiB: number | null;
  tscFilesChecked: number | null;
  machineNote: string | null;
}

export type BrowserRow =
  | {
      provider: ProviderId;
      status: "completed";
      completed: number;
      attempts: number;
      setupMs: number;
      launchMs: number;
      actionsMs: number;
      totalWorkMs: number;
      peakMemoryMb: number;
      devShmSizeMb: number | null;
      devShmCrashes: number;
      note: string | null;
    }
  | {
      provider: ProviderId;
      status: "failed";
      completed: 0;
      attempts: number;
      reason: string;
    };

export type BrowserCompleted = Extract<BrowserRow, { status: "completed" }>;
export type BrowserFailed = Extract<BrowserRow, { status: "failed" }>;

export const serviceModes = ["native", "docker"] as const;
export type ServiceMode = (typeof serviceModes)[number];

export type FullstackDbRow =
  | {
      provider: ProviderId;
      status: "completed";
      completed: number;
      attempts: number;
      serviceMode: ServiceMode;
      setupMs: number;
      bootServicesMs: number;
      seedMs: number;
      testsMs: number;
      totalWorkMs: number;
      txPerSec: number;
      dataFsType: string | null;
      postgresVersion: string | null;
      note: string | null;
    }
  | {
      provider: ProviderId;
      status: "failed";
      completed: 0;
      attempts: number;
      reason: string;
    };

export type FullstackDbCompleted = Extract<FullstackDbRow, { status: "completed" }>;
export type FullstackDbFailed = Extract<FullstackDbRow, { status: "failed" }>;

export interface Wave2Data {
  schema: typeof SCHEMA;
  generatedAt: string;
  runDate: string;
  sdkCommit: string;
  burst100: readonly BurstRow[];
  burst1000: readonly BurstRow[];
  burst1000NotRun: readonly NotRunProvider[];
  worktreeTypecheck: readonly WorktreeRow[];
  browserPlaywright: readonly BrowserRow[];
  fullstackDb: readonly FullstackDbRow[];
}

// ---------------------------------------------------------------------------
// Boundary validation: parses raw JSON into trusted domain types.

type Json = Record<string, unknown>;

const fail = (path: string, what: string): never => {
  throw new Error(`wave2 data: ${path} ${what}`);
};
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v: unknown, path: string): Json => (isObj(v) ? v : fail(path, "must be an object"));
const arr = (v: unknown, path: string): readonly unknown[] => (Array.isArray(v) ? v : fail(path, "must be an array"));
const str = (v: unknown, path: string): string => (typeof v === "string" ? v : fail(path, "must be a string"));
const nonEmptyStr = (v: unknown, path: string): string => {
  const s = str(v, path).trim();
  return s.length > 0 ? s : fail(path, "must be a non-empty string");
};
const num = (v: unknown, path: string): number => (typeof v === "number" && Number.isFinite(v) ? v : fail(path, "must be a finite number"));
const nonNeg = (v: unknown, path: string): number => {
  const n = num(v, path);
  return n >= 0 ? n : fail(path, "must be 0 or more");
};
const count = (v: unknown, path: string): number => {
  const n = num(v, path);
  return Number.isInteger(n) && n >= 0 ? n : fail(path, "must be a whole number, 0 or more");
};
const nullable = <T>(read: (v: unknown, path: string) => T) => (v: unknown, path: string): T | null => (v === null || v === undefined ? null : read(v, path));
const oneOf = <T extends string>(ids: readonly T[]) => (v: unknown, path: string): T => {
  const s = str(v, path);
  const hit = ids.find((id) => id === s);
  return hit ?? fail(path, `must be one of ${ids.join(", ")}, not "${s}"`);
};
const providerOf = (v: unknown, path: string): ProviderId => {
  const s = str(v, path);
  return isProviderId(s) ? s : fail(path, `names an unregistered provider "${s}"`);
};

function uniqueProviders<T extends { provider: ProviderId }>(rows: readonly T[], path: string) {
  const seen = new Set<ProviderId>();
  for (const r of rows) {
    if (seen.has(r.provider)) fail(path, `lists ${r.provider} twice`);
    seen.add(r.provider);
  }
}

function parseBurstRow(v: unknown, expectedSize: 100 | 1000, path: string): BurstRow {
  const o = obj(v, path);
  const provider = providerOf(o.provider, `${path}.provider`);
  const requested = o.requested === expectedSize ? expectedSize : fail(`${path}.requested`, `must be ${expectedSize}`);
  const status = oneOf(["ran", "skipped"] as const)(o.status, `${path}.status`);
  if (status === "skipped") {
    return { provider, status, requested, reason: nonEmptyStr(o.reason, `${path}.reason`) };
  }
  const created = count(o.created, `${path}.created`);
  const ready = count(o.ready, `${path}.ready`);
  const survived = count(o.survived, `${path}.survived`);
  if (created > requested) fail(`${path}.created`, `cannot exceed ${requested}`);
  if (ready > created) fail(`${path}.ready`, "cannot exceed created");
  if (survived > ready) fail(`${path}.survived`, "cannot exceed ready");
  return {
    provider,
    status: "ran",
    requested,
    created,
    ready,
    survived,
    p50ReadyMs: nullable(nonNeg)(o.p50ReadyMs, `${path}.p50ReadyMs`),
    p95ReadyMs: nullable(nonNeg)(o.p95ReadyMs, `${path}.p95ReadyMs`),
    p99ReadyMs: nullable(nonNeg)(o.p99ReadyMs, `${path}.p99ReadyMs`),
    waveWallMs: nonNeg(o.waveWallMs, `${path}.waveWallMs`),
    quotaLimited: count(o.quotaLimited, `${path}.quotaLimited`),
    infraFailed: count(o.infraFailed, `${path}.infraFailed`),
    timedOut: count(o.timedOut, `${path}.timedOut`),
    skippedSlots: count(o.skippedSlots, `${path}.skippedSlots`),
    liveAtFirstQuota: nullable(count)(o.liveAtFirstQuota, `${path}.liveAtFirstQuota`),
    partialKind: oneOf(burstPartialKinds)(o.partialKind, `${path}.partialKind`),
    note: nullable(nonEmptyStr)(o.note, `${path}.note`),
  };
}

function parseNotRun(v: unknown, path: string): NotRunProvider {
  const o = obj(v, path);
  return {
    provider: providerOf(o.provider, `${path}.provider`),
    reason: nonEmptyStr(o.reason, `${path}.reason`),
  };
}

function parseWorktreePhaseA(v: unknown, path: string): WorktreePhaseA {
  const o = obj(v, path);
  const kind = oneOf(["measured", "unsupported", "failed"] as const)(o.kind, `${path}.kind`);
  switch (kind) {
    case "measured": {
      const completed = count(o.completed, `${path}.completed`);
      const attempts = count(o.attempts, `${path}.attempts`);
      if (completed === 0 || completed > attempts) fail(path, "measured phase needs completed in 1..attempts");
      return {
        kind,
        bootMs: nonNeg(o.bootMs, `${path}.bootMs`),
        syncMs: nonNeg(o.syncMs, `${path}.syncMs`),
        tscMs: nonNeg(o.tscMs, `${path}.tscMs`),
        totalMs: nonNeg(o.totalMs, `${path}.totalMs`),
        completed,
        attempts,
      };
    }
    case "unsupported":
      return { kind, reason: nonEmptyStr(o.reason, `${path}.reason`) };
    case "failed": {
      const completed = count(o.completed, `${path}.completed`);
      const attempts = count(o.attempts, `${path}.attempts`);
      if (completed > attempts) fail(path, "completed cannot exceed attempts");
      return { kind, completed, attempts, reason: nonEmptyStr(o.reason, `${path}.reason`) };
    }
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

function parseWorktreePhaseB(v: unknown, path: string): WorktreePhaseB {
  const o = obj(v, path);
  const kind = oneOf(["measured", "failed"] as const)(o.kind, `${path}.kind`);
  switch (kind) {
    case "measured": {
      const completed = count(o.completed, `${path}.completed`);
      const attempts = count(o.attempts, `${path}.attempts`);
      if (completed === 0 || completed > attempts) fail(path, "measured phase needs completed in 1..attempts");
      return {
        kind,
        syncMs: nonNeg(o.syncMs, `${path}.syncMs`),
        tscMs: nonNeg(o.tscMs, `${path}.tscMs`),
        totalMs: nonNeg(o.totalMs, `${path}.totalMs`),
        completed,
        attempts,
      };
    }
    case "failed": {
      const completed = count(o.completed, `${path}.completed`);
      const attempts = count(o.attempts, `${path}.attempts`);
      if (completed > attempts) fail(path, "completed cannot exceed attempts");
      return { kind, completed, attempts, reason: nonEmptyStr(o.reason, `${path}.reason`) };
    }
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

function parseWorktreeRow(v: unknown, path: string): WorktreeRow {
  const o = obj(v, path);
  return {
    provider: providerOf(o.provider, `${path}.provider`),
    phaseA: parseWorktreePhaseA(o.phaseA, `${path}.phaseA`),
    phaseB: parseWorktreePhaseB(o.phaseB, `${path}.phaseB`),
    tscMemoryMiB: nullable(nonNeg)(o.tscMemoryMiB, `${path}.tscMemoryMiB`),
    tscFilesChecked: nullable(count)(o.tscFilesChecked, `${path}.tscFilesChecked`),
    machineNote: nullable(nonEmptyStr)(o.machineNote, `${path}.machineNote`),
  };
}

function parseBrowserRow(v: unknown, path: string): BrowserRow {
  const o = obj(v, path);
  const provider = providerOf(o.provider, `${path}.provider`);
  const status = oneOf(["completed", "failed"] as const)(o.status, `${path}.status`);
  const attempts = count(o.attempts, `${path}.attempts`);
  if (attempts === 0) fail(`${path}.attempts`, "must be at least 1");
  if (status === "failed") {
    if (o.completed !== 0) fail(`${path}.completed`, "must be 0 on a failed row");
    return { provider, status, completed: 0, attempts, reason: nonEmptyStr(o.reason, `${path}.reason`) };
  }
  const completed = count(o.completed, `${path}.completed`);
  if (completed === 0 || completed > attempts) fail(`${path}.completed`, "must be in 1..attempts");
  return {
    provider,
    status: "completed",
    completed,
    attempts,
    setupMs: nonNeg(o.setupMs, `${path}.setupMs`),
    launchMs: nonNeg(o.launchMs, `${path}.launchMs`),
    actionsMs: nonNeg(o.actionsMs, `${path}.actionsMs`),
    totalWorkMs: nonNeg(o.totalWorkMs, `${path}.totalWorkMs`),
    peakMemoryMb: nonNeg(o.peakMemoryMb, `${path}.peakMemoryMb`),
    devShmSizeMb: nullable(nonNeg)(o.devShmSizeMb, `${path}.devShmSizeMb`),
    devShmCrashes: count(o.devShmCrashes, `${path}.devShmCrashes`),
    note: nullable(nonEmptyStr)(o.note, `${path}.note`),
  };
}

function parseFullstackDbRow(v: unknown, path: string): FullstackDbRow {
  const o = obj(v, path);
  const provider = providerOf(o.provider, `${path}.provider`);
  const status = oneOf(["completed", "failed"] as const)(o.status, `${path}.status`);
  const attempts = count(o.attempts, `${path}.attempts`);
  if (attempts === 0) fail(`${path}.attempts`, "must be at least 1");
  if (status === "failed") {
    if (o.completed !== 0) fail(`${path}.completed`, "must be 0 on a failed row");
    return { provider, status, completed: 0, attempts, reason: nonEmptyStr(o.reason, `${path}.reason`) };
  }
  const completed = count(o.completed, `${path}.completed`);
  if (completed === 0 || completed > attempts) fail(`${path}.completed`, "must be in 1..attempts");
  return {
    provider,
    status: "completed",
    completed,
    attempts,
    serviceMode: oneOf(serviceModes)(o.serviceMode, `${path}.serviceMode`),
    setupMs: nonNeg(o.setupMs, `${path}.setupMs`),
    bootServicesMs: nonNeg(o.bootServicesMs, `${path}.bootServicesMs`),
    seedMs: nonNeg(o.seedMs, `${path}.seedMs`),
    testsMs: nonNeg(o.testsMs, `${path}.testsMs`),
    totalWorkMs: nonNeg(o.totalWorkMs, `${path}.totalWorkMs`),
    txPerSec: nonNeg(o.txPerSec, `${path}.txPerSec`),
    dataFsType: nullable(nonEmptyStr)(o.dataFsType, `${path}.dataFsType`),
    postgresVersion: nullable(nonEmptyStr)(o.postgresVersion, `${path}.postgresVersion`),
    note: nullable(nonEmptyStr)(o.note, `${path}.note`),
  };
}

export function parseWave2(raw: unknown): Wave2Data {
  const o = obj(raw, "file");
  if (o.schema !== SCHEMA) fail("schema", `must be "${SCHEMA}"`);
  const runDate = nonEmptyStr(o.runDate, "runDate");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(runDate)) fail("runDate", "must be yyyy-mm-dd");
  const burst100 = arr(o.burst100, "burst100").map((r, i) => parseBurstRow(r, 100, `burst100[${i}]`));
  const burst1000 = arr(o.burst1000, "burst1000").map((r, i) => parseBurstRow(r, 1000, `burst1000[${i}]`));
  const burst1000NotRun = arr(o.burst1000NotRun, "burst1000NotRun").map((r, i) => parseNotRun(r, `burst1000NotRun[${i}]`));
  const worktreeTypecheck = arr(o.worktreeTypecheck, "worktreeTypecheck").map((r, i) => parseWorktreeRow(r, `worktreeTypecheck[${i}]`));
  const browserPlaywright = arr(o.browserPlaywright, "browserPlaywright").map((r, i) => parseBrowserRow(r, `browserPlaywright[${i}]`));
  const fullstackDb = arr(o.fullstackDb, "fullstackDb").map((r, i) => parseFullstackDbRow(r, `fullstackDb[${i}]`));

  uniqueProviders(burst100, "burst100");
  uniqueProviders(burst1000, "burst1000");
  uniqueProviders(burst1000NotRun, "burst1000NotRun");
  uniqueProviders(worktreeTypecheck, "worktreeTypecheck");
  uniqueProviders(browserPlaywright, "browserPlaywright");
  uniqueProviders(fullstackDb, "fullstackDb");

  const ran1000 = new Set(burst1000.map((r) => r.provider));
  for (const nr of burst1000NotRun) {
    if (ran1000.has(nr.provider)) fail("burst1000NotRun", `lists ${nr.provider}, which is already in burst1000`);
  }

  return {
    schema: SCHEMA,
    generatedAt: nonEmptyStr(o.generatedAt, "generatedAt"),
    runDate,
    sdkCommit: nonEmptyStr(o.sdkCommit, "sdkCommit"),
    burst100,
    burst1000,
    burst1000NotRun,
    worktreeTypecheck,
    browserPlaywright,
    fullstackDb,
  };
}

// ---------------------------------------------------------------------------
// Pure ranking & presentation helpers.

/** Rank burst rows: most survived first, then fastest wave wall time (full finishers first). */
export function rankBursts(rows: readonly BurstRow[]): { ran: BurstRan[]; skipped: BurstSkipped[] } {
  const ran = rows
    .filter((r): r is BurstRan => r.status === "ran")
    .sort((a, b) => b.survived - a.survived || a.waveWallMs - b.waveWallMs || a.provider.localeCompare(b.provider));
  const skipped = rows
    .filter((r): r is BurstSkipped => r.status === "skipped")
    .sort((a, b) => a.provider.localeCompare(b.provider));
  return { ran, skipped };
}

export interface WorktreePhaseAMeasured {
  provider: ProviderId;
  phase: Extract<WorktreePhaseA, { kind: "measured" }>;
  tscMemoryMiB: number | null;
  tscFilesChecked: number | null;
  machineNote: string | null;
}

export interface WorktreePhaseBMeasured {
  provider: ProviderId;
  phase: Extract<WorktreePhaseB, { kind: "measured" }>;
  tscMemoryMiB: number | null;
  tscFilesChecked: number | null;
  machineNote: string | null;
}

/** Phase A (from snapshot + full tsc): fastest total time first, split from unsupported and failed rows. */
export function rankWorktreePhaseA(rows: readonly WorktreeRow[]) {
  const measured: WorktreePhaseAMeasured[] = [];
  const unsupported: NotRunProvider[] = [];
  const failed: NotRunProvider[] = [];
  for (const r of rows) {
    switch (r.phaseA.kind) {
      case "measured":
        measured.push({ provider: r.provider, phase: r.phaseA, tscMemoryMiB: r.tscMemoryMiB, tscFilesChecked: r.tscFilesChecked, machineNote: r.machineNote });
        break;
      case "unsupported":
        unsupported.push({ provider: r.provider, reason: r.phaseA.reason });
        break;
      case "failed":
        failed.push({ provider: r.provider, reason: r.phaseA.reason });
        break;
      default: {
        const _exhaustive: never = r.phaseA;
        return _exhaustive;
      }
    }
  }
  measured.sort((a, b) => a.phase.totalMs - b.phase.totalMs || a.provider.localeCompare(b.provider));
  return { measured, unsupported, failed };
}

/** Phase B (warm edit + incremental tsc): fastest total time first, split from failed rows. */
export function rankWorktreePhaseB(rows: readonly WorktreeRow[]) {
  const measured: WorktreePhaseBMeasured[] = [];
  const failed: NotRunProvider[] = [];
  for (const r of rows) {
    switch (r.phaseB.kind) {
      case "measured":
        measured.push({ provider: r.provider, phase: r.phaseB, tscMemoryMiB: r.tscMemoryMiB, tscFilesChecked: r.tscFilesChecked, machineNote: r.machineNote });
        break;
      case "failed":
        failed.push({ provider: r.provider, reason: r.phaseB.reason });
        break;
      default: {
        const _exhaustive: never = r.phaseB;
        return _exhaustive;
      }
    }
  }
  measured.sort((a, b) => a.phase.totalMs - b.phase.totalMs || a.provider.localeCompare(b.provider));
  return { measured, failed };
}

/** Browser (Playwright): fastest total work time first, split from failed rows. */
export function rankBrowser(rows: readonly BrowserRow[]): { completed: BrowserCompleted[]; failed: BrowserFailed[] } {
  const completed = rows
    .filter((r): r is BrowserCompleted => r.status === "completed")
    .sort((a, b) => a.totalWorkMs - b.totalWorkMs || a.provider.localeCompare(b.provider));
  const failed = rows
    .filter((r): r is BrowserFailed => r.status === "failed")
    .sort((a, b) => a.provider.localeCompare(b.provider));
  return { completed, failed };
}

/** Full-stack Postgres + Redis: fastest total work time first, split from failed rows. */
export function rankFullstackDb(rows: readonly FullstackDbRow[]): { completed: FullstackDbCompleted[]; failed: FullstackDbFailed[] } {
  const completed = rows
    .filter((r): r is FullstackDbCompleted => r.status === "completed")
    .sort((a, b) => a.totalWorkMs - b.totalWorkMs || a.provider.localeCompare(b.provider));
  const failed = rows
    .filter((r): r is FullstackDbFailed => r.status === "failed")
    .sort((a, b) => a.provider.localeCompare(b.provider));
  return { completed, failed };
}

export const hasWave2 = (data: Wave2Data) =>
  data.burst100.length > 0 ||
  data.burst1000.length > 0 ||
  data.worktreeTypecheck.length > 0 ||
  data.browserPlaywright.length > 0 ||
  data.fullstackDb.length > 0;
