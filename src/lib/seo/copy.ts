import { hasLowerBounds } from "@/lib/cost";
import { trackIds, tracks } from "@/lib/data";
import { trackInfo } from "@/lib/tracks";
import { agentData } from "@/lib/agent-data";
import type { TrackId } from "@/lib/tracks";

/** "23 of 100": Tesser's failed pause and resume attempts on one track, from the published model; null when it has no such result. */
const tesserWakes = (id: TrackId) => {
  const r = agentData().tracks[id].metrics.find((m) => m.id === "pause-resume")?.results.find((x) => x.provider === "tesser");
  return r && r.attempts > 0 ? `${r.failed} of ${r.attempts}` : null;
};
const tesserDefault = tesserWakes("default");
const tesserSame = tesserWakes("same-spec");
const tesserStuck = tesserDefault && tesserSame ? `, where ${tesserDefault} wakes on the default machine and ${tesserSame} on 4 vCPU stayed stuck past our 60-second deadline and count as failures` : "";

/** Said once the data has a lower-bound cost or price; absent until then, so current pages read as before. */
const lowerBoundCaveat = hasLowerBounds(trackIds.map((id) => tracks[id]))
  ? " A lower bound is shown as “at least” its amount, because the provider also bills use above the resources it counts; it is never ranked against exact costs or picked."
  : "";

/**
 * The caveats every results page carries, worded as the live /llms.txt and
 * /results.md word them (src/lib/agent-data.ts). Re-read those when the data
 * changes and keep these in step: these lines restate the site's notes, they
 * never add claims of their own.
 */
export const caveats = [
  "Every result in the main tables comes from one server in Florida, US. The By location section of the full results repeats the network-sensitive tests from Frankfurt, Germany, to show how distance changes latency. Providers hosted farther from Florida pay that round trip on every call; Boat (France) pays a transatlantic one.",
  `There are two tracks. ${trackInfo["same-spec"].label}: ${trackInfo["same-spec"].description} A provider marked “machine differs” measured something else inside. ${trackInfo.default.label}: ${trackInfo.default.description}`,
  `Cost per task comes from each provider's bill or usage records where it gives one, and otherwise from our measured time at list price. Cheapest requires a provider bill or usage meter: list-price estimates are shown on the chart but not picked.${lowerBoundCaveat} Prices cover compute only at list rates: disk, transfer, subscriptions and credits are excluded, except that Agent 37's and Microsandbox's usage meters include their disk.`,
  `Pause and resume times come from the previous SDK run, because the newest runs skipped them; boxd's come from its Nov 19 re-run in New York, Baseten's resume from its own run on Nov 17 (Baseten has no pause call, so only its resume is timed), and Instabox's, like all its results, from its own runs on Nov 18; Archil's from its own runs on Nov 26 (commit 28ac0a4); Agent 37's from its own runs on Nov 28 and 29 (commit 82affc0); Luxor's on Default machines from its own runs on Nov 30 (@tenkicloud/sandbox 1.7.0, sandbox-sdk 3a16b10 with the 1.7.0 bump); Tesser's from its own runs on Dec 3 (commit 240be56)${tesserStuck}; Daytona's from its v2 rerun on Dec 10 (UTC, SDK commit d3e3233). Beam's results come from its own runs on Nov 18; Beam sandboxes have no pause call. Maritime's, like all its results, come from its own runs on Nov 23 and 24, each burst started a minute apart to stay inside its create rate (30 a minute per API key). Buddy's, like all its results, come from its own runs on Nov 25, spread across UTC hours to stay inside its limit of 5,000 API requests an hour per route; its first default bursts, first 4 vCPU main run and first 4 vCPU snapshot run were replaced, so their HTTP 429s and other failures aren't in its published counts. A burst size is published only when all three bursts finished.`,
  "A failure counts against the provider unless we classified that attempt as ours or a test's own policy excludes it; those attempts are set aside, and Method summarises them by provider. A failure whose cause is unconfirmed still counts. A run we replaced with a rerun, such as one that went past a provider's rate limit, isn't in the counts; the chart and the provider's reliability answer name it and what failed in it.",
  "Ranks compare medians. Medians inside each other's 95% intervals count as tied, so a close rank can be noise.",
] as const;

/** Who runs the bench, said plainly on every page. */
export const disclosure =
  "Sandbox bench runs on Sandbox SDK, which the same team (opencoredev) builds. We may work with some of these providers. No provider paid for these results or decided how they were tested.";

/**
 * Sandbox providers people ask about that the bench has not run. Pages say so
 * plainly and publish no numbers for them. Names match providerName, so
 * copy.test.ts fails once one of them has data: remove it here then.
 */
export const untested = ["Cloudflare Sandbox", "Runloop", "Northflank", "Blaxel", "Fly Sprites", "CodeSandbox", "Morph"] as const;
