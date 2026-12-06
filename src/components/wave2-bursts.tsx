import { Columns } from "@/components/columns";
import type { Column } from "@/components/columns";
import { ChartHead, Footnotes, NotOnChart, Who } from "@/components/metric-chart";
import { formatCount, formatValue } from "@/lib/format";
import { markFill } from "@/lib/marks";
import { isExtraTier, providerColor } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";
import { rankBursts } from "@/lib/wave2";
import type { BurstPartialKind, BurstRan, Wave2Data } from "@/lib/wave2";

const msAsSec = (ms: number) => formatValue(ms / 1000, "s");

function burstTag(r: BurstRan): string {
  switch (r.partialKind) {
    case "full":
      return msAsSec(r.waveWallMs);
    case "quota":
      return "quota cap";
    case "timeout":
      return r.requested === 1000 && r.survived >= 990 ? `${r.requested - r.survived} failed` : "timeout";
    case "infra":
      return r.requested === 1000 && r.survived >= 990 ? `${r.requested - r.survived} failed` : "infra";
    case "survival":
      return `${Math.round((r.survived / r.requested) * 100)}% alive`;
    default: {
      const _exhaustive: never = r.partialKind satisfies BurstPartialKind;
      return _exhaustive;
    }
  }
}

function marksFor(rows: readonly BurstRan[], includeExtraInNumbering: boolean) {
  let next = 0;
  const marks = new Map<ProviderId, { mark: number; note: string }>();
  for (const r of rows) {
    if (!r.note) continue;
    if (!includeExtraInNumbering && isExtraTier(r.provider)) continue;
    marks.set(r.provider, { mark: ++next, note: r.note });
  }
  return marks;
}

function burstColumns(rows: readonly BurstRan[], marks: ReturnType<typeof marksFor>): Column[] {
  return rows.map((r) => ({
    provider: r.provider,
    label: formatCount(r.survived),
    mark: marks.get(r.provider)?.mark,
    tag: burstTag(r),
    segments: [{ value: r.survived, color: providerColor(r.provider), fill: r.partialKind === "full" ? "solid" : "striped" }],
    detail: [
      ["Survived", `${formatCount(r.survived)} of ${formatCount(r.requested)}`],
      ["Ready", `${formatCount(r.ready)} of ${formatCount(r.requested)}`],
      ["Wave wall time", msAsSec(r.waveWallMs)],
      ...(r.p50ReadyMs === null ? [] : [["p50 ready", msAsSec(r.p50ReadyMs)] as const]),
      ...(r.p95ReadyMs === null ? [] : [["p95 ready", msAsSec(r.p95ReadyMs)] as const]),
      ...(r.p99ReadyMs === null ? [] : [["p99 ready", msAsSec(r.p99ReadyMs)] as const]),
      ...(r.quotaLimited > 0 ? [["Quota refusals", formatCount(r.quotaLimited)] as const] : []),
      ...(r.skippedSlots > 0 ? [["Not dispatched", formatCount(r.skippedSlots)] as const] : []),
      ...(r.infraFailed > 0 ? [["Infra failures", formatCount(r.infraFailed)] as const] : []),
      ...(r.timedOut > 0 ? [["Timeouts", formatCount(r.timedOut)] as const] : []),
      ...(r.note ? [r.note] : []),
    ],
  }));
}

function BurstLegend({ size }: { size: 100 | 1000 }) {
  return (
    <div className="mb-5 flex flex-wrap gap-x-5 gap-y-xs text-xs text-neutral-7">
      <span className="flex items-center gap-xs">
        <span aria-hidden className="inline-block size-3 rounded-[2px]" style={markFill("solid", "var(--neutral-7)")} />
        All {formatCount(size)} survived
      </span>
      <span className="flex items-center gap-xs">
        <span aria-hidden className="inline-block size-3 rounded-[2px]" style={markFill("striped", "var(--neutral-7)")} />
        Quota-capped or partial
      </span>
    </div>
  );
}

const runDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** 100 sandboxes fired together on each provider's default size. */
export function Burst100Chart({ data }: { data: Wave2Data }) {
  const { ran, skipped } = rankBursts(data.burst100);
  const marks = marksFor(ran, false);
  const msbShared = ran.find((r) => r.provider === "microsandbox-shared");
  return (
    <>
      <ChartHead
        title="100 sandboxes at once"
        sub="100 creates fired together on each provider's default sandbox, held 5 s, then verified · Sandboxes survived of 100 · Tag: wave wall time or why it stopped · Higher is better"
      />
      <BurstLegend size={100} />
      <Columns columns={burstColumns(ran, marks)} max={100} label="100 sandboxes at once: survived out of 100 by provider" />
      <NotOnChart ids={skipped.map((s) => s.provider)} lead="Not run:" />
      <Footnotes
        items={[
          ...[...marks].map(([id, m]) => ({ mark: m.mark, about: id, text: <><Who id={id} />: {m.note}</> })),
          ...skipped.map((s) => ({ text: <><Who id={s.provider} />: not run ({s.reason}).</> })),
          ...(msbShared
            ? [{ text: <><Who id="microsandbox-shared" /> also finished {msbShared.survived} of 100 in {msAsSec(msbShared.waveWallMs)} (p50 {msbShared.p50ReadyMs === null ? "n/a" : msAsSec(msbShared.p50ReadyMs)}); toggle Every CPU tier below to show extra tiers on this chart.</> }]
            : []),
          { lead: "Work", text: "100 creates fired at once with zero stagger. Each sandbox runs uname to confirm readiness, stays live for 5 s after the wave finishes, and runs a second check to confirm survival before teardown. Sorted by survived count, then fastest wave wall time." },
          { lead: "Default machines", text: "Ran on each provider's default sandbox size so high-concurrency waves stay inside self-serve account limits. Quota caps reflect our self-serve accounts, not necessarily platform ceilings." },
          { lead: "Run", text: `One wave per provider on ${runDay(data.runDate)} (sandbox-sdk commit ${data.sdkCommit}). Hover or focus any bar for p50, p95, p99 ready time and wave wall time.` },
        ]}
      />
    </>
  );
}

/** 1,000 sandboxes fired together on the providers that passed 100 cleanly. */
export function Burst1000Chart({ data }: { data: Wave2Data }) {
  const { ran, skipped } = rankBursts(data.burst1000);
  const marks = marksFor(ran, true);
  return (
    <>
      <ChartHead
        title="1,000 sandboxes at once"
        sub="1,000 creates fired together on each provider's default sandbox (eligible providers from 100 at once) · Sandboxes survived of 1,000 · Tag: wave wall time or why it stopped · Higher is better"
      />
      <BurstLegend size={1000} />
      <Columns columns={burstColumns(ran, marks)} max={1000} showAllTiers label="1,000 sandboxes at once: survived out of 1,000 by provider" />
      <NotOnChart ids={[...skipped.map((s) => s.provider), ...data.burst1000NotRun.map((n) => n.provider)]} lead="Not run at 1,000:" />
      <Footnotes
        items={[
          ...[...marks].map(([id, m]) => ({ mark: m.mark, text: <><Who id={id} />: {m.note}</> })),
          ...skipped.map((s) => ({ text: <><Who id={s.provider} />: not run ({s.reason}).</> })),
          ...data.burst1000NotRun.map((n) => ({ text: <><Who id={n.provider} />: did not run 1,000 ({n.reason}).</> })),
          { lead: "Eligibility", text: "Only providers that reached at least 90 of 100 ready with zero quota refusals in 100 at once advanced to 1,000 at once. Microsandbox Shared qualified (100 of 100) while Microsandbox Standard did not (75 of 100), so Microsandbox Shared is shown directly here." },
          { lead: "Circuit breaker", text: "After 30 consecutive quota refusals the runner stops dispatching remaining slots so we don't hammer rate-limited APIs; skipped slots appear in the hover card." },
          { lead: "Run", text: `One wave per provider on ${runDay(data.runDate)} (sandbox-sdk commit ${data.sdkCommit}). Every created sandbox was confirmed destroyed after the wave.` },
        ]}
      />
    </>
  );
}
