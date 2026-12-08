import type { Metadata } from "next";

import { CostCalculator } from "@/components/seo/cost-calculator";
import { JsonLd } from "@/components/seo/json-ld";
import { Breadcrumb, link, RawData, SectionTitle, SiteFooter, SiteHeader } from "@/components/seo/page-parts";
import { Card } from "@/components/tabs";
import { costCalculatorData, costCalculatorLastModified, costCalculatorPath } from "@/lib/seo/cost-calculator";
import type { CalculatorData } from "@/lib/seo/cost-calculator";
import { caveats, disclosure, untested } from "@/lib/seo/copy";
import { comparePath, comparePages, providersPath, site } from "@/lib/seo/pages";
import { isExtraTier, providerName } from "@/lib/providers";
import { sandboxPickerPath } from "@/lib/seo/sandbox-picker";
import { openGraphImages, twitterImages } from "@/lib/seo/social";

const data = costCalculatorData();
const url = `${site}${costCalculatorPath}`;

/** Products with a measured cost on at least one machine and workload, counted as the site counts them: extra CPU tiers apart. */
const priced = [...new Set(data.cases.flatMap((c) => c.rows.filter((r) => r.per1000Usd !== null).map((r) => r.id)))];
const pricedCount = priced.filter((id) => !isExtraTier(id)).length;
const tierCount = priced.length - pricedCount;
const tierText = tierCount ? ` and ${tierCount} more CPU ${tierCount === 1 ? "tier" : "tiers"}` : "";

const title = "Sandbox cost calculator: what your agent tasks cost per month";
const description = `Enter your monthly task volume and see what ${pricedCount} cloud sandbox products${tierText} cost for it, from measured cost per 1,000 completed tasks on a real fix-and-test run and a production build, with each cost's kind (billed, metered or estimate).`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: costCalculatorPath },
  openGraph: { title, description, type: "website", siteName: "Sandbox bench", url, images: openGraphImages },
  twitter: { card: "summary_large_image", title, description, images: twitterImages },
};

/** "E2B $10.07 per 1,000 (Metered, metered, verified)": one provider in one case, in words, from the data. */
function costPhrase(d: CalculatorData, track: string, workload: string, id: string) {
  const r = d.cases.find((c) => c.track === track && c.workload === workload)?.rows.find((x) => x.id === id);
  if (!r) return null;
  if (r.per1000Text === null) return `${r.name} has no cost here (${r.noCost ?? "not measured"})`;
  return `${r.name} ${r.per1000Text} per 1,000 completed tasks (${(r.status ?? r.kind ?? "").toLowerCase()})`;
}

export default function SandboxCostCalculatorPage() {
  const heading = "Sandbox cost calculator";
  const pair = comparePages[0];
  const pairLines = data.workloads.flatMap((w) => {
    const a = costPhrase(data, "same-spec", w.id, pair.a);
    const b = costPhrase(data, "same-spec", w.id, pair.b);
    return a && b ? [{ workload: w.label, text: `${a}; ${b}.` }] : [];
  });

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        "@id": url,
        url,
        name: title,
        description,
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Any",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        dateModified: costCalculatorLastModified,
        isPartOf: { "@type": "WebSite", name: "Sandbox bench", url: `${site}/` },
        publisher: { "@type": "Organization", name: "opencoredev", url: "https://github.com/opencoredev" },
        author: { "@type": "Person", name: "Leo", alternateName: "@leodev", url: "https://leodev.cv" },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Sandbox bench", item: `${site}/` },
          { "@type": "ListItem", position: 2, name: heading, item: url },
        ],
      },
    ],
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <SiteHeader />

      <main className="mx-auto max-w-[1100px] px-m sm:px-l">
        <Breadcrumb current={heading} />
        <div className="flex flex-col gap-s pt-s pb-l">
          <h1 className="font-brand text-xl font-medium text-balance sm:text-xxl">{heading}</h1>
          <p className="max-w-[72ch] text-m text-pretty text-neutral-8">
            How much will a cloud sandbox cost for your AI agent? Enter how many tasks you complete a month. The calculator multiplies each provider&apos;s measured cost per 1,000 completed tasks by your completed tasks divided by 1,000, for {pricedCount} sandbox products{tierText} on two real workloads: a Vue fix-and-test run and a production build of Jitsi Meet. Pick the same {data.tracks.find((t) => t.id === "same-spec")?.label.replace(/^Same machine: /, "")}{" "}machine, which every provider was asked for (a row that measured something else is marked and left out of the pick), or each provider&apos;s default machine. Every figure says its kind: billed (the provider&apos;s charge), metered (the provider&apos;s usage meter at its rates) or estimate (our measured time at list price). Kinds aren&apos;t directly comparable, and an estimate is never picked as cheapest.
          </p>
          <p className="max-w-[72ch] text-s text-pretty text-neutral-7">
            {data.pilot} {data.comingLater} {disclosure}
          </p>
        </div>

        <CostCalculator data={data} />

        {pairLines.length ? (
          <section aria-labelledby="e2b-daytona" className="pt-xxl">
            <SectionTitle id="e2b-daytona">
              {providerName(pair.a)} vs {providerName(pair.b)}: cost per task
            </SectionTitle>
            <Card className="mt-l">
              <ul className="flex max-w-[80ch] list-disc flex-col gap-xs pl-m text-s text-pretty text-neutral-8">
                {pairLines.map((l) => (
                  <li key={l.workload}>
                    {l.workload}, same machine: {l.text}
                  </li>
                ))}
              </ul>
              <p className="mt-s max-w-[80ch] text-s text-pretty text-neutral-7">
                With {data.runsPerProvider} pilot runs per provider there is no certified winner. The figures are <code>whatATaskCosts</code> in{" "}
                <a className={link} href="/results.json">
                  results.json
                </a>
                . Test-by-test speed for the pair is on{" "}
                <a className={link} href={comparePath(pair.slug)}>
                  {providerName(pair.a)} vs {providerName(pair.b)}
                </a>
                .
              </p>
            </Card>
          </section>
        ) : null}

        <section aria-labelledby="how" className="pt-xxl">
          <SectionTitle id="how">How the calculator works</SectionTitle>
          <Card className="mt-l">
            <ul className="flex max-w-[80ch] list-disc flex-col gap-xs pl-m text-s text-pretty text-neutral-8">
              <li>Cost per completed task is the cost of every attempt, failed ones included, divided by the tasks that completed. Your month is that figure times your task count; it assumes your tasks look like this workload.</li>
              <li>The cheapest counted cost is the results page&apos;s own pick for that machine and workload. Each row that can&apos;t be picked says why, such as a list-price estimate, too many incomplete runs, a different machine, an extra CPU tier or spot capacity. The calculator never re-ranks providers.</li>
              <li>{data.costScope}</li>
              <li>Each sandbox runs one task from create to confirmed deletion. Keeping a sandbox open between tasks, retained snapshots, and data transfer (except Vercel Sandbox&apos;s) aren&apos;t in these figures.</li>
            </ul>
          </Card>
        </section>

        <section aria-labelledby="untested" className="pt-xxl">
          <SectionTitle id="untested">Providers we haven&apos;t tested</SectionTitle>
          <Card className="mt-l">
            <p className="max-w-[80ch] text-s text-pretty text-neutral-8">
              Sandbox providers we haven&apos;t run through the bench yet include {`${untested.slice(0, -1).join(", ")} and ${untested.at(-1) ?? ""}`}, so the calculator has no numbers for them.
            </p>
          </Card>
        </section>

        <section aria-labelledby="caveats" className="pt-xxl">
          <SectionTitle id="caveats">How to read these numbers</SectionTitle>
          <Card className="mt-l">
            <ul className="flex max-w-[80ch] list-disc flex-col gap-xs pl-m text-s text-pretty text-neutral-8">
              {caveats.slice(0, 2).map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </Card>
        </section>

        <section aria-labelledby="more" className="pt-xxl">
          <SectionTitle id="more">More results</SectionTitle>
          <Card className="mt-l">
            <ul className="flex flex-col gap-xs text-s">
              <li>
                <a className={link} href="/#task-cost">
                  What a task costs, on the full results
                </a>
              </li>
              <li>
                <a className={link} href={providersPath}>
                  Every sandbox provider we benchmark
                </a>
              </li>
              <li>
                <a className={link} href={sandboxPickerPath}>
                  Pick a sandbox by what your agent does
                </a>
              </li>
              {comparePages.map((c) => (
                <li key={c.slug}>
                  <a className={link} href={comparePath(c.slug)}>
                    {providerName(c.a)} vs {providerName(c.b)}, side by side
                  </a>
                </li>
              ))}
              <RawData />
            </ul>
          </Card>
        </section>
      </main>

      <SiteFooter label={heading} updated={costCalculatorLastModified} />
    </>
  );
}
