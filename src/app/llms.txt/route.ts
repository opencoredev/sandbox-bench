import { llmsTxt } from "@/lib/agent-data";
import { providerName } from "@/lib/providers";
import { useCasesMarkdown } from "@/lib/use-cases";
import { costCalculatorPath } from "@/lib/seo/cost-calculator";
import { methodologyPath } from "@/lib/seo/methodology";
import { bigBurst, parallelPath, smallBurst } from "@/lib/seo/parallel-sandboxes";
import { holdSeconds, pauseResumePath } from "@/lib/seo/pause-resume";
import { sandboxPickerPath } from "@/lib/seo/sandbox-picker";
import { alternativesPages, alternativesPath, comparePages, comparePath, forProvidersPath, providerPages, providerPath, providersPath, updatePath, updatesPath } from "@/lib/seo/pages";
import { updateDate, updates } from "@/lib/updates";

export const dynamic = "force-static";

// Provider, comparison, alternatives and update pages are appended here rather than in agent-data.ts, which the benchmark data owns.
const pages = `
## Provider pages

- [Sandbox providers we benchmark](${providersPath}): every provider in one table, with cold start on both tracks and cost per task, and the providers not tested yet.
${providerPages.map((id) => `- [${providerName(id)} sandbox benchmark](${providerPath(id)}): ${providerName(id)}'s results on both tracks, its ranks, cost per task and caveats.`).join("\n")}

## Comparison pages

${comparePages.map((p) => `- [${providerName(p.a)} vs ${providerName(p.b)}](${comparePath(p.slug)}): both on both tracks, test by test, with which one is ahead and where the gap is a tie inside the 95% intervals.`).join("\n")}

## Alternatives pages

${alternativesPages.map((id) => `- [${providerName(id)} alternatives](${alternativesPath(id)}): every other provider we tested, set against ${providerName(id)} on both tracks: tests ahead, behind and tied, cold start, tool replay, cost per task and pause support.`).join("\n")}

## Tools

- [Sandbox cost calculator](${costCalculatorPath}): enter a monthly task count and get each provider's monthly cost from its measured cost per 1,000 completed tasks (fix and test, or build; same machine or default machine), with the cost kind (billed, metered or estimate) and the cheapest counted pick. Same numbers as \`whatATaskCosts\` in /results.json.
- [Sandbox picker](${sandboxPickerPath}): how to choose a cloud sandbox for an AI agent. Tick the jobs your agent does (cold start, many sandboxes at once, long CPU runs, tool loops, builds, pause and resume, snapshots, cost per task) and see the Best for pick for each on both tracks, with ties and the measure behind it. Same picks as /use-cases.json.

## Method

- [How we benchmark cloud sandboxes](${methodologyPath}): how cold start is timed (create() until a first command runs), how many runs each test gets, the two machine tracks, the tie rule, how failures count, how to benchmark cold start yourself, and the cold start table for both tracks.
- [Which cloud sandboxes can pause and resume](${pauseResumePath}): pause, resume and pause + resume times on both tracks with ties, the fastest resume (the Best for pick), which sandboxes kept memory and running processes through a ${holdSeconds}-second pause, and which have no pause.
- [How fast ${bigBurst} sandboxes start in parallel](${parallelPath}): ${bigBurst} sandboxes started at once, timed until every one runs a command, on both tracks with medians, p95s, 95% intervals and ties (first CPU tiers ranked), each product's median for ${smallBurst} at once, the fastest burst (the Best for pick for short, bursty tasks), and which products have no published burst and why.

## Updates

Changes to the benchmark, newest first, each with the date it was posted. Results change as providers rerun, so take current numbers from the sections above or /results.md.

- [Sandbox bench updates](${updatesPath}): every update in one list.
${updates.map((u) => `- [${u.title}](${updatePath(u.slug)}): ${updateDate(u)}.`).join("\n")}

## For sandbox providers

- [Private benchmarks for sandbox providers](${forProvidersPath}): daily private runs of this benchmark in regions a provider chooses, with run logs, reruns, uptime checks, regression alerts, a shared Slack channel and cost checked against real bills, and a contact form. Paying never changes the public results, which run on our own accounts.
`;

export function GET() {
  return new Response(`${llmsTxt()}\n${useCasesMarkdown("##").join("\n")}${pages}`, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
