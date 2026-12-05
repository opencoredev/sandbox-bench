import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { GET } from "@/app/llms.txt/route";
import { sitePaths, updatePath, updatesPath } from "@/lib/seo/pages";
import { updates } from "@/lib/updates";

describe("llms.txt", () => {
  test("lists the updates index and every update page, newest first", async () => {
    const text = await GET().text();
    assert.ok(text.includes(`](${updatesPath})`));
    const at = updates.map((u) => text.indexOf(`](${updatePath(u.slug)})`));
    assert.ok(at.every((i) => i > 0));
    assert.deepEqual(at, [...at].sort((a, b) => a - b));
  });

  test("links every page in the sitemap", async () => {
    const text = await GET().text();
    assert.deepEqual(sitePaths.filter((path) => path !== "/" && !text.includes(`](${path})`)), []);
  });
});
