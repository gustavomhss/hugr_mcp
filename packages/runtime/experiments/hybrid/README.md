# Semantic manifest and TypeScript SDK preview

A telescope ledger returns gross and reserved thousandths. Use a local
function to subtract the two exact quantities. Leave the unit conversion,
scope, MCP access and integrity checks to the existing reader.

```ts
import { define, derive, whole } from './sdk.js'
import tools from './tools.json' with {type:'json'}

export const integration = define(tools, [{
  role:'credits', tool:'read_text_file', ids:{'QZ-91':{}},
  envelope:{org:'org',snapshot:'snapshot',profile:'profile',complete:'complete',rows:'rows'},
  fields:{team:'team',credits:derive('net','gross','reserved')},
  unitsPerCredit:1000
}], { net:([gross,reserved]) => whole(gross) - whole(reserved) })
```

The [complete example](example.ts) includes a forecast profile to reject.
See [authoring](GUIDE.md), [schema](manifest.schema.json), [transport
format](../portable/SPEC.md) and [blind trial](../hybrid-trial/README.md).
From this directory in an installed workspace, run

```sh
../../../../node_modules/.bin/tsc -p .
../../node_modules/.bin/tsx --test test.ts ../portable/test.mjs
node publish.mjs example.ts "$(mktemp -d)/package"
```

The local build writes a JSON manifest, a bundled local integration and
SHA-256 values for each. Only run it on trusted local code. Review modules,
dependencies and generated data before installation. Publishing here is
a filesystem operation with no remote registry. Plain field mappings emit
semantic-export/1. A computed field emits semantic-export/2, e.g.
`{"using":"net","inputs":[["gross"],["reserved"]]}`. Version 2 needs a
compatible implementation of each named operation. The JSON carries no
JavaScript. The SDK cannot make arbitrary transformation code portable.

## Consumer

Install a reviewed module locally. The operator separately authorizes the
manifest digest, source inventory, exact tool names and launch commands.
Supply only independently approved source locations and commitments.
Example for an already vetted module in a trusted local install

```js
import {connect} from './runtime.mjs'
import {integration} from './installed/integration.mjs'
const session = await connect(servers, integration.manifest, operatorIndex, integration.transforms)
try {
  console.log(await session.read('credits', 'array-4', 'closing-18'))
} finally {
  await session.close()
}
```

The module runs with full host privileges. Trust it separately from the
manifest. No module is fetched or loaded by the reader from remote metadata.
The build's pins file is a record of the local build. It cannot establish
third-party trust. operatorIndex.manifestSha256 covers the exact UTF-8 string.
The runtime verifies the descriptor, source bytes, scope, profile and completeness
before computing fields. It supplies copies of the mapped inputs to each
synchronous callback and validates the result through the ordinary path.
A missing transform or any rejected field aborts the read. No fallback.

Limits include one row at a time, explicit read-only approval, two business
contracts, supported transport codecs and no protection against false
attestations or untrusted code execution. No production tool registration.
