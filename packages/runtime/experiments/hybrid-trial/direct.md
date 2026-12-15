Implement adapter.mjs or adapter.ts with Node 22 ESM and the official @modelcontextprotocol/sdk
v1 client/index.js and client/stdio.js. Only those and Node builtins permitted.
No application or HuGR imports. Export async function connect(servers,index)
returning {read,close}. index is {sources:[attestations]}. servers is a map
from alias to {command,args,allow:[oneToolName]}. Launch exactly as supplied
with stderr ignore. Discover with listTools. Read only the allowlisted tools.
await read(role,org,snapshot) returns the normalized array or throws. Keep
clients across reads. await close() releases all. No caching. No file IO at
runtime except your own relative static modules or supplied tools.json.
Reject MCP isError and malformed content. TRANSPORT.md describes the wire.
