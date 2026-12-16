// Publish the reviewed guide with the operational names, never the offline aliases.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { posix } from "node:path";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
const { tools } = JSON.parse(await read("catalog/inventory.json"));
const { questions } = JSON.parse(await read("catalog/rc-contract.json"));
const guide = await read("docs/diagnostics.md");
const providers = { aws: "AWS", cloudflare: "Cloudflare", pagerduty: "PagerDuty",
  sentry: "Sentry", stripe: "Stripe", supabase: "Supabase", vercel: "Vercel" };
assert.equal(questions.length, 108);
assert.deepEqual(questions.map(row => row.id).sort(), tools.map(row => row.id).sort());
const rows = [...guide.matchAll(/^\| \[(\w+)\]\(([^)]+)\) · `(\w+)` \| (API mode|Local only) \| ([^|]+) \|$/gm)];
assert.deepEqual(rows.map(row => row[1]).sort(), questions.map(row => row.name).sort());
const catalog = rows.map(([, name, link, field, mode, decision]) => {
  const { id } = questions.find(row => row.name === name);
  const provider = providers[id.split(/[-/]/)[0]];
  const path = posix.join("docs", link);
  assert.ok(provider && /^(docs|packages\/runtime\/providers)\/[\w/-]+\.md$/.test(path), name);
  return { provider, name, field, mode, decision: decision.replaceAll("`", ""), path };
});
console.log(JSON.stringify(catalog, null, 2));
