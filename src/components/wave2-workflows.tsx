import { Columns } from "@/components/columns";
import type { Column } from "@/components/columns";
import { ChartHead, Footnotes, NotOnChart, Who, sentence } from "@/components/metric-chart";
import { formatCount, formatShort, formatValue } from "@/lib/format";
import { markFill } from "@/lib/marks";
import { isExtraTier, providerColor } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";
import { rankBrowser, rankFullstackDb, rankWorktreePhaseA, rankWorktreePhaseB } from "@/lib/wave2";
import type { Wave2Data } from "@/lib/wave2";

const sec = (ms: number) => ms / 1000;
const secText = (ms: number) => formatValue(ms / 1000, "s");
const runDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function marksForNotes(rows: readonly { provider: ProviderId; note: string | null }[], includeExtra = false) {
  let next = 0;
  const marks = new Map<ProviderId, { mark: number; note: string }>();
  for (const r of rows) {
    if (!r.note || (!includeExtra && isExtraTier(r.provider))) continue;
    marks.set(r.provider, { mark: ++next, note: sentence(r.note) });
  }
  return marks;
}

/** Push code & typecheck: warm incremental edit AND cold-from-snapshot stacked breakdown. */
export function WorktreeTypecheckChart({ data, showAllTiers = false }: { data: Wave2Data; showAllTiers?: boolean }) {
  const phaseB = rankWorktreePhaseB(data.worktreeTypecheck);
  const phaseA = rankWorktreePhaseA(data.worktreeTypecheck);

  const marks = marksForNotes([
    ...phaseB.measured.map((r) => ({ provider: r.provider, note: r.machineNote })),
    ...phaseA.measured
      .filter((r) => !phaseB.measured.some((b) => b.provider === r.provider))
      .map((r) => ({ provider: r.provider, note: r.machineNote })),
  ], showAllTiers);

  const columnsB: Column[] = phaseB.measured.map((r) => ({
    provider: r.provider,
    label: formatShort(sec(r.phase.totalMs), "s"),
    mark: marks.get(r.provider)?.mark,
    segments: [
      { value: sec(r.phase.syncMs), color: providerColor(r.provider), fill: "striped" },
      { value: sec(r.phase.tscMs), color: providerColor(r.provider), fill: "solid" },
    ],
    detail: [
      ["Warm edit total", secText(r.phase.totalMs)],
      ["Sync edit", secText(r.phase.syncMs)],
      ["Incremental tsc", secText(r.phase.tscMs)],
      ["Completed", `${r.phase.completed} of ${r.phase.attempts}`],
      ...(r.tscFilesChecked === null ? [] : [["Files checked", formatCount(r.tscFilesChecked)] as const]),
      ...(r.tscMemoryMiB === null ? [] : [["tsc peak memory", `${formatCount(r.tscMemoryMiB)} MiB`] as const]),
    ],
  }));

  const columnsA: Column[] = phaseA.measured.map((r) => ({
    provider: r.provider,
    label: formatShort(sec(r.phase.totalMs), "s"),
    mark: marks.get(r.provider)?.mark,
    segments: [
      { value: sec(r.phase.bootMs), color: providerColor(r.provider), fill: "light" },
      { value: sec(r.phase.syncMs), color: providerColor(r.provider), fill: "striped" },
      { value: sec(r.phase.tscMs), color: providerColor(r.provider), fill: "solid" },
    ],
    detail: [
      ["From snapshot total", secText(r.phase.totalMs)],
      ["Boot from snapshot", secText(r.phase.bootMs)],
      ["Sync dirty worktree", secText(r.phase.syncMs)],
      ["Full tsc", secText(r.phase.tscMs)],
      ["Completed", `${r.phase.completed} of ${r.phase.attempts}`],
      ...(r.tscFilesChecked === null ? [] : [["Files checked", formatCount(r.tscFilesChecked)] as const]),
      ...(r.tscMemoryMiB === null ? [] : [["tsc peak memory", `${formatCount(r.tscMemoryMiB)} MiB`] as const]),
    ],
  }));

  return (
    <>
      <ChartHead
        title="Push code & typecheck: warm edit (incremental tsc)"
        sub="Send local edits to a warm sandbox and run TypeScript checks · Median seconds · Lower is better"
        meta="Same-machine track (4 vCPU, 8 GiB requested; boxd and Tesser ran 4 vCPU, 16 GiB)"
      />
      <div className="mb-5 flex flex-wrap gap-x-5 gap-y-xs text-xs text-neutral-7">
        <span className="flex items-center gap-xs">
          <span aria-hidden className="inline-block size-3 rounded-[2px]" style={markFill("striped", "var(--neutral-7)")} />
          Sync edit
        </span>
        <span className="flex items-center gap-xs">
          <span aria-hidden className="inline-block size-3 rounded-[2px]" style={markFill("solid", "var(--neutral-7)")} />
          Incremental tsc
        </span>
      </div>
      <Columns columns={columnsB} showAllTiers={showAllTiers} label="Push code and typecheck, warm edit: median seconds by provider" />
      <NotOnChart ids={phaseB.failed.map((f) => f.provider)} />

      <div className="mt-xl">
        <ChartHead
          title="From snapshot (full tsc)"
          sub="Boot a sandbox from a base repo snapshot, sync a dirty git worktree, and run full tsc · Median seconds · Lower is better"
        />
        <div className="mb-5 flex flex-wrap gap-x-5 gap-y-xs text-xs text-neutral-7">
          <span className="flex items-center gap-xs">
            <span aria-hidden className="inline-block size-3 rounded-[2px]" style={markFill("light", "var(--neutral-7)")} />
            Boot from snapshot
          </span>
          <span className="flex items-center gap-xs">
            <span aria-hidden className="inline-block size-3 rounded-[2px]" style={markFill("striped", "var(--neutral-7)")} />
            Sync dirty worktree
          </span>
          <span className="flex items-center gap-xs">
            <span aria-hidden className="inline-block size-3 rounded-[2px]" style={markFill("solid", "var(--neutral-7)")} />
            Full tsc
          </span>
        </div>
        <Columns columns={columnsA} showAllTiers={showAllTiers} label="Push code and typecheck, from snapshot: median seconds by provider" />
        <NotOnChart ids={phaseA.failed.map((f) => f.provider)} showAllTiers={showAllTiers} />
        <NotOnChart ids={phaseA.unsupported.map((u) => u.provider)} lead="No snapshot flow in this suite:" showAllTiers={showAllTiers} />
      </div>

      <Footnotes
        items={[
          ...[...marks].map(([id, m]) => ({ mark: m.mark, about: showAllTiers ? undefined : id, text: <><Who id={id} />: {m.note}</> })),
          ...phaseB.failed.map((f) => ({ about: showAllTiers ? undefined : f.provider, text: <><Who id={f.provider} />: no result ({f.reason}).</> })),
          ...phaseA.unsupported.map((u) => ({ about: showAllTiers ? undefined : u.provider, text: <><Who id={u.provider} />: From snapshot not run ({u.reason}).</> })),
          { lead: "Work", text: "A 746-file TypeScript monorepo. Warm edit sends an incremental edit to a live sandbox and runs incremental tsc. From snapshot boots a fresh sandbox from a saved repo snapshot, syncs a dirty worktree diff, and runs a full tsc check. Every run verifies a per-attempt type-check witness." },
          { lead: "Runs", text: `2 attempts per provider on ${runDay(data.runDate)} (sandbox-sdk commit ${data.sdkCommit}; Tesser ran on ${data.sdkCommit} plus 6 local Tesser adapter commits; Daytona ran on Dec 10, 2026 on v2, SDK commit d3e3233 / harness 954fa1b). Few runs, so read small gaps as noise.` },
        ]}
      />
    </>
  );
}

/** Run Chrome (Playwright): headless Chromium launch + 20 DOM, screenshot and PDF actions. */
export function BrowserPlaywrightChart({ data, showAllTiers = false }: { data: Wave2Data; showAllTiers?: boolean }) {
  const { completed, failed } = rankBrowser(data.browserPlaywright);
  const marks = marksForNotes(completed.map((r) => ({ provider: r.provider, note: r.note })), showAllTiers);
  const columns: Column[] = completed.map((r) => ({
    provider: r.provider,
    label: formatShort(sec(r.totalWorkMs), "s"),
    mark: marks.get(r.provider)?.mark,
    ...(r.completed < r.attempts ? { tag: `${r.completed} of ${r.attempts}` } : {}),
    segments: [{ value: sec(r.totalWorkMs), color: providerColor(r.provider), fill: "solid" }],
    detail: [
      ["Total browser work", secText(r.totalWorkMs)],
      ["Browser launch", formatValue(r.launchMs, "ms")],
      ["20 actions", secText(r.actionsMs)],
      ["Setup (outside timer)", secText(r.setupMs)],
      ["Peak memory", `${formatCount(r.peakMemoryMb)} MB`],
      ...(r.devShmSizeMb === null ? [] : [["/dev/shm", `${formatCount(r.devShmSizeMb)} MB`] as const]),
      ["Completed", `${r.completed} of ${r.attempts}`],
    ],
  }));

  return (
    <>
      <ChartHead
        title="Run Chrome (Playwright)"
        sub="Open real Chrome, click through an app, take screenshots & PDF · Median seconds · Lower is better"
        meta="Same-machine track (4 vCPU, 8 GiB requested; boxd and Tesser ran 4 vCPU, 16 GiB)"
      />
      <Columns columns={columns} showAllTiers={showAllTiers} label="Run Chrome with Playwright: median total browser work seconds by provider" />
      <NotOnChart ids={failed.map((f) => f.provider)} />
      <Footnotes
        items={[
          ...[...marks].map(([id, m]) => ({ mark: m.mark, about: showAllTiers ? undefined : id, text: <><Who id={id} />: {m.note}</> })),
          ...failed.map((f) => ({ text: <><Who id={f.provider} />: no result ({f.reason}).</> })),
          { lead: "Work", text: "A self-contained fixture app served on 127.0.0.1 inside the sandbox (500 rows, filter, pagination, modal, 3-step form, canvas chart, per-attempt watermark). Headless Chromium runs 20 Playwright actions including 3 full-page PNG screenshots and 1 PDF export, all verified on the host. No external network during the timed span." },
          { lead: "Setup", text: "None of the providers shipped a preinstalled Playwright with working Chromium, so each sandbox installed playwright-core 1.65.1 and Chromium before the timer started; setup time appears in the hover card." },
          { lead: "/dev/shm", text: "Each run started without --disable-dev-shm-usage so Chromium used /dev/shm. Zero /dev/shm crashes occurred across completed runs, including Upstash at 256 MB." },
          { lead: "Runs", text: `2 attempts per provider on ${runDay(data.runDate)} (sandbox-sdk commit ${data.sdkCommit}; Tesser ran on ${data.sdkCommit} plus 6 local Tesser adapter commits; Daytona ran on Dec 10, 2026 on v2, SDK commit d3e3233 / harness 954fa1b). Fresh sandbox per attempt; all created sandboxes were confirmed deleted.` },
        ]}
      />
    </>
  );
}

/** App + database tests: native Postgres & Redis boot, 100k-row seed, and 50 parallel tests. */
export function FullstackDbChart({ data, showAllTiers = false }: { data: Wave2Data; showAllTiers?: boolean }) {
  const { completed, failed } = rankFullstackDb(data.fullstackDb);
  const marks = marksForNotes(completed.map((r) => ({ provider: r.provider, note: r.note })), showAllTiers);
  const columns: Column[] = completed.map((r) => ({
    provider: r.provider,
    label: formatShort(sec(r.totalWorkMs), "s"),
    mark: marks.get(r.provider)?.mark,
    ...(r.completed < r.attempts ? { tag: `${r.completed} of ${r.attempts}` } : {}),
    segments: [{ value: sec(r.totalWorkMs), color: providerColor(r.provider), fill: "solid" }],
    detail: [
      ["Total work", secText(r.totalWorkMs)],
      ["Throughput", `${formatCount(Math.round(r.txPerSec))} tx/s`],
      ["Boot Postgres & Redis", secText(r.bootServicesMs)],
      ["Seed 100k rows", secText(r.seedMs)],
      ["50 parallel tests", secText(r.testsMs)],
      ["Setup (outside timer)", secText(r.setupMs)],
      ...(r.dataFsType ? [["Filesystem", r.dataFsType] as const] : []),
      ["Completed", `${r.completed} of ${r.attempts}`],
    ],
  }));

  return (
    <>
      <ChartHead
        title="App + database tests"
        sub="Start Postgres & Redis, seed 100k rows, run 50 parallel tests · Median seconds · Lower is better"
        meta="Same-machine track (4 vCPU, 8 GiB requested; boxd and Tesser ran 4 vCPU, 16 GiB)"
      />
      <Columns columns={columns} showAllTiers={showAllTiers} label="App and database tests: median seconds by provider" />
      <NotOnChart ids={failed.map((f) => f.provider)} />
      <Footnotes
        items={[
          ...[...marks].map(([id, m]) => ({ mark: m.mark, about: showAllTiers ? undefined : id, text: <><Who id={id} />: {m.note}</> })),
          ...failed.map((f) => ({ text: <><Who id={f.provider} />: no result ({f.reason}).</> })),
          { lead: "Work", text: "Starts native Postgres (fsync on, non-tmpfs data directory) and Redis inside the sandbox, seeds 100,000 rows, and runs 50 parallel integration tests (2,250 commits, 2,800 assertions). The bar is total work time (boot + seed + tests); hover or focus any bar for the phase breakdown and transaction throughput (tx/s)." },
          { lead: "Throughput", text: "Transaction throughput (tx/s) during the 50 parallel tests ranged from 1,020 tx/s (Buddy) to 4,491 tx/s (Tesser, 16 GiB) and 4,216 tx/s (Archil, 8 GiB)." },
          { lead: "Runs", text: `2 attempts per provider on ${runDay(data.runDate)} (sandbox-sdk commit ${data.sdkCommit}; Tesser ran on ${data.sdkCommit} plus 6 local Tesser adapter commits; Daytona ran on Dec 10, 2026 on v2, SDK commit d3e3233 / harness 954fa1b). Few runs, so read small gaps as noise.` },
        ]}
      />
    </>
  );
}
