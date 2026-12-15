# @hugr/mcp

Node 22 read-only stdio servers using the HuGR runtime. No service required.

```js
import {serve} from '@hugr/mcp'
import {z} from 'zod'

await serve({name:'demo',tools:[{
  name:'double', description:'Double an integer',
  input:z.strictObject({n:z.int()}),
  output:z.strictObject({value:z.int()}),
  run:({n},{signal})=>({value:n*2})
}]})
```

tools accepts inline definitions as above or operations created with
@hugr/contracts capability for TypeScript inference and non-MCP use.
Use JSON Schema compatible strict object schemas. run may be async.
Exceptions produce a generic tool error. Success returns validated
structuredContent and a JSON text copy. Each descriptor has readOnlyHint.
Options include version (default '1.0.0'), maxActive (default and max 4),
timeoutMs (whole call, default 10000, max 30000), maxBytes (JSON output,
default 20000, max 1048576). Arguments limited to 16384 JSON bytes. Pass
the signal to long-running reads. Handlers are trusted code. For a custom
transport, create(options) returns the unconnected official SDK server.
