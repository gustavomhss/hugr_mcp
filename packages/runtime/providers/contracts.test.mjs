import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matches, reviews, metadataReads } from "../test/reviewed-operations.mjs";
import { providerSchemas } from "./session.mjs";

test("each catalog ID has one official contract review or an explicit local boundary", () => {
  const { tools } = JSON.parse(readFileSync(new URL("../../../catalog/inventory.json", import.meta.url), "utf8"));
  const schemas = new Map(providerSchemas().map(s => [s.id, s]));
  assert.deepEqual(reviews.map(r => r.id).sort(), tools.map(t => t.id).sort());
  for (const { id, operations, sources, note, status } of reviews) {
    const schema = schemas.get(id);
    assert.ok(schema, id);
    const local = schema.kind === "local" && !schema.modes?.some(mode => mode !== "local");
    assert.ok(["checked", "corrected", "local", "partial"].includes(status), id);
    assert.equal(status === "local", local, id);
    assert.ok(note.trim().length > 0, id);
    assert.ok(Array.isArray(operations) && Array.isArray(sources), id);
    assert.equal(operations.length > 0, !local, id);
    if (!local) assert.ok(sources.length > 0, id);
    for (const source of sources) assert.equal(new URL(source).protocol, "https:", id);
    if (metadataReads.has(id)) assert.ok(operations.includes(metadataReads.get(id)), id);
    for (const op of operations) {
      if (metadataReads.has(id) && op === metadataReads.get(id)) continue;
      assert.match(op, id.startsWith("aws-") ? /^aws [a-z0-9-]+ [a-z0-9-]+$/ : /^GET \/[^\s?#]+$/, id);
    }
  }
});

test("documented placeholders match one nonempty path segment and preserve the method and API version", () => {
  const spec = "GET /v1/charges/{charge}";
  assert(matches(spec, "GET /v1/charges/ch_1"));
  for (const path of ["POST /v1/charges/ch_1", "GET /v1/charges/", "GET /v2/charges/ch_1",
    "GET /v1/charges/ch_1/refunds", "GET /v1/customers/ch_1"]) assert(!matches(spec, path));
});
