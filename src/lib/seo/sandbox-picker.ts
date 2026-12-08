import { providerPageOf } from "@/lib/provider-pages";
import { providerName } from "@/lib/providers";
import type { ProviderId } from "@/lib/providers";
import { dataDate } from "@/lib/seo/pages";
import { trackIds, trackInfo } from "@/lib/tracks";
import type { TrackId } from "@/lib/tracks";
import { useCasesData, weakestText } from "@/lib/use-cases";

/** The free sandbox picker, outside the page registry in pages.ts like the cost calculator. */
export const sandboxPickerPath = "/tools/sandbox-picker/";

/** The last day the picker's own words or layout changed; bump it with the page. */
const contentDate = "2026-12-08";

export const sandboxPickerLastModified = contentDate > dataDate ? contentDate : dataDate;

/** A provider as the picker shows it: its name and its page, where it has one. */
export interface PickerProvider {
  id: ProviderId;
  name: string;
  page: string | null;
}

/** One use case's published pick on one track, as plain text the client can show or hide. Nothing here is ranked again. */
export interface PickerCard {
  id: string;
  title: string;
  forWhat: string;
  measure: string;
  /**
   * `note`: what the chart adds to the reading, such as a cost's billing status.
   * `machine`: the size it ran when that differs from the track's ("ran 4 vCPU, 16 GiB, not 4 vCPU, 8 GiB").
   * `caveat`: its CPU caveat, if it has one.
   */
  pick: (PickerProvider & { display: string; note: string | null; machine: string | null; caveat: string | null }) | null;
  tiedWith: readonly PickerProvider[];
  /** The site's own sentence: the pick's reading and how the next compares. */
  reason: string | null;
  /** CPU caveats, machine notes and providers left out ahead of the pick, each a sentence. */
  notes: readonly string[];
  weakest: string | null;
  second: string | null;
  gap: string | null;
  /** Set when the measure ran on one track only. */
  onlyOn: string | null;
  chart: string;
}

export interface PickerData {
  tracks: readonly { id: TrackId; label: string }[];
  needs: readonly { id: string; title: string; forWhat: string }[];
  cards: Readonly<Record<TrackId, readonly PickerCard[]>>;
}

const provider = (id: ProviderId, name: string): PickerProvider => ({ id, name, page: providerPageOf(id) });

/** A machine note's first sentence without its full stop: "ran 4 vCPU, 16 GiB, not 4 vCPU, 8 GiB". */
const firstSentence = (note: string | null) => (note === null ? null : (note.split(". ")[0] ?? note).replace(/\.$/, ""));

type Second = NonNullable<ReturnType<typeof useCasesData>["tracks"][TrackId]["useCases"][number]["second"]>;

/** "Restart speed (A killed server started again, until it answers; Same machine only): Boat 67 ms (one sandbox's median of 5 timed restarts, one run)." */
function secondText(s: Second, track: TrackId): string | null {
  if (!s.pick) return null;
  const only = s.onlyOn && s.onlyOn !== track ? `; ${trackInfo[s.onlyOn].label} only` : "";
  const note = s.ranked.find((e) => e.provider === s.pick?.provider)?.note;
  const tied = s.tiedWith.length ? `, tied with ${s.tiedWith.map(providerName).join(", ")}` : "";
  return `${s.label} (${s.measure}${only}): ${s.pick.name} ${s.pick.display}${note ? ` (${note})` : ""}${tied}.`;
}

/** Every "Best for" pick on both tracks, from /use-cases.json's own data, so the picker always says what the results page says. */
export function sandboxPickerData(): PickerData {
  const data = useCasesData();
  const cards = Object.fromEntries(
    trackIds.map((track) => {
      const t = data.tracks[track];
      return [
        track,
        t.useCases.map((u): PickerCard => ({
          id: u.id,
          title: u.title,
          forWhat: u.for,
          measure: u.measure,
          pick: u.pick
            ? {
                ...provider(u.pick.provider, u.pick.name),
                display: u.pick.display,
                note: u.ranked.find((e) => e.provider === u.pick?.provider)?.note ?? null,
                machine: firstSentence(u.machineNotes.find((m) => m.provider === u.pick?.provider)?.note ?? null),
                caveat: u.cpuCaveats.find((c) => c.provider === u.pick?.provider)?.caveat ?? null,
              }
            : null,
          tiedWith: u.tiedWith.map((id) => provider(id, providerName(id))),
          reason: u.reason,
          notes: [
            ...u.cpuCaveats.map((c) => `${providerName(c.provider)}: ${c.caveat}.`),
            ...u.machineNotes.map((m) => `${providerName(m.provider)} ${m.note}`),
            ...u.notCounted.filter((n) => n.betterThanPick).map((n) => `Not counted: ${n.name} ${n.why}.`),
          ],
          weakest: u.weakest ? `Where ${u.pick?.name ?? "the pick"} ranks lowest on the other use cases: ${weakestText(u.weakest, track)}.` : null,
          second: u.second?.pick ? secondText(u.second, track) : null,
          gap: u.gap,
          onlyOn: u.onlyOn && u.onlyOn !== track ? `From ${trackInfo[u.onlyOn].label}, the only track it ran on.` : null,
          chart: u.chart,
        })),
      ];
    }),
  ) as Record<TrackId, PickerCard[]>;
  const first = data.tracks[trackIds[0]].useCases;
  return {
    tracks: trackIds.map((id) => ({ id, label: trackInfo[id].label })),
    needs: first.map((u) => ({ id: u.id, title: u.title, forWhat: u.for })),
    cards,
  };
}
