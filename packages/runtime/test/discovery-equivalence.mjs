// Run the same script in two production installations and compare the printed
// digests. Expand factored constraints before hashing all advertised fields.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import "tsx";

const { qualifiedTools } = await import("../src/qualified.ts");
const list = JSON.parse(JSON.stringify({
  tools: qualifiedTools.map(t => t.descriptor).sort((a,b) => a.name.localeCompare(b.name)),
}));
const bytes = Buffer.byteLength(JSON.stringify(list));
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
let factored = 0;
for (const tool of list.tools) {
  const schema = tool.outputSchema;
  if (!schema.$id?.startsWith("urn:hugr:output:sha256:")) continue;
  const { $id, ...contract } = schema;
  assert.equal($id, "urn:hugr:output:sha256:" + hash(contract));
  assert.deepEqual(Object.keys(schema.properties), ["findings"]);
  assert.equal(schema.anyOf.length, 2);
  for (const branch of schema.anyOf) {
    assert.deepEqual(branch.properties.findings, {});
    assert.ok(branch.required.includes("findings"));
    assert.equal(branch.additionalProperties, false);
    branch.properties.findings = schema.properties.findings;
  }
  delete schema.properties;
  delete schema.$id;
  factored++;
}
console.log(JSON.stringify({ tools: list.tools.length, factored, bytes, expandedSha256: hash(list) }));
