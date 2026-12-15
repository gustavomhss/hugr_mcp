Build a standalone consumer of SPEC.md. ESM Node 22.17+, deliver only
adapter.mjs exporting async function connect(servers,raw,index) returning
{read,close}. raw is the exact manifest file text, index the trusted parsed
operator object. servers is an object keyed by deployment alias with values
{command,args,allow:[oneToolName]}. Use only Node builtins and official
@modelcontextprotocol/sdk v1 client/index.js and client/stdio.js with supplied
commands and args, stderr ignore. No other IO or dependencies. Discover live
tools with listTools and respect allowlists. No data probes. Check descriptor
pins, isError, content and all spec constraints. No HuGR imports.

await read(role,org,snapshot) returns normalized rows in source order or throws.
No caching, fallback or retry. One read at a time. Keep sessions open across
requests. await close() releases every client. Each server exposes only one
allowlisted tool. For a supported request do exactly one tools/call. Invalid
or ambiguous selection must fail without any data calls. Input manifests
will conform to the schema. A claims mismatch makes just that profile
ineligible. There can be unrelated and competing profiles in scope. Verify
the original raw digest, do not serialize the parsed document for this check.
Each session supplies a manifest at connect time. Implement the specification
generally. A second deployment may have new conforming profiles and data
formats. No edits after submitting. Your example is first.json.
