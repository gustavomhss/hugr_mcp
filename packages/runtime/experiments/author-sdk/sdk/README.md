# @hugr/author-preview

An experimental Node 22 read-only stdio authoring adapter. Use Zod 4 strict
objects with JSON Schema compatible properties. Example

```js
import {serve} from '@hugr/author-preview'
import {z} from 'zod'

await serve({name: 'sample', tools: [{
  name: 'triple', description: 'Multiply an integer by three',
  input: z.strictObject({n: z.int()}),
  output: z.strictObject({value: z.int()}),
  run: ({n}) => ({value: n * 3})
}]})
```

serve supports version and timeoutMs (default 10000, maximum 30000) for
the whole invocation. Descriptors include readOnlyHint and both schemas.
run receives parsed input and {signal,pages}. Return the object, sync or
async. Output is validated, capped at 20000 JSON bytes and delivered as
structuredContent and JSON text. Throw for a generic tool error, without
exception details. Host configuration and data semantics belong to the author.

Optional await pages({origin,path,headers,query,cursor,page,maxPages,retry})
performs same-origin GETs, no redirects, sharing the invocation abort signal.
Use trusted operator configuration. query is a string map, cursor is the
continuation parameter name (default 'cursor'). page is a Zod parser yielding
{items: array, next: nonempty string or null}. Returns all concatenated rows.
Set maxPages from 1 to 100. retry lists statuses eligible for one extra
attempt per page, default []. Non-success, invalid response, cursor cycle
or truncated pagination throws. Intended for small trusted bounded payloads.
No deduplication, reconciliation or credential loading.
