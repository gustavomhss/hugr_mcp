# @hugr/http

Standalone JSON GETs for trusted provider origins. Create a client per operation.

```js
import {client} from '@hugr/http'
const api = client({origin,headers,signal,timeoutMs:2500,maxReads:12,retry:[429,503]})
const result = await api.pages('/v1/logs',{query:{region},cursor:'after',maxPages:5,
  parse:(json,headers)=>({items:json.rows,next:json.after})})
```

Use absolute paths on the fixed origin. No redirects. The default parse for
pages expects {items,next}, next must be null at end. Nonempty strings and
integer continuations are encoded as query values, including zero. Repeated
cursor, cap or invalid response throws. Defaults are cursor 'cursor', 10 pages,
10000 rows. For other protocols use await api.get(path,{query,parse}) with
optional (json,headers)=>data. Query values can be arrays. Validate untrusted
rows in parse. api.reads counts attempts including failures and retries.

Defaults are 32 GETs, 1 MiB decoded per response, 5000 ms per page including
retry. Provide a parent signal for the entire operation. No retries by default.
retry accepts a subset of 408/425/429/500/502/503/504, one extra attempt per
page. backoffMs defaults to 0, respecting Retry-After within the page deadline.
ReadError.status carries HTTP failures. Operator chooses origin, path scope,
headers and credentials. Never put client-selected destinations into requests.
