import type { ReactNode } from "react";

import { Disclosure } from "@/components/disclosure";
import type { DetailLine } from "@/components/hover-card";
import { Columns } from "@/components/columns";
import { ProviderName } from "@/components/provider-name";
import type { Column } from "@/components/columns";
import type { Metric, MetricValue, Track } from "@/lib/data";
import { formatCount, formatShort, formatValue, unitName } from "@/lib/format";
import { absentNote, allocationNotes, mergeNotes, sentence } from "@/lib/notes";
import type { Notes } from "@/lib/notes";
import { isExtraTier, isProviderId, providerColor } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";
import { hasTrace } from "@/lib/traces";
import type { TraceKind } from "@/lib/traces";

export type { Notes };

/** Metrics whose columns open a time breakdown. */
const traceOf: Partial<Record<string, TraceKind>> = { cold: "cold", "tool-replay": "replay" };

/** A chart's title and its one-line "what and which way" subtitle, as Artificial Analysis writes them. */
/** `meta`: an optional second line, for when and how the data was collected. */
export function ChartHead({ title, sub, meta }: { title: string; sub: ReactNode; meta?: ReactNode }) {
  return (
    <div className="mb-m">
      <h3 className="text-m font-medium">{title}</h3>
      <p className="mt-xxs text-xs text-neutral-7">{sub}</p>
      {meta === undefined ? null : <p className="mt-xxs text-xs text-neutral-7">{meta}</p>}
    </div>
  );
}

/**
 * A chart's notes, folded into one "Notes (n)" disclosure so the chart stays
 * the first thing read: one bullet each, an optional bold lead, marks keeping
 * their numbers.
 */
export function Footnotes({ items }: { items: readonly { mark?: number; lead?: string; text: ReactNode; /** The row the note is about, so a hidden CPU tier's note hides with it. */ about?: ProviderId }[] }) {
  if (items.length === 0) return null;
  return (
    <Disclosure className="mt-m gap-xs" triggerClassName="w-fit justify-start text-s text-neutral-7 hover:text-neutral-10" summary={`Notes (${items.length})`}>
      <ul className="flex flex-col gap-xs text-xs leading-relaxed text-pretty text-neutral-8">
        {items.map((item, i) => (
          <li key={i} className="flex gap-xs" {...(item.about !== undefined && isExtraTier(item.about) ? { "data-tier-extra": "" } : {})}>
            {item.mark === undefined ? <span aria-hidden className="mt-[0.6em] size-1 shrink-0 rounded-full bg-neutral-6" /> : <span className="w-3 shrink-0 font-mono">{item.mark}</span>}
            <span className="max-w-[80ch]">
              {item.lead ? <span className="font-medium text-neutral-10">{item.lead}: </span> : null}
              {item.text}
            </span>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

type Measured = MetricValue & { p50: number };
const isMeasured = (v: MetricValue): v is Measured => v.p50 !== null;

const missingReason = (v: MetricValue | undefined) =>
  !v ? "not supported" : v.limitFailures > 0 ? "stopped by our plan's limit" : v.failures > 0 ? "failed every attempt" : "not supported";

/** Why a provider has no bar. Failed attempts come first, so a machine note never reads as the cause. */
const noResultReason = (v: MetricValue | undefined, note: string | undefined) =>
  (v && v.failures > 0 ? `${missingReason(v)}${note ? `; ${note}` : ""}` : (note ?? missingReason(v))).replace(/\.$/, "");

/** Attempts "100" or "30, 1 failed": every attempt counts, failed ones included. */
const attemptsRow = (v: Pick<MetricValue, "n" | "failures">): DetailLine => [
  "Attempts",
  `${formatCount(v.n + v.failures)}${v.failures ? `, ${formatCount(v.failures)} failed` : ""}`,
];

const better = (m: Metric) => (m.better === "lower" ? "Lower is better" : "Higher is better");

export const metricSubtitle = (m: Metric, what: string) => `${what} · Median ${unitName[m.unit]} · ${better(m)}`;

/** Footnotes every chart in a track carries: providers the track leaves out, and where this chart's data came from if not the main run. */
export const trackFootnotes = (track: Track, source?: string) => [
  ...track.absent.map((id) => ({ text: <><Who id={id} />: {absentNote(track, id)}</> })),
  ...(source && track.sourceNotes[source] ? [{ text: track.sourceNotes[source] }] : []),
];

export { sentence };

/**
 * Median of one metric per provider, best first, with p95 and sample size on
 * hover. `compact` drops the title and footnotes for a headline card. In the
 * same-machine track every provider whose machine differs gets a mark and a
 * note, whatever the chart.
 */
export function MetricChart({
  track,
  metric,
  title = metric.label,
  what,
  notes: own = {},
  only,
  compact = false,
  empty = "Not collected in this release.",
  highlight,
}: {
  track: Track;
  metric: Metric;
  title?: string;
  /** What was timed, ahead of the unit and direction. */
  what: string;
  notes?: Notes;
  /** Limit the chart to these providers. */
  only?: readonly ProviderId[];
  compact?: boolean;
  /** What a chart with no results says instead. */
  empty?: string;
  /** A provider page's chart: this provider stays bright and the rest dim. */
  highlight?: ProviderId;
}) {
  if (metric.values.length === 0)
    return compact ? (
      <ComingNext compact>Not collected in this release.</ComingNext>
    ) : (
      <>
        <ChartHead title={title} sub={metricSubtitle(metric, what)} />
        <ComingNext>{empty}</ComingNext>
        <Footnotes
          items={[
            ...Object.entries(own).flatMap(([id, note]) => (isProviderId(id) && note ? [{ text: <><Who id={id} />: {sentence(note)}</> }] : [])),
            ...trackFootnotes(track, metric.id),
          ]}
        />
      </>
    );
  const providers = track.providers;
  const notes = mergeNotes(allocationNotes(track), own);
  const ids = only ?? providers.map((p) => p.id);
  const values = ids.map((id) => ({ id, value: metric.values.find((v) => v.provider === id) }));
  const sign = metric.better === "lower" ? 1 : -1;
  const measured = values
    .flatMap(({ value }) => (value && isMeasured(value) ? [value] : []))
    .sort((a, b) => sign * (a.p50 - b.p50));
  // A CPU tier past a provider's first runs only the tests its CPU can move (lib/providers.ts), so a gap there is by design, not a missing result.
  const missing = values.filter(({ id, value }) => (!value || !isMeasured(value)) && !isExtraTier(id));
  // Providers left out of this chart on purpose still get their note.
  const leftOut = only ? providers.flatMap((p) => (only.includes(p.id) || !notes[p.id] ? [] : [p.id])) : [];

  const kind = traceOf[metric.id];
  let next = 0;
  const marks = new Map<ProviderId, number>();
  for (const v of measured) if (notes[v.provider]) marks.set(v.provider, ++next);

  const columns: Column[] = measured.map((v) => ({
    provider: v.provider,
    label: formatShort(v.p50, metric.unit),
    mark: marks.get(v.provider),
    trace: kind && hasTrace(track.id, kind, v.provider) ? kind : undefined,
    segments: [{ value: v.p50, color: providerColor(v.provider), fill: "solid" }],
    detail: [
      ["Median", formatValue(v.p50, metric.unit)],
      ...(v.p95 === null ? [] : [["p95", formatValue(v.p95, metric.unit)] as const]),
      ...(v.ciLow === null || v.ciHigh === null ? [] : [["95% CI", `${formatValue(v.ciLow, metric.unit)}–${formatValue(v.ciHigh, metric.unit)}`] as const]),
      attemptsRow(v),
    ],
  }));

  return (
    <>
      {compact ? null : <ChartHead title={title} sub={metricSubtitle(metric, what)} />}
      <Columns columns={columns} label={title} compact={compact} linked={compact} highlight={highlight} />
      {compact ? (
        <CompactNotes
          items={[
            ...measured.flatMap((v) => { const note = notes[v.provider]; return note ? [{ mark: marks.get(v.provider), id: v.provider, note }] : []; }),
            ...missing.map(({ id, value }) => ({ mark: undefined, id, note: `no result (${noResultReason(value, notes[id])})` })),
          ]}
        />
      ) : (
        <>
        <NotOnChart ids={[...missing.map(({ id }) => id), ...track.absent]} />
        <Footnotes
          items={[
            ...measured.flatMap((v) => {
              const note = notes[v.provider];
              return note ? [{ mark: marks.get(v.provider), about: v.provider, text: <><Who id={v.provider} />: {sentence(note)}</> }] : [];
            }),
            ...leftOut.map((id) => ({ text: <><Who id={id} />: {sentence(notes[id] ?? "")}</> })),
            ...(missing.length > 0
              ? [
                  {
                    text: (
                      <>
                        No result for{" "}
                        {missing.map(({ id, value }, i) => (
                          <span key={id}>
                            {i > 0 ? "; " : ""}
                            <Who id={id} /> ({noResultReason(value, notes[id])})
                          </span>
                        ))}
                        .
                      </>
                    ),
                  },
                ]
              : []),
            ...trackFootnotes(track, metric.id),
          ]}
        />
        </>
      )}
    </>
  );
}

/**
 * The providers a chart has no column for, said under the chart rather than
 * only inside its folded notes, so a missing provider never reads as an
 * oversight. The reasons stay in the notes. `lead` replaces "No result for" where the
 * providers weren't run at all, so a run we didn't start never reads as theirs.
 */
export function NotOnChart({ ids, lead = "No result for", showAllTiers = false }: { ids: readonly ProviderId[]; lead?: string; showAllTiers?: boolean }) {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return null;
  const base = unique.filter((id) => showAllTiers || !isExtraTier(id));
  const extra = showAllTiers ? [] : unique.filter((id) => isExtraTier(id));
  // Place hidden extra-tier entries right before the final visible entry (when 2+ exist)
  // so hiding them with CSS leaves natural ", " and " and " punctuation in both tier modes.
  const ordered = extra.length > 0 && base.length >= 2 ? [...base.slice(0, -1), ...extra, base[base.length - 1]!] : [...base, ...extra];
  return (
    <p className="mt-s text-xs text-neutral-7">
      {lead}{" "}
      {ordered.map((id, i) => (
        <span key={id} {...(!showAllTiers && isExtraTier(id) ? { "data-tier-extra": "" } : {})}>
          {i === 0 ? "" : i === ordered.length - 1 ? " and " : ", "}
          <Who id={id} />
        </span>
      ))}
      . Notes says why.
    </p>
  );
}

/** The marked notes of a headline chart, kept to one small block so no mark is left unexplained. */
export function CompactNotes({ items }: { items: readonly { mark: number | undefined; id: ProviderId; note: string }[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="mt-s flex flex-col gap-xxs text-xxs text-neutral-7">
      {items.map(({ mark, id, note }) => (
        <li key={id} className="flex gap-1.5" {...(isExtraTier(id) ? { "data-tier-extra": "" } : {})}>
          <span className="w-2.5 shrink-0 font-mono">{mark}</span>
          <span>
            <Who id={id} />: {sentence(note)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Stands in for a result this release does not have yet. */
export const ComingNext = ({ compact = false, children }: { compact?: boolean; children?: ReactNode }) => (
  <p
    className={`text-s text-neutral-7 ${compact ? "" : "rounded-m border border-dashed border-neutral-3 px-m py-l text-center"}`}
  >
    <span className="font-medium text-neutral-10">Coming in the next update.</span> {children}
  </p>
);

export const Who = ({ id }: { id: ProviderId }) => (
  <span className="font-medium" style={{ color: providerColor(id) }}>
    <ProviderName id={id} />
  </span>
);
