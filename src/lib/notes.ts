import type { Allocation, Provider, Track, TrackId } from "@/lib/data";
import { formatGiB, formatValue } from "@/lib/format";
import { isProviderId, providerInfo } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";
import { measuredMemoryText, soldInDecimalGB } from "@/lib/sizes";

export type Notes = Partial<Record<ProviderId, string>>;

/**
 * Every hand-written note about how a provider ran, in one place so the page
 * and the agent files say the same thing. Numbers never live here; notes that
 * depend on the data are computed from it.
 */

/** "4 vCPU, 8 GiB". */
export const formatCompute = (a: Pick<Allocation, "cpu" | "memoryGiB">) => `${a.cpu} vCPU, ${formatGiB(a.memoryGiB)}`;

/** What we measured inside, collapsing the small RAM differences between sandboxes. */
export function measuredText(p: Provider) {
  const m = p.measuredAllocations;
  if (m.length === 0) return null;
  const cpus = [...new Set(m.map((a) => a.cpu))].sort((a, b) => a - b);
  const mem = m.map((a) => a.memoryGiB).sort((a, b) => a - b);
  const lo = mem[0] ?? 0;
  const hi = mem.at(-1) ?? lo;
  const text = (gib: number) => measuredMemoryText(p.id, gib);
  const ram = text(lo) === text(hi) ? text(lo) : `${text(lo)}–${text(hi)}`;
  return `${cpus.join("–")} vCPU, ${ram}`;
}

/** What we asked the provider for. */
export function requestedText(p: Provider) {
  const r = p.requestedAllocation;
  const size = r.compute
    ? soldInDecimalGB(p.id)
      ? `${r.compute.cpu} vCPU, ${r.compute.memoryGiB} ${r.size === null ? "GB" : "GiB"}`
      : formatCompute(r.compute)
    : null;
  const preset = typeof r.size === "string" ? `"${r.size}"` : null;
  const template = r.template ? `template ${r.template}` : null;
  const parts = [size && preset ? `${size} (${preset})` : (size ?? preset), template].filter((x) => x !== null);
  return parts.length > 0 ? parts.join(", ") : "provider default";
}

/** Why a provider in the same-machine track ran something else, beyond what the numbers say. */
const sameSpecWhy: Notes = {
  boxd: "boxd has no 8 GB size at 4 vCPU; this is its nearest.",
  buddy: "Buddy sells memory in decimal GB: its 4x8 size is 4 vCPU and 8 GB (8,000,000,000 bytes), which is 7.45 GiB, and it has no 8 GiB size.",
  tesser: "Tesser has no 4 vCPU, 8 GiB size: this is its large size, 4 vCPU and 16 GiB, the nearest it sells.",
};

/** Why a provider is missing from a track. */
export const absentWhy: Record<TrackId, Notes> = {
  default: {},
  "same-spec": {
    superserve: "not in this track: our Superserve plan caps templates at 2 vCPU, so there was no 4 vCPU machine to test. A paid plan may lift this; we will add it if it does.",
  },
};

export const absentNote = (t: Track, id: ProviderId) => absentWhy[t.id][id] ?? "not collected in this track.";

/**
 * The note every chart in a track carries for a provider whose machine is
 * not the track's machine. Empty in the default track, where sizes differ by
 * design and the Machines section says so.
 */
export function allocationNotes(t: Track): Notes {
  if (t.id === "default") return {};
  return Object.fromEntries(
    t.providers.flatMap((p) => {
      if (p.equalSpec) return [];
      const measured = measuredText(p);
      const ran = measured ? `ran ${measured}, not 4 vCPU, 8 GiB.` : "machine size not measured, so we can't confirm it matched.";
      return [[p.id, [ran, sameSpecWhy[p.id]].filter(Boolean).join(" ")]];
    }),
  );
}

/** Notes for the default track's machine sizes. */
export const defaultMachineNotes: Notes = {
  e2b: "ran E2B's default base template, 2 vCPU and 512 MB. E2B's pricing page says its default sandbox has 4 GB.",
  daytona: "Daytona v2's default sandbox reserves 0.5 physical cores (1 vCPU), 1 GiB RAM and 0.5 GiB disk, and bursts up to 16 cores (32 vCPUs) with about 1.95 GiB visible RAM and a 250.9 GiB sparse overlay. Ran our Node 22 + Python 3.12 image because v2's stock image omits Node.",
};

/** Machine notes that apply in a given track. */
export const machineNotes = (t: Track): Notes => (t.id === "default" ? defaultMachineNotes : {});

/** Providers hosted in Europe: every call from Florida crosses the Atlantic. */
export const farNotes: Notes = {
  boat: "runs in France, so every call from our Florida server crosses the Atlantic.",
};

/**
 * Adapters that need more than one provider call per command, shown on the
 * command and tool replay charts. Empty while every adapter runs a command
 * as one native request; add a provider here if that stops being true.
 */
export const execNotes: Notes = {};

/**
 * Pause that is not a pause: stopping the sandbox ends every process, so an
 * agent can't park work and pick it up. The page shows these as not
 * supported rather than timing them.
 */
export const noRealPause: Notes = {
  boat: "Boat has no pause: stop and start restarts the machine and ends every running process.",
  vercel: "Vercel Sandbox's pause keeps files but not processes: pause stops the session, and resume starts a new one from the saved file system, ending every running process.",
};

/**
 * No pause call at all: the sandbox goes on standby by itself once it stops
 * getting requests, keeping memory and processes, and the next request
 * resumes it. Only its resume is timed; the page never shows it as a pause +
 * resume total or as a pause that took no time. Every provider whose export
 * has a standby resume needs a line here (pause.ts stops the build without one).
 * Each reads after "<Provider>: ", so it doesn't repeat the name.
 */
export const autoStandby: Notes = {
  baseten: "no pause call. A sandbox goes on standby by itself about 15 s after its last request, keeping its memory, files and running processes, and the next request resumes it.",
};

/** Snapshot caveats from each provider's docs, for the snapshot charts. */
export const snapshotNotes: Notes = {
  modal: "Modal's snapshots keep the file system only, not running processes or memory.",
  vercel: "Vercel's snapshot() also stops the sandbox it snapshots.",
};

/**
 * What a destroy time covers, where it is not the provider's delete call
 * alone. Modal confirms a stop well after accepting the terminate request,
 * so its published time is the request, as the others' are, and the stop is
 * disclosed here (bench/MODAL.md).
 */
export const destroyNotes: Notes = {
  modal: "times Modal's terminate request, the same call the other providers' delete times. Modal reports the sandbox stopped later, sometimes about 30 s after (2 of 18 sandboxes in a probe), and may bill until then",
};

/** Only the notes for providers in a track, so a provider with no data there gets no line. */
export const forTrack = (t: Track, notes: Notes): Notes =>
  Object.fromEntries(Object.entries(notes).filter(([id]) => t.providers.some((p) => p.id === id)));

/** The machine probe runs under Python multiprocessing; Superserve's VMs have no /dev/shm for its locks. */
export const probeNote = "not measured: our machine probe needs /dev/shm, which Superserve's VMs don't have";

/** A note as a sentence: one full stop at the end, whatever the note had. */
export const sentence = (note: string) => `${note.trim().replace(/\.$/, "")}.`;

/** Capitalises a note's first letter, unless it starts with a provider's name (boxd stays boxd). */
const opening = (note: string) =>
  Object.values(providerInfo).some((p) => note.startsWith(p.name)) ? note : note.charAt(0).toUpperCase() + note.slice(1);

/**
 * Joins notes for one provider from several maps, in order. Each later note
 * becomes its own capitalised sentence, so "…its nearest." is followed by
 * "Runs in Germany…", never "…its nearest. runs in Germany…".
 */
export function mergeNotes(...maps: readonly Notes[]): Notes {
  const out: Notes = {};
  for (const map of maps)
    for (const [id, note] of Object.entries(map)) {
      if (!note || !isProviderId(id)) continue;
      const before = out[id];
      out[id] = before ? `${sentence(before)} ${sentence(opening(note.trim()))}` : note;
    }
  return out;
}

/**
 * One line for a track that shows both Upstash products, so the two rows read
 * as separate products. The start time is Ephemeral Box's cold-start median in
 * this track; with no result it is left out.
 */
export function upstashTwinNote(t: Track): string | null {
  const has = (id: ProviderId) => t.providers.some((p) => p.id === id);
  if (!has("upstash") || !has("upstash-ephemeral")) return null;
  const cold = t.metric("cold").values.find((v) => v.provider === "upstash-ephemeral");
  const start = cold && cold.n > 0 && cold.p50 !== null ? ` starts in ${formatValue(cold.p50, "s")} but` : "";
  return `Upstash appears twice: Box can pause; Ephemeral Box${start} can't pause.`;
}
