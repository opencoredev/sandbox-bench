import type { ProfileId } from "@/lib/realistic";

/** One instance type's run of one real task: 5 of 5 completed, with the whole minutes Agent 37 billed for each. */
export interface VmTaskRun {
  medianWallS: number;
  usdPerCompleted: number;
  completed: number;
  attempts: number;
  billedMinutes: readonly number[];
}

export interface VmTypeRun {
  type: "default" | "vm";
  tasks: Record<Extract<ProfileId, "fix-and-test" | "build">, VmTaskRun>;
}

/**
 * Agent 37's vm instance type against its default type, both real tasks on the same 4 vCPU, 8 GiB machine (Agent 37's
 * 4x8 size with a 6 GB disk), in one session on Nov 30, 2026 (UTC): runs rw-a37def-same1, then rw-a37vm-same1, on
 * sandbox-sdk 82affc0 plus the BENCH_AGENT37_TYPE switch. Costs are Agent 37's own per-minute meter (/v1/usage), not yet
 * settled, the same source as its ranked costs. Neither run is ranked: every Agent 37 rank and figure elsewhere on the
 * site comes from the published default-type run.
 */
export const agent37Vm = {
  date: "2026-11-30",
  /** Metered dollars per minute at this size, compute plus disk. */
  perMinuteUsd: { default: 0.000213, vm: 0.000515 },
  runs: [
    {
      type: "default",
      tasks: {
        "fix-and-test": { medianWallS: 183.703, usdPerCompleted: 0.0007678, completed: 5, attempts: 5, billedMinutes: [4, 4, 3, 3, 4] },
        build: { medianWallS: 320.987, usdPerCompleted: 0.0012366, completed: 5, attempts: 5, billedMinutes: [5, 6, 6, 5, 7] },
      },
    },
    {
      type: "vm",
      tasks: {
        "fix-and-test": { medianWallS: 135.795, usdPerCompleted: 0.001544, completed: 5, attempts: 5, billedMinutes: [3, 3, 3, 3, 3] },
        build: { medianWallS: 230.263, usdPerCompleted: 0.002161, completed: 5, attempts: 5, billedMinutes: [4, 4, 4, 5, 4] },
      },
    },
  ],
} as const satisfies { date: string; perMinuteUsd: Record<VmTypeRun["type"], number>; runs: readonly VmTypeRun[] };

export const vmRateRatio = agent37Vm.perMinuteUsd.vm / agent37Vm.perMinuteUsd.default;

export const averageBilledMinutes = (r: Pick<VmTaskRun, "billedMinutes">) => r.billedMinutes.reduce((a, b) => a + b, 0) / r.billedMinutes.length;
