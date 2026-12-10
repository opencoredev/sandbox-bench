import type { PriceBound, Provider, TaskCost, Track } from "@/lib/data";
import { usdPrice } from "@/lib/fx";
import { allocationNotes } from "@/lib/notes";
import { isExtraTier, isPreemptible, providerName, tierOf } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";
import { gbToGiB, soldInDecimalGB } from "@/lib/sizes";

export type Priced = Exclude<TaskCost, { kind: "none" }>;
export type PricedKind = Priced["kind"];

/**
 * Where each kind of cost came from, in plain words. Charts draw every kind
 * the same way; only a figure that is not straight from a bill gets named,
 * once, under the chart.
 */
export const costKinds = {
  billed: { label: "Billed", source: "from its bill" },
  metered: { label: "Metered", source: "their own usage records at published rates" },
  estimate: { label: "Estimate", source: "our measured time at list price" },
} as const satisfies Record<PricedKind, { label: string; source: string }>;

export const isPriced = (c: TaskCost): c is Priced => c.kind !== "none";

/** "$0.0049": two significant figures under a cent, since tasks cost fractions of one. */
export function formatTaskCost(usd: number) {
  if (usd === 0) return "$0";
  if (usd >= 1) return `$${usd.toFixed(2)}`;
  if (usd >= 0.01) return `$${usd.toFixed(3)}`;
  return `$${usd.toPrecision(2)}`;
}

/**
 * Whether an amount is a lower bound: the provider also bills use the figure
 * doesn't count, so the charge can be higher. A lower bound is shown as "at
 * least", never ranked against exact amounts and never picked.
 */
export const isLowerBound = (x: { bound: PriceBound | null }) => x.bound === "lower";

/** "prose" says "at least $X"; "tight" says "≥ $X", for table cells and bar labels. */
export type BoundStyle = "prose" | "tight";

/** An amount with its lower-bound qualifier, or the amount alone when it is not a lower bound. */
export function qualify({ amount, bound, style = "prose" }: { amount: string; bound: PriceBound | null; style?: BoundStyle }) {
  if (bound !== "lower") return amount;
  return style === "tight" ? `≥ ${amount}` : `at least ${amount}`;
}

/** A task's cost as the site prints it, per 1,000 tasks: "$0.23", or "at least $0.23" for a lower bound. */
export const perThousandText = (c: Priced, style: BoundStyle = "prose") => qualify({ amount: formatPerThousand(c.usd), bound: c.bound, style });

/** A task's cost per task: "$0.00023", or "at least $0.00023" for a lower bound. */
export const perTaskText = (c: Priced, style: BoundStyle = "prose") => qualify({ amount: formatTaskCost(c.usd), bound: c.bound, style });

/** Tasks cost fractions of a cent, so the site shows them per this many tasks. Agent files keep the raw per-task value too. */
export const TASKS_PER_PRICE = 1000;
export const perPriceLabel = "per 1,000 tasks";

/** "$0.23": what 1,000 tasks cost, from the cost of one. */
export function formatPerThousand(usd: number) {
  const v = usd * TASKS_PER_PRICE;
  if (v === 0) return "$0";
  if (v >= 100) return `$${v.toFixed(0)}`;
  if (v >= 0.1) return `$${v.toFixed(2)}`;
  return `$${v.toPrecision(2)}`;
}

/** Whether a track has any cost-suite result, so charts can say "no results yet" instead of drawing nothing. */
export const hasTaskCosts = (track: Track) => pricedTasks(track).length > 0;

/**
 * Whether a cost can be a pick. This table is the only place that decides it:
 * a cost is eligible only if it is billed and settled, and not flagged
 * provisional. A metered cost is the provider's usage at its published rates,
 * so it stays unreconciled until checked against settled charges; no metered
 * cost has been yet. Estimates are shown, never picked.
 */
export const costStatuses = {
  verified: {
    label: "Verified",
    eligible: true,
    rule: "Billed and settled, and not flagged provisional. A pick may include a part we add at list price where the billing source leaves it out, such as disk; that part is marked estimated, and only the billed part counts as verified.",
  },
  unreconciled: { label: "Unreconciled", eligible: false, rule: "Metered: the provider's usage records at its published rates, not yet checked against the charges it settled." },
  provisional: { label: "Provisional", eligible: false, rule: "Billed or metered, but flagged provisional, with the reason." },
  unsettled: { label: "Unsettled", eligible: false, rule: "Billed or metered, but the provider has not settled the amount, so it can still change." },
  estimate: { label: "Estimate", eligible: false, rule: "Our measured time at list price, not the provider's bill or meter." },
  lowerBound: {
    label: "Lower bound",
    eligible: false,
    rule: "Our measured time at list price on the requested resources, where the provider also bills use above the request, so the charge can be higher. Shown as at least that amount, never ranked against exact costs or picked.",
  },
} as const satisfies Record<string, { label: string; eligible: boolean; rule: string }>;

export type CostStatusKind = keyof typeof costStatuses;
export type CostStatus = { kind: "verified" } | { kind: Exclude<CostStatusKind, "verified">; why: string };

/**
 * Costs flagged provisional, keyed by provider and the kind the flag covers,
 * so a re-run whose charge is reconciled (exported as billed) drops it on its own.
 */
const provisionalCosts: Partial<Record<ProviderId, { kind: PricedKind; why: string }>> = {
  boxd: {
    kind: "metered",
    why: "its metered figure isn't reconciled with settled charges, and its per-hour charge for the same task fell about 6x between Oct 22 (Frankfurt) and Nov 4 (New York), unexplained",
  },
};

/**
 * Where an estimate comes from, when it needs saying beyond "list price".
 * Boat has a per-sandbox usage API, but that run's usage wasn't pulled, so
 * its figure is its documented price on our measured lifetime. Buddy has no
 * usage or billing API at all, so its figure is always its list price.
 */
const estimateSources: Partial<Record<ProviderId, { tag: string; why: string }>> = {
  boat: {
    tag: "estimate from docs",
    why: "Boat's documented price on our measured sandbox lifetime; no settled-charge source for Boat is available",
  },
  buddy: {
    tag: "estimate from list price",
    why: "Buddy's list price per started minute on our measured sandbox lifetime; Buddy has no public usage or billing API to check it against",
  },
  daytona: {
    tag: "estimate from list price",
    why: "Daytona's published rates ($0.0504/vCPU-h, $0.0162/GiB-h and $0.000108/GiB-h above 5 GiB free disk) on our measured sandbox lifetime; Daytona v2's per-sandbox spending API (analytics.api.daytona.com) requires an organization API key rather than a project key",
  },
  tesser: {
    tag: "estimate from list price",
    why: "Tesser's list price per second awake on our measured sandbox lifetime; Tesser's usage API reports only an organization total, not each sandbox's",
  },
};

/**
 * Why a billed cost is unsettled, when the general reason (the provider
 * hasn't settled it) would be wrong. Applies only while the export says
 * unsettled, so a settled re-run drops it on its own.
 */
const unsettledWhy: Partial<Record<ProviderId, string>> = {
  archil:
    "Archil drops a deleted sandbox's metadata record (its status and end time) within about half an hour, so we can't read the end time back to confirm the charge is final. Archil keeps the usage record for 90 days, and we read it right after each cost run",
};

/**
 * Billed figures that are the provider's own reported usage cost, read per
 * sandbox, not a charge from its bill. Wherever the figure is labelled it says
 * so instead of "bill". Applies only to a billed export, so a cost read from a
 * real bill later is labelled as billed again.
 */
const usageCostSources: Partial<Record<ProviderId, string>> = {
  archil: "Archil's per-sandbox usage API",
};

export const isUsageCost = (id: ProviderId, c: Pick<Priced, "kind">) => c.kind === "billed" && usageCostSources[id] !== undefined;

/**
 * The value of `origin` on a usage cost in results.json: the amount comes from
 * the provider's per-sandbox usage API, not its bill. `kind` stays "billed"
 * there so existing readers keep working; `origin` is what tells them apart.
 */
export const usageCostOrigin = "usage-api";

/** `{ origin: "usage-api" }` for a usage cost, nothing for any other cost, so other providers' exports are unchanged. */
export const usageCostField = (id: ProviderId, c: Pick<Priced, "kind">) => (isUsageCost(id, c) ? { origin: usageCostOrigin } : {});

/**
 * What `origin: "usage-api"` means, for the exports' reading notes, naming the
 * providers it applies to; null when none of `ids` has a usage cost.
 */
export function usageCostNote(ids: readonly ProviderId[]) {
  const names = [...new Set(ids)].filter((id) => usageCostSources[id] !== undefined).map(providerName);
  if (names.length === 0) return null;
  return `\`origin: "${usageCostOrigin}"\` marks a usage cost (${names.join(", ")}): the amount the provider's per-sandbox usage API reports, not a charge from its bill. Its \`kind\` stays \`billed\` so existing readers keep working; read it as a usage cost, and as unsettled while its status says so.`;
}

/** "Billed", or "Usage cost" where a billed figure is the provider's reported usage cost. */
export const costLabel = (id: ProviderId, c: Pick<Priced, "kind">) => (isUsageCost(id, c) ? "Usage cost" : costKinds[c.kind].label);

/** Where a cost came from, in a phrase: "from its bill", or "from the usage cost Archil's per-sandbox usage API reports". */
export const costSourceText = (id: ProviderId, c: Pick<Priced, "kind">) => {
  const api = usageCostSources[id];
  return api !== undefined && c.kind === "billed" ? `from the usage cost ${api} reports` : costKinds[c.kind].source;
};

/** Where a cost sits in the table above. A lower bound is checked first: no other status makes it comparable. */
export function costStatus(id: ProviderId, c: Priced): CostStatus {
  if (isLowerBound(c))
    return { kind: "lowerBound", why: `this list-price figure counts only the resources requested, and ${providerName(id)} also bills use above them, so the charge can be higher` };
  const flag = provisionalCosts[id];
  if (flag && flag.kind === c.kind) return { kind: "provisional", why: flag.why };
  switch (c.kind) {
    case "estimate":
      return { kind: "estimate", why: estimateSources[id]?.why ?? "our measured time at list price, not the provider's bill or meter" };
    case "billed":
      return c.settled ? { kind: "verified" } : { kind: "unsettled", why: unsettledWhy[id] ?? `${providerName(id)} has not settled this charge yet, so it can still change` };
    case "metered":
      return { kind: "unreconciled", why: `${providerName(id)}'s usage records at its published rates haven't been checked against the charges it settled yet` };
    default: {
      const _exhaustive: never = c.kind;
      return _exhaustive;
    }
  }
}

export const isEligible = (s: CostStatus) => costStatuses[s.kind].eligible;

/**
 * "metered, unreconciled" or "billed, unsettled, provisional": a cost's kind
 * and every status it carries, in the eligibility table's words. A
 * provider-reported usage cost (Archil's) says "usage cost" for its kind. An estimate
 * is both a kind and a status, so it is said once. Shared by every chart and
 * export that labels a cost.
 */
export function kindStatusText({ id, kind, statuses }: { id: ProviderId; kind: PricedKind; statuses: readonly CostStatusKind[] }) {
  const rest = [...new Set(statuses)].filter((k) => !(kind === "estimate" && k === "estimate"));
  return [costLabel(id, { kind }), ...rest.map((k) => costStatuses[k].label)].map((w) => w.toLowerCase()).join(", ");
}

/**
 * "metered", "estimate, lower bound" or "usage cost, unsettled": how a cost
 * was priced, for labels beside a number. Whether it was checked against a
 * bill isn't said, except that an unsettled amount says so.
 */
export function costTag(id: ProviderId, c: Priced, s: CostStatus) {
  switch (s.kind) {
    case "estimate":
      return estimateSources[id]?.tag ?? "estimate";
    case "lowerBound":
      return kindStatusText({ id, kind: c.kind, statuses: [s.kind] });
    case "unsettled":
      // A provider-reported usage cost (Archil's) says beside the amount that it isn't settled, so
      // it can't be read as a bill. Other providers' labels are unchanged.
      return isUsageCost(id, c)
        ? `${costLabel(id, c).toLowerCase()}, ${costStatuses.unsettled.label.toLowerCase()}`
        : costLabel(id, c).toLowerCase();
    default:
      return costLabel(id, c).toLowerCase();
  }
}

/** "usage cost, unsettled" beside a usage cost's amount on the cost charts and tables; null for every other provider, whose cells show the amount alone. */
export const usageCostTag = (id: ProviderId, c: Priced, s: CostStatus) => (isUsageCost(id, c) ? costTag(id, c, s) : null);

/** A provider's cost per task on a track, as every chart, page and export reads it. */
export function taskCostOf(track: Pick<Track, "costs">, id: ProviderId): TaskCost | undefined {
  return track.costs[id];
}

/** Whether any track has a lower-bound cost or hourly price, so notes about lower bounds appear only once one does. */
export const hasLowerBounds = (ts: readonly Track[]) =>
  ts.some((t) =>
    t.providers.some((p) => {
      const c = taskCostOf(t, p.id);
      return p.pricingBound === "lower" || (c !== undefined && isPriced(c) && isLowerBound(c));
    }),
  );

/** "Provisional: its metered figure …": why a cost is not eligible, or null when it is. */
export const statusNote = (s: CostStatus) => (s.kind === "verified" ? null : `${costStatuses[s.kind].label}: ${s.why}`);

/**
 * What a provider's bill is based on, from its pricing notes and billing API
 * in the harness (bench/src/pricing.ts, bench/src/billing/providers.ts).
 * Where neither says whether the rate applies to the allocation or to use,
 * the basis is not confirmed rather than guessed.
 */
export type BillingBasis =
  | { kind: "usage"; label: string; evidence: string }
  | { kind: "machine"; label: string; evidence: string }
  /** Bills the larger of what was requested and what was used (Modal): the request's list price is the least it charges. */
  | { kind: "request"; label: string; evidence: string }
  | { kind: "unconfirmed"; evidence: string };

const upstashBasis: BillingBasis = {
  kind: "usage",
  label: "bills active CPU time, with no memory charge listed",
  evidence: "Pricing notes: pay-as-you-go active CPU billing per active box-hour, no RAM fee listed; its API reports CPU time per box.",
};

const existsLabel = "bills the whole machine while it exists";

export const billingBases: Record<ProviderId, BillingBasis> = {
  boxd: {
    kind: "usage",
    label: "bills active CPU and memory in use",
    evidence: "boxd.sh/pricing (checked Nov 4, 2026): \"You only pay for active vCPU, not for the vCPUs your machine reserves\"; memory is billed on memory in use and disk on space written.",
  },
  upstash: upstashBasis,
  "upstash-ephemeral": upstashBasis,
  e2b: { kind: "machine", label: existsLabel, evidence: "Its usage events price the sandbox's vCPU count and memory over its running time." },
  boat: { kind: "machine", label: existsLabel, evidence: "A flat rate per machine size, billed per second." },
  daytona: {
    kind: "machine",
    label: "bills reserved vCPU, RAM and disk while running, and disk alone while paused",
    evidence:
      "daytona.io/docs/en/billing (checked Dec 10, 2026): pay-as-you-go billing on reserved vCPU ($0.0504/vCPU-h), RAM ($0.0162/GiB-h) and disk ($0.000108/GiB-h above 5 GiB free) while a VM sandbox runs, and reserved disk alone while paused. Per-sandbox spending on analytics.api.daytona.com requires an organization API key rather than a project key, so v2 costs here are list-price estimates on our measured sandbox lifetimes.",
  },
  superserve: { kind: "unconfirmed", evidence: "Published vCPU and GiB-hour rates; our data doesn't say whether they apply to the allocation or to use." },
  freestyle: { kind: "unconfirmed", evidence: "Published overage rates and no billing API; our data doesn't say whether they apply to the allocation or to use." },
  tenki: { kind: "unconfirmed", evidence: "Per-second pricing and no billing API; our data doesn't say whether it applies to the allocation or to use." },
  baseten: {
    kind: "unconfirmed",
    evidence:
      "baseten.co/pricing (checked Nov 16, 2026): usage-based, $0.0655 per vCPU-hour and $0.0211 per GB of RAM per hour, with no billing data we can read; our data doesn't say whether the rates apply to the allocation or to use. Its docs say a sandbox on standby is billed for storage only.",
  },
  instabox: {
    kind: "machine",
    label: "bills the whole machine while it runs, not while it starts or is paused",
    evidence:
      "instabox.sh/docs/account/billing.md (checked Nov 18, 2026): a machine's vCPUs and memory times the seconds it is running, not while starting, paused or stopped, at $0.004 per vCPU-hour and $0.00225 per GiB-hour; its per-machine usage API reports those seconds. Paid plans include disk.",
  },
  beam: {
    kind: "unconfirmed",
    evidence:
      "beam.cloud/pricing (checked Nov 18, 2026): sandboxes billed per millisecond while running, $0.05 per vCPU-hour and $0.01 per GiB of RAM per hour on the Performance tier, the default for new accounts (Shared and Spot tiers are cheaper); disk not billed. No per-sandbox billing data we can read, so our data doesn't say whether the rates apply to the allocation or to use.",
  },
  "beam-shared": {
    kind: "unconfirmed",
    evidence:
      "beam.cloud/pricing (checked Nov 20, 2026): the Shared tier bills $0.011 per vCPU-hour and $0.0055 per GiB of RAM per hour, per millisecond while running, on shared vCPUs; disk not billed. No per-sandbox billing data we can read, so our data doesn't say whether the rates apply to the allocation or to use.",
  },
  "beam-spot": {
    kind: "unconfirmed",
    evidence:
      "beam.cloud/pricing (checked Nov 20, 2026): the Spot tier bills $0.0063 per vCPU-hour and $0.00135 per GiB of RAM per hour, per millisecond while running, on spare capacity Beam can take back with 30 seconds' notice; disk not billed. No per-sandbox billing data we can read, so our data doesn't say whether the rates apply to the allocation or to use.",
  },
  archil: {
    kind: "machine",
    label: "bills the whole machine while it runs, not while it is paused or stopped",
    evidence:
      "docs.archil.com/administration/billing.md (checked Nov 21, 2026): compute bills the vCPUs and memory a running sandbox is allocated, sampled each minute, at $0.055 per vCPU-hour and $0.020 per GiB-hour; paused and stopped sandboxes accrue no compute. Its per-sandbox usage API reports those hours. Data on the root disk is billed as storage ($0.20 per GiB-month active) and egress at $0.07 per GB; neither is priced here. No per-start fee is stated. Plan minimums and credits are left out.",
  },
  agent37: {
    kind: "machine",
    label: "bills the whole machine while it runs, and its disk alone while it sleeps or is stopped",
    evidence:
      "agent37.com/docs/agents-api/billing (checked Nov 28, 2026): $0.80 per vCPU-month, $0.70 per GB-month of memory and $0.09 per GB-month of disk (730 hours a month), metered per minute while an instance runs or is starting, stopping, restarting or updating; a sleeping or stopped instance, and a snapshot, which is a stopped copy, bills its disk alone until deleted. Its usage API (GET /v1/usage) reports spend per instance and UTC day, settled hourly. The runs used its default instance type, on shared CPU.",
  },
  "agent37-vm": {
    kind: "machine",
    label: "bills the whole machine while it runs, and its disk alone while it sleeps or is stopped",
    evidence:
      "agent37.com/docs/agents-api/vm-instances (checked Dec 6, 2026): on the VM instance type (2.5x default compute, dedicated vCPUs and reserved RAM), $2.00 per vCPU-month, $1.75 per GB-month of memory and $0.09 per GB-month of disk (730 hours a month), metered per whole minute while an instance runs or is starting, stopping, restarting or updating; a sleeping or stopped instance, and a snapshot (a stopped fork), bills its disk alone until deleted. Its usage API (GET /v1/usage) reports spend per instance and UTC day, settled hourly.",
  },
  tesser: {
    kind: "machine",
    label: "bills the whole machine while it is awake, and nothing while it sleeps",
    evidence:
      "tesser.sh/pricing (checked Dec 2, 2026): one rate per size, billed per second while a box is awake and free while it sleeps: small (1 vCPU, 4 GiB) $0.045 an hour, standard (2 vCPU, 8 GiB) $0.08, large (4 vCPU, 16 GiB) $0.15 and xlarge (8 vCPU, 32 GiB) $0.29, each with a 40 GB disk included. A snapshot is a sleeping fork, so it bills nothing while asleep. Its usage API (GET /v1/{org}/usage) reports an organization total, not each box, so every Tesser cost here is this list price on our measured time.",
  },
  maritime: {
    kind: "machine",
    label: "bills the whole machine while it runs, not while it is paused, when only its disk is billed",
    evidence:
      "maritime.sh/docs/billing (checked Nov 23, 2026): a sandbox's vCPUs and memory times the seconds it runs, at $0.0055 per vCPU-hour and $0.00275 per GiB-hour, with its disk included while it runs; a paused sandbox pays $0.08 per GB-month for its disk. Its per-sandbox running intervals come from GET /v1/sandboxes/{id}/info and GET /v1/usage?sandbox={id}, which leave out the paused-disk charge.",
  },
  microsandbox: {
    kind: "machine",
    label: "bills the whole machine while it runs, and its disk until it is deleted",
    evidence:
      "microsandbox.dev/pricing and GET /v1/billing (checked Nov 24, 2026): on the Standard tier, $0.048 per vCPU-hour, $0.003 per GiB of RAM per hour and $0.0000625 per GiB of root disk per hour while a sandbox runs; a stopped sandbox keeps paying for its root disk until it is deleted. Its per-sandbox usage (GET /v1/billing/usage/sandbox) meters running time only.",
  },
  "microsandbox-shared": {
    kind: "machine",
    label: "bills the whole machine while it runs, and its disk until it is deleted",
    evidence:
      "microsandbox.dev/pricing and GET /v1/billing (checked Nov 24, 2026): on the Shared tier, $0.007 per vCPU-hour on shared vCPUs, $0.000375 per GiB of RAM per hour and $0.0000625 per GiB of root disk per hour while a sandbox runs; a stopped sandbox keeps paying for its root disk until it is deleted. Its per-sandbox usage (GET /v1/billing/usage/sandbox) meters running time only.",
  },
  buddy: {
    kind: "machine",
    label: "bills the whole machine size while it exists, per started minute",
    evidence:
      "buddy.works/pricing (checked Nov 24, 2026): $0.00024 per CPU-minute and $0.00024 per GB-minute of the size's memory, billed in 1-minute increments; a 25-second 2x4 probe sandbox billed 2 CPU-minutes and 4 GB-minutes in Buddy's usage page. Storage, $0.00011 per GB-hour of the disk and snapshots actually stored, is left out. Buddy has no public per-sandbox usage or billing API, so every Buddy cost here is this list price on our measured lifetime.",
  },
  vercel: {
    kind: "usage",
    label: "bills active CPU time, the memory it allocates and data transfer",
    evidence:
      "vercel.com/docs/sandbox/pricing (checked Nov 9, 2026): active CPU at $0.128 per vCPU-hour and provisioned memory at $0.0212 per GB-hour on Pro in iad1, memory in one-minute minimum increments; its per-sandbox usage records report both. The team's settled charges also bill Sandbox Data Transfer at $0.15 per GB in iad1, though the pricing page lists data transfer as included on Pro; the realistic costs count each sandbox's ingress plus egress bytes at that rate.",
  },
  modal: {
    kind: "request",
    label: "bills per second on the larger of its request and what it uses, counting a CPU as a physical core",
    evidence:
      "Modal's pricing and sandbox resources docs (checked Nov 9, 2026): CPU and memory are billed per second on max(request, usage), with a minimum request of 0.125 CPU, and one Modal CPU is a physical core. A pinned region multiplies the price: 1.15x for a broad region such as us, 1.75x for a narrow one such as us-east.",
  },
};

export function billingLabel(b: BillingBasis) {
  switch (b.kind) {
    case "usage":
    case "request":
    case "machine":
      return b.label;
    case "unconfirmed":
      return "billing basis not confirmed";
    default: {
      const _exhaustive: never = b;
      return _exhaustive;
    }
  }
}

/**
 * The whole machine at list price. Per task this would be the allocation's
 * hourly price times each task's sandbox lifetime, but the site data has no
 * per-task lifetime yet, so only the hourly price is shown, labelled as such.
 * For a provider that bills usage it is a counterfactual, never its price.
 */
export type WholeMachine =
  | { kind: "hourly"; usdPerHour: number; converted: boolean; cpu: number; memory: MachineMemory; diskGiB: number | null; counterfactual: boolean; bound: PriceBound | null }
  | { kind: "none"; why: string };

/**
 * A priced size's memory in the unit the provider sells it in. Most sell GiB;
 * a decimal-GB seller (lib/sizes.ts) is priced on its tier's GB, which is
 * fewer GiB (Buddy's 8 GB tier is 7.45 GiB), so both are kept.
 */
export type MachineMemory = { unit: "GiB"; gib: number } | { unit: "GB"; gb: number; gib: number };

/** The harness's pricing allocation memory, read in the provider's own unit: its `memoryGiB` is the tier's GB for a decimal-GB seller. */
export const pricedMemory = (id: ProviderId, tierMemory: number): MachineMemory =>
  soldInDecimalGB(id) ? { unit: "GB", gb: tierMemory, gib: gbToGiB(tierMemory) } : { unit: "GiB", gib: tierMemory };

/** A priced allocation for the agent files: memoryGiB always in GiB, plus memoryGB where the provider sells decimal GB. */
export const allocationExport = ({ cpu, memory, round }: { cpu: number; memory: MachineMemory; round: (v: number) => number | null }) => {
  switch (memory.unit) {
    case "GiB":
      return { cpu, memoryGiB: round(memory.gib) };
    case "GB":
      return { cpu, memoryGB: memory.gb, memoryGiB: round(memory.gib) };
    default: {
      const _exhaustive: never = memory;
      return _exhaustive;
    }
  }
};

export const wholeMachineLabel = "Whole machine at list price";
export const perTaskLifetimeNote =
  "Shown per hour for the allocation: a per-task figure needs each task's sandbox lifetime, which the harness doesn't export yet.";

/**
 * Providers outside the CPU tiers table that bill a running sandbox's disk, at a fixed disk per size.
 * Agent 37 (agent37.com/docs/agents-api/billing): $0.09 per GB-month of disk over 730 hours, a 4 GB disk on
 * its 2x4 size and 6 GB on 4x8; its GB read as GiB inside. Daytona v2 (daytona.io/pricing): $0.000108 per
 * GiB-hour above the first 5 GiB included free, so the 10 GiB disk on 4 vCPU, 8 GiB bills 5 GiB.
 */
const sizedDisks: Partial<
  Record<ProviderId, { rateGiBHour: number; freeGiB?: number; sizes: readonly { cpu: number; memoryGiB: number; diskGiB: number }[] }>
> = {
  agent37: {
    rateGiBHour: 0.09 / 730,
    sizes: [
      { cpu: 2, memoryGiB: 4, diskGiB: 4 },
      { cpu: 4, memoryGiB: 8, diskGiB: 6 },
    ],
  },
  "agent37-vm": {
    rateGiBHour: 0.09 / 730,
    sizes: [
      { cpu: 2, memoryGiB: 4, diskGiB: 4 },
      { cpu: 4, memoryGiB: 8, diskGiB: 6 },
    ],
  },
  daytona: {
    rateGiBHour: 0.000108,
    freeGiB: 5,
    sizes: [{ cpu: 4, memoryGiB: 8, diskGiB: 10 }],
  },
};

/** The disk a machine's list price must add, its size and rate, or null where the harness's compute price is the whole of it. */
function billedDisk(p: Provider, allocation: { cpu: number; memoryGiB: number }): { diskGiB: number; billedGiB: number; rateGiBHour: number } | null {
  // A tier that bills its root disk adds the disk the run asked for.
  const tierRate = tierOf(p.id)?.rates.diskGiBHour;
  const size = p.requestedAllocation.size;
  if (tierRate !== undefined && typeof size === "object" && size !== null && size.diskGb !== undefined) {
    return { diskGiB: size.diskGb, billedGiB: size.diskGb, rateGiBHour: tierRate };
  }
  const sized = sizedDisks[p.id];
  const match = sized?.sizes.find((s) => s.cpu === allocation.cpu && s.memoryGiB === allocation.memoryGiB);
  return sized && match ? { diskGiB: match.diskGiB, billedGiB: Math.max(0, match.diskGiB - (sized.freeGiB ?? 0)), rateGiBHour: sized.rateGiBHour } : null;
}

export function wholeMachine(p: Provider): WholeMachine {
  const price = usdPrice(p, "hourly");
  if (price === null || p.pricingAllocation === null) return { kind: "none", why: "no list price for the machine it ran" };
  // The harness prices compute only; a provider that bills its disk while the sandbox runs adds that disk.
  const disk = billedDisk(p, p.pricingAllocation);
  return {
    kind: "hourly",
    usdPerHour: price.usd + (disk === null ? 0 : disk.rateGiBHour * disk.billedGiB),
    diskGiB: disk?.diskGiB ?? null,
    converted: price.converted,
    cpu: p.pricingAllocation.cpu,
    memory: pricedMemory(p.id, p.pricingAllocation.memoryGiB),
    counterfactual: billingBases[p.id].kind === "usage",
    bound: p.pricingBound,
  };
}

/**
 * "priced at Modal's us-east rate, 1.75× its base price": said wherever a
 * provider's prices carry a region multiplier, or null when none applies.
 */
export function regionNote(p: Pick<Provider, "id" | "pricingRegion" | "regionMultiplier">) {
  if (p.regionMultiplier === 1) return null;
  const where = p.pricingRegion === null ? "pinned-region" : `${p.pricingRegion}`;
  return `priced at ${providerName(p.id)}'s ${where} rate, ${Number(p.regionMultiplier.toFixed(3))}× its base price`;
}

/** "$0.391 an hour", or "at least $0.021 an hour" ("≥ $0.021 an hour" in tight cells) for a lower bound. */
export const hourlyText = (w: Extract<WholeMachine, { kind: "hourly" }>, style: BoundStyle = "prose") =>
  `${qualify({ amount: `$${w.usdPerHour.toFixed(3)}`, bound: w.bound, style })} an hour`;

/** "4 vCPU, 16 GiB", or "4 vCPU, 8 GB (7.45 GiB)" for a size sold in decimal GB. */
export function machineText(w: Extract<WholeMachine, { kind: "hourly" }>) {
  const m = w.memory;
  switch (m.unit) {
    case "GiB":
      return `${w.cpu} vCPU, ${Number(m.gib.toFixed(1))} GiB`;
    case "GB":
      return `${w.cpu} vCPU, ${Number(m.gb.toFixed(1))} GB (${m.gib.toFixed(2)} GiB)`;
    default: {
      const _exhaustive: never = m;
      return _exhaustive;
    }
  }
}

/** "$0.391 an hour for 4 vCPU, 16 GiB (from euros), counterfactual: …", one line for agent files. */
export function wholeMachineText(w: WholeMachine) {
  if (w.kind === "none") return w.why;
  return `${hourlyText(w)} for ${machineText(w)}${w.diskGiB === null ? "" : ` and its ${w.diskGiB} GiB disk`}${w.converted ? " (converted from euros)" : ""}${w.counterfactual ? ", counterfactual: it bills usage, not the whole machine" : ""}${isLowerBound(w) ? ", a lower bound: it also bills use above the request" : ""}`;
}

/**
 * Every priced provider in a track, lowest first, with where its cost sits in
 * the eligibility table. Lower bounds come after every exact cost, lowest
 * first among themselves: "at least $X" can't be ranked against "$Y".
 */
export function pricedTasks(track: Track) {
  return track.providers
    .flatMap((p) => {
      const c = taskCostOf(track, p.id);
      return c && isPriced(c) ? [{ id: p.id, cost: c, status: costStatus(p.id, c) }] : [];
    })
    .sort((a, b) => Number(isLowerBound(a.cost)) - Number(isLowerBound(b.cost)) || a.cost.usd - b.cost.usd);
}

export type PricedTask = ReturnType<typeof pricedTasks>[number];

export const pickLabel = "Cheapest";
export const noPickLabel = "No cheapest";

/** Said wherever a list-price estimate is passed over for Cheapest, on the quick task and the real tasks alike. */
export const estimateNotCounted = "list-price estimate, not billed or metered by the provider";

/** A priced task that can't be the pick, with every reason, never empty. */
export type NotCounted = PricedTask & { why: readonly [string, ...string[]] };

/**
 * Why an exact cost on a provider's first CPU tier can't be called cheapest,
 * or [] when it can: a list-price estimate instead of the provider's own bill
 * or usage meter, or, on the same-machine track, a machine that didn't
 * measure 4 vCPU and 8 GB. Billing status (settled, reconciled) doesn't matter.
 */
export function costNotCountedWhy(track: Track, t: PricedTask): string[] {
  const estimate = t.cost.kind === "estimate" ? [estimateNotCounted] : [];
  const sized = track.id === "default" || track.providers.some((p) => p.id === t.id && p.equalSpec);
  const size = sized ? [] : [(allocationNotes(track)[t.id] ?? "machine differs").replace(/\.$/, "")];
  return [...estimate, ...size];
}

const notCounted = (track: Track, t: PricedTask): NotCounted[] => {
  const [first, ...rest] = costNotCountedWhy(track, t);
  return first === undefined ? [] : [{ ...t, why: [first, ...rest] }];
};

/**
 * The cost pick: the cheapest exact cost from the provider's bill or usage
 * meter. Lower bounds are never picked: their charge is unknown above the
 * bound, so they are not compared with exact costs at all. A list-price
 * estimate is shown but never picked, and on the same-machine track only a
 * provider that measured 4 vCPU and 8 GB counts; `lower` lists each cheaper
 * exact cost that didn't count, with why. With no exact cost, or none that
 * counts, `kind` is "none".
 */
export type CostPick =
  | { kind: "picked"; pick: PricedTask; runnerUp: PricedTask | null; lower: readonly NotCounted[] }
  | { kind: "none"; why: "lower-bounds" | "not-counted"; lower: readonly NotCounted[] }
  | { kind: "empty" };

/** Why there is no pick, in a sentence. */
export const noPickWhy = (c: Extract<CostPick, { kind: "none" }>) =>
  c.why === "not-counted"
    ? "every exact cost is a list-price estimate or ran on a different machine, so none is ranked"
    : "every reported cost is a lower bound, so none is ranked";

export function costPick(track: Track): CostPick {
  const all = pricedTasks(track);
  // Providers are picked on their first CPU tier; the CPU tiers table compares the rest (Spot can also be taken back mid-task).
  const exact = all.filter((t) => !isLowerBound(t.cost) && !isExtraTier(t.id) && !isPreemptible(t.id));
  const counted = exact.filter((t) => costNotCountedWhy(track, t).length === 0);
  const [pick, runnerUp] = counted;
  if (pick) return { kind: "picked", pick, runnerUp: runnerUp ?? null, lower: exact.filter((t) => t.cost.usd < pick.cost.usd).flatMap((t) => notCounted(track, t)) };
  if (all.length === 0) return { kind: "empty" };
  return exact.length ? { kind: "none", why: "not-counted", lower: exact.flatMap((t) => notCounted(track, t)) } : { kind: "none", why: "lower-bounds", lower: [] };
}

/** Providers with no cost at all, and why: no data or a failed run. */
export const unpricedTasks = (track: Track) =>
  track.providers.flatMap((p): { id: ProviderId; why: string }[] => {
    // A CPU tier past the first skips the cost run by design, so it isn't listed as missing a cost.
    if (isExtraTier(p.id)) return [];
    const c = taskCostOf(track, p.id);
    return !c ? [{ id: p.id, why: "no cost data" }] : c.kind === "none" ? [{ id: p.id, why: c.why }] : [];
  });

/** One line on where a cost came from, for hover cards and agent files. */
export const costBasis = (id: ProviderId, c: Priced) =>
  `${costLabel(id, c)} over ${c.n} ${c.n === 1 ? "task" : "tasks"}${c.confidence ? `, ${c.confidence} confidence` : ""}${isLowerBound(c) ? ", a lower bound" : ""}`;

/** The second line of a hover card: what the amount is, without jargon. */
export function costSource(id: ProviderId, c: Priced) {
  const from = isUsageCost(id, c)
    ? `From the usage cost ${usageCostSources[id]} reports`
    : `From ${providerName(id)}'s ${c.kind === "billed" ? "bill" : c.kind === "metered" ? "usage record" : "list price"}`;
  const unsettled = isUsageCost(id, c) && costStatus(id, c).kind === "unsettled" ? ", unsettled" : "";
  return `${from}, ${c.n} ${c.n === 1 ? "task" : "tasks"}${isLowerBound(c) ? ", a lower bound" : ""}${unsettled}`;
}

/** Providers whose figure is not straight from a bill, grouped by how it was priced, for the one note under a cost chart. */
export function notFromBill(track: Track) {
  const kinds = ["metered", "estimate"] as const satisfies readonly PricedKind[];
  return kinds.flatMap((kind) => {
    const ids = pricedTasks(track).flatMap(({ id, cost }) => (cost.kind === kind ? [id] : []));
    return ids.length > 0 ? [{ kind, ids, source: costKinds[kind].source }] : [];
  });
}
