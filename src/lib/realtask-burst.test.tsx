import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { RealtaskBurstChart } from "@/components/realtask-burst";
import { burstTimes, parseRealtaskBurst } from "@/lib/realtask-burst";
import { realtaskBurst } from "@/lib/realtask-burst-data";

const task = (round: number, wallS: number | null, completed = true) => ({ round, wallS, completed, ...(completed ? {} : { failure: { stage: "work", reason: "tests timed out" } }) });

const fixture = {
  schema: 1,
  generatedAt: "2026-11-19T20:00:00Z",
  run: { id: "rtb-test", sdkCommit: "abcdef1234", startedAt: "2026-11-19T18:00:00Z", endedAt: "2026-11-19T19:00:00Z", location: "Florida, US" },
  size: 2,
  rounds: 1,
  track: "same-machine",
  profile: "fix-and-test",
  providers: [
    { provider: "modal", status: "ran", tasks: [task(1, 120), task(1, 130)], medianWallS: 125, completed: 2, attempts: 2, roundAllDoneS: [131], soloMedianWallS: 105, slowdown: 125 / 105 },
    { provider: "e2b", status: "ran", tasks: [task(1, 100), task(1, null, false)], medianWallS: 100, completed: 1, attempts: 2, roundAllDoneS: [400], soloMedianWallS: 112, slowdown: 100 / 112 },
    { provider: "boat", status: "ran", tasks: [task(1, null, false), task(1, null, false)], medianWallS: null, completed: 0, attempts: 2, roundAllDoneS: [], soloMedianWallS: 96, slowdown: null },
    { provider: "daytona", status: "not-run", reason: "the account allows 10 vCPU" },
  ],
};

describe("real tasks at once", () => {
  test("parses, orders fastest first and says why a provider has no time", () => {
    const data = parseRealtaskBurst(fixture);
    const { timed, missing } = burstTimes(data);
    assert.deepEqual(timed.map((p) => p.provider), ["e2b", "modal"]);
    assert.deepEqual(missing, [
      { id: "boat", why: "no task completed (0 of 2)" },
      { id: "daytona", why: "not run: the account allows 10 vCPU" },
    ]);
  });

  test("rejects counts that don't match the tasks", () => {
    const bad = structuredClone(fixture);
    bad.providers[0] = { ...bad.providers[0], completed: 1 } as (typeof bad.providers)[number];
    assert.throws(() => parseRealtaskBurst(bad), /completed/);
  });

  test("rejects a ratio its medians don't give, and ratios at or below 0", () => {
    const off = structuredClone(fixture);
    off.providers[0] = { ...off.providers[0], soloMedianWallS: 1 } as (typeof off.providers)[number];
    assert.throws(() => parseRealtaskBurst(off), /slowdown/);
    const zero: { providers: Record<string, unknown>[] } = structuredClone(fixture);
    zero.providers[0] = { ...zero.providers[0], slowdownWithoutUpload: 0 };
    assert.throws(() => parseRealtaskBurst(zero), /above 0/);
  });

  test("the chart names failures and providers with no result", () => {
    const text = renderToStaticMarkup(<RealtaskBurstChart data={parseRealtaskBurst(fixture)} />).replace(/<[^>]+>/g, " ");
    assert.match(text, /Fix and test, 2 at once/);
    assert.match(text, /No result for/);
    assert.match(text, /1 of 2 tasks failed \(tests timed out\)/);
    assert.match(text, /not run: the account allows 10 vCPU/);
  });

  test("a provider from a later run carries that run, and the notes name its day and sandbox-sdk commit", () => {
    const later = structuredClone(fixture) as { providers: Record<string, unknown>[] };
    later.providers[0] = { ...later.providers[0], run: { id: "rtb-later", sdkCommit: "1234567890", startedAt: "2026-11-23T20:00:00Z" } };
    const data = parseRealtaskBurst(later);
    const modal = data.providers.find((p) => p.provider === "modal");
    assert.deepEqual(modal?.status === "ran" && modal.run, { id: "rtb-later", sdkCommit: "1234567890", startedAt: "2026-11-23T20:00:00Z" });
    const e2b = data.providers.find((p) => p.provider === "e2b");
    assert.equal(e2b?.status === "ran" && e2b.run, null);
    const text = renderToStaticMarkup(<RealtaskBurstChart data={data} />).replace(/<[^>]+>/g, " ");
    assert.match(text, /all on one day \(Nov 19; Modal on Nov 23\)/);
    assert.match(text, /sandbox-sdk commit abcdef1; Modal(?:'|&#x27;)s 1234567\)/);
    const bad = structuredClone(later);
    bad.providers[0] = { ...bad.providers[0], run: { id: "rtb-later" } };
    assert.throws(() => parseRealtaskBurst(bad), /run\.sdkCommit/);
    const badDate = structuredClone(later);
    badDate.providers[0] = { ...badDate.providers[0], run: { id: "rtb-later", sdkCommit: "1234567890", startedAt: "wrong" } };
    assert.throws(() => parseRealtaskBurst(badDate), /run\.startedAt.*ISO/);
    const nonexistentDate = structuredClone(later);
    nonexistentDate.providers[0] = { ...nonexistentDate.providers[0], run: { id: "rtb-later", sdkCommit: "1234567890", startedAt: "2026-02-30T04:21:00.000Z" } };
    assert.throws(() => parseRealtaskBurst(nonexistentDate), /run\.startedAt.*ISO/);
    const earlyYear = structuredClone(later);
    earlyYear.providers[0] = { ...earlyYear.providers[0], run: { id: "rtb-later", sdkCommit: "1234567890", startedAt: "0099-12-31T04:21:00.000Z" } };
    const earlyProvider = parseRealtaskBurst(earlyYear).providers[0];
    assert.equal(earlyProvider?.status === "ran" && earlyProvider.run?.startedAt, "0099-12-31T04:21:00.000Z");
  });

  test("the published data appends Maritime's, Buddy's, Microsandbox's, Archil's, Agent 37's, Tesser's and Agent 37 VM's own runs after the Nov 19 run's providers, and Luxor's and Daytona's reruns take their place", () => {
    const buddy = realtaskBurst.providers.at(-7);
    assert.ok(buddy?.provider === "buddy" && buddy.status === "ran");
    assert.deepEqual(buddy.run, { id: "rtb-buddy-1124", sdkCommit: "5afd423cd15668d7d6a4d9587ab55d7f6ae74925", startedAt: "2026-11-25T07:41:14.244Z" });
    assert.equal(buddy.completed, 10);
    assert.equal(buddy.attempts, 10);
    assert.equal(buddy.slowdown, 1.146);
    for (const [p, id] of [[realtaskBurst.providers.at(-6), "rtb-msb-std-1124"], [realtaskBurst.providers.at(-5), "rtb-msb-shr-1124"]] as const) {
      assert.ok(p?.status === "ran" && p.provider === (id === "rtb-msb-std-1124" ? "microsandbox" : "microsandbox-shared"));
      assert.equal(p.run?.id, id);
      assert.equal(p.run?.sdkCommit, "afdf664cd181e22239e075f72dc8ee125ba334e2");
      assert.equal(p.completed, 10);
    }
    const archil = realtaskBurst.providers.at(-4);
    assert.ok(archil?.provider === "archil" && archil.status === "ran");
    assert.equal(archil.run?.id, "rtb-archil-1126");
    assert.equal(archil.run?.sdkCommit, "28ac0a495cc237252784dd928d20b0bdfe3960f3");
    assert.equal(archil.slowdown?.toFixed(2), "1.07");
    const luxor = realtaskBurst.providers.find((p) => p.provider === "tenki");
    assert.ok(luxor?.status === "ran" && realtaskBurst.providers.indexOf(luxor) === 5);
    assert.deepEqual(luxor.run, { id: "rtb-tenki-1130", sdkCommit: "9015a95290ba29eb5302d48bdb078ba6646832ae", startedAt: "2026-11-30T16:18:02.912Z" });
    assert.equal(luxor.completed, 10);
    assert.equal(luxor.slowdown, 1.369);
    const daytona = realtaskBurst.providers.find((p) => p.provider === "daytona");
    assert.ok(daytona?.status === "ran" && realtaskBurst.providers.indexOf(daytona) === 13);
    assert.deepEqual(daytona.run, { id: "dv2dec10-rtb", sdkCommit: "954fa1becceff3acf1e088dd2d2db8c2abf12824", startedAt: "2026-12-10T18:37:20.704Z" });
    assert.equal(daytona.completed, 10);
    assert.equal(daytona.slowdown, 1.059);
    const tesser = realtaskBurst.providers.at(-2);
    assert.ok(tesser?.provider === "tesser" && tesser.status === "ran");
    assert.deepEqual(tesser.run, { id: "rtb-tesser-1205", sdkCommit: "f699bacb3ba938536fe179166f32724998112f8d", startedAt: "2026-12-05T04:56:24.105Z" });
    assert.equal(tesser.completed, 10);
    assert.equal(tesser.slowdown, 1.063);
    const a37vm = realtaskBurst.providers.at(-1);
    assert.ok(a37vm?.provider === "agent37-vm" && a37vm.status === "ran");
    assert.deepEqual(a37vm.run, { id: "rtb-agent37-vm-1206", sdkCommit: "49eb965294cc15028f09b5f89de16bbd129f6855", startedAt: "2026-12-07T00:48:10.823Z" });
    assert.equal(a37vm.completed, 10);
    assert.equal(a37vm.slowdown, 1.197);
    assert.equal(realtaskBurst.providers.filter((p) => p.status === "ran" && p.run !== null).length, 10);
    const text = renderToStaticMarkup(<RealtaskBurstChart data={realtaskBurst} />).replace(/<[^>]+>/g, " ");
    assert.match(text, /all on one day \(Nov 19; Luxor on Nov 30; Daytona on Dec 10; Maritime on Nov 24; Buddy on Nov 25; Microsandbox on Nov 25; Microsandbox Shared on Nov 25; Archil on Nov 26; Agent 37 on Nov 30; Tesser on Dec 5; Agent 37 VM on Dec 7\)/);
    assert.match(text, /Luxor(?:'|&#x27;)s 9015a95; Daytona(?:'|&#x27;)s 954fa1b; Maritime(?:'|&#x27;)s 619307b; Buddy(?:'|&#x27;)s 5afd423; Microsandbox(?:'|&#x27;)s afdf664; Microsandbox Shared(?:'|&#x27;)s afdf664; Archil(?:'|&#x27;)s 28ac0a4; Agent 37(?:'|&#x27;)s 82affc0; Tesser(?:'|&#x27;)s f699bac; Agent 37 VM(?:'|&#x27;)s 49eb965\)/);
  });
});
