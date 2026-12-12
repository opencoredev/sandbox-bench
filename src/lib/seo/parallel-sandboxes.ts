import { agentData } from "@/lib/agent-data";
import { tracks } from "@/lib/data";
import { formatValue } from "@/lib/format";
import { providerPageOf } from "@/lib/provider-pages";
import type { ProviderPath } from "@/lib/provider-pages";
import { isExtraTier, providerName } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";
import { andList } from "@/lib/regions";
import { caveats, disclosure } from "@/lib/seo/copy";
import { dataDate, updatePath } from "@/lib/seo/pages";
import { blankWhy, isRanked, tied } from "@/lib/seo/provider";
import type { Faq, MetricData } from "@/lib/seo/provider";
import { trackIds, trackInfo } from "@/lib/tracks";
import type { TrackId } from "@/lib/tracks";
import { useCasesData } from "@/lib/use-cases";

/**
 * How fast tested sandboxes start 10 and 25 at once, for /parallel-sandboxes/.
 * Every time comes from agentData() (the model /results.json publishes), the
 * fastest burst is the site's own "Short, bursty tasks" Best for pick, and
 * ties use the site's rule, so this page ranks nothing the results page doesn't.
 */

/** The parallel start page, outside the page registry in pages.ts like the tools and the other answer pages. */
export const parallelPath = "/parallel-sandboxes/";

/** The last day the page's own words or layout changed; bump it with the page. */
const contentDate = "2026-12-12";

export const parallelLastModified = contentDate > dataDate ? contentDate : dataDate;

/** The update post on the larger waves (100 at once, 1,000-sandbox wave), which follow their own rules. */
export const wavesPath = updatePath("wave-2-scale-and-real-workflows");

const data = agentData();

type BurstId = "burst-10" | "burst-25";

/** How a sentence names each track. */
export const trackPhrase: Record<TrackId, string> = {
  "same-spec": `the same machine (${data.commonSize})`,
  default: "each provider's default machine",
};

const metricOf = (trackId: TrackId, id: BurstId): MetricData => {
  const m = data.tracks[trackId].metrics.find((x) => x.id === id);
  if (!m) throw new Error(`No ${id} metric on the ${trackId} track`);
  return m;
};

/** How many bursts of each size a product gets on a track, at most (3 today), from the data. */
export const burstsPerSize = Math.max(...trackIds.flatMap((t) => (["burst-10", "burst-25"] as const).flatMap((id) => metricOf(t, id).results.map((r) => r.attempts))));

export interface BurstRow {
  id: ProviderId;
  name: string;
  href: ProviderPath | null;
  /** 25 at once, until the last sandbox runs a command: median, p95 and 95% interval over its bursts. */
  median: string;
  p95: string;
  ci: string;
  /** Bursts of 25 timed, and how many of them failed. */
  bursts: number;
  failed: number;
  /** The same product's median for 10 at once, or null when that size has no published result. */
  ten: string | null;
  /** On the same-machine track, the machine measured inside wasn't the size asked for. */
  machineDiffers: boolean;
  /** A CPU tier past the provider's first, which the site doesn't rank against other providers. */
  extraTier: boolean;
  /** Every other timed row this one ties with under the site's rule. */
  tiedWith: string[];
}

export interface NotPublished {
  id: ProviderId;
  name: string;
  why: string;
}

export interface BurstTable {
  trackId: TrackId;
  label: string;
  phrase: string;
  /** Lowest 25-at-once median first, as results.md orders them. */
  rows: BurstRow[];
  /** Products with no published burst of 25 on this track, and why, in the site's words. */
  notPublished: NotPublished[];
}

/**
 * Bursts of 25 on one track, lowest median first, printed from the track's
 * unrounded figures like the provider pages, with each row's 10-at-once median
 * beside it. A CPU tier that was never meant to burst (status "unsupported") is
 * left out; one whose bursts failed is listed with why.
 */
export function burstTable(trackId: TrackId): BurstTable {
  const m = metricOf(trackId, "burst-25");
  const ten = metricOf(trackId, "burst-10");
  const raw = (id: BurstId, p: ProviderId) => tracks[trackId].findMetric(id)?.values.find((v) => v.provider === p);
  const fmt = (v: number) => formatValue(v, m.unit);
  const ranked = m.results.filter(isRanked);
  const rows = ranked.map((r): BurstRow => {
    const own = raw("burst-25", r.provider);
    const t = ten.results.find((x) => x.provider === r.provider);
    const ownTen = raw("burst-10", r.provider);
    return {
      id: r.provider,
      name: providerName(r.provider),
      href: providerPageOf(r.provider),
      median: fmt(own?.p50 ?? r.median),
      p95: r.p95 === null ? "n/a" : fmt(own?.p95 ?? r.p95),
      ci: `${fmt(own?.ciLow ?? r.ci95[0])} to ${fmt(own?.ciHigh ?? r.ci95[1])}`,
      bursts: r.attempts,
      failed: r.failed,
      ten: t && isRanked(t) ? fmt(ownTen?.p50 ?? t.median) : null,
      machineDiffers: trackId === "same-spec" && r.equalSpec === false,
      extraTier: isExtraTier(r.provider),
      tiedWith: ranked.filter((o) => o.provider !== r.provider && tied(o, r)).map((o) => providerName(o.provider)),
    };
  });
  const notPublished = m.results
    .filter((r) => !isRanked(r) && !(isExtraTier(r.provider) && r.status === "unsupported"))
    .map((r) => ({ id: r.provider, name: providerName(r.provider), why: blankWhy(r.status) }));
  return { trackId, label: trackInfo[trackId].label, phrase: trackPhrase[trackId], rows, notPublished };
}

/** The site's own "Short, bursty tasks" Best for pick on a track: the fastest 25-sandbox burst, with its reason. */
export function burstyPick(trackId: TrackId) {
  const u = useCasesData().tracks[trackId].useCases.find((x) => x.id === "bursty");
  if (!u) throw new Error(`No bursty use case on the ${trackId} track`);
  const machine = u.machineNotes.find((n) => n.provider === u.pick?.provider)?.note ?? null;
  return { title: u.title, measure: u.measure, pick: u.pick, tiedWith: u.tiedWith.map(providerName), reason: u.reason, machine, chart: u.chart };
}

/** One sentence on who starts 25 at once fastest on a track, in the site's own Best for words. */
export function burstyText(trackId: TrackId): string {
  const b = burstyPick(trackId);
  if (!b.pick || !b.reason) return `No product has a published burst of 25 on ${trackPhrase[trackId]} yet.`;
  const ties = b.tiedWith.length ? ` It ties with ${andList(b.tiedWith)}.` : "";
  const machine = b.machine ? ` ${b.pick.name} ${b.machine}` : "";
  return `Fastest 25 at once on ${trackPhrase[trackId]}, the site's Best for pick for short, bursty tasks: ${b.reason}${ties}${machine}`;
}

const seconds = (trackId: TrackId, id: ProviderId) => tracks[trackId].findMetric("burst-25")?.values.find((v) => v.provider === id)?.p50 ?? null;

/** Products (first CPU tiers) with all 25 running inside `limit` seconds at the median, of those with a published burst of 25. */
export function underLimit(t: BurstTable, limit: number): { under: number; of: number } {
  const products = t.rows.filter((r) => !r.extraTier);
  const under = products.filter((r) => {
    const s = seconds(t.trackId, r.id);
    return s !== null && s < limit;
  }).length;
  return { under, of: products.length };
}

/** One sentence on the spread of 25-at-once medians on a track, products only. */
export function spreadText(t: BurstTable): string {
  const products = t.rows.filter((r) => !r.extraTier);
  const [first] = products;
  const last = products.at(-1);
  if (!first || !last) return `No product has a published burst of 25 on ${t.phrase} yet.`;
  const { under } = underLimit(t, 2);
  const lastNote = last.machineDiffers ? " on its nearest size" : "";
  return `On ${t.phrase}, ${products.length} products have a published burst of 25: ${under} had all 25 running in under 2 s at the median, and the medians run from ${first.median} (${first.name}) to ${last.median} (${last.name}${lastNote}).`;
}

/** The answer to "how fast can I start 25 sandboxes in parallel?", built from the data. */
export function answerText(): string {
  const tables = trackIds.map(burstTable);
  return [
    "We time 25 sandboxes started at once until the last one runs a command.",
    ...tables.map(spreadText),
    `Each figure is the median of ${burstsPerSize} bursts sent from one server in Florida, US.`,
  ].join(" ");
}

/** What the burst test does, in the results page's words. */
export const burstMethod = `From the bench server, the test sends 10 or 25 create calls at once and times the burst until every sandbox in it has run a command. Each product gets ${burstsPerSize} bursts of each size on each machine track, and a size is published only when all of its bursts finished. The table shows the median, p95 and 95% interval over those bursts; two medians inside each other's 95% intervals count as tied.`;

/** Rate limits shape bursts: some providers' bursts were spaced or rerun, which the caveats and results.md name. */
export const spacingNote =
  "Some providers' bursts were started a minute or more apart, or rerun, to stay inside their create or API rate limits; results.md names each one. Where a product has no published burst, the table says why, such as an account quota too small for the burst.";

/** The shared caveats, so this page states nothing the results pages don't. */
export { caveats, disclosure };

export function parallelFaqs(): Faq[] {
  return [
    { question: "How fast can I start 25 sandboxes in parallel for an agent swarm?", answer: answerText() },
    {
      question: "Which cloud sandbox starts a burst of sandboxes fastest?",
      answer: `${trackIds.map(burstyText).join(" ")} Every call starts from one server in Florida, US, so providers whose API sits farther away pay that round trip.`,
    },
    { question: "How is the parallel start time measured?", answer: `${burstMethod} ${spacingNote}` },
    {
      question: "What about 100 or 1,000 sandboxes at once?",
      answer:
        "The full results also run 100 sandboxes at once and a 1,000-sandbox wave on each provider's default machine. Those waves follow their own rules, given beside each chart, and several providers stopped short at account concurrency or rate limits, create errors or setup failures, so read them in the update post on those waves and the Bursts charts rather than beside the bursts of 25 here.",
    },
  ];
}
