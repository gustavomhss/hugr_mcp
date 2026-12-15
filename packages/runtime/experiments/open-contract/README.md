# Publish an independent business contract

A local TypeScript package can define a new decision and its data requirements.
The application selects the exact contract ID. Another package supplies
one or more provider bindings. The SDK and MCP transport have no list of
business domains. This is an opt-in experiment outside the published CLI.

## Write the decision

This example counts eligible bins. See the [blind trial](../open-trial/README.md)
for independent two-journal implementations and their limitations.

```ts
import {define, source, z} from './sdk.js'

export const contract = define(
  'workshop/stock@1',
  z.strictObject({minimum: z.int().nonnegative()}),
  {
    bins: source(
      {unit:'items', coverage:'all-bins'},
      z.strictObject({bin:z.string().min(1), count:z.int().nonnegative()}),
      row => [row.bin]
    )
  },
  z.strictObject({eligible:z.array(z.string())}),
  (rows, input) => ({
    eligible:rows.bins.filter(r => r.count >= input.minimum).map(r => r.bin)
  })
)
```

Use an explicit namespace, domain name and positive major version. Keep
the roles in read order. Give each role its required claims, normalized
row schema and unique key. A key array is a single tuple. Additional
independent uniqueness requirements must be checked by the author. A
check in the decision runs after all reads. Use schemas compatible with
Zod 4 JSON Schema export. Validate the full input and output.

## Bind an existing tool

```ts
import {provider} from './sdk.js'
import {contract} from './contract.js'

export const feeds = provider(
  contract, 'bins', 'read_text_file', 'inventory-v3',
  {'inventory-low-only':{coverage:'low-bins'}},
  row => ({bin:row.id, count:row.items})
)
```

A provider declares one matching profile and any similar profiles with
different claims. The operator supplies the approved tool descriptors
and source inventory. Each export contains org, snapshot, profile, a
boolean complete flag and rows. Row decoders are reviewed synchronous
code. Check raw units, shapes, revisions and enums before normalization.
Only [the supported codecs](../open-trial/TRANSPORT.md) are included.

## Install and invoke

```js
import {publish,connect} from './runtime.mjs'

// During review, archive the exact UTF-8 string and approve its digest.
const manifest = publish(contract, feeds, tools)
// At deployment, provide the previously approved digest independently.
const packages = [{contract, feeds, tools, manifestSha256: approvedDigest}]
const session = await connect(servers, {sources}, packages)
try {
  const {sources: data, answer} = await session.run(
    'workshop/stock@1', 'factory-42', 'close-17', {minimum: 4}
  )
  console.log(answer)
} finally {
  await session.close()
}
```

A source is an operator record with contract, org, snapshot, server,
profile, locator and sha256 of the exact UTF-8 export. Servers map aliases
to approved local commands, argument arrays and allowlisted tools. The
[tool map](tools.json) pins descriptors. The [example host](../open-trial/joint.mjs)
combines multiple packages with overlapping scope and disjoint contract IDs.

## Trust and limits

* Approve and pin executable dependencies separately from the manifest.
  Modules run locally with host permissions. The JSON describes schemas
  and claims. It cannot attest to JavaScript behavior, refinements or
  business correctness. Never install code from remote MCP metadata.
* The operator is responsible for truthful claims and complete inventories.
  Each role needs exactly one equivalent source. Missing or unknown profiles
  in scope and ties abort preflight. Invalid data abort the operation.
  A false source commitment cannot be detected here.
* One to sixteen ordered roles, up to 512 profiles, 100,000 operator
  entries, 10,000 rows per role and 1 MiB serialized decision.
  The low-level API also returns full normalized rows for evidence checks.
  It is not a compact response for an LLM. No automatic pagination,
  sandboxing, remote registry, account or production tool registration.
* The previous application, hybrid SDK and production runtime are unchanged.
  The wire helpers mirror the earlier experiment for this isolated test.
  A production release should share the implementation and handle multiple
  row uniqueness requirements before the next read.
