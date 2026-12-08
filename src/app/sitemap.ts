import type { MetadataRoute } from "next";

import { costCalculatorLastModified, costCalculatorPath } from "@/lib/seo/cost-calculator";
import { lastModified, site, sitePaths } from "@/lib/seo/pages";
import { sandboxPickerLastModified, sandboxPickerPath } from "@/lib/seo/sandbox-picker";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...sitePaths.map((path) => ({ url: `${site}${path}`, lastModified: lastModified(path), changeFrequency: "weekly" as const })),
    { url: `${site}${costCalculatorPath}`, lastModified: costCalculatorLastModified, changeFrequency: "weekly" as const },
    { url: `${site}${sandboxPickerPath}`, lastModified: sandboxPickerLastModified, changeFrequency: "weekly" as const },
  ];
}
