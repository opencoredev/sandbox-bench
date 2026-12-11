import { agentData } from "@/lib/agent-data";
import { tracks } from "@/lib/data";
import { completed, HOLD_MS, notCompleted, servingText, suspendText, verdictNote } from "@/lib/fairness";
import type { Completed, StateResult } from "@/lib/fairness";
import { fairness } from "@/lib/fairness-data";
import { formatValue } from "@/lib/format";
import { providerPageOf } from "@/lib/provider-pages";
import type { ProviderPath } from "@/lib/provider-pages";
import { isExtraTier, providerName } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";
import { andList } from "@/lib/regions";
import { caveats, disclosure } from "@/lib/seo/copy";
import { dataDate } from "@/lib/seo/pages";
import { blankWhy, isRanked, tied } from "@/lib/seo/provider";
import type { Faq, MetricData } from "@/lib/seo/provider";
import { trackIds, trackInfo } from "@/lib/tracks";
import type { TrackId } from "@/lib/tracks";
import { useCasesData } from "@/lib/use-cases";

/**
 * Which tested sandboxes can pause and resume, for /pause-resume/. Every
 * time comes from agentData() (the model /results.json publishes), the
 * fastest resume is the site's own "Revival" Best for pick, and what survives
 * a pause comes from the like-for-like state check, so this page ranks
 * nothing the results page doesn't.
 */

/** The pause and resume page, outside the page registry in pages.ts like the tools and the methodology page. */
export const pauseResumePath = "/pause-resume/";

/** The last day the page's own words or layout changed; bump it with the page. */
const contentDate = "2026-12-11";

export const pauseResumeLastModified = contentDate > dataDate ? contentDate : dataDate;

const data = agentData();

/** How a sentence names each track. */
export const trackPhrase: Record<TrackId, string> = {
  "same-spec": `the same machine (${data.commonSize})`,
  default: "each provider's default machine",
};

const metricOf = (trackId: TrackId): MetricData => {
  const m = data.tracks[trackId].metrics.find((x) => x.id === "pause-resume");
  if (!m) throw new Error(`No pause-resume metric on the ${trackId} track`);
  return m;
};

export interface PauseRow {
  id: ProviderId;
  name: string;
  href: ProviderPath | null;
  /** The pause call and the resume call, timed apart; null when only their total was timed. */
  pause: string | null;
  resume: string | null;
  /** Pause and resume together, as the results page ranks them. */
  median: string;
  p95: string;
  ci: string;
  attempts: number;
  failed: number;
  /** On the same-machine track, the machine measured inside wasn't the size asked for. */
  machineDiffers: boolean;
  /** Every other timed product this one ties with under the site's rule. */
  tiedWith: string[];
}

export interface NotTimed {
  id: ProviderId;
  name: string;
  why: string;
}

export interface PauseTable {
  trackId: TrackId;
  label: string;
  phrase: string;
  /** Lowest pause + resume median first. */
  rows: PauseRow[];
  /** Products with no timed pause + resume total on this track, and why, in the site's words. */
  notTimed: NotTimed[];
}

/** Drops a status note's aside about a product the bench didn't test, such as Beam's persistent VMs. */
const withoutUntested = (why: string) => why.replace(/\s*\([^()]*\bweren't tested\)/, "");

/**
 * Pause + resume on one track, lowest median first, printed from the track's
 * unrounded figures like the provider pages. A CPU tier past a provider's
 * first is listed when it has a timed pause, as the results chart draws it,
 * and left out of the not-timed list otherwise.
 */
export function pauseTable(trackId: TrackId): PauseTable {
  const m = metricOf(trackId);
  const raw = (id: ProviderId) => tracks[trackId].findMetric("pause-resume")?.values.find((v) => v.provider === id);
  const fmt = (v: number) => formatValue(v, m.unit);
  const ranked = m.results.filter(isRanked);
  const providers = data.tracks[trackId].providers;
  const rows = ranked.map((r): PauseRow => {
    const own = raw(r.provider);
    const pause = providers.find((p) => p.id === r.provider)?.pause;
    const split = pause && "split" in pause ? pause.split : null;
    return {
      id: r.provider,
      name: providerName(r.provider),
      href: providerPageOf(r.provider),
      pause: split ? fmt(split.pause) : null,
      resume: split ? fmt(split.resume) : null,
      median: fmt(own?.p50 ?? r.median),
      p95: r.p95 === null ? "n/a" : fmt(own?.p95 ?? r.p95),
      ci: `${fmt(own?.ciLow ?? r.ci95[0])} to ${fmt(own?.ciHigh ?? r.ci95[1])}`,
      attempts: r.attempts,
      failed: r.failed,
      machineDiffers: trackId === "same-spec" && r.equalSpec === false,
      tiedWith: ranked.filter((o) => o.provider !== r.provider && tied(o, r)).map((o) => providerName(o.provider)),
    };
  });
  const notTimed = m.results
    .filter((r) => !isRanked(r) && !isExtraTier(r.provider))
    .map((r) => ({ id: r.provider, name: providerName(r.provider), why: withoutUntested(blankWhy(r.status)) }));
  return { trackId, label: trackInfo[trackId].label, phrase: trackPhrase[trackId], rows, notTimed };
}

/** The site's own "Revival: pause and resume" Best for pick on a track: the fastest resume, with its reason. */
export function revivalPick(trackId: TrackId) {
  const u = useCasesData().tracks[trackId].useCases.find((x) => x.id === "revival");
  if (!u) throw new Error(`No revival use case on the ${trackId} track`);
  const machine = u.machineNotes.find((m) => m.provider === u.pick?.provider)?.note ?? null;
  return { title: u.title, measure: u.measure, pick: u.pick, tiedWith: u.tiedWith.map(providerName), reason: u.reason, machine, chart: u.chart };
}

/** One sentence on who resumes fastest on a track, in the site's own Best for words, with the pick's machine note. */
export function revivalText(trackId: TrackId): string {
  const r = revivalPick(trackId);
  if (!r.pick || !r.reason) return `No product has a published fastest resume on ${trackPhrase[trackId]} yet.`;
  const ties = r.tiedWith.length ? ` It ties with ${andList(r.tiedWith)}.` : "";
  const machine = r.machine ? ` ${r.pick.name} ${r.machine}` : "";
  return `Fastest resume after a pause on ${trackPhrase[trackId]}, the site's Best for pick: ${r.reason}${ties}${machine}`;
}

/** One sentence on the lowest pause + resume total on a track, with its ties or the next product. */
export function totalLeaderText(t: PauseTable): string {
  const [leader, next] = t.rows;
  if (!leader) return `No product has a timed pause and resume on ${t.phrase} yet.`;
  const machine = leader.machineDiffers ? " on its nearest size (machine differs)" : "";
  const after = leader.tiedWith.length ? `, tied with ${andList(leader.tiedWith)} inside the 95% intervals` : next ? `, ahead of ${next.name} at ${next.median}` : "";
  const products = t.rows.filter((r) => !isExtraTier(r.id)).length;
  const tiers = t.rows.filter((r) => isExtraTier(r.id)).map((r) => r.name);
  const tierText = tiers.length ? ` and ${andList(tiers)}, ${tiers.length === 1 ? "an extra CPU tier" : "extra CPU tiers"}` : "";
  return `Pause and resume together, ${leader.name} has the lowest median on ${t.phrase}, ${leader.median}${machine}${after}, of ${products} timed products${tierText}.`;
}

/** What survives a pause, in groups: the check's own verdict words decide the group. */
export type SurvivalGroup = "intact" | "files-only" | "files-lost" | "no-verdict" | "not-tested";

function survivalGroup(r: StateResult): SurvivalGroup {
  const s = r.suspend;
  switch (s.kind) {
    case "unsupported":
      return "not-tested";
    case "failed":
      return "no-verdict";
    case "measured":
      switch (s.verdict) {
        case "in-ram":
        case "kept-running":
          return "intact";
        case "cold-restart":
          return "files-only";
        case "files-lost":
          return "files-lost";
        case "inconclusive":
          return "no-verdict";
        default: {
          const _exhaustive: never = s.verdict;
          return _exhaustive;
        }
      }
    default: {
      const _exhaustive: never = s;
      return _exhaustive;
    }
  }
}

export interface SurvivalRow {
  id: ProviderId;
  name: string;
  href: ProviderPath | null;
  group: SurvivalGroup;
  /** The check's verdict, with its own note where it gave one. */
  verdict: string;
  /** From resume until the original server answered again, or how long it took started again. */
  serving: string | null;
  /** The size it ran when that differs from the one asked for ("4 vCPU, 16 GiB"); null when it matched. */
  machine: string | null;
}

const byName = <T extends { name: string }>(rows: T[]) => rows.sort((a, b) => a.name.localeCompare(b.name));

/** Every product the 60 s state check ran, by name, and the ones it couldn't run, with why. */
export function survivalRows(): { rows: SurvivalRow[]; notRun: { name: string; why: string }[] } {
  const rows = byName(
    completed(fairness.stateSurvival).map((e: Completed<StateResult>): SurvivalRow => {
      const note = verdictNote(e.result);
      return {
        id: e.provider,
        name: providerName(e.provider),
        href: providerPageOf(e.provider),
        group: survivalGroup(e.result),
        verdict: note ? `${suspendText(e.result)} (${note})` : suspendText(e.result),
        serving: servingText(e.result),
        machine: e.machine.sameSize ? null : `${e.machine.cpu} vCPU, ${e.machine.memoryGiB} GiB`,
      };
    }),
  );
  const inCheck = new Set((fairness.stateSurvival?.entries ?? []).map((e) => e.provider));
  const timedOutside = [...new Set(trackIds.flatMap((t) => pauseTable(t).rows.filter((r) => !isExtraTier(r.id) && !inCheck.has(r.id)).map((r) => r.id)))];
  const notRun = byName([
    ...notCompleted(fairness.stateSurvival).map((e) => ({ name: providerName(e.provider), why: `${e.status === "not-run" ? "not run" : e.status}: ${e.why}` })),
    ...timedOutside.map((id) => ({ name: providerName(id), why: "no result in this check" })),
  ]);
  return { rows, notRun };
}

const namesIn = (rows: readonly SurvivalRow[], group: SurvivalGroup) => rows.filter((r) => r.group === group).map((r) => r.name);

/** Products with no pause on either track, and why, from the same-machine track's statuses (the reasons don't differ by track). */
export const noPause = () => pauseTable("same-spec").notTimed;

/** The state check's hold, from the check itself: "60-second". */
export const holdSeconds = HOLD_MS / 1000;

/** The answer to "which sandbox can pause and resume an agent's environment?", built from the data. */
export function answerText(): string {
  const timed = new Set(trackIds.flatMap((t) => pauseTable(t).rows.filter((r) => !isExtraTier(r.id)).map((r) => r.name)));
  const { rows } = survivalRows();
  const intact = namesIn(rows, "intact");
  const filesOnly = namesIn(rows, "files-only");
  const nearest = rows.filter((r) => r.group === "intact" && r.machine !== null).map((r) => r.name);
  const none = noPause();
  const filesOnlyUntimed = none.filter((n) => filesOnly.includes(n.name)).map((n) => n.name);
  const standby = none.filter((n) => /standby/i.test(n.why)).map((n) => n.name);
  // The site's own short reasons, from the Revival pick's not-counted list; the tables carry each provider's full note.
  const notCounted = useCasesData().tracks["same-spec"].useCases.find((u) => u.id === "revival")?.notCounted ?? [];
  const without = none
    .filter((n) => !/standby/i.test(n.why) && !filesOnly.includes(n.name))
    .map((n) => ({ name: n.name, why: notCounted.find((c) => c.provider === n.id)?.why ?? n.why.charAt(0).toLowerCase() + n.why.slice(1) }));
  const one = (names: readonly string[], singular: string, plural: string) => (names.length === 1 ? singular : plural);
  return [
    `${timed.size} of the sandbox products we test have a pause call we time: ${andList([...timed].sort((a, b) => a.localeCompare(b)))}.`,
    intact.length
      ? `In our ${holdSeconds}-second pause check on the same-machine track, ${intact.length} kept their memory and running processes: ${andList(intact)}${nearest.length ? ` (${andList(nearest)} on ${one(nearest, "its", "their")} nearest size)` : ""}.`
      : "",
    filesOnly.length ? `${andList(filesOnly)} kept files but not running processes, so an agent's server or worker has to be started again.` : "",
    filesOnlyUntimed.length
      ? `${andList(filesOnlyUntimed)} ${one(filesOnlyUntimed, "has a pause that keeps", "have pauses that keep")} files but not processes, so ${one(filesOnlyUntimed, "it isn't", "they aren't")} timed or ranked as a pause.`
      : "",
    standby.length ? `${andList(standby)} ${one(standby, "has", "have")} no pause call and ${one(standby, "goes", "go")} on standby by itself when idle.` : "",
    without.length ? `No pause we count: ${without.map((n) => `${n.name} (${n.why.replace(/\.$/, "")})`).join("; ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The shared caveats, so this page states nothing the results pages don't. */
export { caveats, disclosure };

/** What the state check does, in the words the results page's Like-for-like section uses. */
export const checkMethod = `The check runs once per provider on the same-machine track. In a fresh directory it starts an HTTP server holding a random token and random bytes in memory, and a shell worker counting a heartbeat every second, both detached as an agent's dev server would be. Then it calls the provider's pause, waits ${holdSeconds} seconds, and resumes. Afterwards it compares a file's hash and the boot ID with the start, checks the server's process ID, start time, token and memory digest, and checks the worker's process ID, start time and heartbeat.`;

/** What the "Serving again" column means, as the results page defines it. */
export const servingDefinition =
  "Serving again runs from the resume returning until the original server answered. Where the server was gone and had to be started again, it is the first command plus that restart.";

/** Why the table's pause + resume median can differ from the chart on the full results. */
export const pairedNote =
  "“Both” is the median of each attempt's pause and resume added together, the figure results.md and results.json rank. The chart on the full results stacks the two parts' own medians, so its bar can differ from this median and, where products are close, order them differently.";

export function pauseResumeFaqs(): Faq[] {
  const tables = trackIds.map(pauseTable);
  const { rows } = survivalRows();
  const filesOnly = namesIn(rows, "files-only");
  return [
    { question: "Which sandbox can pause and resume an AI agent's environment?", answer: answerText() },
    {
      question: "Which sandbox resumes fastest after a pause?",
      answer: `${trackIds.map(revivalText).join(" ")} ${tables.map(totalLeaderText).join(" ")} Every call starts from one server in Florida, US, so providers whose API sits farther away pay that round trip.`,
    },
    {
      question: "Does pausing a sandbox keep running processes and memory?",
      answer: `It depends on the provider. ${checkMethod}${filesOnly.length ? ` On the current data ${andList(filesOnly)} kept files but not running processes after the pause.` : ""}`,
    },
    {
      question: "How is sandbox pause and resume time measured?",
      answer: `From the bench server, the provider's pause call and then its resume call, until a command runs in the sandbox again. Each product gets up to ${Math.max(...tables.flatMap((t) => t.rows.map((r) => r.attempts)))} attempts on each machine track, and the page shows the median, p95 and 95% interval of pause and resume together, plus each part's median where they were timed apart. Two medians inside each other's 95% intervals count as tied. A restart is never timed as a pause, and a provider that pauses by itself has only its resume timed.`,
    },
  ];
}
