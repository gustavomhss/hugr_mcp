Use official @modelcontextprotocol/sdk v1 client/index.js and client/stdio.js
plus Node builtins and optional Zod 4. Write your own adapter.ts exporting
async connect(servers,index,feeds) returning {run,close}. servers maps alias
to {command,args,allow:[oneToolName]}. Launch as supplied, stderr ignore,
reuse clients and close all on await close(). Discover with listTools.
Permit only allowed tools, reject MCP isError. Use tools.json supplied
beside adapter.ts via static JSON import with {type:'json'}. See TRANSPORT.md.
Implement all three codecs for future profiles. index.sources contains
{contract,server,org,snapshot,profile,sha256,locator} entries. Implement
await run(contractId,org,snapshot,input) per COMMON. Throw on failure.
Design your own contract.ts and feeds.ts interfaces. Export named feeds
array from feeds.ts. Host passes concatenated arrays to connect. Document
how a new author should export another array of feeds from extra.ts, using
comments in contract.ts. Use explicit types under strict TypeScript.
Extension authors may read adapter.ts and contract.ts. No HuGR imports.
