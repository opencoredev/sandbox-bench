import { ArrowUpRight } from "lucide-react";

import { JumpLink } from "@/components/jump";
import { ProviderLogo } from "@/components/provider-logo";
import { ProviderName } from "@/components/provider-name";
import { realTasksSection, taskTimes } from "@/components/real-tasks";
import { taskCostSection } from "@/components/realistic";
import { sustainedCpuSection } from "@/components/sustained-cpu";
import { tracks } from "@/lib/data";
import type { Track, TrackId } from "@/lib/data";
import { formatShort } from "@/lib/format";
import { measuredText } from "@/lib/notes";
import { pauses } from "@/lib/pause";
import { cpuCaveat, isExtraTier, providerColor } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";
import { headlineRows, perThousand, pickFor, runTrackOf } from "@/lib/realistic";
import type { ProfileId } from "@/lib/realistic";
import { realistic } from "@/lib/realistic-data";
import { sustainedRanked } from "@/lib/sustained-cpu";
import type { SustainedCpuData } from "@/lib/sustained-cpu";
import { sustainedCpu } from "@/lib/sustained-cpu-data";
import { linkedTrack } from "@/lib/tracks";

interface Stat {
  label: string;
  value: string;
  /** Optional unit shown beside the value at a smaller size so wide rates fit one line (e.g. "ops/s"). */
  unit?: string;
  provider: ProviderId;
  /** Providers whose result prints the same as the leader's, so the tile names them too instead of crowning one. */
  tied: readonly ProviderId[];
  /** One quiet line at the foot of the tile, such as how the result was measured. */
  caption?: string;
  section: string;
  tab: string;
  /** The track the tile's chart lives on; a tile from another track links there instead of jumping in-place. */
  from: TrackId;
}

/** Seconds as a tile prints them: "82s". */
const tileSeconds = (s: number) => `${formatShort(s, "s")}s`;

/** Steady-state ops/s as a tile prints the number: "104M", "84.7M". */
const compactOps = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 });
const tileOps = (v: number) => compactOps.format(v);

/**
 * The fastest of some times and every provider that prints the same, fastest
 * first: a tie at the shown value is a tie to the reader, so the tile names
 * them all. Providers are ranked on the tier a new account gets. Null when
 * nobody has a time.
 */
export function leaders(times: readonly { provider: ProviderId; seconds: number }[]): { provider: ProviderId; tied: ProviderId[]; value: string } | null {
  const [best, ...rest] = times.filter((t) => !isExtraTier(t.provider)).sort((a, b) => a.seconds - b.seconds);
  if (!best) return null;
  const value = tileSeconds(best.seconds);
  return { provider: best.provider, tied: rest.flatMap((t) => (tileSeconds(t.seconds) === value ? [t.provider] : [])), value };
}

/**
 * The highest steady-state CPU rate in minutes 12–15 and every provider that
 * prints the same, highest first. Ranks only the tier a new account gets.
 */
export function sustainedLeader(data: Pick<SustainedCpuData, "providers">): { provider: ProviderId; tied: ProviderId[]; value: string } | null {
  const [best, ...rest] = sustainedRanked(data).ranked.filter((p) => !isExtraTier(p.provider));
  if (!best) return null;
  const value = tileOps(best.last3MinOps);
  return { provider: best.provider, tied: rest.flatMap((p) => (tileOps(p.last3MinOps) === value ? [p.provider] : [])), value };
}

/** The provider with the lowest median for a metric, with any that print the same, or null when nobody has one. */
const fastest = (track: Track, id: string) => leaders(track.metric(id).values.flatMap((v) => (v.p50 === null ? [] : [{ provider: v.provider, seconds: v.p50 }])));

/**
 * Pause + resume totals from pause.ts, matching the Pause + resume chart:
 * standby-only providers (no pause call) and stop/start restarts are never ranked as a pause.
 */
function fastestPauseResume(track: Track) {
  return leaders(
    pauses(track).flatMap(({ p, r }) => {
      switch (r.kind) {
        case "split":
          return [{ provider: p.id, seconds: r.pause + r.resume }];
        case "total":
          return [{ provider: p.id, seconds: r.total }];
        case "standby":
        case "restart":
        case "none":
          return [];
        default: {
          const _exhaustive: never = r;
          return _exhaustive;
        }
      }
    }),
  );
}

const runs = `${realistic.coverage.headline.attempts} runs`;

/** The provider that finished a real task fastest, by median time from create to confirmed delete, with any that print the same. */
function fastestTask(track: Track, profile: ProfileId, label: string): Omit<Stat, "section" | "tab" | "from"> | null {
  const lead = leaders(taskTimes(track, profile).timed.map((t) => ({ provider: t.provider, seconds: t.medianWallS })));
  return lead ? { label, ...lead, caption: runs } : null;
}

/**
 * A real task's cheapest provider per 1,000, by the cost chart's own pick: on
 * Same machine only a provider that measured 4 vCPU and 8 GB counts. Nothing
 * when none finished enough runs.
 */
function costTile(track: Track, profile: ProfileId): Omit<Stat, "section" | "tab" | "from"> | null {
  const runTrack = runTrackOf[track.id];
  const p = pickFor(realistic, runTrack, profile);
  switch (p.kind) {
    case "picked": {
      const value = perThousand(p.pick.cost.usdPerCompleted);
      const counted = new Set(p.counted);
      const tied = headlineRows(realistic, runTrack, profile)
        .costed.filter((r) => r.provider !== p.pick.provider && counted.has(r.provider) && perThousand(r.cost.usdPerCompleted) === value)
        .map((r) => r.provider);
      return { label: "Cheapest task", provider: p.pick.provider, tied, value, caption: `Per 1,000 · ${runs}` };
    }
    case "none":
    case "empty":
      return null;
    default: {
      const _exhaustive: never = p;
      return _exhaustive;
    }
  }
}

/** Sustained CPU over 15 minutes ran only on Same machine; Default shows that leader and links to Same machine's chart. */
function sustainedTile(track: Track): Omit<Stat, "section" | "tab" | "from"> | null {
  const lead = sustainedLeader(sustainedCpu);
  return lead
    ? {
        label: "Sustained CPU",
        ...lead,
        unit: "ops/s",
        caption: track.id === "same-spec" ? "15-min steady" : "15-min steady · 4 vCPU",
      }
    : null;
}

/** Six distinct workload dimensions: start-up, real task speed, real task cost, pause + resume, snapshot save, sustained CPU. */
function stats(track: Track): Stat[] {
  const tile = (stat: Omit<Stat, "section" | "tab" | "from"> | null, section: string, tab: string, from: TrackId = track.id): Stat[] =>
    stat ? [{ ...stat, section, tab, from }] : [];
  const cold = fastest(track, "cold");
  const pauseResume = fastestPauseResume(track);
  const snapshot = fastest(track, "snapshot");
  return [
    ...tile(cold ? { label: "Cold start", ...cold } : null, "startup", "cold"),
    ...tile(fastestTask(track, "fix-and-test", "Real coding task"), realTasksSection, "fix-and-test"),
    ...tile(costTile(track, "fix-and-test"), taskCostSection, "fix-and-test"),
    ...tile(pauseResume ? { label: "Pause + resume", ...pauseResume } : null, "state", "pause-resume"),
    ...tile(snapshot ? { label: "Save snapshot", ...snapshot } : null, "state", "snapshot"),
    ...tile(sustainedTile(track), sustainedCpuSection, "steady", "same-spec"),
  ];
}

const tileClass = "surface surface-link group focus-ring flex h-full flex-col px-m py-s";

/** Cross-track chart URL, matching use-cases.ts (`chartHref`): the landing track needs no query. */
const crossTrackHref = (s: Pick<Stat, "from" | "section" | "tab">) => `/${s.from === linkedTrack ? `?track=${s.from}` : ""}#${s.section}/${s.tab}`;

/**
 * The winners row under the title, one cell per headline result. Each cell
 * opens the chart it comes from; a provider that prints the same median is
 * named as tied, and a close second may still be tied within its interval.
 * A winner whose CPU has a caveat (burstable, shared or spot) shows it under its name,
 * and a same-machine winner whose machine differs says what it measured.
 */
export function StatStrip({ track }: { track: Track }) {
  const cells = stats(track);
  if (cells.length === 0) return null;
  return (
    <ul className="grid grid-cols-2 gap-s md:grid-cols-3 lg:grid-cols-6">
      {cells.map((s) => {
        const caveat = cpuCaveat(s.provider);
        const source = s.from === track.id ? track : tracks[s.from];
        const p = source.providers.find((x) => x.id === s.provider);
        const differs = s.from === "same-spec" && p && !p.equalSpec ? measuredText(p) : null;
        const body = (
          <>
            <span className="flex items-start justify-between gap-xs text-s text-neutral-7">
              {s.label}
              <ArrowUpRight aria-hidden className="mt-0.5 size-4 shrink-0 group-hover:text-neutral-10" />
            </span>
            <span className="mt-xs whitespace-nowrap font-mono text-l tabular-nums xl:text-xl">
              {s.value}
              {s.unit ? <span className="text-xs font-normal text-neutral-7 xl:text-s"> {s.unit}</span> : null}
            </span>
            <span className="mt-xs flex min-w-0 items-center gap-xs text-s font-medium" style={{ color: providerColor(s.provider) }}>
              {/* Below 360 px a tile is too narrow for the logo and a long name such as Superserve. */}
              <span className="hidden shrink-0 min-[360px]:flex">
                <ProviderLogo id={s.provider} size={16} />
              </span>
              <span className="min-w-0 truncate">
                <ProviderName id={s.provider} />
              </span>
            </span>
            {s.tied.length > 0 ? (
              <span className="mt-xxs text-xs text-pretty text-neutral-8">
                Tied with{" "}
                {s.tied.map((id, i) => (
                  <span key={id}>
                    {i === 0 ? "" : i === s.tied.length - 1 ? " and " : ", "}
                    <span className="font-medium" style={{ color: providerColor(id) }}>
                      <ProviderName id={id} />
                    </span>
                  </span>
                ))}
              </span>
            ) : null}
            {/* A winner on burstable, shared or spot CPU says so on the tile, so a reader sees the result's terms with it. */}
            {caveat ? (
              <span className="mt-xxs font-mono text-xxs text-neutral-8" title={caveat.detail}>
                {/* On a narrow tile it wraps only between its parts: "Burstable ·" over "16% baseline". */}
                {caveat.short.split(" · ").map((part, i) => (
                  <span key={part}>
                    {i > 0 ? " · " : ""}
                    <span className="whitespace-nowrap">{part}</span>
                  </span>
                ))}
              </span>
            ) : null}
            {/* A winner whose machine differs from the track's says what it measured, so its lead is read with its size. */}
            {differs !== null ? <span className="mt-xxs text-xs text-pretty text-neutral-8">Machine differs: {differs}</span> : null}
            {/* The qualifier sits on the tile's last line, so captions line up across the row. */}
            {s.caption ? <span className="mt-auto pt-xs text-xs text-pretty text-neutral-7">{s.caption}</span> : null}
          </>
        );
        return (
          <li key={s.label} className="min-w-0 last:odd:col-span-2 md:last:odd:col-span-1">
            {s.from === track.id ? (
              <JumpLink section={s.section} tab={s.tab} className={tileClass}>
                {body}
              </JumpLink>
            ) : (
              <a href={crossTrackHref(s)} className={tileClass}>
                {body}
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}
