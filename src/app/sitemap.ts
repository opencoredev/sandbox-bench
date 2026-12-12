import type { MetadataRoute } from "next";

import { costCalculatorLastModified, costCalculatorPath } from "@/lib/seo/cost-calculator";
import { methodologyLastModified, methodologyPath } from "@/lib/seo/methodology";
import { parallelLastModified, parallelPath } from "@/lib/seo/parallel-sandboxes";
import { pauseResumeLastModified, pauseResumePath } from "@/lib/seo/pause-resume";
import { lastModified, site, sitePaths } from "@/lib/seo/pages";
import { sandboxPickerLastModified, sandboxPickerPath } from "@/lib/seo/sandbox-picker";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...sitePaths.map((path) => ({ url: `${site}${path}`, lastModified: lastModified(path), changeFrequency: "weekly" as const })),
    { url: `${site}${costCalculatorPath}`, lastModified: costCalculatorLastModified, changeFrequency: "weekly" as const },
    { url: `${site}${sandboxPickerPath}`, lastModified: sandboxPickerLastModified, changeFrequency: "weekly" as const },
    { url: `${site}${methodologyPath}`, lastModified: methodologyLastModified, changeFrequency: "weekly" as const },
    { url: `${site}${pauseResumePath}`, lastModified: pauseResumeLastModified, changeFrequency: "weekly" as const },
    { url: `${site}${parallelPath}`, lastModified: parallelLastModified, changeFrequency: "weekly" as const },
  ];
}
