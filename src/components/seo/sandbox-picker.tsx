"use client";

import { useState } from "react";

import { Toggle, ToggleGroup } from "@graphical";

import { link } from "@/components/seo/page-parts";
import type { PickerCard, PickerData, PickerProvider } from "@/lib/seo/sandbox-picker";
import type { TrackId } from "@/lib/tracks";

const ProviderLink = ({ p }: { p: PickerProvider }) =>
  p.page ? (
    <a className={link} href={p.page}>
      {p.name}
    </a>
  ) : (
    <>{p.name}</>
  );

function Card({ c }: { c: PickerCard }) {
  return (
    <li className="surface flex min-w-0 flex-col p-m">
      <h3 className="font-brand text-m font-medium">{c.title}</h3>
      <p className="mt-xxs text-xs text-pretty text-neutral-7">{c.forWhat}</p>
      {c.pick ? (
        <>
          <p className="mt-s flex min-w-0 items-baseline gap-xs text-m font-medium text-neutral-10">
            <span className="min-w-0">
              <ProviderLink p={c.pick} />
            </span>
            <span className="ml-auto shrink-0 font-mono tabular-nums">{c.pick.display}</span>
          </p>
          {c.tiedWith.length ? (
            <p className="mt-xxs text-xs text-pretty text-neutral-8">
              Tied with{" "}
              {c.tiedWith.map((t, i) => (
                <span key={t.id}>
                  {i === 0 ? "" : i === c.tiedWith.length - 1 ? " and " : ", "}
                  <ProviderLink p={t} />
                </span>
              ))}
            </p>
          ) : null}
          <p className="mt-s text-xs text-pretty text-neutral-8">Measured: {c.measure}.</p>
          {c.reason ? <p className="mt-xxs text-xs text-pretty text-neutral-8">{c.reason}</p> : null}
          {c.weakest ? <p className="mt-xxs text-xs text-pretty text-neutral-7">{c.weakest}</p> : null}
          {c.second ? <p className="mt-xxs text-xs text-pretty text-neutral-7">{c.second}</p> : null}
          {c.notes.map((n) => (
            <p key={n} className="mt-xxs text-xxs text-pretty text-neutral-7">
              {n}
            </p>
          ))}
        </>
      ) : (
        <p className="mt-s text-s text-neutral-7">No provider has an eligible result yet.</p>
      )}
      {c.onlyOn ? <p className="mt-xs text-xxs text-pretty text-neutral-7">{c.onlyOn}</p> : null}
      {c.gap ? <p className="mt-xs text-xxs text-pretty text-neutral-7">{c.gap}</p> : null}
      <p className="mt-auto pt-s text-xs">
        <a className={link} href={c.chart}>
          Open the chart behind this pick
        </a>
      </p>
    </li>
  );
}

/** Shows the published pick for each need the visitor keeps ticked. It only hides and shows cards built at build time; it ranks nothing. */
export function SandboxPicker({ data }: { data: PickerData }) {
  const [track, setTrack] = useState<TrackId>(data.tracks[0]?.id ?? "same-spec");
  const [chosen, setChosen] = useState<readonly string[]>(data.needs.map((n) => n.id));
  const flip = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const cards = (data.cards[track] ?? []).filter((c) => chosen.includes(c.id));
  return (
    <div className="surface p-m sm:p-l">
      <div className="flex flex-col gap-xxs">
        <span id="picker-needs" className="text-s text-neutral-7">
          What does your agent do? Untick what doesn&apos;t matter to you.
        </span>
        <ToggleGroup multiple className="flex-wrap" aria-labelledby="picker-needs" value={[...chosen]}>
          {data.needs.map((n) => (
            <Toggle key={n.id} value={n.id} onClick={() => flip(n.id)} title={n.forWhat} className={`shrink-0 whitespace-nowrap text-s ${chosen.includes(n.id) ? "" : "text-neutral-7"}`}>
              {n.title}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      <div className="mt-m flex flex-col gap-xxs">
        <span id="picker-machine" className="text-s text-neutral-7">
          Machine
        </span>
        <ToggleGroup className="flex-wrap" aria-labelledby="picker-machine" value={[track]}>
          {data.tracks.map((t) => (
            <Toggle key={t.id} value={t.id} onClick={() => setTrack(t.id)} className={`shrink-0 whitespace-nowrap text-s ${t.id === track ? "" : "text-neutral-7"}`}>
              {t.label}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      <p className="mt-m text-s text-neutral-8" aria-live="polite">
        {cards.length ? `${cards.length} of ${data.needs.length} picks shown.` : "Tick at least one need to see its pick."}
      </p>
      {cards.length ? (
        <ul className="mt-s grid gap-s sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((c) => (
            <Card key={c.id} c={c} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
