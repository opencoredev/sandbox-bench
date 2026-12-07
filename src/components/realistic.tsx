import type { ReactNode } from "react";

import { Break, Columns, axisMax, layout } from "@/components/columns";
import type { Bar, Column } from "@/components/columns";
import type { TierView } from "@/lib/tiers";
import { Disclosure } from "@/components/disclosure";
import { ChartHead, CompactNotes, Footnotes, Who, sentence } from "@/components/metric-chart";
import { TabCard } from "@/components/tabs";
import type { Track } from "@/lib/data";
import { markFill, rowFill } from "@/lib/marks";
import { isExtraTier, providerColor, providerName } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";
import {
  billingText,
  costCovers,
  completedText,
  flagsOf,
  headlineRows,
  holdUsageTag,
  idleGroups,
  idleLabel,
  idleOutcome,
  idleRefusal,
  notCountedWhy,
  isCounterfactual,
  laterLine,
  runNotes,
  vercelHeldOpenLine,
  multipleNote,
  multipleText,
  resumeFailed,
  rowUsageTag,
  noCostReason,
  perThousand,
  profileFootprintNote,
  profileIds,
  profileInfo,
  profileWhat,
  runTrackOf,
  scopeNotes,
  taskPick,
  wallText,
  wilsonText,
  wrongSizeWhy,
} from "@/lib/realistic";
import type { Costed, IdleGroup, IdlePoint, ProfileId, RealisticData, RealisticRow, RunTrack } from "@/lib/realistic";
import { realistic } from "@/lib/realistic-data";
import { regionFor } from "@/lib/plan-minimum";
import { qualify } from "@/lib/cost";
import type { TrackId } from "@/lib/data";

/** The section id, shared with the stat strip and the nav that link here. */
export const taskCostSection = "task-cost";

const cap = (s: string) => s.replace(/^\w/, (c) => c.toUpperCase());

const names = (ids: readonly ProviderId[]) => ids.map((id, i) => <span key={id}>{i > 0 ? (i === ids.length - 1 ? " and " : ", ") : ""}<Who id={id} /></span>);

/**
 * The cheapest provider, and any cheaper bar that couldn't count, with why
 * (a list-price estimate, too many failed runs, or the wrong machine size on Same machine).
 */
function Pick({ costed }: { costed: readonly Costed[] }) {
  const p = taskPick(costed);
  switch (p.kind) {
    case "picked":
      return (
        <div className="mb-m flex flex-col gap-xxs text-s text-pretty">
          <p>
            <span className="text-neutral-7">{p.label}:</span> <Who id={p.pick.provider} />{" "}
            <span className="font-mono tabular-nums text-neutral-10">{perThousand(p.pick.cost.usdPerCompleted)}</span> <span className="text-neutral-7">per 1,000</span>
          </p>
          {p.lower.map((r) => (
            <p key={r.provider} className="text-xs text-neutral-7" {...(isExtraTier(r.provider) ? { "data-tier-extra": "" } : {})}>
              Not counted: <Who id={r.provider} /> {perThousand(r.cost.usdPerCompleted)} ({lowerWhy(r)}).
            </p>
          ))}
          <p className="text-xs text-neutral-7">{costCovers}</p>
        </div>
      );
    case "none":
      return (
        <div className="mb-m flex flex-col gap-xxs text-s text-pretty">
          <p className="font-medium">{p.label}: no provider meets the pick rule.</p>
          {p.lower.map((r) => (
            <p key={r.provider} className="text-xs text-neutral-7" {...(isExtraTier(r.provider) ? { "data-tier-extra": "" } : {})}>
              Not counted: <Who id={r.provider} /> {perThousand(r.cost.usdPerCompleted)} ({lowerWhy(r)}).
            </p>
          ))}
          <p className="text-xs text-neutral-7">{costCovers}</p>
        </div>
      );
    case "empty":
      return null;
    default: {
      const _exhaustive: never = p;
      return _exhaustive;
    }
  }
}

/** Why a cheaper bar isn't the pick: a list-price estimate, the wrong size, or too many failed runs. */
const lowerWhy = (r: Costed) => notCountedWhy(r).join("; ");

export { Pick as CheapestLine };

/** A pinned region's price multiplier beside the figure ("us-east rate, 1.75× base price"), as the quick-task charts say it. */
const priceNote = (id: ProviderId, track: TrackId | undefined) => (track ? regionFor(id, track)?.short : undefined);

/** The chart's columns, one per costed provider. The phone rows draw their bars from the same columns. */
export function columnsOf(costed: readonly Costed[], track?: TrackId): Column[] {
  return costed.map((row) => {
    // Only a usage cost (Archil's) carries a tag, as on the quick-task and held-open charts; every other bar draws as before.
    const tag = rowUsageTag(row);
    return {
      provider: row.provider,
      label: perThousand(row.cost.usdPerCompleted),
      ...(tag === null ? {} : { tag }),
      note: priceNote(row.provider, track),
      segments: [{ value: row.cost.usdPerCompleted, color: providerColor(row.provider), fill: "solid" }],
      detail: [
        ["Per 1,000 completed", `${perThousand(row.cost.usdPerCompleted)}${tag === null ? "" : ` (${tag})`}`],
        ["Completed", completedText(row)],
        ...(row.medianWallS === null ? [] : [["Median time", wallText(row.medianWallS)] as const]),
        sentence(cap(billingText(row.provider))),
      ],
    };
  });
}

const notRun = (row: RealisticRow) => row.notRun === row.attempts;

/** "Not run" or "default too small": a word or two for the row; the full reason is in its details. */
const shortReason = (row: RealisticRow) =>
  row.reasons.some((r) => r.reason === "default-size-too-small")
    ? "default machine too small, not run"
    : row.reasons.some((r) => r.reason === "tier-same-machine-only")
      ? "CPU tier, 4 vCPU track only"
      : row.prepare?.kind === "insufficient-disk"
        ? "out of disk, no run completed"
        : "no run completed";

/** The whole machine at list price per 1,000, "at least" where the comparator is a lower bound, and whether it is a counterfactual. */
function wholeLine(row: RealisticRow) {
  const w = row.cost?.wholeMachineUsdPerCompleted ?? null;
  if (w === null || !row.cost) return "Whole machine at list price: not available.";
  const amount = qualify({ amount: perThousand(w), bound: row.cost.wholeMachineBound });
  const lower = row.cost.wholeMachineBound === "lower" ? ", a lower bound: it prices only the resources requested, and the provider also bills use above them" : "";
  return `Whole machine at list price: ${amount} per 1,000${lower}${isCounterfactual(row.provider) ? ", a counterfactual: it bills usage, not the whole machine" : ""}.`;
}

/** The longer explanations, folded under each provider's row. */
function RowDetails({ row, track }: { row: RealisticRow; track: TrackId | undefined }) {
  const lines = [
    ...(row.cost ? [] : [`${cap(noCostReason(row))}.`]),
    // Only what the runs did (failures, machine size); how the cost was priced isn't graded.
    ...flagsOf(row).flatMap((f) => (f.status === null && f.short !== "not eligible" && f.short !== "not attributable" && f.short !== "wrong size" ? [sentence(cap(f.text))] : [])),
    // The size reason the pick uses: the harness's flag, or the track's own exact-size rule where the flag is missing.
    ...wrongSizeWhy(row).map((t) => sentence(cap(t))),
    ...(row.costNote ? [sentence(cap(row.costNote))] : []),
    ...[track ? regionFor(row.provider, track) : null].flatMap((r) => (r ? [sentence(cap(r.long))] : [])),
    ...(notRun(row) ? [] : [`Completed ${completedText(row)}, 95% interval ${wilsonText(row)}.`]),
    sentence(`Billing: ${billingText(row.provider)}`),
    ...(row.cost ? [wholeLine(row)] : []),
  ];
  return (
    <ul className="flex flex-col gap-xxs pb-s pl-s text-xs text-neutral-7 sm:pl-[calc(9rem+var(--space-s))]">
      {lines.map((l, i) => (
        <li key={i}>{l}</li>
      ))}
    </ul>
  );
}

// The phone price column has one fixed width, so every row's bar track is the same width and bar length follows cost.
const rowGrid =
  "grid w-full grid-cols-[5.25rem_minmax(0,1fr)_4rem] items-center gap-x-2.5 gap-y-xxs text-left sm:grid-cols-[9rem_5.5rem_minmax(0,1fr)_5rem_6.5rem] sm:items-baseline sm:gap-x-s";

/**
 * Each provider's bar as the chart lays it out: the chart's own axis end
 * (an outlier more than 4x the runner-up is cut short) and its break mark.
 * The phone rows draw exactly these, so the two views can't disagree.
 */
export function rowBars(costed: readonly Costed[], view: TierView = "one"): Map<ProviderId, Bar> {
  const all = columnsOf(costed);
  // Each tier view's own scale, as the chart draws one copy per view (components/columns.tsx).
  const columns = view === "one" ? all.filter((c) => !isExtraTier(c.provider)) : all;
  const max = axisMax(columns);
  return new Map(columns.map((c) => [c.provider, layout(c, max)]));
}

/** A row's bar in each tier view; `one` is undefined for a tier row, which shows only under Every CPU tier. */
type RowBars = { one: Bar | undefined; all: Bar | undefined };

const sameBar = (a: Bar | undefined, b: Bar | undefined) => a?.length === b?.length && a?.broken === b?.broken;

/**
 * The bar a phone shows inside the row, in place of a separate chart: the
 * chart's length, break and colour.
 */
function RowBar({ row, bars }: { row: RealisticRow; bars: RowBars }) {
  // A first tier's bar can be scaled differently once hidden tiers join the chart; draw each view's and let CSS pick.
  if (bars.one && bars.all && !sameBar(bars.one, bars.all))
    return (
      <>
        <span data-tier-view="one">
          <OneBar row={row} bar={bars.one} />
        </span>
        <span data-tier-view="all">
          <OneBar row={row} bar={bars.all} />
        </span>
      </>
    );
  return <OneBar row={row} bar={isExtraTier(row.provider) ? bars.all : bars.one} />;
}

function OneBar({ row, bar }: { row: RealisticRow; bar: Bar | undefined }) {
  if (!row.cost || !bar) return <span aria-hidden className="sm:hidden" />;
  const color = providerColor(row.provider);
  return (
    <span aria-hidden data-bar-share={bar.length.toFixed(6)} className="flex h-3 items-stretch border-l border-neutral-4 sm:hidden">
      <span className="relative rounded-r-xs" style={{ width: `${bar.length * 100}%`, minWidth: 2, ...markFill(rowFill(row.provider, "solid"), color) }}>
        {bar.broken === null ? null : <Break color={color} along="x" />}
      </span>
    </span>
  );
}

/**
 * One provider: cost, kind and status, completion and time, with the longer
 * explanation behind a disclosure. On phones the row also carries the bar, so
 * the chart isn't drawn a second time above the list.
 */
function ProviderRow({ row, bars, track }: { row: RealisticRow; bars: RowBars; track: TrackId | undefined }) {
  // A usage cost (Archil's) adds its tag beside the price, as the chart's bar does; every other row's note is as before.
  const usage = rowUsageTag(row);
  const price = row.cost ? priceNote(row.provider, track) : undefined;
  const note = !row.cost ? shortReason(row) : usage === null ? price : [price, usage].filter(Boolean).join(" · ");
  return (
    <li className="border-t border-neutral-3" {...(isExtraTier(row.provider) ? { "data-tier-extra": "" } : {})}>
      <Disclosure
        className="gap-0"
        triggerClassName="w-full items-center gap-s py-s hover:bg-neutral-3/40"
        summary={
          <span className={rowGrid}>
            <span className="text-s leading-[1.1] font-medium">
              <Who id={row.provider} />
            </span>
            <RowBar row={row} bars={bars} />
            <span className="text-right font-mono text-xs text-neutral-10 tabular-nums sm:text-left">
              <span className="sr-only">Per 1,000 completed: </span>
              {row.cost ? perThousand(row.cost.usdPerCompleted) : "n/a"}
            </span>
            <span className={`col-span-3 text-xs text-neutral-8 sm:col-span-1 ${note ? "" : "hidden sm:block"}`}>{note ?? ""}</span>
            <span className="col-span-3 font-mono text-xs text-neutral-8 tabular-nums sm:col-span-1">
              {notRun(row) ? (
                <>
                  <span className="font-sans sm:hidden">Not run</span>
                  <span className="hidden sm:inline">not run</span>
                </>
              ) : (
                <>
                  <span className="font-sans sm:sr-only">Completed </span>
                  {completedText(row)}
                </>
              )}
              {row.medianWallS === null ? null : (
                <span className="text-neutral-7 sm:hidden">
                  {" · "}
                  <span className="font-sans">median </span>
                  {wallText(row.medianWallS)}
                </span>
              )}
            </span>
            <span className="hidden font-mono text-xs text-neutral-8 tabular-nums sm:block">
              <span className="sr-only">Median time </span>
              {row.medianWallS === null ? "n/a" : wallText(row.medianWallS)}
            </span>
          </span>
        }
      >
        <RowDetails row={row} track={track} />
      </Disclosure>
    </li>
  );
}

/** Every provider in the workload, run or not, one row each. */
export function ProviderRows({ costed, uncosted, track }: { costed: readonly Costed[]; uncosted: readonly RealisticRow[]; track?: TrackId }) {
  const one = rowBars(costed, "one");
  const all = rowBars(costed, "all");
  const rows = [...costed, ...uncosted];
  return (
    <div className="mt-s sm:mt-l">
      <p aria-hidden className={`${rowGrid} hidden pr-l pb-xs text-xs text-neutral-7 sm:grid`}>
        <span>Provider</span>
        <span>Per 1,000</span>
        <span>Note</span>
        <span>Completed</span>
        <span>Median time</span>
      </p>
      <ul className="flex flex-col">
        {rows.map((row) => (
          <ProviderRow key={row.provider} row={row} bars={{ one: one.get(row.provider), all: all.get(row.provider) }} track={track} />
        ))}
      </ul>
    </div>
  );
}

/** "Not in the chart: Daytona, E2B and Superserve (its default machine is too small …)", one group per reason. */
function NotInChart({ rows: all }: { rows: readonly RealisticRow[] }) {
  // A CPU tier past a provider's first says why it has no cost in the tier table; on Default machines it never runs.
  const rows = all.filter((r) => !isExtraTier(r.provider));
  if (rows.length === 0) return null;
  const groups = new Map<string, ProviderId[]>();
  for (const r of rows) groups.set(noCostReason(r), [...(groups.get(noCostReason(r)) ?? []), r.provider]);
  return (
    <p className="mt-s text-xs text-pretty text-neutral-8">
      Not in the chart:{" "}
      {[...groups].map(([why, ids], i) => (
        <span key={why}>
          {i > 0 ? "; " : ""}
          {names(ids)} ({why})
        </span>
      ))}
      .
    </p>
  );
}

/** The notes every workload chart carries, one short point each. */
function profileNotes(data: RealisticData, track: RunTrack, rows: readonly RealisticRow[], footprint: string | null) {
  const has = (id: ProviderId) => rows.some((r) => r.provider === id && r.cost !== null);
  return [
    { lead: "Runs", text: `${data.coverage.headline.attempts} per provider for each workload and machine. Too few for a statistical ranking, so read the costs as descriptive.` },
    ...(footprint ? [{ lead: "Workload size", text: footprint }] : []),
    { lead: "Cost per task", text: "The cost of every attempt divided by the tasks that completed. Each task starts from the provider's base image and installs its own toolchain." },
    ...scopeNotes(data),
    { lead: "Cheapest", text: "The lowest cost from the provider's bill or usage meter, with at most 1 incomplete run, on the CPU tier a new account gets. List-price estimates are shown but not picked. On Same machine, only providers that measured 4 vCPU and 8 GiB count." },
    { lead: "Whole machine at list price", text: "The machine's published rate over each task's billed time. For providers that bill usage, this is a what-if, not their bill." },
    ...(track === "default" ? [{ lead: "Default machines", text: "Each provider's own default size, so sizes differ. A default too small for the workload wasn't run, and that isn't counted as a failure." }] : []),
    ...(has("boxd") && data.fx ? [{ lead: "boxd", text: `Bills in euros, converted at ${data.fx.eurToUsd} dollars per euro (the ${data.fx.date} rate).` }] : []),
    ...(has("vercel") ? [{ lead: "Vercel", text: "Costs include data transfer at $0.15 per GB. Its Nov 16 bill was $1.47 against our meter's $1.70." }] : []),
    ...runNotes,
    { lead: "Billing status", text: `Most costs come from provider meters or estimates, not settled bills. ${laterLine}` },
  ];
}

function ProfileChart({ track, profile }: { track: Track; profile: ProfileId }) {
  const run = runTrackOf[track.id];
  const { costed, uncosted } = headlineRows(realistic, run, profile);
  const w = realistic.workloads?.[profile] ?? null;
  const footprint = profileFootprintNote(w);
  const machine = run === "default" ? "Each provider's default machine" : "4 vCPU, 8 GiB";
  const machineShort = run === "default" ? "Default machines · sizes vary" : "Same machine · 4 vCPU, 8 GiB";
  const title = `${profileInfo[profile].label}: cost per 1,000 completed tasks`;
  return (
    <>
      {/* Phones keep the workload line and a short machine line, since the track switch can be far above; the dollar sign says the currency. */}
      <ChartHead
        title={title}
        sub={
          <>
            {profileWhat(profile, w)}
            <span className="hidden sm:inline"> · {machine} · US dollars · Lower is better</span>
            <span className="block sm:hidden">{machineShort}</span>
          </>
        }
      />
      <Pick costed={costed} />
      {/* Phones get the bars inside the provider rows below instead, so nothing is listed twice. */}
      {costed.length > 0 ? (
        <div className="hidden sm:block">
          <Columns columns={columnsOf(costed, track.id)} label={`${title} by provider`} />
        </div>
      ) : null}
      {/* Phones list the uncosted providers as rows below. */}
      <div className="hidden sm:block">
        <NotInChart rows={uncosted} />
      </div>
      <ProviderRows costed={costed} uncosted={uncosted} track={track.id} />
      <Footnotes items={profileNotes(realistic, run, [...costed, ...uncosted], footprint)} />
    </>
  );
}

/** One card per track, a tab per workload. */
export function TaskCost({ track }: { track: Track }) {
  return (
    <TabCard
      label="What a task costs"
      section={taskCostSection}
      tabs={profileIds.map((profile) => ({ id: profile, label: profileInfo[profile].label, content: <ProfileChart track={track} profile={profile} /> }))}
    />
  );
}

/** The cheapest provider in a few words, for a headline chart's label. */
function CheapestShort({ costed }: { costed: readonly Costed[] }) {
  const p = taskPick(costed);
  switch (p.kind) {
    case "picked":
      return (
        <>
          cheapest <Who id={p.pick.provider} /> <span className="font-mono tabular-nums">{perThousand(p.pick.cost.usdPerCompleted)}</span>
        </>
      );
    case "none":
      return <>{p.label.toLowerCase()}</>;
    case "empty":
      return <>no costs yet</>;
    default: {
      const _exhaustive: never = p;
      return _exhaustive;
    }
  }
}

/**
 * The headline card's chart: both workloads' cost per 1,000 on one track, each
 * a compact chart across the card, with a cheaper bar that can't count and the providers with
 * no cost in one small block under it.
 */
/**
 * Why the costs are so far apart, in one line: the cheapest and dearest fix
 * and test per 1,000 on the track, each provider's first tier, and the billing
 * differences behind the gap. Nothing when fewer than two providers have a cost.
 */
function CostSpread({ track }: { track: Track }) {
  const costs = headlineRows(realistic, runTrackOf[track.id], "fix-and-test").costed.flatMap((r) => (isExtraTier(r.provider) ? [] : [r.cost.usdPerCompleted]));
  if (costs.length < 2) return null;
  return (
    <p className="text-s text-pretty text-neutral-8">
      Fix and test runs {perThousand(Math.min(...costs))} to {perThousand(Math.max(...costs))}{" "}
      because list rates and billing models both differ widely: from $0.004/vCPU-hr on Instabox to $0.128/active vCPU-hr plus memory and data transfer on Vercel, alongside whole-machine billing, flat per-size rates, and regional multipliers (Modal&apos;s US-East rate is 1.75x its base).
    </p>
  );
}

export function TaskCostHeadline({ track }: { track: Track }) {
  const run = runTrackOf[track.id];
  // One above the other: side by side, fourteen price labels per half collide.
  return (
    <div className="flex flex-col gap-xl">
      <CostSpread track={track} />
      {profileIds.map((profile) => {
        const { costed, uncosted } = headlineRows(realistic, run, profile);
        const p = taskPick(costed);
        const lower = p.kind === "empty" ? [] : p.lower;
        return (
          <div key={profile} className="min-w-0">
            <p className="mb-s text-s text-pretty text-neutral-7">
              <span className="font-medium text-neutral-10">{profileInfo[profile].label}</span> · <CheapestShort costed={costed} />
            </p>
            {/* No track, so no region note under a column, where a compact chart's slanted names would cross it; it goes in the notes.
                A usage cost's tag (Archil's) moves there too, and stays in the bar's accessible label. */}
            {costed.length > 0 ? (
              <Columns columns={columnsOf(costed).map((c) => ({ ...c, tag: undefined }))} label={`${profileInfo[profile].label}: cost per 1,000 completed tasks by provider`} compact linked />
            ) : null}
            <CompactNotes
              items={[
                ...costed.flatMap((r) => {
                  const tag = rowUsageTag(r);
                  return tag === null ? [] : [{ mark: undefined, id: r.provider, note: tag }];
                }),
                ...costed.flatMap((r) => {
                  const note = priceNote(r.provider, track.id);
                  return note ? [{ mark: undefined, id: r.provider, note: `priced at its ${note}` }] : [];
                }),
                ...lower.map((r) => ({ mark: undefined, id: r.provider, note: `not counted as cheapest: ${lowerWhy(r)}` })),
                ...uncosted.map((r) => ({ mark: undefined, id: r.provider, note: `no cost (${noCostReason(r)})` })),
              ]}
            />
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Idle: fix and test, then the sandbox left open.

/** The wait's outcome in a word or two, or null when every run completed. */
const idleOutcomeShort = (p: IdlePoint) =>
  p.stopped ? { text: "stopped", tone: "text-error" } : resumeFailed(p) ? { text: "resume failed", tone: "text-warning" } : p.completed < p.runs ? { text: `${p.completed} of ${p.runs} done`, tone: "text-warning" } : null;

/**
 * One wait's bar, on its provider's own scale. Fixed columns for the multiple
 * and the cost, with the outcome on its own line, so every bar track has one
 * width. Where no run resumed, the bar and figures are muted: they are what the
 * failed runs cost, not a price for leaving work open.
 */
function IdleBar({ point, provider, max }: { point: IdlePoint; provider: ProviderId; max: number }) {
  const usd = point.medianCostUsd;
  const share = usd === null ? 0 : Math.min(usd / max, 1);
  const multiple = multipleText(point);
  const outcome = idleOutcomeShort(point);
  const failed = resumeFailed(point);
  // Only a usage cost (Archil's) carries a tag, and only a wait with a known refusal a reason; every other bar draws as before.
  const tag = holdUsageTag(point);
  const refusal = idleRefusal(point);
  const label = `${idleLabel(point)}: ${usd === null ? "n/a" : `${perThousand(usd)} per 1,000`}${tag ? `, ${tag}` : ""}${multiple ? ` (${multiple} the no-wait cost)` : ""}, ${point.completed} of ${point.runs} completed${refusal ? ` (${refusal.short})` : ""}${point.stopped ? ", stopped while idle" : ""}${failed ? ", resume failed, so not a price for leaving work open" : ""}`;
  return (
    // Phones put the multiple on the line under the bar, so the bar track keeps its width; wider screens give it a fixed column.
    <div role="listitem" aria-label={label} className="grid grid-cols-[3.75rem_minmax(0,1fr)_4.5rem] items-center gap-x-2.5 sm:grid-cols-[3.75rem_minmax(0,1fr)_3.25rem_4.5rem]">
      <span aria-hidden className="text-xs text-neutral-8">
        {idleLabel(point)}
      </span>
      <div aria-hidden data-idle-share={share.toFixed(6)} className={`relative flex h-3 items-stretch border-l border-neutral-4 ${failed ? "opacity-40" : ""}`}>
        <div className="rounded-r-xs" style={{ width: `${share * 100}%`, minWidth: 2, ...markFill(rowFill(provider, "solid"), providerColor(provider)) }} />
      </div>
      <span aria-hidden className={`hidden text-right font-mono text-xxs whitespace-nowrap tabular-nums sm:block ${failed ? "text-neutral-6" : "text-neutral-8"}`}>
        {multiple ?? ""}
      </span>
      <span aria-hidden className={`text-right font-mono text-xs whitespace-nowrap tabular-nums ${failed ? "text-neutral-6" : "text-neutral-10"}`}>
        {usd === null ? "n/a" : perThousand(usd)}
      </span>
      {outcome || multiple ? (
        <span aria-hidden className={`col-span-2 col-start-2 -mt-0.5 text-xxs leading-tight sm:col-span-3 ${outcome ? "" : "sm:hidden"}`}>
          {multiple ? <span className={`font-mono tabular-nums sm:hidden ${failed ? "text-neutral-6" : "text-neutral-8"}`}>{multiple}</span> : null}
          {multiple && outcome ? <span className="sm:hidden"> · </span> : null}
          {outcome ? <span className={outcome.tone}>{outcome.text}</span> : null}
          {refusal ? <span className="text-neutral-7"> ({refusal.short})</span> : null}
        </span>
      ) : null}
      {tag ? (
        // Under the amount, in the cost table's tag style, so the bar track keeps its width.
        <span aria-hidden className="col-span-full -mt-0.5 text-right text-xxs leading-tight text-neutral-7">
          {tag}
        </span>
      ) : null}
    </div>
  );
}

/**
 * One provider's three waits, on the provider's own
 * scale: costs run from about $1 to over $1,000 per 1,000, so one shared axis
 * would leave most bars as slivers. Compare providers by the printed figures.
 */
function IdleProvider({ group }: { group: IdleGroup }) {
  const max = Math.max(...group.points.map((p) => p.medianCostUsd ?? 0), Number.EPSILON);
  const region = regionFor(group.provider, "same-spec");
  return (
    <div className="flex min-w-0 flex-col gap-xs">
      <p className="text-s">
        <Who id={group.provider} />
        {priceNote(group.provider, "same-spec") ? <span className="block text-xxs text-neutral-8">{priceNote(group.provider, "same-spec")}</span> : null}
        {region ? <span className="sr-only">{region.long}</span> : null}
      </p>
      <div role="list" aria-label="Cost with the sandbox left open" className="flex flex-col gap-xxs">
        {group.points.map((p) => (
          <IdleBar key={p.idle} point={p} provider={group.provider} max={max} />
        ))}
      </div>
    </div>
  );
}

/** A small line under a table value (Archil's usage-cost tag or refusal), as on the cost table; nothing when there is none. */
const TableTag = ({ text }: { text: string | null }) => (text === null ? null : <span className="block font-sans text-xxs leading-tight text-neutral-7">{text}</span>);

function IdleTable({ groups }: { groups: readonly IdleGroup[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left text-xs">
        <thead>
          <tr className="text-neutral-7">
            {["Provider", "Wait", "Completed", "Median cost, per 1,000", "vs no wait", "Median wake", "State change while idle"].map((h) => (
              <th key={h} scope="col" className="py-2 pr-4 font-normal">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.flatMap((g) =>
            g.points.map((p) => (
              <tr key={`${g.provider}${p.idle}`} className="align-top">
                <th scope="row" className="py-1.5 pr-4 font-medium">
                  <Who id={g.provider} />
                </th>
                <td className="py-1.5 pr-4">{idleLabel(p)}</td>
                <td className="py-1.5 pr-4 font-mono tabular-nums">
                  {p.completed} of {p.runs}
                  <TableTag text={idleRefusal(p)?.short ?? null} />
                </td>
                <td className="py-1.5 pr-4 font-mono tabular-nums">
                  {p.medianCostUsd === null ? "n/a" : perThousand(p.medianCostUsd)}
                  <TableTag text={holdUsageTag(p)} />
                </td>
                <td className="py-1.5 pr-4 font-mono tabular-nums">{multipleText(p) ?? "n/a"}</td>
                <td className="py-1.5 pr-4 font-mono tabular-nums">{p.medianWakeMs === null ? "n/a" : `${(p.medianWakeMs / 1000).toFixed(2)} s`}</td>
                <td className="py-1.5 pr-4 text-neutral-8">{p.transitions.length ? p.transitions.join(", ") : "none seen"}</td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  );
}

/** "Not in this test: Freestyle and Luxor (no billing data we can read) and Superserve (account totals only).", one group per short reason. */
function NotTested() {
  const groups = new Map<string, ProviderId[]>();
  // A CPU tier past a provider's first is idle-tested, or not, with its provider; naming it here would repeat Beam.
  for (const n of realistic.coverage.idle.notTested.filter((x) => !isExtraTier(x.provider))) groups.set(n.short, [...(groups.get(n.short) ?? []), n.provider]);
  const parts = [...groups];
  if (parts.length === 0) return null;
  return (
    <p className="mt-s text-xs text-pretty text-neutral-8">
      Not in this test:{" "}
      {parts.map(([why, ids], i) => (
        <span key={why}>
          {i > 0 ? (i === parts.length - 1 ? " and " : ", ") : ""}
          {names(ids)} ({why})
        </span>
      ))}
      .
    </p>
  );
}

/** Cost of fix and test with the sandbox left open 0, 10 or 60 minutes, same machine, and who stopped it. */
export function IdleChart() {
  const groups = idleGroups(realistic);
  if (groups.length === 0) return null;
  const { idle } = realistic.coverage;
  const stopped = groups.filter((g) => g.stoppedAt).map((g) => g.provider);
  const failed = groups.filter((g) => !g.stoppedAt && g.resumeFailedAt);
  const lines: ReactNode[] = [
    ...(stopped.length ? [<span key="s">Stopped the sandbox during the hour, so the work couldn&apos;t resume: {names(stopped)}.</span>] : []),
    ...failed.map((g) => (
      <span key={g.provider}>
        {" "}
        <Who id={g.provider} />: {idleOutcome(g)}.
      </span>
    )),
  ];
  return (
    <>
      <ChartHead
        title="What leaving the sandbox open costs"
        sub="Fix and test, then left idle on each provider's default settings, then a resume step (git status and the tests) · Same machine, 4 vCPU, 8 GiB · US dollars"
        meta={`${idle.attempts} runs per provider and wait. Median cost per attempt × 1,000, including fix, wait, resume and failed attempts. Each provider's bars use its own scale. ${multipleNote} Providers whose sandbox stopped or couldn't resume come last.`}
      />
      {lines.length ? <p className="mb-m text-s text-pretty">{lines}</p> : null}
      <div className="grid gap-x-xl gap-y-l md:grid-cols-2 xl:grid-cols-3">
        {groups.map((g) => (
          <IdleProvider key={g.provider} group={g} />
        ))}
      </div>
      <NotTested />
      <Disclosure className="mt-m gap-xs" triggerClassName="w-fit justify-start text-s text-neutral-7 hover:text-neutral-10" summary="Every number">
        <IdleTable groups={groups} />
      </Disclosure>
      <Footnotes
        items={[
          { lead: "Paired runs", text: "Each run is paired with a no-wait run (fix and test, then resume straight away). On most providers the idle part can't be measured alone." },
          { lead: "While waiting", text: "Nothing runs in the sandbox: no command, open stream or keepalive from us. Each provider's default idle, standby and pause behaviour applies." },
          ...(groups.some((g) => g.provider === "vercel") ? [{ lead: "Vercel", text: vercelHeldOpenLine.replace(/^Vercel's /, "Its ") }] : []),
          ...groups.flatMap((g) => g.points.flatMap((p) => [idleRefusal(p)].flatMap((r) => (r ? [{ lead: `${providerName(g.provider)}, ${idleLabel(p)}`, text: sentence(r.text) }] : [])))),
          ...scopeNotes(realistic),
          ...runNotes,
          { lead: "Billing status", text: `Most costs come from provider meters or estimates, not settled bills. ${laterLine}` },
        ]}
      />
    </>
  );
}
