import { agentData } from "@/lib/agent-data";
import { tracks } from "@/lib/data";
import { formatValue } from "@/lib/format";
import { providerPageOf } from "@/lib/provider-pages";
import type { ProviderPath } from "@/lib/provider-pages";
import { cpuCaveat, isExtraTier, providerName } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";
import { andList } from "@/lib/regions";
import { caveats, disclosure } from "@/lib/seo/copy";
import { dataDate, updatePath } from "@/lib/seo/pages";
import { blankWhy, isRanked, tied } from "@/lib/seo/provider";
import type { Faq, MetricData } from "@/lib/seo/provider";
import { trackIds, trackInfo } from "@/lib/tracks";
import type { TrackId } from "@/lib/tracks";
import { useCasesData } from "@/lib/use-cases";
import { wave2 } from "@/lib/wave2-data";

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

/** A burst's size, read from the published metric label ("25 at once, all ready"), so no copy types it. */
const sizeOf = (id: BurstId): number => {
  const n = Number(metricOf("same-spec", id).label.match(/^(\d+) at once/)?.[1]);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`No burst size in the ${id} label`);
  return n;
};

/** The two burst sizes the main suite times: 25 and 10 today. */
export const bigBurst = sizeOf("burst-25");
export const smallBurst = sizeOf("burst-10");

/** The most bursts of one size any product got on a track (3 today); some got none, and the tables say why. */
export const maxBursts = Math.max(...trackIds.flatMap((t) => (["burst-10", "burst-25"] as const).flatMap((id) => metricOf(t, id).results.map((r) => r.attempts))));

export interface BurstRow {
  id: ProviderId;
  name: string;
  href: ProviderPath | null;
  /** Rank among first CPU tiers, as the site ranks providers; null for an extra CPU tier, which is listed but not ranked. */
  rank: number | null;
  /** The big burst, until the last sandbox runs a command: median, p95 and 95% interval over its bursts. */
  median: string;
  p95: string;
  ci: string;
  /** Big bursts timed, and how many of them failed. */
  bursts: number;
  failed: number;
  /** The same product's median for the small burst, or null when that size has no published result. */
  small: string | null;
  /** On the same-machine track, the machine measured inside wasn't the size asked for. */
  machineDiffers: boolean;
  /** A CPU tier past the provider's first, which the site doesn't rank against other providers. */
  extraTier: boolean;
  /** The row's published CPU caveat ("Shared vCPU"), or null. */
  cpuNote: string | null;
  /** Other first-tier products this one ties with under the site's rule; empty for an extra tier. */
  tiedWith: string[];
}

export interface NotPublished {
  id: ProviderId;
  name: string;
  why: string;
  /** Its small-burst median where that size was published, so no published result is dropped. */
  small: string | null;
}

export interface BurstTable {
  trackId: TrackId;
  label: string;
  phrase: string;
  /** Lowest big-burst median first, as results.md orders them. */
  rows: BurstRow[];
  /** Products with no published big burst on this track, and why, in the site's words. */
  notPublished: NotPublished[];
}

/**
 * Big bursts on one track, lowest median first, printed from the track's
 * unrounded figures like the provider pages, with each row's small-burst median
 * beside it. Ranks and ties count first CPU tiers only; an extra tier is listed
 * unranked. A CPU tier that was never meant to burst (status "unsupported") is
 * left out; one whose bursts failed is listed with why.
 */
export function burstTable(trackId: TrackId): BurstTable {
  const m = metricOf(trackId, "burst-25");
  const smallMetric = metricOf(trackId, "burst-10");
  const raw = (id: BurstId, p: ProviderId) => tracks[trackId].findMetric(id)?.values.find((v) => v.provider === p);
  const fmt = (v: number) => formatValue(v, m.unit);
  const smallOf = (p: ProviderId) => {
    const r = smallMetric.results.find((x) => x.provider === p);
    return r && isRanked(r) ? fmt(raw("burst-10", p)?.p50 ?? r.median) : null;
  };
  const ranked = m.results.filter(isRanked);
  const products = ranked.filter((r) => !isExtraTier(r.provider));
  const rows = ranked.map((r): BurstRow => {
    const own = raw("burst-25", r.provider);
    const extraTier = isExtraTier(r.provider);
    const at = products.findIndex((o) => o.provider === r.provider);
    return {
      id: r.provider,
      name: providerName(r.provider),
      href: providerPageOf(r.provider),
      rank: extraTier || at < 0 ? null : at + 1,
      median: fmt(own?.p50 ?? r.median),
      p95: r.p95 === null ? "n/a" : fmt(own?.p95 ?? r.p95),
      ci: `${fmt(own?.ciLow ?? r.ci95[0])} to ${fmt(own?.ciHigh ?? r.ci95[1])}`,
      bursts: r.attempts,
      failed: r.failed,
      small: smallOf(r.provider),
      machineDiffers: trackId === "same-spec" && r.equalSpec === false,
      extraTier,
      cpuNote: cpuCaveat(r.provider)?.short ?? null,
      tiedWith: extraTier ? [] : products.filter((o) => o.provider !== r.provider && tied(o, r)).map((o) => providerName(o.provider)),
    };
  });
  const notPublished = m.results
    .filter((r) => !isRanked(r) && !(isExtraTier(r.provider) && r.status === "unsupported"))
    .map((r) => ({ id: r.provider, name: providerName(r.provider), why: blankWhy(r.status), small: smallOf(r.provider) }));
  return { trackId, label: trackInfo[trackId].label, phrase: trackPhrase[trackId], rows, notPublished };
}

/** One "Name (why; 10 at once: 9.9 s median)" entry for the no-burst line. */
export const notPublishedText = (n: NotPublished) => `${n.name} (${n.why.replace(/\.$/, "")}${n.small ? `; ${smallBurst} at once: ${n.small} median` : ""})`;

/** The site's own "Short, bursty tasks" Best for pick on a track: the fastest big burst, with its reason. */
export function burstyPick(trackId: TrackId) {
  const u = useCasesData().tracks[trackId].useCases.find((x) => x.id === "bursty");
  if (!u) throw new Error(`No bursty use case on the ${trackId} track`);
  const machine = u.machineNotes.find((n) => n.provider === u.pick?.provider)?.note ?? null;
  return { title: u.title, measure: u.measure, pick: u.pick, tiedWith: u.tiedWith.map(providerName), reason: u.reason, machine, chart: u.chart };
}

/** One sentence on who starts the big burst fastest on a track, in the site's own Best for words. */
export function burstyText(trackId: TrackId): string {
  const b = burstyPick(trackId);
  if (!b.pick || !b.reason) return `No product has a published burst of ${bigBurst} on ${trackPhrase[trackId]} yet.`;
  const ties = b.tiedWith.length ? ` It ties with ${andList(b.tiedWith)}.` : "";
  const machine = b.machine ? ` ${b.pick.name} ${b.machine}` : "";
  return `Fastest ${bigBurst} at once on ${trackPhrase[trackId]}, the site's Best for pick for short, bursty tasks: ${b.reason}${ties}${machine}`;
}

const seconds = (trackId: TrackId, id: ProviderId) => tracks[trackId].findMetric("burst-25")?.values.find((v) => v.provider === id)?.p50 ?? null;

/** Products (first CPU tiers) with the whole big burst running inside `limit` seconds at the median, of those with a published big burst. */
export function underLimit(t: BurstTable, limit: number): { under: number; of: number } {
  const products = t.rows.filter((r) => !r.extraTier);
  const under = products.filter((r) => {
    const s = seconds(t.trackId, r.id);
    return s !== null && s < limit;
  }).length;
  return { under, of: products.length };
}

/** One sentence on the spread of big-burst medians on a track, products only. */
export function spreadText(t: BurstTable): string {
  const products = t.rows.filter((r) => !r.extraTier);
  const [first] = products;
  const last = products.at(-1);
  if (!first || !last) return `No product has a published burst of ${bigBurst} on ${t.phrase} yet.`;
  const { under } = underLimit(t, 2);
  const lastNote = last.machineDiffers ? ", machine differs" : "";
  return `On ${t.phrase}, ${products.length} products have a published burst of ${bigBurst}: ${under} had all ${bigBurst} running in under 2 s at the median, and the medians run from ${first.median} (${first.name}) to ${last.median} (${last.name}${lastNote}).`;
}

/** The answer to "how fast can I start 25 sandboxes in parallel?", built from the data. */
export function answerText(): string {
  const tables = trackIds.map(burstTable);
  return [
    `We time ${bigBurst} sandboxes started at once until the last one runs a command.`,
    ...tables.map(spreadText),
    `Each figure is the median of up to ${maxBursts} bursts sent from one server in Florida, US.`,
  ].join(" ");
}

/** What the burst test does, in the results page's words. */
export const burstMethod = `From the bench server, the test sends ${smallBurst} or ${bigBurst} create calls at once and times the burst until every sandbox in it has run a command. Each product gets up to ${maxBursts} bursts of each size on each machine track, and a size is published only when all of its bursts finished; where a product has no bursts of a size on a track, the tables say why. The tables show the median, p95 and 95% interval of the ${bigBurst}-sandbox bursts and each product's median for ${smallBurst}; two medians inside each other's 95% intervals count as tied, and ranks and ties count each provider's first CPU tier only.`;

/** Rate limits shape bursts: some providers' bursts were spaced or rerun, which results.md names. */
export const spacingNote =
  "Some providers' bursts were started a minute or more apart, or rerun, to stay inside their create or API rate limits; results.md names each one. Where a product has no published burst, the table says why, such as an account quota too small for the burst.";

/** The larger waves' sizes, from the wave data itself (100 and 1,000 today). */
const waveSize = (rows: readonly { requested: number }[]) => (rows.length ? Math.max(...rows.map((r) => r.requested)) : null);
export const waveSizes = { atOnce: waveSize(wave2.burst100), wave: waveSize(wave2.burst1000) };

/** The shared caveats, so this page states nothing the results pages don't. */
export { caveats, disclosure };

export function parallelFaqs(): Faq[] {
  const { atOnce, wave } = waveSizes;
  const waves: Faq[] =
    atOnce !== null && wave !== null
      ? [
          {
            question: `What about ${atOnce} sandboxes at once, or a ${wave.toLocaleString("en-US")}-sandbox wave?`,
            answer: `The full results also start ${atOnce} sandboxes at once on each provider's default machine. Providers that met that burst's eligibility rule, given beside its chart (enough sandboxes ready and no quota refusals), advanced to a wave of up to ${wave.toLocaleString("en-US")} sandboxes, which queues the creates and keeps a capped number in flight at a time rather than sending all of them at once. Several providers stopped short at concurrency or rate limits on our self-serve accounts, which aren't necessarily the platforms' ceilings, or at create errors or setup failures. Those waves follow their own rules, so read them in the update post on them and the Bursts charts, not beside the bursts of ${bigBurst} here.`,
          },
        ]
      : [];
  return [
    { question: `How fast can I start ${bigBurst} sandboxes in parallel for an agent swarm?`, answer: answerText() },
    {
      question: "Which cloud sandbox starts a burst of sandboxes fastest?",
      answer: `${trackIds.map(burstyText).join(" ")} Every call starts from one server in Florida, US, so providers whose API sits farther away pay that round trip.`,
    },
    { question: "How is the parallel start time measured?", answer: `${burstMethod} ${spacingNote}` },
    ...waves,
  ];
}
