import { agentData } from "@/lib/agent-data";
import { costKinds, formatPerThousand, TASKS_PER_PRICE } from "@/lib/cost";
import type { PricedKind } from "@/lib/cost";
import { providerPageOf } from "@/lib/provider-pages";
import type { ProviderId } from "@/lib/providers";
import { dataDate } from "@/lib/seo/pages";
import { trackIds, trackInfo } from "@/lib/tracks";
import type { TrackId } from "@/lib/tracks";

/** The free sandbox cost calculator, outside the page registry in pages.ts so the benchmark templates stay as they are. */
export const costCalculatorPath = "/tools/sandbox-cost-calculator/";

/** The last day the calculator's own words or layout changed; bump it with the page. */
const contentDate = "2026-12-08";

export const costCalculatorLastModified = contentDate > dataDate ? contentDate : dataDate;

export type CostKindLabel = (typeof costKinds)[PricedKind]["label"] | "Usage cost";

/** One provider in one track and workload, as plain data the client calculator can multiply. */
export interface CalculatorRow {
  id: ProviderId;
  name: string;
  page: string | null;
  per1000Usd: number | null;
  per1000Text: string | null;
  kind: CostKindLabel | null;
  status: string | null;
  counted: boolean;
  pick: boolean;
  whyNotCounted: readonly string[];
  completed: string;
  noCost: string | null;
  notes: readonly string[];
}

export interface CalculatorCase {
  track: TrackId;
  workload: string;
  pick: { name: string; per1000Usd: number } | null;
  certification: string;
  rows: readonly CalculatorRow[];
}

export interface CalculatorData {
  tracks: readonly { id: TrackId; label: string }[];
  workloads: readonly { id: string; label: string; what: string; footprint: string | null }[];
  cases: readonly CalculatorCase[];
  pilot: string;
  comingLater: string;
  costScope: string;
  runsPerProvider: number;
  generatedAt: string;
}

const kindLabel = (kind: PricedKind | null, usage: boolean): CostKindLabel | null => {
  if (kind === null) return null;
  return usage ? "Usage cost" : costKinds[kind].label;
};

/** Every number comes from agentData().whatATaskCosts, the realistic-workload pilot the results page publishes; nothing here is typed by hand. */
export function costCalculatorData(): CalculatorData {
  const d = agentData().whatATaskCosts;
  const cases = trackIds.flatMap((track) =>
    d.workloads.map((w): CalculatorCase => {
      const t = d.tracks[track]?.workloads[w.id];
      const pickId = t?.pick.pick?.provider ?? null;
      const rows = (t?.providers ?? []).map((r): CalculatorRow => {
        const usage = "origin" in r && r.origin === "usage-api";
        const notes = [
          ...("estimatedPart" in r && r.estimatedPart ? [r.estimatedPart.note] : []),
          ...("regionNote" in r && r.regionNote ? [`Priced ${r.regionNote.replace(/^priced /, "")}.`] : []),
          ...("costNote" in r && typeof r.costNote === "string" ? [r.costNote] : []),
        ];
        return {
          id: r.provider,
          name: r.name,
          page: providerPageOf(r.provider),
          per1000Usd: r.per1000CompletedUsd,
          per1000Text: r.per1000CompletedUsd === null ? null : formatPerThousand(r.per1000CompletedUsd / TASKS_PER_PRICE),
          kind: kindLabel(r.kind, usage),
          status: r.billingStatus,
          counted: r.counted,
          pick: r.provider === pickId,
          whyNotCounted: r.whyNotCounted,
          completed: r.notRun === r.attempts ? "not run" : r.completedText,
          noCost: r.noCost,
          notes,
        };
      });
      const pickRow = rows.find((r) => r.pick);
      return {
        track,
        workload: w.id,
        pick: pickRow && pickRow.per1000Usd !== null ? { name: pickRow.name, per1000Usd: pickRow.per1000Usd } : null,
        certification: t?.pick.certification ?? "",
        rows,
      };
    }),
  );
  return {
    tracks: trackIds.map((id) => ({ id, label: trackInfo[id].label })),
    workloads: d.workloads.map((w) => ({ id: w.id, label: w.label, what: w.what, footprint: w.footprint })),
    cases,
    pilot: d.pilot,
    comingLater: d.comingLater,
    costScope: d.costScope,
    runsPerProvider: d.runsPerProvider,
    generatedAt: d.source.generatedAt,
  };
}

let priced: ReadonlySet<ProviderId> | undefined;

/** Whether the calculator prices this provider on any track and workload, so a page links to it only where it has a number. */
export function inCostCalculator(id: ProviderId): boolean {
  priced ??= new Set(costCalculatorData().cases.flatMap((c) => c.rows.filter((r) => r.per1000Usd !== null).map((r) => r.id)));
  return priced.has(id);
}
