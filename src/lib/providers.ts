/**
 * Display names and chart colours of the providers on the page. Each hue is
 * the provider's own brand colour (Daytona blue, Luxor's gold, muted to stay clear of Modal's lime, Upstash emerald,
 * Upstash Ephemeral Box a deeper teal of the same emerald, Superserve mint, boxd rose, Freestyle periwinkle, E2B orange, Boat's
 * near-white mark, Vercel's white, Modal's lime, Baseten's pink, warmed toward rose because its brand green sits
 * between Upstash, Superserve and Modal, and Instabox's pale lemon: its mark is black and white and its site's
 * green sits in the same crowded range, so it takes the one gap left, ΔE ≥ 7.9 from every other), and Beam's coral (Beam's own palette is neutral with a blue accent, every blue sits too
 * close to Daytona and Freestyle under colour-blind simulation, and the pale yellows are taken, so it takes the best
 * gap left, between E2B's orange and boxd's rose), and Maritime's chartreuse (Maritime's own blue sits under 5.7 from
 * Daytona and Freestyle under colour-blind simulation, and no colour left in sRGB keeps ΔE ≥ 6.7 from every other;
 * this one, at 6.1 from Instabox's lemon under protanopia and 9.0 from its nearest in normal vision, is about the best gap
 * left), Buddy's own blue, lightened toward periwinkle (its nearest is Daytona,
 * 7.5 in normal vision and 5.7 under deuteranopia, and no blue left in sRGB keeps a wider gap from every other),
 * and Microsandbox's green (its purple sits too close to Freestyle's periwinkle, and no violet
 * left keeps ΔE ≥ 5.5 from it under colour-blind simulation; this one is 15.9 from its nearest in normal vision and 5.6
 * from Beam's coral under protanopia, the lowest pair on the page), and Archil's violet (its mark is black and white, as
 * Instabox's is, and no in-gamut colour at 6:1 keeps ΔE ≥ 6.7 from every other, so it takes a deeper violet
 * than Freestyle's, ΔE ≥ 7.8 from every other, at 5.7:1), and Agent 37's sage (its mark is one-colour line art, so it
 * takes the widest gap left: 9.4 from Luxor's gold in normal vision, 5.8 from Luxor under protanopia and from Upstash
 * under deuteranopia, at 7.7:1), and Tesser's pale olive (its mark is one colour, and the widest gap left sits
 * between Instabox's lemon and Modal's lime: 7.3 from Instabox in normal vision and 5.9 from Modal under protanopia
 * and deuteranopia, at 12.4:1), with lightness spread so every pair stays apart under
 * protanopia and deuteranopia (OKLab ΔE ≥ 5.5; names and logos sit beside
 * every colour) and as 12px text on the card surface (WCAG contrast on Neutral 2, #202020: ≥ 6:1 for most,
 * boxd 5.3, Upstash Ephemeral Box 5.5 and Archil 5.7). E2B stays on
 * the orange side of its red-orange accent, away from the red of failures.
 */
export const providerInfo = {
  e2b: { name: "E2B", color: "oklch(0.75 0.17 58)" },
  daytona: { name: "Daytona", color: "oklch(0.8 0.08 225)" },
  upstash: { name: "Upstash Box", color: "oklch(0.82 0.15 163)" },
  "upstash-ephemeral": { name: "Upstash Ephemeral Box", color: "oklch(0.66 0.11 192)", short: "Upstash", tag: "Ephemeral", brand: "upstash" },
  boat: { name: "Boat", color: "oklch(0.9 0.02 270)" },
  boxd: { name: "boxd", color: "oklch(0.68 0.15 12)" },
  freestyle: { name: "Freestyle", color: "oklch(0.72 0.1 298)" },
  tenki: { name: "Luxor", color: "oklch(0.8 0.1 78)", formerly: "Tenki" },
  superserve: { name: "Superserve", color: "oklch(0.92 0.1 148)" },
  vercel: { name: "Vercel Sandbox", color: "oklch(0.985 0 0)" },
  modal: { name: "Modal", color: "oklch(0.86 0.19 128)" },
  baseten: { name: "Baseten", color: "oklch(0.72 0.18 351)" },
  instabox: { name: "Instabox", color: "oklch(0.97 0.14 110)" },
  beam: { name: "Beam", color: "oklch(0.73 0.12 42)" },
  maritime: { name: "Maritime", color: "oklch(0.94 0.22 120)" },
  buddy: { name: "Buddy", color: "oklch(0.78 0.11 266)" },
  microsandbox: { name: "Microsandbox", color: "oklch(0.7 0.23 142)" },
  // Beam's opt-in CPU tiers on the same Sandboxes product. The palette has no gap left that keeps
  // two more shades apart from every other provider under colour-blind simulation, so a tier keeps
  // its provider's colour and reads apart by its fill (rowFill in lib/marks.ts) and the tag beside its name.
  "beam-shared": { name: "Beam Shared", color: "oklch(0.73 0.12 42)", short: "Beam", tag: "Shared", brand: "beam" },
  "beam-spot": { name: "Beam Spot", color: "oklch(0.73 0.12 42)", short: "Beam", tag: "Spot", brand: "beam" },
  "microsandbox-shared": { name: "Microsandbox Shared", color: "oklch(0.7 0.23 142)", short: "Microsandbox", tag: "Shared", brand: "microsandbox" },
  archil: { name: "Archil", color: "oklch(0.7 0.19 302)" },
  agent37: { name: "Agent 37", color: "oklch(0.76 0.05 136)" },
  "agent37-vm": { name: "Agent 37 VM", color: "oklch(0.76 0.05 136)", short: "Agent 37", tag: "VM", brand: "agent37" },
  tesser: { name: "Tesser", color: "oklch(0.905 0.11 104)" },
} as const satisfies Record<string, { name: string; color: string; short?: string; tag?: string; brand?: string; formerly?: string }>;

export type ProviderId = keyof typeof providerInfo;

export const isProviderId = (id: string): id is ProviderId => Object.hasOwn(providerInfo, id);

export const providerName = (id: ProviderId) => providerInfo[id].name;
export const providerColor = (id: ProviderId) => providerInfo[id].color;

/** A provider's name before a rebrand, kept so its page still says who it was (Luxor was Tenki). The id and URL keep the old name. */
export function providerFormerName(id: ProviderId): string | undefined {
  const info = providerInfo[id];
  return "formerly" in info ? info.formerly : undefined;
}

/** The company behind a row: a second product shows its provider's own logo, in that provider's colour. */
export function providerBrand(id: ProviderId): ProviderId {
  const info = providerInfo[id];
  return "brand" in info ? info.brand : id;
}

/**
 * How a provider's name is drawn on the page. A second product of the same
 * provider shows the provider's short name plus a small tag, so it reads as
 * a sibling row instead of a long name. Agent files keep providerName.
 */
export type ProviderLabel = { kind: "plain"; name: string } | { kind: "tagged"; short: string; tag: string; rest: string };

export function providerLabel(id: ProviderId): ProviderLabel {
  const info: { name: string; short?: string; tag?: string } = providerInfo[id];
  if (info.short === undefined || info.tag === undefined) return { kind: "plain", name: info.name };
  // What the visible short name and tag leave out of the full name, for screen readers: "Box".
  const rest = info.name.replace(info.short, "").replace(info.tag, "").trim();
  return { kind: "tagged", short: info.short, tag: info.tag, rest };
}

/**
 * How a CPU tier treats the processor it sells. `dedicated`: vCPUs no one
 * else runs on; `shared`: vCPUs shared with other customers' sandboxes;
 * `burstable`: shared vCPUs that run at full speed on burst credit, then are
 * held to a baseline share; `spot`: spare capacity the provider can take back mid-task.
 */
export type CpuClass = "dedicated" | "shared" | "burstable" | "spot";

/** A CPU class a reader should know about before reading a result: a few words for a tile, a sentence for a hover or an agent file. */
export interface CpuCaveat {
  cpu: Exclude<CpuClass, "dedicated">;
  short: string;
  detail: string;
}

/**
 * Every row whose CPU is not dedicated, such as a provider's CPU tiers
 * (Beam Shared, Beam Spot). A row
 * with an entry here says so wherever it is named as a winner. tiers.test.ts
 * checks that each tier's class matches.
 */
const cpuCaveats: Partial<Record<ProviderId, CpuCaveat>> = {
  "beam-shared": { cpu: "shared", short: "Shared vCPU", detail: "Shared vCPUs, not preemptible" },
  "beam-spot": { cpu: "spot", short: "Spot · preemptible", detail: "Spare capacity, can be stopped with 30 seconds' notice" },
  "microsandbox-shared": { cpu: "shared", short: "Shared vCPU", detail: "Shared vCPUs with dedicated memory and disk" },
  agent37: { cpu: "shared", short: "Shared vCPU", detail: "Default instances share hardware, so sustained heavy CPU can be limited" },
};

/** The row's CPU caveat, or null when its CPU has none to state. */
export function cpuCaveat(id: ProviderId): CpuCaveat | null {
  return cpuCaveats[id] ?? null;
}

export interface CpuTier {
  /** The row its results sit under. */
  id: ProviderId;
  /** The provider's own name for the tier. */
  name: string;
  cpu: CpuClass;
  /** The provider can stop it before the task ends, so it is never picked as cheapest. */
  preemptible: boolean;
  /** List rates in US dollars; disk only where the provider bills it. */
  rates: { vcpuHour: number; memoryGiBHour: number; diskGiBHour?: number };
  /** What the provider says about it, in a few words. */
  promise: string;
}

/**
 * Providers that sell one sandbox product on more than one CPU tier, each with
 * its own rate card, tiers in the provider's own order, the one a new account
 * gets first. The first is the provider's own row; every other tier is a
 * sibling row, shown only under "Every tier" (components/tier-switch.tsx).
 *
 * Who gets a row of their own, so the page stays readable as providers add
 * options: a separate product (Upstash Ephemeral Box) or a CPU tier sold at its
 * own rate gets one. Machine size, region and plain settings never do: the
 * tracks, By location and the notes cover those. At most four rows per provider.
 */
export const cpuTiers = {
  beam: [
    { id: "beam", name: "Performance", cpu: "dedicated", preemptible: false, rates: { vcpuHour: 0.05, memoryGiBHour: 0.01 }, promise: "No CPU sharing, not preemptible" },
    { id: "beam-shared", name: "Shared", cpu: "shared", preemptible: false, rates: { vcpuHour: 0.011, memoryGiBHour: 0.0055 }, promise: "Shared vCPUs, not preemptible, up to 8 vCPU and 16 GiB" },
    { id: "beam-spot", name: "Spot", cpu: "spot", preemptible: true, rates: { vcpuHour: 0.0063, memoryGiBHour: 0.00135 }, promise: "Spare capacity, can be stopped with 30 seconds' notice" },
  ],
  microsandbox: [
    { id: "microsandbox", name: "Standard", cpu: "dedicated", preemptible: false, rates: { vcpuHour: 0.048, memoryGiBHour: 0.003, diskGiBHour: 0.0000625 }, promise: "Reserved vCPUs" },
    { id: "microsandbox-shared", name: "Shared", cpu: "shared", preemptible: false, rates: { vcpuHour: 0.007, memoryGiBHour: 0.000375, diskGiBHour: 0.0000625 }, promise: "Shared vCPUs with dedicated memory and disk" },
  ],
  agent37: [
    { id: "agent37", name: "Default", cpu: "shared", preemptible: false, rates: { vcpuHour: 0.8 / 730, memoryGiBHour: 0.7 / 730, diskGiBHour: 0.09 / 730 }, promise: "gVisor container on shared CPU" },
    { id: "agent37-vm", name: "VM", cpu: "dedicated", preemptible: false, rates: { vcpuHour: 2.0 / 730, memoryGiBHour: 1.75 / 730, diskGiBHour: 0.09 / 730 }, promise: "Full VM, dedicated vCPUs and reserved RAM" },
  ],
} as const satisfies Partial<Record<ProviderId, readonly [CpuTier, ...CpuTier[]]>>;

export type TieredProvider = keyof typeof cpuTiers;

/** Where a provider's tiers and their rates are published. */
export const tierSources = {
  beam: {
    url: "https://www.beam.cloud/pricing",
    checked: "Nov 20, 2026",
    note: "Every tier's real tasks ran on Nov 20, one tier at a time, 5 runs each; Beam's own real-task results are that day's Performance run. Performance's quick tests are Beam's own row, from Nov 18: a same-day rerun on the same Intel hosts in Warrenton came within 7% on cold start, commands, 100 tool calls and every CPU, memory and disk test, and took 3.6 s for the 10 MB write and read against 2.9 s. Five Fix and test runs at once, against the same task alone that day, took 1.23 times as long on Performance, 1.40 on Shared and 1.48 on Spot. No Spot sandbox was taken back, but each lived at most 4 minutes, so this says little about long Spot work.",
  },
  microsandbox: {
    url: "https://microsandbox.dev/pricing",
    checked: "Nov 24, 2026",
    note: "Both tiers ran on Nov 25, one tier at a time, on the same 4 vCPU, 8 GiB, 64 GiB machine: Standard's quick tests from 09:02 to 11:44 UTC and Shared's from 15:19 to 18:00 UTC. Shared's cold start (6.5 s against 6.8 s) and a command (1.1 s on both) came within 5% of Standard's, and its Fix and test runs took 141 s against 130 s at about a sixth of the metered cost ($1.30 against $7.75 per 1,000, provisional usage meters). In bursts of 25 at once, 33 of Shared's 75 creates failed with no answer from the guest agent; all of Standard's succeeded. Five Fix and test runs at once, against the same task alone that day, took 1.49 times as long on Standard and 1.45 on Shared.",
  },
  agent37: {
    url: "https://www.agent37.com/docs/agents-api/vm-instances",
    checked: "Dec 6, 2026",
    note: "Both tiers ran on Agent 37's 4x8 size: 4 vCPU, 8 GiB and a 6 GiB disk. Default is a gVisor container on shared CPU (quick tests Nov 28 and 29 on commit 82affc0, published real tasks and 5 at once Nov 30); VM is a full virtual machine on cloud-hypervisor with dedicated vCPUs and reserved RAM at 2.5x the compute rate (real tasks Nov 30 on commit 19b1a1a alongside a same-day Default rerun that ran Fix and test in 184 s at $0.77 per 1,000 and Build in 321 s at $1.24, compared with the published Default run's 213 s / $0.94 and 330 s / $1.41; quick tests, snapshots, bursts and 5 at once Dec 6 and 7 on commit 49eb965). VM was faster on commands (0.32 s against 0.46 s), 100 tool calls (29.9 s against 52 s), snapshots (2.66 s against 24.3 s), restores (2.59 s against 24.8 s), both real tasks (136 s and 230 s against 184 s / 321 s same-day and 213 s / 330 s published) and 5 at once (137 s against 382 s, 1.20x against 1.84x slower than alone), at about twice the metered cost ($1.54 and $2.16 against $0.77 / $1.24 same-day and $0.94 / $1.41 published per 1,000, provisional meters; quick task $0.52 against $0.21, settled). Pause and resume was slower on VM (11.6 s against 3.14 s), and 1 of 100 10 MB write-and-read runs aborted.",
  },
} as const satisfies Record<TieredProvider, { url: string; checked: string; note: string }>;

/** A tier's list price per hour for a machine, its disk included where the tier bills disk. */
export const tierHourly = (t: Pick<CpuTier, "rates">, m: { cpu: number; memoryGiB: number; diskGiB?: number }) =>
  t.rates.vcpuHour * m.cpu + t.rates.memoryGiBHour * m.memoryGiB + (t.rates.diskGiBHour ?? 0) * (m.diskGiB ?? 0);

const tierList: readonly CpuTier[] = Object.values(cpuTiers).flat();

/** The CPU tier a row ran on, for a provider that sells more than one; undefined otherwise. */
export const tierOf = (id: ProviderId): CpuTier | undefined => tierList.find((t) => t.id === id);

/** A tier row past the provider's first, hidden under "One per provider". */
export const isExtraTier = (id: ProviderId) => {
  const tier = tierOf(id);
  return tier !== undefined && tier.id !== providerBrand(tier.id);
};

/** Every tier of a row's provider, the row's own included, or just the row when its provider has one tier. */
export function tiersOf(id: ProviderId): readonly CpuTier[] {
  const brand = providerBrand(id);
  return tierList.filter((t) => providerBrand(t.id) === brand);
}

/** Can the provider stop this row's sandboxes before the task ends? */
export const isPreemptible = (id: ProviderId) => tierOf(id)?.preemptible === true;
