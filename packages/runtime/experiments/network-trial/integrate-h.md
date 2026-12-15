Write only mappings.ts exporting const feeds, array of all published bindings, including near misses. Use the supplied SDK, e.g.
    import {sources,input} from './contract.js'
    import {provider,define,z} from './sdk.js'
    const c=define('example/map@1',input,sources,z.null(),()=>null)
    export const feeds=[...provider(c,'bins','read_text_file','ok',
      {other:{basis:'gross'}},(row:any):z.input<typeof sources.bins.row>=>({id:row.label,n:row.count}))]
Runtime checks normalized rows against contract, claims for selection, and identities. You own raw layout and decoding. Reject malformed wire rows, no coercion except as specified.
