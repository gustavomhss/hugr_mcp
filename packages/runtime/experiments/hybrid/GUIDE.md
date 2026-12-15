# Hybrid publication API

Publish a TypeScript module using this pattern. tools is the supplied map
keyed by actual tool name. The generated integration.manifest is JSON data.
integration.transforms is a separate local registry of trusted functions.

```ts
import {define, derive, whole} from './sdk.js'
import tools from './tools.json' with {type:'json'}
export const integration = define(tools, [{
  role:'credits',tool:'read_text_file',ids:{wallet:{},projection:{coverage:'forecast'}},
  envelope:{org:'org',snapshot:'snapshot',profile:'view',complete:'sealed',rows:'list'},
  fields:{team:['key',0],credits:derive('net','gross','reserved')},unitsPerCredit:1000
}], { net: ([g,r]) => whole(g)-whole(r) })
```

Add one feed per layout. ids maps each profile ID to only its claim
differences. Empty object means all business requirements met. Include
every decoy, with an accurate nonmatching string for a differing claim.
Default rights claims are scope org, version snapshot, coverage all-revisions,
identity contract-revision, clock published, interval half-open. Default credits
claims are scope org, version snapshot, coverage opening-net, identity team,
pool all-telescopes and absent zero.

Each envelope always has org, snapshot, profile, complete, rows. Use literal
strings or nonnegative array indices as paths, arrays for nested segments.
Fields are relative to each row. For rights supply fields for contract,
revision, published, effect, id, master, market, start, end, plus feed
properties time ('s','ms','us','iso') and codes {ALLOW:...,DENY:...,VOID:...}
using exact wire types. VOID needs only the first four fields. For credits
supply team and credits plus unitsPerCredit as a positive integer.

Any field can use derive('localName',path1,path2,...) to invoke a registered
synchronous function with ONE array of inputs. Paths are required. They
can address a whole nested value. Return a string, safe integer or bigint
(converted to decimal text) BEFORE the usual normalization, units conversion
and checks. Throw on invalid data. whole(x) validates canonical unsigned
values including large strings and returns bigint. No implicit type coercion.

The SDK handles selection, MCP discovery, transport, descriptor pins, digest,
scope, completeness, typed enum mapping, times, integer conversion, uniqueness
and rejection. Authors handle the mapping, business claims and any derived
logic. Use trusted local code only. Never execute expressions from metadata.
