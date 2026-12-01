"use client";

import { useState } from "react";

import { NumberField, Toggle, ToggleGroup } from "@graphical";

import { link } from "@/components/seo/page-parts";
import type { CalculatorData, CalculatorRow } from "@/lib/seo/cost-calculator";
import type { TrackId } from "@/lib/tracks";

const DEFAULT_TASKS = 10_000;
const INPUT_ID = "completed-tasks";

const money = (usd: number) => {
  if (usd > 0 && usd < 0.01) return "less than $0.01";
  const digits = usd >= 100 ? 0 : 2;
  return `$${usd.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
};

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-xxs">
      <span className="text-s text-neutral-7">{label}</span>
      <ToggleGroup className="flex-wrap" aria-label={label} value={[value]}>
        {options.map((o) => (
          <Toggle key={o.id} value={o.id} onClick={() => onChange(o.id)} className={`shrink-0 whitespace-nowrap text-s ${o.id === value ? "" : "text-neutral-7"}`}>
            {o.label}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}

function Row({ r, tasks }: { r: CalculatorRow; tasks: number | null }) {
  const name = r.page ? (
    <a className={link} href={r.page}>
      {r.name}
    </a>
  ) : (
    r.name
  );
  if (r.per1000Usd === null)
    return (
      <tr className="align-top">
        <th scope="row" className="py-xs pr-m font-normal text-neutral-10">
          {name}
        </th>
        <td colSpan={3} className="py-xs pr-m text-neutral-7">
          No cost: {r.noCost ?? "not measured"}.
        </td>
        <td className="py-xs whitespace-nowrap text-neutral-8">{r.notRun === 0 ? r.completed : "not run"}</td>
      </tr>
    );
  return (
    <tr className="align-top">
      <th scope="row" className="py-xs pr-m font-normal text-neutral-10">
        {name}
        {r.pick ? <span className="mt-xxs block text-xs text-accent">Cheapest counted</span> : null}
      </th>
      <td className="py-xs pr-m font-mono whitespace-nowrap text-neutral-10">{tasks === null ? "n/a" : money((r.per1000Usd * tasks) / 1000)}</td>
      <td className="py-xs pr-m font-mono whitespace-nowrap text-neutral-8">{r.per1000Text}</td>
      <td className="py-xs pr-m text-neutral-8">
        {r.kind}
        {r.status && r.status !== r.kind?.toLowerCase() ? <span className="block text-xs text-neutral-7">{r.status}</span> : null}
        {r.whyNotCounted.length ? <span className="block text-xs text-neutral-7">Not counted for cheapest: {r.whyNotCounted.join("; ")}.</span> : null}
        {r.notes.map((n) => (
          <span key={n} className="block text-xs text-neutral-7">
            {n}
          </span>
        ))}
      </td>
      <td className="py-xs whitespace-nowrap text-neutral-8">{r.completed}</td>
    </tr>
  );
}

/** Multiplies each provider's published cost per 1,000 completed tasks by the visitor's completed tasks ÷ 1,000. It ranks nothing itself: the order and the cheapest pick come from the results. */
export function CostCalculator({ data }: { data: CalculatorData }) {
  const [tasks, setTasks] = useState<number | null>(DEFAULT_TASKS);
  const [track, setTrack] = useState<TrackId>(data.tracks[0]?.id ?? "same-spec");
  const [workload, setWorkload] = useState(data.workloads[0]?.id ?? "");
  const current = data.cases.find((c) => c.track === track && c.workload === workload);
  const about = data.workloads.find((w) => w.id === workload);
  const summary = (() => {
    if (!current) return null;
    if (tasks === null) return "Enter how many tasks you complete a month to see a monthly cost.";
    if (!current.pick) return "No provider meets the cheapest-pick rule on this machine and workload.";
    const cost = (current.pick.per1000Usd * tasks) / 1000;
    return `At ${tasks.toLocaleString("en-US")} completed ${tasks === 1 ? "task" : "tasks"} a month, the cheapest counted cost is ${current.pick.name}'s, ${cost < 0.01 ? "" : "about "}${money(cost)} a month.`;
  })();
  return (
    <div className="surface p-m sm:p-l">
      <div className="flex flex-col gap-l lg:flex-row lg:items-end">
        <NumberField.Root
          id={INPUT_ID}
          locale="en-US"
          value={tasks}
          min={1}
          max={100_000_000}
          step={1000}
          onValueChange={(v) => setTasks(v === null ? null : Math.max(1, Math.round(v)))}
          className="flex flex-col gap-xxs"
        >
          <NumberField.Label htmlFor={INPUT_ID} className="text-s text-neutral-7">
            Completed tasks per month
          </NumberField.Label>
          <NumberField.Group className="w-[220px]">
            <NumberField.Decrement aria-label="1,000 fewer tasks">−</NumberField.Decrement>
            <NumberField.Input aria-label="Completed tasks per month" onBlur={(e) => (/\d/.test(e.currentTarget.value) ? undefined : setTasks(null))} />
            <NumberField.Increment aria-label="1,000 more tasks">+</NumberField.Increment>
          </NumberField.Group>
        </NumberField.Root>
        <Choice label="Workload" value={workload} options={data.workloads} onChange={setWorkload} />
        <Choice label="Machine" value={track} options={data.tracks} onChange={setTrack} />
      </div>
      {about ? (
        <p className="mt-m max-w-[80ch] text-s text-pretty text-neutral-8">
          {about.label}: {about.what}.{about.footprint ? ` ${about.footprint}.` : ""}
        </p>
      ) : null}
      {current ? (
        <>
          <p className="mt-s max-w-[80ch] text-m text-pretty text-neutral-10" aria-live="polite">
            {summary} <span className="text-s text-neutral-7">{current.certification}</span>
          </p>
          <div className="mt-m overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-s">
              <caption className="sr-only">
                Monthly cost per provider, {about?.label}, {data.tracks.find((t) => t.id === track)?.label}
              </caption>
              <thead className="text-neutral-7">
                <tr>
                  <th scope="col" className="py-xxs pr-m font-normal">Provider</th>
                  <th scope="col" className="py-xxs pr-m font-normal">Your month</th>
                  <th scope="col" className="py-xxs pr-m font-normal">Per 1,000 completed</th>
                  <th scope="col" className="py-xxs pr-m font-normal">Cost kind</th>
                  <th scope="col" className="py-xxs font-normal">Completed</th>
                </tr>
              </thead>
              <tbody>
                {current.rows.map((r) => (
                  <Row key={r.id} r={r} tasks={tasks} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
