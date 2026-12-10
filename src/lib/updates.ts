import type { TieredProvider } from "@/lib/providers";
import type { ProviderPageId } from "@/lib/seo/pages";
import type { TrackId } from "@/lib/tracks";

/**
 * Every change to the benchmark, newest first. The home page hero shows the
 * newest three; /updates/ lists them all, and each has its own page at
 * /updates/<slug>/. Add one when a provider joins or a result changes, and
 * never change a slug once it ships. Every claim here must match the charts
 * its page shows.
 */
export type UpdateCharts =
  /** The real-task time charts, Fix and test and Build, on these tracks. */
  | { kind: "real-tasks"; tracks: readonly [TrackId, ...TrackId[]] }
  /** A provider's standing on the headline metrics, on both tracks. */
  | { kind: "provider"; provider: ProviderPageId }
  /** Fix and test, several at once on each provider, on the same machine. */
  | { kind: "realtask-burst" }
  /** One provider's CPU tiers side by side, on the same machine. */
  | { kind: "tiers"; provider: TieredProvider }
  /** The like-for-like checks and the isolation table, on the same machine. */
  | { kind: "like-for-like" }
  /** Wave-2 scale bursts and real-workflow tabs. */
  | { kind: "wave2" };

export interface Update {
  /** The page's address under /updates/. */
  slug: string;
  /** yyyy-mm-dd. */
  date: string;
  title: string;
  /** One or two sentences for the hero and the index. */
  text: string;
  /** The update's own page, one paragraph per entry. */
  body: readonly string[];
  charts: UpdateCharts;
  /** The home page section and tab the update's page links to last, and the section's name. */
  /** `tab` only for a section with tabs. */
  home: { section: string; tab?: string; label: string };
}

export const updates = [
  {
    slug: "daytona-v2",
    date: "2026-12-10",
    title: "Daytona v2 rerun",
    text: "Daytona moved Linux sandboxes from Docker containers to persistent Linux 6.18 microVMs on v2. On 4 vCPU and 8 GiB, Fix and test dropped from 93 s to 63 s (tying for fastest), 100 tool calls dropped from 12.3 s to 4.77 s (1st of 20), 15-minute sustained CPU jumped from 36.5M to 105M ops/s (1st of 17), real memory pause/resume works, and warm TypeScript checks led the field at 1.69 s.",
    body: [
      "Daytona launched its v2 platform (api.daytona.com), moving Linux sandboxes from Docker containers to persistent Linux 6.18.57 microVMs on 5th Gen AMD EPYC (Zen 5) hosts with Ashburn, Virginia egress, higher concurrency limits (100 concurrent sandboxes on our account), outbound internet enabled, and signed preview URLs.",
      "We reran Daytona across the benchmark suites on Dec 10 (UTC) on SDK commit d3e3233 and benchmark harness commit 954fa1b in persistent mode with our Node 22 + Python 3.12 image (v2's stock image omits Node); By location and standalone SDK setup still use the earlier runs. On 4 vCPU and 8 GiB, cold start fell from 1.25 s to 0.74 s (98 of 100; 2 first-command timeouts after create), a shell command from 134 ms to 38 ms (1st of 20), 100 tool calls from 12.3 s to 4.77 s (1st of 20), snapshots from 7.35 s to 4.69 s (28 of 30; 2 transient ECONNRESET failures; restore was slower at 2.90 s vs 2.38 s on v0), and bursts of 25 from 5.26 s to 1.22 s. Preview tests sped up across the board (dev server 0.55 s down from 2.56 s, preview first byte 0.14 s down from 0.25 s, edit loop 0.14 s down from 0.31 s), and real memory pause and resume keep running processes alive (8.04 s total: 5.27 s pause, 2.56 s resume).",
      "On the real coding tasks at 4 vCPU and 8 GiB, Fix and test finished 5 of 5 in 63 s (down from 93 s and 4 of 5 on v0, tying Tesser's 16 GiB run for fastest) and Build finished 5 of 5 in 107 s (down from 138 s). With the old 10 vCPU cap lifted, Daytona ran Real tasks, 5 at once for the first time, finishing 10 of 10 with a 67 s per-task median against 64 s alone (1.06x; 0.99x without upload). On the Wave-2 suites, 100 at once reached 100 of 100 ready in 2.86 s (99 survived; 1 survival exec timed out) and qualified for the 1,000-sandbox wave, where the account's 100-sandbox limit capped the wave at 100 ready and 100 survived. Push code and typecheck finished in 13.1 s from a snapshot and 1.69 s on warm edits (fastest of 20), headless Chrome ran in 1.73 s (2 of 2, up from failed on v0), and Postgres + Redis integration tests finished in 10.6 s at 3,156 tx/s (up from 15.2 s and 2,286 tx/s).",
      "On the like-for-like checks, Daytona v2 ran as a real microVM with honest 4 vCPU and 7.77 GiB visibility (no leaked host CPUs), completed 10 parallel 4-vCPU sandboxes at 99.9% of solo speed (up from failed 1 of 10 on v0), confirmed in-RAM suspend/resume, and topped 15-minute sustained CPU at 105M ops/s with 101% retention (1st of 17, up from 36.5M on v0). Because Daytona v2's per-sandbox spending API (analytics.api.daytona.com) requires an organization API key rather than a project key, v2 costs on 4 vCPU and 8 GiB are list-price estimates on our measured sandbox lifetimes ($0.76 per 1,000 quick tasks, $5.88 for Fix and test, and $9.82 for Build), and held-open idle billing has not been run on v2 yet. Default-track sandboxes reserve 0.5 physical cores (1 vCPU), 1 GiB RAM and 0.5 GiB disk while bursting up to 32 vCPUs and a 250.9 GiB sparse overlay.",
    ],
    charts: { kind: "provider", provider: "daytona" },
    home: { section: "startup", tab: "cold", label: "Start-up" },
  },
  {
    slug: "agent37-vm",
    date: "2026-12-06",
    title: "Agent 37 VM added as a CPU tier",
    text: "Agent 37's full VM instance type joins CPU tiers on 4 vCPU and 8 GiB beside its default gVisor container. VM ran Fix and test in 136 s at $1.54 per 1,000 (against Default's 184 s / $0.77 same-day rerun and 213 s / $0.94 published run), Build in 230 s at $2.16 (against 321 s / $1.24 and 330 s / $1.41), 100 tool calls in 29.9 s (against 52 s) and snapshots in 2.66 s (against 24.3 s).",
    body: [
      "Agent 37 sells its 4 vCPU, 8 GiB, 6 GiB disk sandbox (4x8) on two instance types: Default, a gVisor container on shared CPU ($9.34 a month, $0.013 an hour), and VM, a full virtual machine on cloud-hypervisor with dedicated vCPUs and reserved RAM at 2.5x the compute rate ($22.54 a month, $0.031 an hour; $2.00 per vCPU-month, $1.75 per GB-month of memory and $0.09 per GB-month of disk). We ran VM through the 4 vCPU quick tests, snapshots, bursts, quick-task cost and Fix and test 5 at once on Dec 6 and 7 UTC (commit 49eb965), and both real tasks on Nov 30 UTC (commit 19b1a1a).",
      "On 4 vCPU, VM started in 2.22 s (100 of 100) against Default's 2.08 s, ran a command in 0.32 s against 0.46 s, and ran 100 tool calls in 29.9 s against 52 s. Snapshots were about nine times faster: 2.66 s to save and 2.59 s to start from one, against 24.3 s and 24.8 s on Default. Pause and resume was slower on VM at 11.6 s (8.46 s to pause, 2.73 s to resume) against Default's 3.14 s. Ten at once were ready in 2.74 s (against 3.00 s) and 25 at once in 5.11 s (against 3.23 s). One of 100 10 MB write-and-read runs aborted on an exec call; every other attempt succeeded.",
      "Both real tasks finished 5 of 5 on VM: Fix and test in 136 s at $1.54 per 1,000 (provisional meter) against Default's 184 s ($0.77) in the same-day Nov 30 rerun and 213 s ($0.94) in its published Nov 30 run, and Build in 230 s at $2.16 against 321 s ($1.24) in the same-day rerun and 330 s ($1.41) in the published run. Because nothing changed on Agent 37's Default tier between those two 5-run batches, we kept Default's published Nov 30 rows unchanged rather than swapping in a luckier batch. On the quick task, all 10 VM runs metered one whole minute at $0.52 per 1,000 (settled), against Default's $0.21. Five Fix and test tasks at once finished 10 of 10 on VM in 137 s against 115 s for one alone (1.20 times as long), compared with Default's 382 s (1.84 times).",
      "All 130 fingerprinted VM sandboxes ran Linux 7.0.0-38-generic under cloud-hypervisor with 7.75 GiB of visible memory: 79 on Intel Xeon Platinum 8488C, 31 on AMD Ryzen 7 3800X, 11 on Intel Xeon E-2386G and 9 on Intel Xeon E-2388G, with outbound IPs from Amazon (Ashburn, Boardman and Columbus) and OVH (Warrenton and Hillsboro). The site keeps each provider once by default on the tier a new account gets (Default for Agent 37); Every CPU tier adds Agent 37 VM to the 4 vCPU charts, and CPU tiers compares both side by side.",
    ],
    charts: { kind: "tiers", provider: "agent37" },
    home: { section: "tiers", label: "CPU tiers" },
  },
  {
    slug: "wave-2-scale-and-real-workflows",
    date: "2026-12-06",
    title: "1,000-sandbox bursts, typecheck, Chrome and database tests",
    text: "Four new benchmarks live under Bursts and Real tasks: 100 sandboxes at once and a 1,000-sandbox wave (up to 200 creates in flight at once), pushing local edits to run TypeScript checks, driving headless Chrome with Playwright, and running 50 parallel Postgres and Redis integration tests. Superserve (7.2 s wave) and Upstash Ephemeral (38 s wave) completed all 1,000 sandboxes.",
    body: [
      "Four new benchmark suites ran on Dec 6 (UTC) across our 21 registered providers and tiers on sandbox-sdk commit bdf02b02 (Tesser ran on bdf02b02 plus 6 local Tesser adapter commits; Vercel's 100-sandbox burst ran on 2e3ad4cc for OIDC token lookup), published directly inside Bursts and Real tasks without changing the top navigation or category scores.",
      "100 at once and 1,000-sandbox wave (Bursts, default sandbox size): 100 at once fires all 100 creates together and holds ready sandboxes 5 s after the wave settles; 8 of 21 providers finished 100 of 100 ready and alive, led by Upstash Ephemeral (1.9 s), Archil (2.2 s), Modal (2.5 s), Boat (4.4 s), Superserve (6.2 s), Microsandbox Shared (9.8 s), Upstash Box (12 s) and boxd (16 s). The other 13 hit self-serve concurrency or rate limits (including Vercel at 81 of 100), provider create errors (Beam 30 of 100 with 70 unexpected errors, Daytona 10 of 100 with 90 HTTP 400s), or setup failures (Tesser 64 of 100, with 30 boxes left running after the wave and removed manually). Ten eligible providers advanced to the 1,000-sandbox wave (up to 200 creates in flight at once, held 3 s after the wave settles before checking survival; wave times measure until the wave settles): Superserve finished 1,000 of 1,000 in 7.2 s (1.2 s p50) and Upstash Ephemeral finished 1,000 of 1,000 in 38 s (4.4 s p50). Upstash Box reached 998 of 1,000 (1 error, 1 timeout), Microsandbox Shared reached 619 of 1,000 before guest agent timeouts, and Archil (259), Modal (255), boxd (200), Boat (195), Baseten (179) and Buddy (72) hit account concurrency or rate limits.",
      "Push code & typecheck (Real tasks, 4 vCPU and 8 GiB requested; boxd and Tesser ran 4 vCPU and 16 GiB): syncs local edits to a 746-file TypeScript monorepo and runs tsc. On warm incremental edits, Tesser (1.8 s on 16 GiB), Luxor (1.9 s) and Archil (2.0 s) led across 19 measured providers. Booting from a saved snapshot and running full tsc, Luxor (11 s), Tesser (12 s on 16 GiB), Modal (14 s) and boxd (14 s on 16 GiB) led the 9 providers whose snapshots are wired into this suite. Upstash Box /status reported ready after create-from-snapshot before restored files were in place (confirmed by Upstash, fix pending), and Superserve's image did not ship curl.",
      "Run Chrome (Playwright) (Real tasks, same-machine track): launches headless Chromium against a local fixture app and runs 20 DOM, screenshot and PDF actions. Archil (1.6 s), Tesser (1.7 s on 16 GiB), Microsandbox Shared (1.8 s) and Luxor (1.9 s) led across 18 completed providers, with zero /dev/shm crashes. Baseten failed shutdown because 4 zombie Chromium processes outlived close (PID 1 does not reap zombies), Beam hit exec errors, and Daytona returned HTTP 400 on both creates (suspected concurrent limit while sibling suites ran; a later retry passed 1 of 1).",
      "App + database tests (Real tasks, same-machine track): starts native Postgres (fsync on) and Redis, seeds 100,000 rows, and runs 50 parallel integration tests. Microsandbox Shared (8.1 s), Microsandbox (8.3 s) and Archil (8.8 s, 4,216 tx/s) finished fastest, while Tesser posted the highest transaction throughput at 4,491 tx/s (13.6 s total on 16 GiB). Baseten failed package installation during boot, and both Upstash products returned HTTP 500 on file uploads to /var/tmp (confirmed tmpfs write bug).",
    ],
    charts: { kind: "wave2" },
    home: { section: "scale", tab: "burst-1000", label: "Bursts" },
  },
  {
    slug: "tesser-added",
    date: "2026-12-03",
    title: "Tesser added",
    text: "Tesser on both machines, with pause and resume, snapshots, bursts, real tasks and list-price costs. It ran 100 tool calls the fastest of 20 on both machines and both real tasks the fastest of 20 on 4 vCPU, on its 16 GiB size, but its cold start was among the slowest, and 23 of 100 wakes from pause on the default machine and 15 of 100 on 4 vCPU timed out.",
    body: [
      "Tesser joined on both tracks from its own runs on Dec 3 (UTC), all on SDK commit 240be56: pause and resume, snapshots, bursts, SDK setup and the quick-task cost included. Its real tasks and every other suite ran on Dec 5 (UTC) on SDK commit f699bac. Its default machine is its standard size, 2 vCPU and 8 GiB with a 40 GB disk, which showed 7.58 GiB of memory and 39.08 GiB of disk inside. Tesser has no 4 vCPU, 8 GiB size, so on 4 vCPU it ran its large size, 4 vCPU and 16 GiB (15.30 GiB inside), and shows as machine differs. Each sandbox is a KVM microVM on an AWS build of Linux (6.8.0-1069-aws). All 530 sandboxes fingerprinted on both machines, counting restores and burst members, reported an AMD EPYC CPU with no model number, and their traffic left from Amazon (AS14618) in Ashburn, Virginia.",
      "On the default machine it started in 2.63 s (100 of 100), 19th of 20, ran a command in 0.08 s, 3rd of 20, and 100 tool calls in 10 s, 1st of 20. On 4 vCPU it started in 2.59 s (100 of 100), 17th of 20, ran a command in 0.08 s, 3rd of 20, and 100 tool calls in 10 s, 1st of 20. npm install took 0.69 s and git clone 0.28 s, 1st of 20 on both machines. Ten at once were all ready in 3.94 s on the default machine, 18th of 20, and 4.27 s on 4 vCPU, 17th of 19; 25 at once in 4.26 s, 14th of 19, and 13.5 s, 18th of 19.",
      "Pause and resume succeeded 77 times of 100 on the default machine, at a median of 7.65 s (4.41 s to pause, 2.59 s to resume), 12th of 12, and 85 times of 100 on 4 vCPU, at 7.98 s (4.58 s and 2.77 s), 10th of 12. The other 23 and 15 wakes did not come back within our 60-second deadline and count as failures, and the rest of each of those sandboxes' tests did not run, so its other quick tests count fewer than 100 runs. A snapshot took 7.98 s and 8.26 s, 12th of 16 on both, and a sandbox from one 3.90 s and 3.84 s, 11th of 16 on both: our adapter's snapshot is a Tesser fork put to sleep. 876 of its 900 counted attempts on the default machine succeeded and 916 of 931 on 4 vCPU, snapshots, restores and bursts included; besides the stuck wakes, one write and read of 10 MB on the default machine timed out.",
      "Tesser has no public preview URLs: its review links need an interactive Tesser sign-in. Every preview it was asked for failed as unsupported, recorded apart from the counted attempts, so its dev server, preview first byte and edit loop stay unmeasured.",
      "Tesser bills each size per second while a box is awake and nothing while it sleeps: $0.08 an hour for standard and $0.15 for large, with the disk included. It has no per-sandbox usage API (GET /v1/{org}/usage reports only an organization total), so its quick-task costs are estimates at list price on our measured time, each the median of its 10 tasks: $0.33 per 1,000 quick tasks on the default machine, 10th lowest of 19, and $0.63 on 4 vCPU, 8th lowest of 20. List-price estimates are shown on the chart but never picked as Cheapest.",
      "On the default machine it finished Fix and test in 92 s, 2nd of 15, and the build in 144 s, 2nd of 12; on 4 vCPU in 63 s and 104 s, the fastest of 20 at both, on its large size with 16 GiB, twice the track's 8 GiB target. All 20 of its real-task runs completed. Per 1,000 tasks it cost $2.08 for Fix and test and $3.21 for the build on the default machine, and $2.64 and $4.36 on 4 vCPU; like its quick-task costs these are list-price estimates on our measured time, so they are never picked as Cheapest.",
      "Five Fix and test tasks at once took a median of 67 s, against 63 s for one alone, 1.06 times as long. It isn't in the held-open test's chart: Tesser's usage API reports only an organization total, so an idle run's cost couldn't be tied to the sandbox. That run's first batch also went badly: both sandboxes held open for 10 and 60 minutes woke when asked, then lost the SSH connection before the test's command finished, so we stopped it there.",
      "Its stress tests, expanded benchmarks, calls from Frankfurt and US-East, like-for-like checks and 15-minute sustained CPU test come from its own runs on Dec 5 (UTC), on commit f699bac. Its expanded JSON parse, SDK file transfer and environment isolation results come from a second run that day with the published run's versions of those three tests, because our newer harness times them differently. All 24 expanded tests passed. From Frankfurt it started in 3.41 s, against 2.14 s from US-East. In minutes 12 to 15 of the sustained CPU test it ran 82.0M ops/s, 99% of its first 3 minutes and 3rd of 17. In the five-sandbox survival stress test all 5 stayed up. Docker Compose came up green all three times and was the fastest to green of the providers that ran it, at a median of 8.8 s, and its native services were the fastest too, at 5.1 s. Its 15-minute native CPU check failed partway through, at 19 of 30 sustained segments, when the SSH connection closed before a check finished; the separate 15-minute sustained CPU test ran to the end.",
    ],
    charts: { kind: "provider", provider: "tesser" },
    home: { section: "agent", tab: "tool-replay", label: "Tool calls" },
  },
  {
    slug: "agent37-vm-instance-type",
    date: "2026-11-30",
    title: "Agent 37's vm instance type, timed",
    text: "Agent 37's vm instance type ran both real tasks on the same 4 vCPU machine 1.35 and 1.39 times as fast as its default type, but cost 2.01 and 1.75 times as much per task: a vm minute costs 2.4 times as much, billed in whole minutes. The rankings still use the default type.",
    body: [
      "On Nov 30 (UTC) we ran Fix and test and Build 5 times each on Agent 37's vm instance type, a full virtual machine it sells beside its default type, at the same 4x8 size with a 6 GB disk, right after 5 more of each on the default type in the same session, on sandbox-sdk 82affc0. All 20 runs finished. Costs are Agent 37's own per-minute meter, not yet settled.",
      "Fix and test took 136 s on vm against 184 s on the default type, and Build 230 s against 321 s. Per 1,000 tasks, vm cost $1.54 against $0.77 for Fix and test and $2.16 against $1.24 for Build. A vm minute costs $0.000515 at this size against $0.000213, 2.4 times as much, and Agent 37 bills whole minutes: every vm Fix and test billed 3 minutes, against 3 or 4 on the default type, and every vm Build 4 or 5, against 5 to 7.",
      "These runs aren't ranked. Agent 37's ranks and figures everywhere else still come from its published default-type run, 213 s and $0.94 for Fix and test and 330 s and $1.41 for Build. The unranked default rerun gives vm a comparison from the same session. The full comparison is on Agent 37's page, under vm instance type.",
    ],
    charts: { kind: "provider", provider: "agent37" },
    home: { section: "real-tasks", tab: "fix-and-test", label: "Real tasks" },
  },
  {
    slug: "luxor-rerun",
    date: "2026-11-30",
    title: "Luxor rerun on SDK 1.7.0",
    text: "Luxor reran its default-machine tests, both real tasks and Fix and test 5 at once on Nov 30 on @tenkicloud/sandbox 1.7.0. All 10 tasks at once finished, up from 2 of 10, and its cold start went from 0.86 s to 0.41 s.",
    body: [
      "We reran Luxor (formerly Tenki) on Nov 30 (UTC) on @tenkicloud/sandbox 1.7.0, on sandbox-sdk 3a16b10 with the 1.7.0 bump: the main tests on its default machine, pause and resume, snapshots, bursts of 10 and 25 and the quick-task cost, both real tasks on both machines, and Fix and test 5 at once. These replace its earlier runs. Its 4 vCPU quick tests, calls from Frankfurt and Florida, SDK setup, stress and expanded tests are unchanged.",
      "On its default machine, 2 vCPU and 3.8 GiB, it started in 0.41 s (95th percentile 0.49 s), against 0.86 s (3.07 s) before. Pause and resume took 2.45 s, against 58.1 s, a snapshot 1.02 s, against 6.74 s, and 10 and 25 at once were all ready in 0.76 s and 0.97 s, against 1.04 s and 1.31 s. 1,074 of its 1,075 main-suite attempts succeeded: one resume found its sandbox gone (not_found), and a snapshot cleanup that timed out after 30 s is recorded beside them. Its quick task costs $0.74 per 1,000 at list price, against $0.86.",
      "Fix and test took 132 s on the default machine and 89 s on 4 vCPU, 5 of 5 on both, against 177 s and 82 s (4 of 5) before. The build on 4 vCPU took 187 s, 5 of 5, against 169 s; its default machine is still too small for the build. Luxor has no billing data we can read, so these costs are list-price estimates: $6.36, $8.38 and $17.57 per 1,000.",
      "Five Fix and test tasks at once finished 10 of 10, with a median of 131 s against 95 s for one alone, 1.37 times as long, or 0.97 times without the toolchain upload. Its first run, on Nov 19, finished 2 of 10.",
    ],
    charts: { kind: "provider", provider: "tenki" },
    home: { section: "real-tasks", tab: "fix-and-test", label: "Real tasks" },
  },
  {
    slug: "agent37-added",
    date: "2026-11-28",
    title: "Agent 37 added",
    text: "Agent 37 on both machines, with pause and resume, snapshots, bursts, real tasks and costs metered from its own usage records. All 1,076 of its main-suite attempts on each machine succeeded and it is the Cheapest quick task on the same 4 vCPU machine, but it was among the slowest at commands and 100 tool calls.",
    body: [
      "Agent 37 joined on both tracks from its own runs on Nov 28 to 30 (UTC), all on SDK commit 82affc0: pause and resume, snapshots, bursts, SDK setup and the quick-task cost included, and from Nov 30 the real tasks, Real tasks 5 at once and the held-open test. Its default is its 2x4 size, 2 vCPU, 4 GB and a 4 GB disk; on 4 vCPU and 8 GB it ran its 4x8 size with a 6 GB disk, which showed exactly 8 GiB inside, so it counts as the same machine. Both ran on its default instance type, which runs on shared CPU. Each sandbox is a gVisor container. Of the 530 sandboxes fingerprinted, 271 ran on Intel hosts and 259 on AMD hosts, and their traffic left from OVH in Hillsboro, Oregon (417) and Warrenton, Virginia (113).",
      "On the default machine it started in 1.98 s (100 of 100), 16th of 19, ran a command in 0.43 s, 18th of 19, and 100 tool calls in 50 s, 18th of 19. On 4 vCPU it started in 2.08 s (100 of 100), 16th of 19, ran a command in 0.46 s, 18th of 19, and 100 tool calls in 52 s, 18th of 19. Ten at once were all ready in 2.43 s on the default machine, 16th of 19, and 3.00 s on 4 vCPU, 15th of 18; 25 at once in 3.94 s, 12th of 18, and 3.23 s, 11th of 18.",
      "Pause and resume took 3.13 s and 3.14 s, 9th of 11 on the default machine and 8th of 11 on 4 vCPU. A snapshot took 24.1 s (14th of 15) and 24.3 s (13th of 15), and a sandbox from one 24.6 s and 24.8 s, the slowest of 15 on both: our adapter's snapshot is an Agent 37 fork, and each fork took about 24 s. All 1,076 of its main-suite attempts on each machine succeeded.",
      "Costs come from Agent 37's own per-instance usage records at $0.80 per vCPU-month, $0.70 per GB-month of memory and $0.09 per GB-month of disk, metered per minute. Agent 37 bills whole minutes: all 10 quick tasks on the default machine metered one minute of their instance, and 9 of the 10 on 4 vCPU did, the tenth, up for 69 s, metering two. Each figure is the median of its 10 tasks: $0.11 per 1,000 quick tasks on the default machine, the second lowest of 18 after boxd's $0.10, and $0.21 on 4 vCPU, the second lowest of 19 after boxd's $0.13. boxd's 4 vCPU figure is for a 16 GiB machine, so it can't be the pick there, and Agent 37 becomes the quick task's Cheapest on the same machine, ahead of Upstash Ephemeral Box at $0.26. Both figures are from settled usage records.",
      "On the default machine it finished Fix and test in 239 s, 13th of 14, and the build in 367 s, 10th of 11; on 4 vCPU in 213 s and 330 s, the slowest of 19 at both. All 20 of its real-task runs completed. Per 1,000 tasks it cost $0.52 for Fix and test and $0.76 for the build on the default machine, the lowest of all, and $0.94 and $1.41 on 4 vCPU, the second lowest after Instabox. Unlike the quick task's, these real-task costs aren't settled yet: they are metered from its usage records and not yet reconciled with its charges.",
      "Five Fix and test tasks at once took a median of 382 s, against 208 s for one alone, 1.84 times as long. In the held-open test all six runs held open for 10 and 60 minutes finished, and one of its three zero-wait runs failed its check when two of the Vue tests failed.",
      "Its stress tests, expanded benchmarks, calls from Frankfurt and US-East, like-for-like checks and 15-minute sustained CPU test come from its own runs on Nov 30 (UTC), on the same commit. Its expanded JSON parse, SDK file transfer and environment isolation results come from a second run that day with the published run's versions of those three tests, because our newer harness times them differently. In minutes 12 to 15 of the sustained CPU test it ran 35.8M ops/s, 97% of its first 3 minutes and the lowest of 16. In the survival stress test 4 of its 5 sandboxes held; the fifth never came up. Its CPU burst cohorts overlapped too little to count, as Boat's and Freestyle's did, so that chart has no figure for it. Docker Compose failed all three tries at the image pull under gVisor, as Beam's did, and its native services were green all three times.",
    ],
    charts: { kind: "provider", provider: "agent37" },
    home: { section: "cost", tab: "task", label: "Cost" },
  },
  {
    slug: "sandboxer-removed",
    date: "2026-11-28",
    title: "Sandboxer removed",
    text: "Sandboxer is shutting down, so we took it out of the benchmark. It has been off the charts since Oct 26, so no result on the site changes.",
    body: [
      "Sandboxer is shutting down: its own site, sandboxer.com, says service ends on Friday, November 27 at 9:00 PM ET and new sign-ups are closed. We removed it from the benchmark, and no scheduled or default run includes it any more.",
      "Sandboxer's results on both tracks, from its runs on Oct 22 and 23, reached the site on Oct 26 and were held from it the same day, so no chart, rank or cost on the site changes. Its results and the raw data behind them are archived in the site's repository under data/archive/sandboxer/.",
    ],
    charts: { kind: "real-tasks", tracks: ["default", "same-spec"] },
    home: { section: "real-tasks", tab: "fix-and-test", label: "Real tasks" },
  },
  {
    slug: "archil-added",
    date: "2026-11-26",
    title: "Archil added",
    text: "Archil on both machines, with real tasks, bursts, locations, stress and expanded tests. Fix and test in 67 s on the same machine and the fastest preview URL first byte.",
    body: [
      "Archil joined on both tracks. Its main tests, bursts, quick-task cost, real tasks, held-open test, Fix and test 5 at once, like-for-like checks and 15-minute sustained CPU test come from its own runs on Nov 26 UTC (SDK commit 28ac0a4), which replaced its first runs from Nov 23. Calls from Frankfurt and Florida, SDK setup, the stress tests and the expanded benchmarks come from those Nov 23 runs, and its expanded output streaming test from a rerun on Nov 24 UTC on SDK 1.3.1, after we fixed a bug in our Archil adapter. Its snapshot tests didn't run, because our Archil adapter has no snapshots. In minutes 12 to 15 of the sustained CPU test it ran 103.9M ops/s, 101% of its first 3 minutes and the highest of 15.",
      "On the same 4 vCPU, 8 GiB machine it finished Fix and test in 67 s, at $16.47 per 1,000 (usage cost, unsettled, compute and memory only). Two of its five runs took about 3 minutes, each with one step that stalled for about 2 minutes, and the cost per task counts them. On its default machine, 1 vCPU and 2 GiB, the build never finished: its install step was killed (exit 137) in every run. Two of its three 60-minute held-open runs didn't finish: Archil refused a command, which our adapter reads as the sandbox not running; Archil's own idle pause is the likely cause, and our adapter doesn't wake a sandbox it didn't pause.",
      "Its preview URL answered in 137 ms on the default machine and 135 ms on the same machine, the lowest of all on both. Its pip install took 3.3 s on both machines; on the same machine Beam's Shared and Spot tiers were faster.",
      "Its tool replays have a long tail: on the same machine the median is 23 s but the 95th percentile is 143 s, and 4 of its 60 tool replays across both machines timed out starting; they count as its failures. Archil's costs are the usage cost its per-sandbox usage API reports, shown as unsettled: Archil drops a deleted sandbox's metadata record, its status and end time, within about half an hour, so we can't read the end time back to confirm a charge is final. Archil keeps the usage record for 90 days, and we read it right after each cost run.",
      "Five Fix and test tasks at once took a median of 67 s, against 62.5 s for one alone, 1.07 times as long.",
    ],
    charts: { kind: "provider", provider: "archil" },
    home: { section: "agent", tab: "preview-first-byte", label: "Tool calls" },
  },
  {
    slug: "microsandbox-added",
    date: "2026-11-25",
    title: "Microsandbox added, with its Shared CPU tier",
    text: "Microsandbox on both machines, with snapshots, bursts, both real tasks and costs metered from its own usage API, and its Shared CPU tier on 4 vCPU. It finished every real task run, but was the slowest at cold start and at 100 tool calls on both machines.",
    body: [
      "Microsandbox joined on both tracks from its own runs on Nov 25 (UTC), all on SDK commit 2248e8a with the benchmark harness at commit afdf664: snapshots, bursts and both real tasks included; it has no pause call. Its default is 1 vCPU, 512 MiB and a 4 GiB disk, too small for either real task, so those ran on 4 vCPU, 8 GiB and a 64 GiB disk only. On the default machine, outbound traffic left from Hetzner in Falkenstein, Germany.",
      "On the default machine it started in 6.6 s, 17th of 17, and ran 100 tool calls in 180 s, also last; on 4 vCPU it took 6.8 s and 179 s, last on both. Ten at once were all ready in 9.3 s on the default machine and 7.0 s on 4 vCPU, and 25 at once in 11 s on both. A snapshot took 11 s and 26 s, and a sandbox from one 5.9 s and 7.3 s.",
      "Costs come from Microsandbox's own per-sandbox usage meter at its Standard rates, $0.048 per vCPU-hour, $0.003 per GiB-hour of memory and $0.0000625 per GiB-hour of disk; they are provisional until checked against a settled bill. That comes to $12.28 per 1,000 quick tasks on 4 vCPU, from a rerun of the cost test that day after the first run had one failed quick task. On the default machine one of ten quick-task runs failed in each of three tries, so it has no quick-task cost there. Fix and test finished 5 of 5 in 130 s at $7.75 per 1,000, 7th cheapest of 17, and Build 5 of 5 in 237 s.",
      "Its Shared tier is the same sandbox on shared vCPUs, at $0.007 per vCPU-hour and $0.000375 per GiB-hour, run the same day on 4 vCPU. Its cold start and first command came within 6% of Standard's, and Fix and test took 141 s against 130 s at $1.30 per 1,000 against $7.75, both provisional meters. In bursts of 25 at once, 33 of its 75 creates got no answer from the guest agent, where all of Standard's succeeded. CPU tiers shows the two side by side.",
      "Five Fix and test tasks at once finished 10 of 10 on both tiers: a median of 209 s against 140 s for one alone on Standard, 1.49 times as long, and 197 s against 136 s on Shared, 1.45 times. Microsandbox wasn't in the like-for-like checks or the 15-minute sustained CPU test.",
    ],
    charts: { kind: "provider", provider: "microsandbox" },
    home: { section: "real-tasks", tab: "fix-and-test", label: "Real tasks" },
  },
  {
    slug: "buddy-added",
    date: "2026-11-25",
    title: "Buddy added",
    text: "Buddy on both machines, with snapshots, bursts, both real tasks and list-price costs. Its default 2 vCPU machine started in 0.93 s, but its 4 vCPU size took 6.10 s, the slowest cold start on that track, and Build didn't finish on the default machine.",
    body: [
      "Buddy joined on both tracks from its own runs on Nov 25 (UTC), all on SDK commit a5c99d2; the benchmark harness was at commit 1e5683a for the default machine's runs and 5afd423 for the 4 vCPU runs and the real tasks: pause and resume, snapshots, bursts and both real tasks included. Its default is its 2x4 size, 2 vCPU and 4 GB; on 4 vCPU and 8 GB it ran its 4x8 size, both with a 50 GB disk, 45.5 GiB usable. Buddy's GB are decimal, so the sandboxes show 3.73 GiB and 7.45 GiB of memory, and on the same-machine track it is marked as a different machine. All 260 sandboxes fingerprinted ran on an AMD EPYC 9645, as a Linux container in a KVM virtual machine, and their traffic left from Hivelocity in New York City.",
      "On the default machine it started in 0.93 s (100 of 100), 11th of 16, and ran 100 tool calls in 16.4 s, 8th. Ten at once were all ready in 1.03 s, 7th of 16, and 25 at once in 5.01 s. On 4 vCPU and 8 GB it started in 6.10 s (100 of 100), 16th of 16: Buddy's create call took 5.74 s at that size against 0.50 s at 2x4. Bursts there took 12.4 s for 10 and 23.3 s for 25, the slowest of 15. Pause and resume took 6.19 s and 6.09 s, a snapshot 2.29 s and 2.28 s, and a sandbox from a snapshot 6.26 s and 6.72 s, the slowest of 13 on both machines. All 1,076 of its attempts on each machine succeeded, and its memory bandwidth was the highest on both.",
      "Buddy allows 5,000 API requests an hour per route, resetting on the UTC hour, and our SDK checks a new sandbox's status with GET /sandboxes/{id} every 200 ms, so a busy hour runs out. Our first default bursts started at 01:32 UTC, in the hour that also held the snapshot and cost tests and the end of the main tests, and Buddy answered a burst of 10 with HTTP 429; we reran the bursts after the hour turned. Our first 4 vCPU main run got HTTP 429 on a GET /sandboxes/{id} status check during its 98th create, so we ran the 100 as two halves of 50 in separate hours (04:00 and 07:19 UTC), and the 4 vCPU bursts of 25 one an hour. A first 4 vCPU snapshot run restored each snapshot at Buddy's default 2x4 size, because our harness didn't yet pass the size on restore; we fixed that in harness commit 5afd423 and reran it. All three first runs are replaced and their failures aren't counted, among them one preview whose new hostname didn't resolve yet, and the charts say so.",
      "Buddy has no usage or billing API, so every Buddy cost is its list price on our measured sandbox lifetime: $0.00024 per CPU-minute and per GB-minute, billed per started minute, leaving out storage at $0.00011 per GB-hour of disk used. That comes to $1.44 per 1,000 quick tasks on the default machine and $2.88 on 4 vCPU. Fix and test finished 5 of 5 on both machines, in 134 s (4th of 12) and 96 s (8th of 16), at $4.32 and $5.76 per 1,000. Cheapest needs a cost billed or metered by the provider, so these list-price estimates are shown on the cost charts but never picked as Cheapest. Build finished 5 of 5 on 4 vCPU in 226 s ($12.67 per 1,000) but none of 5 on the default machine, with 2 vCPU and 3.73 GiB: each build ran past the 20-minute step limit and was cancelled. That leaves Buddy last of 12 in the default machine's Reliability column, at 5 of 10 real tasks. There is no held-open run, as there is no billing data to tie an idle sandbox's cost to.",
      "Five Fix and test tasks at once, run on Nov 25, finished 10 of 10, with a median of 109 s against 95 s for one alone, 1.15 times as long. Buddy wasn't in the like-for-like checks or the 15-minute sustained CPU test.",
    ],
    charts: { kind: "provider", provider: "buddy" },
    home: { section: "real-tasks", tab: "fix-and-test", label: "Real tasks" },
  },
  {
    slug: "maritime-added",
    date: "2026-11-24",
    title: "Maritime added",
    text: "Maritime on both machines, with snapshots, bursts, both real tasks and costs metered from its own usage API. Its traffic leaves from Hetzner in Germany and Finland; it was among the slowest at cold start and the slowest on both real tasks, at the third-lowest Fix and test cost billed or metered per sandbox.",
    body: [
      "Maritime joined on both tracks from its own runs on Nov 23 and 24 (UTC, sandbox-sdk 619307b): pause and resume, snapshots, bursts and both real tasks included. Its default is its small preset, 2 vCPU, 4 GB and a 12 GB disk; on 4 vCPU and 8 GB it ran its medium preset, which has a 50 GB disk. Outbound traffic left from Hetzner in Falkenstein, Germany for 495 of 522 sandboxes and Helsinki, Finland for 27.",
      "On 4 vCPU and 8 GB it started in 1.62 s (100 of 100), 13th of 15, and ran 100 tool calls in 18.8 s, 8th. A snapshot took 11.2 s, starting from one 2.93 s, and pause and resume 16.6 s (99 of 100); its one failure on this track was a pause that got no response. On the default machine it started in 2.14 s (96 of 100), 14th of 15, with 6 creates taking 80 to 167 s, and pause and resume took 6.33 s.",
      "Maritime allows 30 creates a minute per API key, so, as with Instabox, each burst of 10 and 25 started a minute apart. Ten at once were all ready in 2.27 s on the default machine and 2.41 s on 4 vCPU, and 25 at once in 3.25 s and 4.71 s. Our first bursts ran back to back, and Maritime refused the creates past its rate with HTTP 429; so did the first 27 creates of the 4 vCPU main tests, which started two seconds later. We reran both with the spacing on Nov 24 and replaced the first runs, as we did for E2B's bursts; their failures, 6 besides the 429s, aren't counted, and the charts say so.",
      "Costs come from Maritime's own per-sandbox usage records at $0.0055 per vCPU-hour and $0.00275 per GB-hour: $0.14 per 1,000 quick tasks on the default machine and $0.29 on 4 vCPU. Fix and test took 281 s and 158 s, the slowest on both machines, at $1.65 and $2.13 per 1,000, third cheapest on both among costs billed or metered per sandbox, after Instabox and Boat. Build finished 4 of 5 on 4 vCPU (300 s, $5.51 per 1,000) but only 1 of 5 on the default machine: one was killed with exit 137 with 4 GB of memory, and three lost their command stream before the build finished, as did the one failure on 4 vCPU. There is no held-open run, because its usage API leaves out the $0.08 per GB-month it charges for a paused sandbox's disk.",
      "Five Fix and test tasks at once, run on Nov 24, finished 7 of 10, with a median of 359 s against 187 s for one alone; the other 3 failed a Vue test step. With fewer than 8 of 10 finished, the chart doesn't tag a change from alone.",
    ],
    charts: { kind: "provider", provider: "maritime" },
    home: { section: "real-tasks", tab: "fix-and-test", label: "Real tasks" },
  },
  {
    slug: "like-for-like-checks",
    date: "2026-11-24",
    title: "Like-for-like checks",
    text: "Five checks run the same way on every provider's same-machine sandbox (4 vCPU, 8 GB requested; boxd 16 GiB): native CPU, disk past the page cache, 10 at once, the CPUs and memory a sandbox shows, and its isolation and kernel.",
    body: [
      "Some earlier numbers differed for reasons other than the machine: each image's Python version (3.11 to 3.14), reads served from the guest's memory cache, burst credit, and how many CPUs a sandbox shows build tools. These checks hold the code and method fixed, so those differences either drop out (Python, the guest's cache) or show up as measured results (burst credit, reported CPUs). They are measured the same way on every provider and are not scored.",
      "Native CPU: one static C program with no runtime, built once per CPU architecture from one source (Upstash runs ARM, so it ran the ARM build). On four cores, Upstash Ephemeral Box (5.58B ops/s), Upstash Box (5.57B) and Boat (5.38B) led; In minutes 12–15 of a continuous 15-minute burn, 12 of the 13 still ran at 97% or more of that rate; boxd ran at 82%.",
      "Disk: a 2 GiB file with direct I/O past the guest's cache, then synced 4 KB writes, with every written page read back and checked. Synced 4 KB writes ranged from 103 a second (Boat) to 53,440 (Upstash Ephemeral Box). Modal and Beam run under gVisor, whose own file layer sits between the sandbox and the disk, so their disk figures are shown but marked not comparable.",
      "CPUs and memory: Daytona and Upstash Box show 64 CPUs and Upstash Ephemeral Box 48 through nproc, with a 4-CPU quota, so build tools that size from nproc start more workers than the sandbox can run at once. All 13 held 6 GiB of memory while writing a 2 GiB file.",
      "Isolation and kernel: every provider answered the same read-only questions. Boat's kernel turns off one CPU mitigation (spec_rstack_overflow=off) and sets init_on_free=0. Superserve (HTTP 402, billing) did not run, nor did Baseten, because our API key was rejected.",
      "Maritime ran all five checks in its own run on Nov 24 (sandbox-sdk 27f304a, the same check code); each chart's run note says so. It kept its four-core speed for the full 15 minutes (minutes 12–15 at 100% of minutes 0–3), and its 10 at once is shown but not comparable, as 9 of its 10 burns verified.",
    ],
    charts: { kind: "like-for-like" },
    home: { section: "like-for-like", tab: "cpu", label: "Like-for-like checks" },
  },
  {
    slug: "beam-cpu-tiers",
    date: "2026-11-20",
    title: "Beam's CPU tiers, side by side",
    text: "Beam sells its sandbox on three CPU tiers. Shared and Spot ran on faster AMD hosts and did Fix and test for a quarter and a tenth of Performance's cost, but moved files and made calls more slowly from Dallas.",
    body: [
      "Beam now sells the same sandbox on three CPU tiers: Performance, the default, with no CPU sharing; Shared, on vCPUs shared with other customers; and Spot, on spare capacity Beam can take back with 30 seconds' notice. On our 4 vCPU, 8 GB machine they list at $0.28, $0.088 and $0.036 an hour.",
      "We ran Shared and Spot through the same quick tests and real tasks as every provider. Both landed on AMD hosts in Dallas, where Performance ran on Intel hosts in Warrenton, Virginia, and both were faster on every CPU, memory and disk test, about 1.7 times on all cores. Calls that cross Beam's network were slower: 100 tool calls took 14 s against 11 s, and writing and reading a 10 MB file took 28 s on Shared and 20 s on Spot against 2.9 s.",
      "On the same day, Fix and test took 115 s on Performance, 83 s on Shared and 97 s on Spot, at $9.12, $2.22 and $1.08 per 1,000. Build took 149 s, 133 s and 195 s: Spot spent about a minute uploading the dependency cache. Five tasks at once slowed Shared and Spot more than Performance. Beam's own real-task results on the main charts are now that day's Performance run; its Nov 18 run took 138 s and 186 s.",
      "The site shows each provider once by default, on the tier a new account gets; Every CPU tier adds the others to every chart, and ranks and Cheapest picks always use the first tier.",
    ],
    charts: { kind: "tiers", provider: "beam" },
    home: { section: "tiers", label: "CPU tiers" },
  },
  {
    slug: "real-tasks-at-once",
    date: "2026-11-19",
    title: "Real tasks, 5 at once",
    text: "Fix and test started 5 at a time on each provider. Most stay within 10% of one task alone; Luxor finished only 2 of 10.",
    body: [
      "A fleet of agents runs real work in parallel, so we started the Fix and test task 5 at a time on each provider, on 4 vCPU and 8 GB, in two rounds, and compared it with the same task run alone in the same hour.",
      "Most providers took within about 10% of their time alone, which two runs alone can't tell apart from no change. Superserve and Vercel slowed the most, about 1.1 times. Luxor finished only 2 of 10: the other 8 failed while uploading the toolchain, which works when one task runs alone. The chart now shows Luxor's rerun on Nov 30 on SDK 1.7.0, which finished 10 of 10. Upstash Ephemeral failed Vue's timing-sensitive Suspense test twice.",
      "Daytona didn't run: our account allows 10 vCPU, and 5 tasks at 4 vCPU need 20. These runs measure time only and add nothing to the cost charts.",
    ],
    charts: { kind: "realtask-burst" },
    home: { section: "real-tasks", tab: "fix-and-test", label: "Real tasks" },
  },
  {
    slug: "every-provider-on-real-tasks",
    date: "2026-11-18",
    title: "Every provider on real tasks",
    text: "Luxor and Superserve reran with 20 GB disks, so every provider now has results for both real tasks on the Same machine track (boxd's nearest size has 16 GB).",
    body: [
      "On their first same-machine runs, Luxor and Superserve had too little free disk for the real tasks: Luxor's Build and both of Superserve's tasks never started.",
      "We reran both on 4 vCPU and 8 GB with 20 GB disks, changing nothing else. Superserve finished every run of both tasks. Luxor finished every Build and all but one Fix and test, where a timing-sensitive Vue test failed once, as it did for Daytona.",
      "Their default-machine results and every other provider's results are unchanged. boxd has no 4 vCPU, 8 GB size and ran its nearest, 4 vCPU and 16 GB.",
    ],
    charts: { kind: "real-tasks", tracks: ["same-spec"] },
    home: { section: "real-tasks", tab: "build", label: "Real tasks" },
  },
  {
    slug: "beam-added",
    date: "2026-11-18",
    title: "Beam added",
    text: "Beam Sandboxes on both machines. Fastest at 100 tool calls on 4 vCPU and 8 GB; its 128 MiB default is too small for the real tasks.",
    body: [
      "Beam Sandboxes joined on both tracks, from its own runs on Nov 18.",
      "Its default sandbox is 1 CPU and 128 MiB, too little memory for the real tasks, so it has no real-task times on Default machines. Our account's 30 vCPU quota kept its same-machine bursts from running.",
    ],
    charts: { kind: "provider", provider: "beam" },
    home: { section: "agent", tab: "tool-replay", label: "Tool calls" },
  },
  {
    slug: "real-tasks-timed",
    date: "2026-11-18",
    title: "Real tasks, timed",
    text: "Fix and test and Build get their own time-to-finish charts, from create to confirmed delete, beside what each costs.",
    body: [
      "The two real coding tasks, a Vue bug fixed and its tests run and a Jitsi Meet production build, each get a chart of how long they take to finish, beside the charts of what they cost.",
      "Each run starts at the create request and ends when the delete is confirmed, so setup, installing the toolchain, the work itself and cleanup all count, and CPU, disk and network all matter.",
    ],
    charts: { kind: "real-tasks", tracks: ["same-spec", "default"] },
    home: { section: "real-tasks", tab: "fix-and-test", label: "Real tasks" },
  },
  {
    slug: "instabox-added",
    date: "2026-11-18",
    title: "Instabox added",
    text: "Instabox on both machines, with bursts and both real tasks.",
    body: [
      "Instabox joined on both tracks, from its own runs on Nov 18: pause and resume, snapshots and bursts included.",
      "Each burst of 10 and 25 started a minute apart, to stay inside Instabox's start rate of 50 a minute on its Builder plan.",
    ],
    charts: { kind: "provider", provider: "instabox" },
    home: { section: "startup", tab: "cold", label: "Start-up" },
  },
] as const satisfies readonly Update[];

export type UpdateSlug = (typeof updates)[number]["slug"];

/** The hero's list: the newest three. */
export const latestUpdates = updates.slice(0, 3);

/** The home page section an update links to, opened on its tab: the `#section/tab` hash JumpLink and TabCard read. */
export const homeHref = ({ home }: Pick<Update, "home">) => (home.tab === undefined ? `/#${home.section}` : `/#${home.section}/${home.tab}`);

/** "Nov 18", for the hero. */
export const updateDay = (u: Pick<Update, "date">) => new Date(`${u.date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** "Nov 18, 2026", for the update's own page and the index. */
export const updateDate = (u: Pick<Update, "date">) => new Date(`${u.date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
