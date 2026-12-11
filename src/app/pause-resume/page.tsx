import type { Metadata } from "next";

import { JsonLd } from "@/components/seo/json-ld";
import { Breadcrumb, FaqList, link, RawData, SectionTitle, SiteFooter, SiteHeader } from "@/components/seo/page-parts";
import { Card } from "@/components/tabs";
import { methodologyPath } from "@/lib/seo/methodology";
import { comparePages, comparePath, providersPath, site } from "@/lib/seo/pages";
import {
  answerText,
  caveats,
  checkMethod,
  disclosure,
  holdSeconds,
  pairedNote,
  pauseResumeFaqs,
  pauseResumeLastModified,
  pauseResumePath,
  pauseTable,
  revivalPick,
  revivalText,
  servingDefinition,
  survivalRows,
  totalLeaderText,
} from "@/lib/seo/pause-resume";
import type { PauseTable } from "@/lib/seo/pause-resume";
import { faqJsonLd } from "@/lib/seo/provider";
import { sandboxPickerPath } from "@/lib/seo/sandbox-picker";
import { openGraphImages, twitterImages } from "@/lib/seo/social";
import { isExtraTier, providerName } from "@/lib/providers";
import { andList } from "@/lib/regions";
import { trackIds } from "@/lib/tracks";

const url = `${site}${pauseResumePath}`;
const heading = "Which cloud sandboxes can pause and resume an AI agent?";
const title = "Sandbox pause and resume: which keep an agent's memory, measured";
const tables = trackIds.map(pauseTable);
const survival = survivalRows();
// Products, not CPU tiers, as the intro counts them.
const timedCount = new Set(tables.flatMap((t) => t.rows.filter((r) => !isExtraTier(r.id)).map((r) => r.id))).size;
const description = `Pause and resume times for ${timedCount} cloud sandbox products on two machine tracks, the fastest resume, and which kept memory and running processes through a ${holdSeconds}-second pause.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: pauseResumePath },
  openGraph: { title, description, type: "article", siteName: "Sandbox bench", url, images: openGraphImages },
  twitter: { card: "summary_large_image", title, description, images: twitterImages },
};

const faqs = pauseResumeFaqs();

function Provider({ name, href }: { name: string; href: string | null }) {
  return href ? (
    <a className={link} href={href}>
      {name}
    </a>
  ) : (
    <>{name}</>
  );
}

function PauseTableView({ t }: { t: PauseTable }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-s">
        <caption className="sr-only">{`Pause and resume on ${t.label}, lowest median first`}</caption>
        <thead className="text-neutral-7">
          <tr>
            <th scope="col" className="py-xxs pr-m font-normal">Rank</th>
            <th scope="col" className="py-xxs pr-m font-normal">Provider</th>
            <th scope="col" className="py-xxs pr-m font-normal">Pause</th>
            <th scope="col" className="py-xxs pr-m font-normal">Resume</th>
            <th scope="col" className="py-xxs pr-m font-normal">Both, median</th>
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
                <Provider name={r.name} href={r.href} />
                {r.machineDiffers ? <span className="block text-xs text-neutral-7">machine differs</span> : null}
                {r.tiedWith.length ? <span className="block text-xs text-neutral-7">{`tied with ${andList(r.tiedWith)}`}</span> : null}
              </th>
              <td className="py-xxs pr-m text-neutral-8">{r.pause ?? "n/a"}</td>
              <td className="py-xxs pr-m text-neutral-8">{r.resume ?? "n/a"}</td>
              <td className="py-xxs pr-m text-neutral-10">{r.median}</td>
              <td className="py-xxs pr-m text-neutral-8">{r.p95}</td>
              <td className="py-xxs pr-m text-neutral-8">{r.ci}</td>
              <td className="py-xxs pr-m text-neutral-8">{r.attempts}</td>
              <td className="py-xxs text-neutral-8">{r.failed}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-s text-xs text-neutral-7">{pairedNote}</p>
      {t.notTimed.length ? <p className="mt-xxs text-xs text-neutral-7">{`Not timed: ${t.notTimed.map((n) => `${n.name} (${n.why.replace(/\.$/, "")})`).join("; ")}.`}</p> : null}
    </div>
  );
}

export default function PauseResumePage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        "@id": url,
        url,
        headline: title,
        description,
        dateModified: pauseResumeLastModified,
        isPartOf: { "@type": "WebSite", name: "Sandbox bench", url: `${site}/` },
        publisher: { "@type": "Organization", name: "opencoredev", url: "https://github.com/opencoredev" },
        author: { "@type": "Person", name: "Leo", alternateName: "@leodev", url: "https://leodev.cv" },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Sandbox bench", item: `${site}/` },
          { "@type": "ListItem", position: 2, name: "Pause and resume", item: url },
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
        <Breadcrumb current="Pause and resume" />
        <div className="flex flex-col gap-s pt-s pb-l">
          <h1 className="font-brand text-xl font-medium text-balance sm:text-xxl">{heading}</h1>
          <p className="max-w-[72ch] text-m text-pretty text-neutral-8">{answerText()}</p>
          <ul className="flex max-w-[72ch] list-disc flex-col gap-xxs pl-m text-s text-pretty text-neutral-8">
            {trackIds.map((id) => (
              <li key={id}>{revivalText(id)}</li>
            ))}
            <li>{`Two medians inside each other's 95% intervals count as tied, so a close rank can be noise.`}</li>
          </ul>
          <p className="max-w-[72ch] text-s text-pretty text-neutral-7">
            {`The times come from `}
            <a className={link} href="/results.md">
              results.md
            </a>
            {`, and the `}
            <a className={link} href={revivalPick("same-spec").chart}>
              pause and resume charts on the full results
            </a>
            {` show them per part. ${disclosure}`}
          </p>
        </div>

        <section aria-labelledby="times" className="pt-xl">
          <SectionTitle id="times">Pause and resume times on both tracks</SectionTitle>
          {tables.map((t) => (
            <Card key={t.trackId} className="mt-l">
              <h3 className="text-m font-medium text-neutral-10">{t.label}</h3>
              <p className="mt-xxs mb-s max-w-[80ch] text-s text-pretty text-neutral-8">{totalLeaderText(t)}</p>
              <PauseTableView t={t} />
            </Card>
          ))}
        </section>

        <section aria-labelledby="survives" className="pt-xxl">
          <SectionTitle id="survives">{`What survives a ${holdSeconds}-second pause`}</SectionTitle>
          <Card className="mt-l">
            <p className="max-w-[80ch] text-s text-pretty text-neutral-10">A fast resume only helps an agent if its running work is still there. This check pauses the sandboxes below and looks at what came back.</p>
            <p className="mt-s max-w-[80ch] text-s text-pretty text-neutral-8">{checkMethod}</p>
            <div className="mt-s overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-s">
                <caption className="sr-only">{`What survived a ${holdSeconds}-second pause, by provider`}</caption>
                <thead className="text-neutral-7">
                  <tr>
                    <th scope="col" className="py-xxs pr-m font-normal">Provider</th>
                    <th scope="col" className="py-xxs pr-m font-normal">{`After a ${holdSeconds} s pause`}</th>
                    <th scope="col" className="py-xxs font-normal">Serving again</th>
                  </tr>
                </thead>
                <tbody>
                  {survival.rows.map((r) => (
                    <tr key={r.id} className="align-top">
                      <th scope="row" className="py-xxs pr-m font-normal text-neutral-10">
                        <Provider name={r.name} href={r.href} />
                        {r.machine ? <span className="block text-xs text-neutral-7">{`ran ${r.machine}`}</span> : null}
                      </th>
                      <td className="py-xxs pr-m text-neutral-8">{r.verdict}</td>
                      <td className="py-xxs text-neutral-8">{r.serving ?? "n/a"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-s text-xs text-neutral-7">{servingDefinition}</p>
            {survival.notRun.length ? <p className="mt-s text-xs text-neutral-7">{`Not in this check: ${survival.notRun.map((n) => `${n.name} (${n.why})`).join("; ")}.`}</p> : null}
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
                <a className={link} href={sandboxPickerPath}>
                  Which sandbox fits your agent: the sandbox picker
                </a>
              </li>
              <li>
                <a className={link} href={methodologyPath}>
                  How we benchmark: method, runs and ties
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

      <SiteFooter label="Pause and resume" updated={pauseResumeLastModified} />
    </>
  );
}
