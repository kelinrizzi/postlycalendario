import { test } from "node:test";
import { strict as assert } from "node:assert";
import { withImageConfiguration } from "./image-availability";

test("missing image configuration prevents external generation", async () => {
  let calls = 0;
  const result = await withImageConfiguration(null, async () => { calls++; return "generated"; });
  assert.equal(calls, 0);
  assert.equal(result.notConfigured, true);
  assert.equal(result.imageUrl, null);
  assert.equal(typeof result.message, "string");
});

test("configured image generation proceeds normally", async () => {
  let calls = 0;
  const result = await withImageConfiguration({ configured: true }, async () => { calls++; return "generated"; });
  assert.equal(calls, 1);
  assert.equal(result.imageUrl, "generated");
  assert.equal(result.notConfigured, false);
});