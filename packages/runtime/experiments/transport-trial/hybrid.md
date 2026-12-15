Use the supplied sdk.ts. Runtime handles COMMON selection, preflight,
discovery, transport, scope, digest, row traversal, validation through
your schemas and uniqueness through your keys. Name and export contract
in contract.ts. Use JSON-schema-compatible Zod schemas (no transforms,
bigint schemas or custom types). Zod refine, strictObject etc are fine.
Use explicit parameter types under strict TypeScript. Example

    import {define,source,z} from './sdk.js'
    const text=z.string().min(1)
    export const contract=define('org/example@1',z.strictObject({}),
      {bins:source({unit:'kg'},z.strictObject({id:text,n:z.int()}),{event:['id']})},
      z.int(),(rows,input)=>rows.bins.reduce((sum,r)=>sum+r.n,0))

The third argument of source is a nonempty map of INDEPENDENT named
unique constraints on normalized required top-level string/integer fields.
For example {event:['eid'],history:['account','item','revision']} checks
each event AND each (account,item,revision). Never join fields into strings.
Every named tuple is unique within that role for this read. Use all exact
constraints from the spec. The runtime checks before reading the next role.

In feeds.ts (or extra.ts for later maintainers) name and export feeds,
an array using provider. Declare a good profile and a map of decoy ids
to claim differences per role. Include every published profile.
Use the business specification for claims and roles in exact order.

    import {contract} from './contract.js'
    import {provider} from './sdk.js'
    export const feeds=[...provider(contract,'bins','read_text_file','ok',
      {other:{unit:'lb'}},row=>({id:row.label,n:row.count}))]

Raw decoder input is any. Throw on invalid data. Use only sdk, zod and
Node builtins. The operator supplies tools.json and assembles the feeds.

When returning literal unions or tuples, give the decoder an explicit return
type such as (raw: unknown): z.input<typeof contract.sources.bins.row> => ...
to keep TypeScript from widening properties.
