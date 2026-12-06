import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import ProviderPage from "@/app/providers/[id]/page";
import { agent37Vm, averageBilledMinutes, vmRateRatio } from "@/lib/agent37-vm";
import { formatPerThousand } from "@/lib/cost";
import { formatValue } from "@/lib/format";
import { headlineRows } from "@/lib/realistic";
import { realistic } from "@/lib/realistic-data";
import { updates } from "@/lib/updates";

const page = async (id: string) => renderToStaticMarkup(await ProviderPage({ params: Promise.resolve({ id }) }));
const run = (type: "default" | "vm") => {
  const r = agent37Vm.runs.find((x) => x.type === type);
  assert.ok(r);
  return r.tasks;
};
const post = () => {
  const u = updates.find((x) => x.slug === "agent37-vm-instance-type");
  assert.ok(u);
  return { ...u, body: u.body.join(" ") };
};
const ratio = (a: number, b: number) => (a / b).toFixed(2);

describe("Agent 37's vm instance type", () => {
  test("each cost is the whole minutes billed at that type's metered rate", () => {
    for (const type of ["default", "vm"] as const)
      for (const r of Object.values(run(type))) {
        assert.equal(r.billedMinutes.length, r.completed);
        const metered = averageBilledMinutes(r) * agent37Vm.perMinuteUsd[type];
        assert.ok(Math.abs(metered / r.usdPerCompleted - 1) < 0.01, `${type}: ${metered} vs ${r.usdPerCompleted}`);
      }
    assert.equal(vmRateRatio.toFixed(1), "2.4");
  });

  test("the update's figures match the runs and Agent 37's published default figures", () => {
    const { text, body } = post();
    const d = run("default");
    const v = run("vm");
    assert.ok(text.includes(`${ratio(d["fix-and-test"].medianWallS, v["fix-and-test"].medianWallS)} and ${ratio(d.build.medianWallS, v.build.medianWallS)} times as fast`));
    assert.ok(text.includes(`cost ${ratio(v["fix-and-test"].usdPerCompleted, d["fix-and-test"].usdPerCompleted)} and ${ratio(v.build.usdPerCompleted, d.build.usdPerCompleted)} times as much`));
    const s = (x: number) => formatValue(x, "s");
    assert.ok(body.includes(`Fix and test took ${s(v["fix-and-test"].medianWallS)} on vm against ${s(d["fix-and-test"].medianWallS)} on the default type, and Build ${s(v.build.medianWallS)} against ${s(d.build.medianWallS)}.`));
    assert.ok(body.includes(`vm cost ${formatPerThousand(v["fix-and-test"].usdPerCompleted)} against ${formatPerThousand(d["fix-and-test"].usdPerCompleted)} for Fix and test and ${formatPerThousand(v.build.usdPerCompleted)} against ${formatPerThousand(d.build.usdPerCompleted)} for Build.`));
    assert.ok(body.includes(`A vm minute costs $${agent37Vm.perMinuteUsd.vm} at this size against $${agent37Vm.perMinuteUsd.default}`));
    const published = (task: "fix-and-test" | "build") => {
      const r = headlineRows(realistic, "same-machine", task).costed.find((x) => x.provider === "agent37");
      assert.ok(r && r.medianWallS !== null);
      return `${s(r.medianWallS)} and ${formatPerThousand(r.cost.usdPerCompleted)}`;
    };
    assert.ok(body.includes(`${published("fix-and-test")} for Fix and test and ${published("build")} for Build`));
  });

  test("shows on Agent 37's page only, with both tasks, and adds no Not measured", async () => {
    const html = await page("agent37");
    assert.ok(html.includes(">vm instance type</h2>"));
    for (const cell of ["136 s", "$1.54", "230 s", "$2.16", "184 s", "$0.77", "321 s", "$1.24", "n = 5 per task and type", "Nov 30, 2026"]) assert.ok(html.includes(cell), cell);
    assert.doesNotMatch(html, /Not measured/);
    assert.ok(!(await page("tesser")).includes("vm instance type"));
  });
});
