import type { Metadata } from "next";

import { JsonLd } from "@/components/seo/json-ld";
import { Breadcrumb, FaqList, link, RawData, SectionTitle, SiteFooter, SiteHeader } from "@/components/seo/page-parts";
import { Card } from "@/components/tabs";
import { costCalculatorPath } from "@/lib/seo/cost-calculator";
import {
  attemptsText,
  burstRuns,
  caveats,
  coldAttempts,
  coldLeaderText,
  coldStartTable,
  commonSize,
  disclosure,
  harnessUrl,
  machineDiffersNames,
  methodologyFaqs,
  methodologyLastModified,
  methodologyPath,
  testGroups,
  workloadAttempts,
} from "@/lib/seo/methodology";
import type { ColdTable } from "@/lib/seo/methodology";
import { comparePages, comparePath, providersPath, site } from "@/lib/seo/pages";
import { faqJsonLd } from "@/lib/seo/provider";
import { sandboxPickerPath } from "@/lib/seo/sandbox-picker";
import { openGraphImages, twitterImages } from "@/lib/seo/social";
import { providerName } from "@/lib/providers";
import { andList } from "@/lib/regions";
import { trackIds, trackInfo } from "@/lib/tracks";

const url = `${site}${methodologyPath}`;
const heading = "How we benchmark cloud sandboxes";
const title = "How we benchmark cloud sandboxes: cold start method, runs and ties";
const cold = attemptsText(coldAttempts);
const description = `How Sandbox bench times cold start (create() until a first command runs, ${cold} attempts per provider), compares sandboxes on the same ${commonSize} machine and on defaults, counts failures and calls ties.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: methodologyPath },
  openGraph: { title, description, type: "article", siteName: "Sandbox bench", url, images: openGraphImages },
  twitter: { card: "summary_large_image", title, description, images: twitterImages },
};

const tables = trackIds.map(coldStartTable);
const faqs = methodologyFaqs();
const differs = machineDiffersNames();

const intro = `We time a sandbox's cold start from the create() call until a first command runs inside it, ${cold} times per provider on each machine track, from one server in Florida, US, and publish the median, p95 and 95% confidence interval.`;

const timingSteps = [
  "The clock starts when the bench server calls create() and stops when a first command, a bare true, has run inside the new sandbox. That is the provider's own time, including the round trip from Florida, US, to its API.",
  "Our SDK's own setup after create() is never part of cold start; it is timed separately and shown on the full results.",
  "Cold start is the first test in every sandbox's run, before anything else touches the sandbox. No warmup runs and no outliers are thrown away.",
  `Each provider gets ${cold} cold starts on each track. A failed or timed-out start counts against the provider, including one whose cause we couldn't confirm; a failure we classified as our own, or as caused by our account's limits, is set aside. The median, p95 and confidence interval come from the starts that succeeded.`,
  "The harness records the CPU and memory seen inside each sandbox, so a provider that ran a different machine from the one asked for is marked as machine differs.",
];

const yourOwn = [
  "Time until a command runs inside the sandbox, not until create() returns: a returned call doesn't show the sandbox can run anything yet.",
  "Call every provider from the same place and say where it is. Distance to each provider's API is part of every call, which is why this bench also repeats its network-sensitive tests from Frankfurt, Germany.",
  "Ask every provider for the same machine size, then check inside the sandbox what you got.",
  "Take many samples per provider and report the median and p95, not the mean: a few slow starts move a mean a long way.",
  "Treat close results as ties. Here, two medians inside each other's 95% intervals count as tied.",
  "Count every provider-side failure and timeout, set aside only failures you can trace to your own code or account limits and say so, skip warmups and don't drop outliers.",
  "Publish the raw numbers and the code, so others can check them.",
];

function ColdTableView({ t }: { t: ColdTable }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-s">
        <caption className="sr-only">{`Cold start on ${t.label}, lowest median first`}</caption>
        <thead className="text-neutral-7">
          <tr>
            <th scope="col" className="py-xxs pr-m font-normal">Rank</th>
            <th scope="col" className="py-xxs pr-m font-normal">Provider</th>
            <th scope="col" className="py-xxs pr-m font-normal">Median</th>
            <th scope="col" className="py-xxs pr-m font-normal">p95</th>
            <th scope="col" className="py-xxs pr-m font-normal">95% interval</th>
            <th scope="col" className="py-xxs pr-m font-normal">Attempts</th>
            <th scope="col" className="py-xxs font-normal">Failed</th>
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r, i) => (
            <tr key={r.id} className="align-top">
              <td className="py-xxs pr-m text-neutral-7">{i + 1}</td>
              <th scope="row" className="py-xxs pr-m font-normal text-neutral-10">
                {r.href ? (
                  <a className={link} href={r.href}>
                    {r.name}
                  </a>
                ) : (
                  r.name
                )}
                {r.machineDiffers ? <span className="block text-xs text-neutral-7">machine differs</span> : null}
                {r.tiedWith.length ? <span className="block text-xs text-neutral-7">{`tied with ${andList(r.tiedWith)}`}</span> : null}
              </th>
              <td className="py-xxs pr-m text-neutral-10">{r.median}</td>
              <td className="py-xxs pr-m text-neutral-8">{r.p95}</td>
              <td className="py-xxs pr-m text-neutral-8">{r.ci}</td>
              <td className="py-xxs pr-m text-neutral-8">{r.attempts}</td>
              <td className="py-xxs text-neutral-8">{r.failed}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {t.notRanked.length ? <p className="mt-s text-xs text-neutral-7">{`Not ranked: ${t.notRanked.map((n) => `${n.name} (${n.why})`).join("; ")}.`}</p> : null}
    </div>
  );
}

export default function MethodologyPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        "@id": url,
        url,
        headline: title,
        description,
        dateModified: methodologyLastModified,
        isPartOf: { "@type": "WebSite", name: "Sandbox bench", url: `${site}/` },
        publisher: { "@type": "Organization", name: "opencoredev", url: "https://github.com/opencoredev" },
        author: { "@type": "Person", name: "Leo", alternateName: "@leodev", url: "https://leodev.cv" },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Sandbox bench", item: `${site}/` },
          { "@type": "ListItem", position: 2, name: "Methodology", item: url },
        ],
      },
      { ...faqJsonLd(faqs), "@id": `${url}#faq` },
    ],
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <SiteHeader />

      <main className="mx-auto max-w-[1100px] px-m sm:px-l">
        <Breadcrumb current="Methodology" />
        <div className="flex flex-col gap-s pt-s pb-l">
          <h1 className="font-brand text-xl font-medium text-balance sm:text-xxl">{heading}</h1>
          <p className="max-w-[72ch] text-m text-pretty text-neutral-8">{intro}</p>
          <ul className="flex max-w-[72ch] list-disc flex-col gap-xxs pl-m text-s text-pretty text-neutral-8">
            {tables.map((t) => (
              <li key={t.trackId}>{coldLeaderText(t)}</li>
            ))}
            <li>{`Two medians inside each other's 95% intervals count as tied, so a close rank can be noise.`}</li>
          </ul>
          <p className="max-w-[72ch] text-s text-pretty text-neutral-7">
            {`This page explains the method in one place; the numbers live on the `}
            <a className={link} href="/">
              full results
            </a>
            {` and in `}
            <a className={link} href="/results.md">
              results.md
            </a>
            {`, and the code that collects them is the open `}
            <a className={link} href={harnessUrl}>
              benchmark harness
            </a>
            {`. ${disclosure}`}
          </p>
        </div>

        <section aria-labelledby="cold-start" className="pt-xl">
          <SectionTitle id="cold-start">How do we time a cold start?</SectionTitle>
          <Card className="mt-l">
            <p className="max-w-[80ch] text-s text-pretty text-neutral-10">From the create() call until a first command runs inside the new sandbox, measured from the bench server.</p>
            <ol className="mt-s flex max-w-[80ch] list-decimal flex-col gap-xs pl-m text-s text-pretty text-neutral-8">
              {timingSteps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </Card>
        </section>

        <section aria-labelledby="yourself" className="pt-xxl">
          <SectionTitle id="yourself">How to benchmark sandbox cold start time yourself</SectionTitle>
          <Card className="mt-l">
            <p className="max-w-[80ch] text-s text-pretty text-neutral-10">Fix the start and end points, the caller location and the machine size, then take many samples and keep every failure.</p>
            <ul className="mt-s flex max-w-[80ch] list-disc flex-col gap-xs pl-m text-s text-pretty text-neutral-8">
              {yourOwn.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <p className="mt-s max-w-[80ch] text-s text-pretty text-neutral-7">
              {`Our harness does all of this through Sandbox SDK, which calls each provider's official SDK or API; its `}
              <a className={link} href={harnessUrl}>
                README
              </a>
              {` lists every flag, and `}
              <a className={link} href="https://sandbox-sdk.app">
                sandbox-sdk.app
              </a>
              {` documents the SDK.`}
            </p>
          </Card>
        </section>

        <section aria-labelledby="cold-results" className="pt-xxl">
          <SectionTitle id="cold-results">Cold start results on both tracks</SectionTitle>
          {tables.map((t) => (
            <Card key={t.trackId} className="mt-l">
              <h3 className="text-m font-medium text-neutral-10">{t.label}</h3>
              <p className="mt-xxs mb-s max-w-[80ch] text-s text-pretty text-neutral-8">{coldLeaderText(t)}</p>
              <ColdTableView t={t} />
            </Card>
          ))}
        </section>

        <section aria-labelledby="tracks" className="pt-xxl">
          <SectionTitle id="tracks">How do we compare sandboxes on the same machine size?</SectionTitle>
          <Card className="mt-l">
            <p className="max-w-[80ch] text-s text-pretty text-neutral-10">The main suite runs on two tracks: one machine size for everyone, and each provider&apos;s default.</p>
            <ul className="mt-s flex max-w-[80ch] list-disc flex-col gap-xs pl-m text-s text-pretty text-neutral-8">
              <li>{`${trackInfo["same-spec"].tab}: ${trackInfo["same-spec"].description} It is the fair comparison and the track the results page opens on.${differs.length ? ` ${andList(differs)} ran ${differs.length === 1 ? "its" : "their"} nearest size and ${differs.length === 1 ? "is" : "are"} marked machine differs.` : ""}`}</li>
              <li>{`${trackInfo.default.tab}: ${trackInfo.default.description} It shows what you get without choosing a size.`}</li>
            </ul>
          </Card>
        </section>

        <section aria-labelledby="runs" className="pt-xxl">
          <SectionTitle id="runs">How many runs, and when is a result a tie?</SectionTitle>
          <Card className="mt-l">
            <p className="max-w-[80ch] text-s text-pretty text-neutral-10">{`The main suite aims for ${coldAttempts.most} attempts per provider on quick tests such as cold start, ${workloadAttempts.most} on agent and snapshot tests, and ${burstRuns.most} bursts of each size. Some providers have fewer on a test, for example where a stuck sandbox left its later tests unrun; every table shows its attempt count.`}</p>
            <ul className="mt-s flex max-w-[80ch] list-disc flex-col gap-xs pl-m text-s text-pretty text-neutral-8">
              <li>Each main-suite result is a median with its p95 and a 95% confidence interval, bootstrapped from the successful samples.</li>
              <li>Two medians inside each other&apos;s 95% intervals count as tied, so a close rank can be noise.</li>
              <li>In the main suite, a burst size (10 or 25 at once) is published only when all of its bursts finished, each timed until every sandbox in it runs a command. The larger waves on the full results follow their own rules, given beside each chart.</li>
              <li>Ranks compare each provider on the CPU tier a new account gets; cheaper or spot tiers are compared on the results page.</li>
            </ul>
          </Card>
        </section>

        <section aria-labelledby="tests" className="pt-xxl">
          <SectionTitle id="tests">What else does the benchmark measure?</SectionTitle>
          <Card className="mt-l">
            <p className="max-w-[80ch] text-s text-pretty text-neutral-10">{`Cold start is one of ${testGroups().reduce((n, g) => n + g.labels.length, 0)} tests in the main suite; the full results add real agent tasks, cost per task and more.`}</p>
            <ul className="mt-s flex max-w-[80ch] flex-col gap-xs text-s text-pretty text-neutral-8">
              {testGroups().map((g) => (
                <li key={g.title}>
                  <span className="text-neutral-10">{`${g.title}: `}</span>
                  {g.labels.join(", ")}
                </li>
              ))}
            </ul>
            <p className="mt-s max-w-[80ch] text-s text-pretty text-neutral-7">
              {`To weigh cost at your own volume, use the `}
              <a className={link} href={costCalculatorPath}>
                sandbox cost calculator
              </a>
              {`; to see which provider leads each job an agent does, use the `}
              <a className={link} href={sandboxPickerPath}>
                sandbox picker
              </a>
              {`.`}
            </p>
          </Card>
        </section>

        <section aria-labelledby="caveats" className="pt-xxl">
          <SectionTitle id="caveats">What could bias the numbers</SectionTitle>
          <Card className="mt-l">
            <ul className="flex max-w-[80ch] list-disc flex-col gap-xs pl-m text-s text-pretty text-neutral-8">
              {caveats.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </Card>
        </section>

        <section aria-labelledby="faq" className="pt-xxl">
          <SectionTitle id="faq">Frequently asked questions</SectionTitle>
          <Card className="mt-l">
            <FaqList faqs={faqs} />
          </Card>
        </section>

        <section aria-labelledby="more" className="pt-xxl">
          <SectionTitle id="more">More results</SectionTitle>
          <Card className="mt-l">
            <ul className="flex flex-col gap-xs text-s">
              <li>
                <a className={link} href="/#method">
                  Method notes on the full results, run by run
                </a>
              </li>
              <li>
                <a className={link} href={providersPath}>
                  Every sandbox provider we benchmark
                </a>
              </li>
              {comparePages.map((c) => (
                <li key={c.slug}>
                  <a className={link} href={comparePath(c.slug)}>
                    {`${providerName(c.a)} vs ${providerName(c.b)}, side by side`}
                  </a>
                </li>
              ))}
              <RawData />
            </ul>
          </Card>
        </section>
      </main>

      <SiteFooter label="Methodology" updated={methodologyLastModified} />
    </>
  );
}
