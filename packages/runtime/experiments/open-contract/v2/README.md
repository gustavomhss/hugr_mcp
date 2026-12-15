# Independent identity constraints in the HuGR contract SDK

Use one named tuple per uniqueness rule. This inventory journal requires a
unique event ID and a unique (site, item, revision). A different revision
may use the same site and item. An event ID cannot be reused under it.

```ts
import {define, source, z} from './sdk.js'

const text = z.string().min(1)
const entry = z.strictObject({
  event: text, site: text, item: text, revision: z.int().positive()
})
export const contract = define('warehouse/changes@1', z.strictObject({}), {
  changes: source({coverage:'history'}, entry, {
    event: ['event'],
    revision: ['site', 'item', 'revision']
  })
}, z.int(), sources => sources.changes.length)
```

Each tuple is a list of required top-level normalized field names. Bind IDs
to strings or safe integers. For nested or derived fields, decode them into
the canonical row first. No string concatenation, trimming, case conversion,
Unicode normalization or numeric coercion occurs in the index. Arrays
preserve field boundaries and scalar types. The check runs after decoding
and schema validation, before appending to the role and before reading
the next role. An invalid export aborts the entire operation. The indexes
live for one role of one request. Empty exports and reuse in other scopes
are valid.

## Migrate from the previous experiment

Replace the third argument to source. A callback such as
`row => [row.id, row.account, row.version]` specifies one compound key in
v1. If these were intended as two separate constraints, write
`{event:['id'], history:['account','version']}`. If the original semantics
really require one tuple, write `{tuple:['id','account','version']}`.
The runtime cannot infer intent. Each constraint has 1 to 16 fields and
a role has 1 to 16 constraints. Duplicated fields, redundant constraints,
unknown fields, optional fields and old callbacks are rejected.

Use sdk.ts and runtime.mjs from **this directory** together. Provider
registration and operator configuration follow the [publication guide](../README.md).
The v2 manifest includes the rules under each requirement's unique property.
Review them and approve a new digest. Migrating a published business meaning
also requires an explicit version decision. Code is local and trusted
separately. This preview does not change the production server or enable
arbitrary remote code. Historical v1 files remain for exact replay.

See the [regression and independent comparison](../../identity-trial/README.md).

## Annotate decoder results

When a decoder builds a literal union such as `'LIVE' | 'VOID'`, TypeScript
can widen a returned object property to string. Keep the schema as the
source of truth. An explicit return type such as
`(raw: unknown): z.input<typeof contract.sources.changes.row> => ...`
checks the mapping without a type assertion. The [repair example](../../identity-trial/repair.mjs)
applies this to two independent submissions.
