import type { Metadata } from "next";

import { JsonLd } from "@/components/seo/json-ld";
import { Breadcrumb, link, RawData, SectionTitle, SiteFooter, SiteHeader } from "@/components/seo/page-parts";
import { SandboxPicker } from "@/components/seo/sandbox-picker";
import { Card } from "@/components/tabs";
import { caveats, disclosure, untested } from "@/lib/seo/copy";
import { costCalculatorPath } from "@/lib/seo/cost-calculator";
import { comparePages, comparePath, providersPath, site } from "@/lib/seo/pages";
import { methodologyPath } from "@/lib/seo/methodology";
import { sandboxPickerData, sandboxPickerLastModified, sandboxPickerPath } from "@/lib/seo/sandbox-picker";
import type { PickerCard } from "@/lib/seo/sandbox-picker";
import { providerName } from "@/lib/providers";
import { openGraphImages, twitterImages } from "@/lib/seo/social";

const data = sandboxPickerData();
const url = `${site}${sandboxPickerPath}`;
const sameMachine = data.cards["same-spec"];
const leaders = new Set(sameMachine.flatMap((c) => (c.pick ? [c.pick.id] : [])));
/** Leaders that ran their nearest size on the same-machine track rather than 4 vCPU, 8 GiB. */
const otherSize = [...new Set(sameMachine.flatMap((c) => (c.pick?.machine ? [c.pick.name] : [])))];
const otherSizeText = otherSize.length ? ` (${otherSize.join(" and ")} ran ${otherSize.length === 1 ? "its" : "their"} nearest size there, as each card says)` : "";
const needCount = data.needs.length;

const title = "Sandbox picker: how to choose a cloud sandbox for your AI agent";
const description = `Tick what your AI agent needs (cold start, many sandboxes at once, long CPU runs, tool loops, builds, pause and resume, snapshots or cost per task) and see which tested cloud sandbox leads each measure in this benchmark, with ties, caveats and the chart behind every pick.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: sandboxPickerPath },
  openGraph: { title, description, type: "website", siteName: "Sandbox bench", url, images: openGraphImages },
  twitter: { card: "summary_large_image", title, description, images: twitterImages },
};

const pickText = (c: PickerCard | undefined) => {
  if (!c?.pick) return "No eligible result";
  const extra = [c.pick.note, c.pick.machine, c.pick.caveat, c.tiedWith.length ? `tied with ${c.tiedWith.map((t) => t.name).join(", ")}` : null].filter((x) => x !== null);
  return `${c.pick.name} (${[c.pick.display, ...extra].join("; ")})${c.onlyOn ? `, ${c.onlyOn.charAt(0).toLowerCase()}${c.onlyOn.slice(1, -1)}` : ""}`;
};

export default function SandboxPickerPage() {
  const heading = "Sandbox picker";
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
        dateModified: sandboxPickerLastModified,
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
          <h1 className="font-brand text-xl font-medium text-balance sm:text-xxl">{heading}: choose a cloud sandbox for your AI agent</h1>
          <p className="max-w-[72ch] text-m text-pretty text-neutral-8">
            {`How do you choose a cloud sandbox for an AI agent? Start from what your agent spends its time on: waiting for a fresh sandbox, starting many at once, keeping the CPU busy for minutes, making hundreds of small tool calls, running builds, sleeping between steps, starting from a prepared snapshot, or keeping cost per task low. No single provider leads every one of these here: on the same-machine track, ${leaders.size} different providers lead the ${needCount} use cases${otherSizeText}. Tick the ones that matter for your agent and the picker shows the benchmark's own pick for each, with any ties, the measure behind it, the next provider and where the pick ranks lowest elsewhere.`}
          </p>
          <p className="max-w-[72ch] text-s text-pretty text-neutral-7">
            These are the same picks as Best for on the{" "}
            <a className={link} href="/#best-for">
              full results
            </a>{" "}
            and in{" "}
            <a className={link} href="/use-cases.json">
              use-cases.json
            </a>
            , recomputed each time the data changes. The picker only shows and hides them; it never ranks providers itself. {disclosure}
          </p>
        </div>

        <SandboxPicker data={data} />

        <section aria-labelledby="all-picks" className="pt-xxl">
          <SectionTitle id="all-picks">Every pick on both machines</SectionTitle>
          <Card className="mt-l">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-s">
                <caption className="sr-only">The provider that leads each use case, on the same machine and on each provider&apos;s default machine</caption>
                <thead className="text-neutral-7">
                  <tr>
                    <th scope="col" className="py-xxs pr-m font-normal">Use case</th>
                    <th scope="col" className="py-xxs pr-m font-normal">{data.tracks[0]?.label}</th>
                    <th scope="col" className="py-xxs pr-m font-normal">{data.tracks[1]?.label}</th>
                    <th scope="col" className="py-xxs font-normal">Measured</th>
                  </tr>
                </thead>
                <tbody>
                  {data.needs.map((n) => (
                    <tr key={n.id} className="align-top">
                      <th scope="row" className="py-xs pr-m font-normal text-neutral-10">
                        {n.title}
                        <span className="block text-xs text-neutral-7">{n.forWhat}</span>
                      </th>
                      {data.tracks.map((t) => (
                        <td key={t.id} className="py-xs pr-m text-neutral-8">
                          {pickText(data.cards[t.id].find((c) => c.id === n.id))}
                        </td>
                      ))}
                      <td className="py-xs text-neutral-8">{sameMachine.find((c) => c.id === n.id)?.measure}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </section>

        <section aria-labelledby="how" className="pt-xxl">
          <SectionTitle id="how">How the picks are made</SectionTitle>
          <Card className="mt-l">
            <ul className="flex max-w-[80ch] list-disc flex-col gap-xs pl-m text-s text-pretty text-neutral-8">
              <li>Each pick is the best reading on one measure, among providers on the CPU tier a new account gets: a median time, a sustained CPU rate, or for cost the cost of every attempt divided by the tasks that completed. Cheaper or spot tiers are compared on the results page instead.</li>
              <li>
                {`Where both readings have a 95% interval, medians inside each other's intervals tie, as on every page (see `}
                <a className={link} href={methodologyPath}>
                  how we benchmark
                </a>
                {`). Otherwise only equal printed values tie, which covers real tasks, resume, sustained CPU and cost.`}
              </li>
              <li>A real task pick allows at most one incomplete run. The cheapest pick also needs a cost from the provider&apos;s own bill or usage meter, so list-price estimates are never picked, and on the same-machine track it needs the 4 vCPU, 8 GiB machine the track asks for. Billed, metered and estimated costs aren&apos;t directly comparable, so each cost says its kind.</li>
              <li>A provider whose machine differed from the track&apos;s is named on its card with the size it ran. No provider paid for or chose a pick.</li>
              <li>
                To weigh cost at your own volume, use the{" "}
                <a className={link} href={costCalculatorPath}>
                  sandbox cost calculator
                </a>
                .
              </li>
            </ul>
          </Card>
        </section>

        <section aria-labelledby="untested" className="pt-xxl">
          <SectionTitle id="untested">Providers we haven&apos;t tested</SectionTitle>
          <Card className="mt-l">
            <p className="max-w-[80ch] text-s text-pretty text-neutral-8">
              Sandbox providers we haven&apos;t run through the bench yet include {`${untested.slice(0, -1).join(", ")} and ${untested.at(-1) ?? ""}`}, so the picker can&apos;t pick them and has no numbers for them.
            </p>
          </Card>
        </section>

        <section aria-labelledby="caveats" className="pt-xxl">
          <SectionTitle id="caveats">How to read these numbers</SectionTitle>
          <Card className="mt-l">
            <ul className="flex max-w-[80ch] list-disc flex-col gap-xs pl-m text-s text-pretty text-neutral-8">
              {caveats.map((c) => (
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
                <a className={link} href="/#best-for">
                  Best for, on the full results
                </a>
              </li>
              <li>
                <a className={link} href={providersPath}>
                  Every sandbox provider we benchmark
                </a>
              </li>
              <li>
                <a className={link} href={costCalculatorPath}>
                  Sandbox cost calculator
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

      <SiteFooter label={heading} updated={sandboxPickerLastModified} />
    </>
  );
}
