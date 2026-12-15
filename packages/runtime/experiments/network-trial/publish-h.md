Publish reusable declarations only, in contract.ts. Export const input (Zod schema), const sources (ordered role map) and type Rows (mutable arrays keyed by role with exact inferred row types). No behavior or mappings. Host calls define(id,input,sources,output,decide) per consumer and supplies bindings. SDK runtime handles validated input, source selection, transport, validation against your schemas and independent identities via your declarations. Use source from './sdk.js'. Example for one journal

    export const sources={bins:source({unit:'kg'},z.strictObject({id:z.string(),n:z.int()}),{event:['id']})}
    export type Rows = {[K in keyof typeof sources]:z.output<(typeof sources)[K]['row']>[]}

Use the specified role order, claims and ALL independent keys in order. Each key constraint has its own name. Use exact business types.
