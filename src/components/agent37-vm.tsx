import { Card } from "@/components/tabs";
import { agent37Vm, averageBilledMinutes, vmRateRatio } from "@/lib/agent37-vm";
import type { VmTaskRun } from "@/lib/agent37-vm";
import { formatPerThousand } from "@/lib/cost";
import { formatValue } from "@/lib/format";
import { headlineRows, profileInfo } from "@/lib/realistic";
import { realistic } from "@/lib/realistic-data";
import { trackInfo } from "@/lib/tracks";

const tasks = ["fix-and-test", "build"] as const;

const typeLabel = { default: "Default", vm: "vm" } as const;

const seconds = (s: number) => formatValue(s, "s");
const times = (x: number) => `${x.toFixed(2)} times`;
const minutes = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} minutes`;
const runDate = new Date(`${agent37Vm.date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const run = (type: "default" | "vm", task: (typeof tasks)[number]): VmTaskRun => {
  const r = agent37Vm.runs.find((x) => x.type === type);
  if (!r) throw new Error(`no ${type} run`);
  return r.tasks[task];
};

/** Agent 37's published, ranked default-type figure for one task on the same machine. */
function published(task: (typeof tasks)[number]) {
  const r = headlineRows(realistic, "same-machine", task).costed.find((x) => x.provider === "agent37");
  if (!r || r.medianWallS === null) throw new Error(`no published Agent 37 ${task} row`);
  return `${seconds(r.medianWallS)} and ${formatPerThousand(r.cost.usdPerCompleted)}`;
}

function TaskTable({ task }: { task: (typeof tasks)[number] }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-xs text-m font-medium text-neutral-10">{profileInfo[task].label}</h3>
      <table className="w-full table-fixed text-left text-s">
        <thead className="text-xs text-neutral-7">
          <tr>
            <th scope="col" className="w-[34%] py-xxs pr-s font-normal">Instance type</th>
            <th scope="col" className="py-xxs pr-s font-normal">Median time</th>
            <th scope="col" className="py-xxs pr-s font-normal">Cost per 1,000</th>
            <th scope="col" className="w-[18%] py-xxs font-normal">Done</th>
          </tr>
        </thead>
        <tbody>
          {(["default", "vm"] as const).map((type) => {
            const r = run(type, task);
            return (
              <tr key={type} className="border-t border-neutral-3 align-top">
                <th scope="row" className="py-xs pr-s font-normal text-neutral-10">
                  {typeLabel[type]}
                </th>
                <td className="py-xs pr-s font-medium whitespace-nowrap text-neutral-10 tabular-nums">{seconds(r.medianWallS)}</td>
                <td className="py-xs pr-s font-medium whitespace-nowrap text-neutral-10 tabular-nums">{formatPerThousand(r.usdPerCompleted)}</td>
                <td className="py-xs whitespace-nowrap text-neutral-8 tabular-nums">
                  {r.completed} of {r.attempts}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Agent 37's vm instance type beside its default type, on the same-machine track only. Not ranked: the ranks and
 * Agent 37 figures everywhere else stay on the default type's published run.
 */
export function Agent37VmSection() {
  const fix = { d: run("default", "fix-and-test"), v: run("vm", "fix-and-test") };
  const build = { d: run("default", "build"), v: run("vm", "build") };
  return (
    <>
      <p className="mt-xs mb-l max-w-[72ch] text-m text-pretty text-neutral-8">
        Agent 37 also sells a vm instance type, a full virtual machine, at the same {trackInfo["same-spec"].short} size. On {runDate} (UTC) we ran both real tasks on it, 5 runs per task, right after 5 more on the default type in the same session. These runs are not ranked: every Agent 37 rank and figure above uses the default type.
      </p>
      <Card>
        <p className="text-xs font-medium text-neutral-7">
          Same machine, {trackInfo["same-spec"].short} · n = 5 per task and type · {runDate}
        </p>
        <div className="mt-m grid gap-l md:grid-cols-2">
          {tasks.map((t) => (
            <TaskTable key={t} task={t} />
          ))}
        </div>
        <p className="mt-l max-w-[80ch] text-s text-pretty text-neutral-8">
          vm finished Fix and test {times(fix.d.medianWallS / fix.v.medianWallS)} as fast and Build {times(build.d.medianWallS / build.v.medianWallS)} as fast, but it cost {times(fix.v.usdPerCompleted / fix.d.usdPerCompleted)} as much per Fix and test and {times(build.v.usdPerCompleted / build.d.usdPerCompleted)} as much per Build. A vm minute costs {vmRateRatio.toFixed(1)} times a default minute at this size (${agent37Vm.perMinuteUsd.vm} against ${agent37Vm.perMinuteUsd.default}, metered), and Agent 37 bills whole minutes, so vm&apos;s shorter runs save fewer billed minutes than they save time: a Fix and test billed {minutes(averageBilledMinutes(fix.v))} on average on vm against {minutes(averageBilledMinutes(fix.d))} on default, and a Build {minutes(averageBilledMinutes(build.v))} against {minutes(averageBilledMinutes(build.d))}.
        </p>
        <p className="mt-s max-w-[80ch] text-s text-pretty text-neutral-7">
          The ranked default figures above, {published("fix-and-test")} for Fix and test and {published("build")}{" "}for Build, come from the published run; the default rerun here differs from them by run-to-run spread on shared CPU and is shown so both types ran in the same session. Costs are Agent 37&apos;s own per-minute meter, not yet settled, the same source as its ranked costs.
        </p>
      </Card>
    </>
  );
}
