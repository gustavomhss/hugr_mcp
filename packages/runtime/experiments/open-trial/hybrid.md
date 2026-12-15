Use the supplied sdk.ts. Runtime handles COMMON selection, preflight,
discovery, transport, scope, digest, row traversal, validation through
your schemas and uniqueness through your keys. Name and export contract
in contract.ts. Use JSON-schema-compatible Zod schemas (no transforms,
bigint schemas or custom types). Zod refine, strictObject etc are fine.
Use explicit parameter types under strict TypeScript. Example

    import {define,source,z} from './sdk.js'
    const text=z.string().min(1)
    export const contract=define('org/example@1',z.strictObject({}),
      {bins:source({unit:'kg'},z.strictObject({id:text,n:z.int()}),r=>[r.id])},
      z.int(),(rows,input)=>rows.bins.reduce((sum,r)=>sum+r.n,0))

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
