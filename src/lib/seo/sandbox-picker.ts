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
  /** `note`: what the chart adds to the reading, such as a cost's billing status. `machineDiffers`: it ran a machine other than the track's. */
  pick: (PickerProvider & { display: string; note: string | null; machineDiffers: boolean }) | null;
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
                machineDiffers: u.machineNotes.some((m) => m.provider === u.pick?.provider),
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
          second: u.second?.pick
            ? `${u.second.label} (${u.second.measure}): ${u.second.pick.name} ${u.second.pick.display}${u.second.tiedWith.length ? `, tied with ${u.second.tiedWith.map(providerName).join(", ")}` : ""}.`
            : null,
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
