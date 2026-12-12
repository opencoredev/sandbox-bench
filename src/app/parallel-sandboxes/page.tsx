import type { Metadata } from "next";

import { JsonLd } from "@/components/seo/json-ld";
import { Breadcrumb, FaqList, link, RawData, SectionTitle, SiteFooter, SiteHeader } from "@/components/seo/page-parts";
import { Card } from "@/components/tabs";
import { methodologyPath } from "@/lib/seo/methodology";
import { comparePages, comparePath, providersPath, site } from "@/lib/seo/pages";
import {
  answerText,
  bigBurst,
  burstMethod,
  burstTable,
  burstyPick,
  burstyText,
  caveats,
  disclosure,
  notPublishedText,
  parallelFaqs,
  parallelLastModified,
  parallelPath,
  smallBurst,
  spacingNote,
  spreadText,
  waveSizes,
  wavesPath,
} from "@/lib/seo/parallel-sandboxes";
import type { BurstTable } from "@/lib/seo/parallel-sandboxes";
import { pauseResumePath } from "@/lib/seo/pause-resume";
import { faqJsonLd } from "@/lib/seo/provider";
import { sandboxPickerPath } from "@/lib/seo/sandbox-picker";
import { openGraphImages, twitterImages } from "@/lib/seo/social";
import { providerName } from "@/lib/providers";
import { andList } from "@/lib/regions";
import { trackIds } from "@/lib/tracks";

const url = `${site}${parallelPath}`;
const heading = `How fast can you start ${bigBurst} sandboxes in parallel?`;
const title = `Starting ${bigBurst} sandboxes at once: parallel start times for agent swarms, measured`;
const tables = trackIds.map(burstTable);
// Products, not CPU tiers, as the answer counts them.
const timedCount = new Set(tables.flatMap((t) => t.rows.filter((r) => !r.extraTier).map((r) => r.id))).size;
const description = `How long ${timedCount} cloud sandbox products took to start ${bigBurst} sandboxes at once until every one ran a command, with medians, p95s, 95% intervals and ties, plus each product's median for ${smallBurst}, on the machine tracks each ran.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: parallelPath },
  openGraph: { title, description, type: "article", siteName: "Sandbox bench", url, images: openGraphImages },
  twitter: { card: "summary_large_image", title, description, images: twitterImages },
};

const faqs = parallelFaqs();

function Provider({ name, href }: { name: string; href: string | null }) {
  return href ? (
    <a className={link} href={href}>
      {name}
    </a>
  ) : (
    <>{name}</>
  );
}

function BurstTableView({ t }: { t: BurstTable }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-s">
        <caption className="sr-only">{`${bigBurst} sandboxes at once on ${t.label}, lowest median first`}</caption>
        <thead className="text-neutral-7">
          <tr>
            <th scope="col" className="py-xxs pr-m font-normal">Rank</th>
            <th scope="col" className="py-xxs pr-m font-normal">Provider</th>
            <th scope="col" className="py-xxs pr-m font-normal">{`${bigBurst} at once, median`}</th>
            <th scope="col" className="py-xxs pr-m font-normal">p95</th>
            <th scope="col" className="py-xxs pr-m font-normal">95% interval</th>
            <th scope="col" className="py-xxs pr-m font-normal">{`${smallBurst} at once, median`}</th>
            <th scope="col" className="py-xxs pr-m font-normal">{`Bursts of ${bigBurst}`}</th>
            <th scope="col" className="py-xxs font-normal">Failed</th>
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r) => (
            <tr key={r.id} className="align-top">
              <td className="py-xxs pr-m text-neutral-7">{r.rank ?? "–"}</td>
              <th scope="row" className="py-xxs pr-m font-normal text-neutral-10">
                <Provider name={r.name} href={r.href} />
                {r.extraTier ? <span className="block text-xs text-neutral-7">extra CPU tier, not ranked</span> : null}
                {r.cpuNote ? <span className="block text-xs text-neutral-7">{r.cpuNote}</span> : null}
                {r.machineDiffers ? <span className="block text-xs text-neutral-7">machine differs</span> : null}
                {r.tiedWith.length ? <span className="block text-xs text-neutral-7">{`tied with ${andList(r.tiedWith)}`}</span> : null}
              </th>
              <td className="py-xxs pr-m text-neutral-10">{r.median}</td>
              <td className="py-xxs pr-m text-neutral-8">{r.p95}</td>
              <td className="py-xxs pr-m text-neutral-8">{r.ci}</td>
              <td className="py-xxs pr-m text-neutral-8">{r.small ?? "n/a"}</td>
              <td className="py-xxs pr-m text-neutral-8">{r.bursts}</td>
              <td className="py-xxs text-neutral-8">{r.failed}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {t.notPublished.length ? <p className="mt-s text-xs text-neutral-7">{`No published burst of ${bigBurst}: ${t.notPublished.map(notPublishedText).join("; ")}.`}</p> : null}
    </div>
  );
}

export default function ParallelSandboxesPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        "@id": url,
        url,
        headline: title,
        description,
        dateModified: parallelLastModified,
        isPartOf: { "@type": "WebSite", name: "Sandbox bench", url: `${site}/` },
        publisher: { "@type": "Organization", name: "opencoredev", url: "https://github.com/opencoredev" },
        author: { "@type": "Person", name: "Leo", alternateName: "@leodev", url: "https://leodev.cv" },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Sandbox bench", item: `${site}/` },
          { "@type": "ListItem", position: 2, name: "Parallel sandboxes", item: url },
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
        <Breadcrumb current="Parallel sandboxes" />
        <div className="flex flex-col gap-s pt-s pb-l">
          <h1 className="font-brand text-xl font-medium text-balance sm:text-xxl">{heading}</h1>
          <p className="max-w-[72ch] text-m text-pretty text-neutral-8">{answerText()}</p>
          <ul className="flex max-w-[72ch] list-disc flex-col gap-xxs pl-m text-s text-pretty text-neutral-8">
            {trackIds.map((id) => (
              <li key={id}>{burstyText(id)}</li>
            ))}
            <li>{`Two medians inside each other's 95% intervals count as tied, so a close rank can be noise.`}</li>
          </ul>
          <p className="max-w-[72ch] text-s text-pretty text-neutral-7">
            {`The times come from `}
            <a className={link} href="/results.md">
              results.md
            </a>
            {`, and the `}
            <a className={link} href={burstyPick("same-spec").chart}>
              burst charts on the full results
            </a>
            {` draw them. ${disclosure}`}
          </p>
        </div>

        <section aria-labelledby="times" className="pt-xl">
          <SectionTitle id="times">{`${bigBurst} and ${smallBurst} sandboxes at once, on both tracks`}</SectionTitle>
          {tables.map((t) => (
            <Card key={t.trackId} className="mt-l">
              <h3 className="text-m font-medium text-neutral-10">{t.label}</h3>
              <p className="mt-xxs mb-s max-w-[80ch] text-s text-pretty text-neutral-8">{spreadText(t)}</p>
              <BurstTableView t={t} />
            </Card>
          ))}
        </section>

        <section aria-labelledby="method" className="pt-xxl">
          <SectionTitle id="method">How the bursts are timed</SectionTitle>
          <Card className="mt-l">
            <p className="max-w-[80ch] text-s text-pretty text-neutral-10">{burstMethod}</p>
            <p className="mt-s max-w-[80ch] text-s text-pretty text-neutral-8">{spacingNote}</p>
            <p className="mt-s max-w-[80ch] text-s text-pretty text-neutral-8">
              {`Larger waves on each default machine${waveSizes.atOnce !== null && waveSizes.wave !== null ? `, ${waveSizes.atOnce} sandboxes at once and a wave of up to ${waveSizes.wave.toLocaleString("en-US")} with a capped number of creates in flight,` : ""} follow their own rules: read them in `}
              <a className={link} href={wavesPath}>
                the update on those waves
              </a>
              {`. The full method is on `}
              <a className={link} href={methodologyPath}>
                how we benchmark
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
                <a className={link} href={sandboxPickerPath}>
                  Which sandbox fits your agent: the sandbox picker
                </a>
              </li>
              <li>
                <a className={link} href={pauseResumePath}>
                  Which sandboxes can pause and resume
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

      <SiteFooter label="Parallel sandboxes" updated={parallelLastModified} />
    </>
  );
}
