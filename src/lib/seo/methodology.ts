import { agentData, groups } from "@/lib/agent-data";
import { tracks } from "@/lib/data";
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

/**
 * How the benchmark is run, for /methodology/. Every count and result comes
 * from agentData(), the model /results.json publishes; the method itself is
 * the one the homepage's Method section and the harness README describe.
 */

/** The methodology page, outside the page registry in pages.ts like the tools. */
export const methodologyPath = "/methodology/";

/** The last day the page's own words or layout changed; bump it with the page. */
const contentDate = "2026-12-09";

export const methodologyLastModified = contentDate > dataDate ? contentDate : dataDate;

/** The open-source harness that collected every result (opencoredev/sandbox-sdk, bench/). */
export const harnessUrl = "https://github.com/opencoredev/sandbox-sdk/tree/main/bench";

const data = agentData();

/** The machine size the same-machine track asks every provider for, from the data. */
export const commonSize = data.commonSize;

/** How a sentence names each track. */
export const trackPhrase: Record<TrackId, string> = {
  "same-spec": `the same machine (${commonSize})`,
  default: "each provider's default machine",
};

const metricOf = (trackId: TrackId, id: string): MetricData => {
  const m = data.tracks[trackId].metrics.find((x) => x.id === id);
  if (!m) throw new Error(`No ${id} metric on the ${trackId} track`);
  return m;
};

/** The most and fewest attempts any provider has on a test, across both tracks; tests a provider didn't run (0 attempts) are left out. */
export function attemptsOf(metricId: string): { most: number; fewest: number } {
  const counts = trackIds.flatMap((t) => metricOf(t, metricId).results.map((r) => r.attempts)).filter((n) => n > 0);
  return { most: Math.max(...counts), fewest: Math.min(...counts) };
}

/** "100", or "up to 30" where some providers have fewer. */
export const attemptsText = (a: { most: number; fewest: number }) => (a.most === a.fewest ? `${a.most}` : `up to ${a.most}`);

export const coldAttempts = attemptsOf("cold");
export const workloadAttempts = attemptsOf("tool-replay");
export const burstRuns = attemptsOf("burst-10");

export interface ColdRow {
  id: ProviderId;
  name: string;
  href: ProviderPath | null;
  median: string;
  p95: string;
  ci: string;
  attempts: number;
  failed: number;
  /** On the same-machine track, the machine measured inside wasn't 4 vCPU, 8 GiB. */
  machineDiffers: boolean;
  /** Inside the lowest median's 95% interval, and it inside this one's: the site's tie rule. */
  tiedWithFirst: boolean;
  /** Every other ranked product this one ties with under the same rule. */
  tiedWith: string[];
}

export interface ColdTable {
  trackId: TrackId;
  label: string;
  phrase: string;
  rows: ColdRow[];
  notRanked: { name: string; why: string }[];
}

/**
 * Cold start on one track, lowest median first, one row per product on its
 * first CPU tier (cheaper tiers are compared on the results page). Values are
 * printed from the track's unrounded figures, as the provider pages do.
 */
export function coldStartTable(trackId: TrackId): ColdTable {
  const m = metricOf(trackId, "cold");
  const raw = (id: ProviderId) => tracks[trackId].findMetric("cold")?.values.find((v) => v.provider === id);
  const fmt = (v: number) => formatValue(v, m.unit);
  const ranked = m.results.filter(isRanked).filter((r) => !isExtraTier(r.provider));
  const first = ranked[0];
  const rows = ranked.map((r) => {
    const own = raw(r.provider);
    return {
      id: r.provider,
      name: providerName(r.provider),
      href: providerPageOf(r.provider),
      median: fmt(own?.p50 ?? r.median),
      p95: r.p95 === null ? "n/a" : fmt(own?.p95 ?? r.p95),
      ci: `${fmt(own?.ciLow ?? r.ci95[0])} to ${fmt(own?.ciHigh ?? r.ci95[1])}`,
      attempts: r.attempts,
      failed: r.failed,
      machineDiffers: trackId === "same-spec" && r.equalSpec === false,
      tiedWithFirst: first !== undefined && r.provider !== first.provider && tied(r, first),
      tiedWith: ranked.filter((o) => o.provider !== r.provider && tied(o, r)).map((o) => providerName(o.provider)),
    };
  });
  const notRanked = m.results.filter((r) => !isExtraTier(r.provider) && !isRanked(r)).map((r) => ({ name: providerName(r.provider), why: blankWhy(r.status) }));
  return { trackId, label: trackInfo[trackId].label, phrase: trackPhrase[trackId], rows, notRanked };
}

/** One sentence on who has the lowest median cold start on a track, with its ties or the next product. */
export function coldLeaderText(t: ColdTable): string {
  const [leader, next] = t.rows;
  if (!leader) return `No product has a ranked cold start on ${t.phrase} yet.`;
  const machine = leader.machineDiffers ? " on its nearest size (machine differs)" : "";
  const ties = t.rows.filter((r) => r.tiedWithFirst).map((r) => r.name);
  const after = ties.length ? `, tied with ${andList(ties)} inside the 95% intervals` : next ? `, ahead of ${next.name} at ${next.median}` : "";
  return `On ${t.phrase}, ${leader.name} has the lowest median cold start, ${leader.median} (p95 ${leader.p95})${machine}${after}, of ${t.rows.length} products.`;
}

/** Products that ran their nearest size on the same-machine track, by name. */
export const machineDiffersNames = () => coldStartTable("same-spec").rows.filter((r) => r.machineDiffers).map((r) => r.name);

/** Every test, grouped as on the results page, with its label from the data. */
export const testGroups = () => groups.map((g) => ({ title: g.title, labels: g.ids.map((id) => metricOf("same-spec", id).label) }));

/** The shared caveats, so this page states nothing the results pages don't. */
export { caveats, disclosure };

export function methodologyFaqs(): Faq[] {
  const tables = trackIds.map(coldStartTable);
  const differs = machineDiffersNames();
  const failureCaveat = caveats[4];
  return [
    {
      question: "How do you benchmark sandbox cold start time?",
      answer: `Time it from the create() call until a first command runs inside the new sandbox, from one fixed location, many times per provider. This benchmark runs a bare true command, takes ${attemptsText(coldAttempts)} cold starts per provider on each of its two machine tracks from one server in Florida, US for its main tables, and publishes the median, p95 and a 95% confidence interval. A failed start counts against the provider unless we classified it as ours or as an account limit, nothing is warmed up first, and our own SDK's setup after create() isn't counted.`,
    },
    {
      question: "Which sandbox has the lowest cold start in this benchmark?",
      answer: `${tables.map(coldLeaderText).join(" ")} Every call in these tables starts from Florida, US, so providers whose API sits farther away pay that round trip.`,
    },
    {
      question: "How do I compare sandbox providers on the same machine size?",
      answer: `Ask every provider for the same size, then check what each one actually ran. This benchmark's same-machine track asks every provider for ${commonSize}, or its nearest size where it has no exact match, records the CPU and memory seen inside each sandbox, and marks any product whose machine differs${differs.length ? ` (${andList(differs)} on the current data)` : ""}. Its default-machines track compares each provider's default sandbox instead, so sizes differ there.`,
    },
    {
      question: "Is this sandbox benchmark independent?",
      answer: `It's open rather than independent of every vendor. ${disclosure} The harness code, the data (results.json and results.md) and this method are public, so anyone can check how a number was made.`,
    },
    {
      question: "How are failed sandbox starts counted?",
      answer: failureCaveat,
    },
  ];
}
