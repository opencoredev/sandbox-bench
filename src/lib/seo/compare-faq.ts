import { trackInfo } from "@/lib/data";
import { formatCount, formatPercent, ordinal } from "@/lib/format";
import { providerName } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";
import { replacedSentence } from "@/lib/replaced-runs";
import { compareResults, costKindsDiffer, costLowerBound, rowOf } from "@/lib/seo/compare";
import type { CompareTrack } from "@/lib/seo/compare";
import { costCalculatorData } from "@/lib/seo/cost-calculator";
import { failureDetail, pauseText, realTaskTime } from "@/lib/seo/provider";
import type { Faq, ProviderTrack } from "@/lib/seo/provider";

/**
 * The questions people ask about a pair of sandboxes, each answered from the
 * same compareResults() model the comparison page's tables show, on every
 * track both providers have results on. For the page's FAQ and its FAQPage
 * structured data, which must say the same thing.
 */

type Pair = { a: ProviderId; b: ProviderId };

const sentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "E2B is ahead on 9 of the 22 tests both finished, Daytona on 10, and 3 are tied within their 95% intervals". */
export function tallyText({ a, b }: Pair, t: CompareTrack) {
  const { compared, tied } = t.tally;
  return `${providerName(a)} is ahead on ${t.tally.a} of the ${compared} tests both finished, ${providerName(b)} on ${t.tally.b}, and ${tied} ${tied === 1 ? "is" : "are"} tied within their 95% intervals`;
}

/** "On the same 4 vCPU, 8 GB machine", naming a side whose measured machine differs. */
function trackLead({ a, b }: Pair, t: CompareTrack) {
  if (t.id === "default") return "On each one's default machine";
  const differs = ([a, b] as const).flatMap((id) => {
    const side = id === a ? t.sides.a : t.sides.b;
    return side.machine.equalSpec ? [] : [`${providerName(id)}'s machine differs (${side.machine.measured ?? "size not measured"} measured inside)`];
  });
  const lead = `On the same ${trackInfo["same-spec"].short} machine`;
  return differs.length ? `${lead}, where ${differs.join(" and ")}` : lead;
}

/** A phrase that may end a sentence of its own, ready to sit inside another. */
const clause = (s: string) => s.replace(/\.$/, "");

/** One sentence per track, led by the machine it ran on. */
const perTrack = (pair: Pair, tracks: readonly CompareTrack[], say: (t: CompareTrack) => string) => tracks.map((t) => sentence(`${trackLead(pair, t)}, ${say(t)}`)).join(" ");

/** "median cold start is 0.79 s on E2B and 0.60 s on Daytona, Daytona ahead". */
function metricText({ a, b }: Pair, t: CompareTrack, metricId: string) {
  const r = rowOf(t, metricId);
  if (!r || r.a.kind !== "ranked" || r.b.kind !== "ranked") return null;
  const v = r.verdict.kind === "ahead" ? `${providerName(r.verdict.leader)} ahead` : r.verdict.kind === "tied" ? "tied within their 95% intervals" : "not compared";
  return `median ${r.label.toLowerCase()} is ${r.a.median} on ${providerName(a)} and ${r.b.median} on ${providerName(b)}, ${v}`;
}

/** "a fix and test task took 213 s on E2B (9th of 19 by median time) and 180 s on Daytona (6th of 19)", and why a side has no time. */
function taskTimeText({ a, b }: Pair, t: CompareTrack) {
  const placed = ([a, b] as const).map((id) => ({ id, p: realTaskTime(t.id, id, "fix-and-test") }));
  const timed = placed.flatMap(({ id, p }) => (p.kind === "ranked" ? [`${p.value} on ${providerName(id)} (${ordinal(p.rank)} of ${p.of} by median time)`] : []));
  const untimed = placed.flatMap(({ id, p }) => (p.kind === "blank" ? [`${providerName(id)} has no fix and test time (${p.why})`] : []));
  const lead = timed.length ? [`a fix and test task (an agent fixes a real Vue bug and runs its tests) took ${timed.join(" and ")}`] : [];
  return [...lead, ...untimed].join("; ");
}

function fasterAnswer(pair: Pair, tracks: readonly CompareTrack[]) {
  return perTrack(pair, tracks, (t) => [tallyText(pair, t), metricText(pair, t, "cold"), metricText(pair, t, "tool-replay"), taskTimeText(pair, t)].filter((x) => x !== null).join("; "));
}

/** The quick task's cost on both sides, and why the two can't be read as one number where they differ in kind. */
function quickCostText({ a, b }: Pair, t: CompareTrack) {
  const [x, y] = [t.sides.a, t.sides.b];
  const side = (id: ProviderId, s: ProviderTrack) => (s.cost.kind === "priced" ? `${s.cost.perThousand} on ${providerName(id)} (${s.cost.tag})` : `no figure on ${providerName(id)} (${s.cost.note})`);
  const base = `1,000 quick tasks (create, 100 tool calls, delete) cost ${side(a, x)} and ${side(b, y)}`;
  if (costLowerBound(x, y)) return `${base}; a cost marked "at least" is a lower bound, so the two aren't directly comparable`;
  if (costKindsDiffer(x, y) && x.cost.kind === "priced" && y.cost.kind === "priced")
    return `${base}, two different kinds of figure`;
  return base;
}

/**
 * The fix and test task's cost per 1,000 on both sides, from the same published
 * rows as the cost calculator: each with its kind and billing status, any part
 * that is an estimate, and whether the cheapest pick counts it.
 */
function taskCostText({ a, b }: Pair, t: CompareTrack) {
  const rows = costCalculatorData().cases.find((c) => c.track === t.id && c.workload === "fix-and-test")?.rows ?? [];
  const sides = ([a, b] as const).map((id) => ({ id, name: providerName(id), row: rows.find((r) => r.id === id) ?? null }));
  const priced = sides.flatMap(({ name, row }) => (row !== null && row.per1000Text !== null && row.kind !== null ? [{ name, row, text: row.per1000Text, kind: row.kind }] : []));
  const lead = priced.length ? [`a fix and test task (an agent fixes a real Vue bug and runs its tests) costs ${priced.map((p) => `${p.text} per 1,000 completed on ${p.name}`).join(" and ")}`] : [];
  const status = priced.map(({ name, row, kind }) => {
    const counted = row.counted ? "" : `, and the cheapest pick doesn't count it (${row.whyNotCounted.join("; ")})`;
    return [`${name}'s figure is ${row.status ?? kind.toLowerCase()}${counted}`, ...row.notes.map(clause)];
  });
  const unpriced = sides.flatMap(({ name, row }) => (row !== null && row.per1000Text !== null ? [] : [`${name} has no fix and test cost (${row?.noCost ?? "not in the realistic pilot"})`]));
  const [x, y] = priced;
  const kinds = x && y && x.kind !== y.kind ? [`${x.kind} and ${y.kind.toLowerCase()} are two different kinds of figure`] : [];
  return [...lead, ...status.flat(), ...unpriced, ...kinds].map(sentence).join(" ");
}

function costAnswer(pair: Pair, tracks: readonly CompareTrack[]) {
  return perTrack(pair, tracks, (t) => `${taskCostText(pair, t)} ${capitalise(quickCostText(pair, t))}`);
}

function pauseAnswer(pair: Pair, tracks: readonly CompareTrack[]) {
  // A note is a sentence that already starts with the provider's name; a timing needs the name in front.
  const side = (id: ProviderId, s: ProviderTrack) => {
    const text = clause(pauseText(s));
    return text.startsWith(providerName(id)) ? text : `${providerName(id)}: ${text}`;
  };
  return perTrack(pair, tracks, (t) => `${side(pair.a, t.sides.a)}; ${side(pair.b, t.sides.b)}`);
}

/** One side's success rate and failures in the provider page's words, with any replaced run named beside it so 100% never reads as nothing failed. */
function reliabilityText(id: ProviderId, s: ProviderTrack) {
  const rel = s.reliability;
  if (rel.successRate === null || rel.attempts === 0) return sentence(`${providerName(id)} has no recorded attempts`);
  const replaced = replacedSentence(id, s.id);
  const scope = replaced ? " in the published runs" : "";
  const counts = sentence(`${formatCount(rel.succeeded)} of ${formatCount(rel.attempts)} attempts on ${providerName(id)}${scope} succeeded (${formatPercent(rel.successRate, 2)}), ${failureDetail(s.failures, s.otherErrors)}`);
  return replaced ? `${counts} ${replaced}` : counts;
}

function reliabilityAnswer(pair: Pair, tracks: readonly CompareTrack[]) {
  const lead = perTrack(pair, tracks, (t) => `${reliabilityText(pair.a, t.sides.a)} ${reliabilityText(pair.b, t.sides.b)}`);
  return `${lead} Attempts we traced to our own code, or that a test's policy excludes, are set aside; every other failure counts, including one whose cause is unconfirmed.`;
}

/** Four questions about a pair, answered from its measured results; none when neither track has both. */
export function compareFaqs(pair: Pair): Faq[] {
  const { tracks } = compareResults(pair.a, pair.b);
  if (tracks.length === 0) return [];
  const [an, bn] = [providerName(pair.a), providerName(pair.b)];
  return [
    { question: `${an} vs ${bn}: which sandbox is faster for AI agents?`, answer: fasterAnswer(pair, tracks) },
    { question: `How much does ${an} cost per task compared to ${bn}?`, answer: costAnswer(pair, tracks) },
    { question: `Do ${an} and ${bn} support pause and resume?`, answer: pauseAnswer(pair, tracks) },
    { question: `Which is more reliable, ${an} or ${bn}?`, answer: reliabilityAnswer(pair, tracks) },
  ];
}
