# Read-only MCP interop preview

A local operator can combine existing stdio servers without installing a
HuGR SDK in any server or application. Node 22.12+. The CLI and optional
client helper are standalone bundled files. No registry, account or network
gateway required. From this directory after the workspace install,
`node build.mjs /path/to/out` creates cli.mjs and bridge.mjs.

## Operator configuration

Only the operator supplies this trusted JSON file. It runs local commands.
Never accept a model-supplied server definition or an untrusted config.
Prefer absolute paths. Named environment variables in inherit come from
the local operator environment, in addition to the SDK stdio defaults.
Avoid sharing private config or provider responses. Explicitly review
the allowed read tools. An annotation cannot enforce read-only behavior.

```json
{
  "servers": {
    "east":{"command":"node","args":["/trusted/a.mjs"],"allow":["recent"],"inherit":["API_TOKEN"]},
    "west":{"command":"node","args":["/trusted/b.mjs"],"allow":["lookup"]}
  },
  "roles":{
    "measure.v1":{"bindings":[
      {"server":"east","tool":"recent","args":{"site":{"$":"args.site"}},
       "rows":"records","cursor":"after","next":"next","maxPages":4,
       "expect":{"unit":"s"},"map":{"key":{"$":"row.id"},"ms":{"$":"row.seconds","scale":1000}}}
    ]},
    "owners.v1":{"bindings":[{"server":"west","tool":"lookup","rows":"items"}]}
  },
  "plans":{"match":{
    "description":"Match site readings with responsible owners",
    "input":{"type":"object","additionalProperties":false,"required":["site"],"properties":{"site":{"type":"string"}}},
    "steps":[
      {"id":"a","use":"measure.v1","args":{"site":{"$":"args.site"}}},
      {"id":"b","use":"owners.v1"},
      {"id":"matches","join":{"left":"a","right":"b","on":[["key","id"]],"maxPairs":5000}}
    ],
    "result":{"$":"steps.matches"}
  }}
}
```

- `node cli.mjs catalog host.json` discovers permitted tools, including
  descriptors and SHA-256 pins. Use exact name allowlists. An explicitly
  trusted server may instead use "allow":"readOnly" to select only tools
  declaring readOnlyHint true. Explicitly destructive or non-read-only
  tools are excluded. A named tool without hints needs operator review.
- `echo '{"site":"x"}' | node cli.mjs run host.json match` executes a plan.
- `node cli.mjs serve host.json` exposes the saved plans as ordinary MCP
  tools via stdio. Only plans with strict object input schemas. Same runtime
  as HuGR, 16 KiB arguments, 1 MiB result, 30 s timeout. Neither raw calls
  nor process configuration are exposed. Output has value and trace.
- `node cli.mjs pipe host.json` is local JSON lines for a trusted consumer.
  One request per line, one response per line. Options are {"catalog":true},
  {"server":"east","tool":"recent","args":{}}, {"use":"owners.v1","args":{}}
  or {"plan":"match","args":{"site":"x"}}. Returns {value,trace} or {error}.
  Use this local channel only if the caller is authorized to call all
  allowed tools with arbitrary inputs. Raw provider arguments bypass plans.

A role is a reviewed semantic contract, optionally with JSON Schema input
and output. List provider alternatives under bindings. Exactly one configured,
discovered binding must match. Specify pin to require the catalog fingerprint
at connection. Changing server configuration can select an alternative
without changing plans. No vendor equivalence is inferred from a tool name.
Optional servers may set optional:true for startup failures, recorded in
the trace. No failover after a read starts. Reconnect to refresh discovery.

Calls use structuredContent first, otherwise one JSON text block. Specify
format:"text" for a single plain text block or "json" to prefer the JSON
text copy. Errors and ambiguous blocks fail. Dotted paths use own fields,
an empty path selects the root. Templates use {"$":"args.field"} or
{"$":"steps.id.path"}. Binding maps can also access page and row.
Use equals for an exact check, enum for a string lookup, scale and divide
for exact safe integer conversion. Use expect to verify page fields per
request. A rows path selects an array. Pair next and cursor for pagination,
ending with null. Defaults 10 pages and 10000 rows, configurable maxPages
and maxRows. Join keys must be present, nonempty and type-identical.
All pairs, leftOnly and rightOnly are returned. The default is 10000 pairs.
Checks happen before any partial result is returned. Reads already made
cannot be undone. Plans run steps sequentially.

## Optional local JS interface

```js
import {open} from './bridge.mjs'
const session = await open({servers,roles})
try {
  const catalog = session.catalog // [{server,tool,descriptor,pin}]
  const op = session.operation() // optional AbortSignal
  const raw = await op.call('east','recent',{site:'x'}) // optional 4th arg format
  const normalized = await op.run('measure.v1',{site:'x'})
  const report = await op.plan(recipe,{site:'x'})
  console.log(op.trace)
} finally { await session.close() }
```

Each operation has a shared maxCalls (default 64). Timeout per call is
timeoutMs (10000), maxBytes per decoded page is 4194304. Trace records
source, tool, descriptor and result fingerprints. These allow comparison,
not proof of provenance. Keep inputs, untrusted text and outputs scoped.
The client handles trusted local servers with bounded workloads. There is
no sandbox or streaming guarantee. Schema checks do not verify the business
meaning of units, identity, window, freshness or completeness.
