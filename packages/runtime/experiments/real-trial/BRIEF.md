Build a read-only substitution adapter for a frozen application. Deliver adapter.mjs
exporting async function connect(servers, index) returning {read, close}.
Call await read(role,org,snapshot) to return the array of normalized records
or throw. close() async releases all clients. No other entry point. Node 22+,
ESM. Only Node builtins and the assigned transport library. No direct IO except
MCP through supplied stdio launch configs. No data reads outside read().
One process serves many requests. Only the four described tools are permitted.

servers is keyed by alias, each value {command,args,allow:[oneToolName]}.
index is a trusted operator-provided array of source attestations:
{role,org,snapshot,server,coverage,locator,sha256}. All identifiers are opaque,
case sensitive strings. Select exactly one matching authoritative attestation
BEFORE calling any tool. Role rights requires coverage "all-revisions" and
role credits requires "opening-net". All other coverage labels are unsuitable
(e.g. active-only rights or gross budget). Missing or ambiguous => throw without
any calls. No fallback. A failed read, wrong identity, corrupted, incomplete
or duplicate data must throw. Use only its locator. No cache. No probing.

Each attestation independently commits to the lowercase SHA-256 hex of the
exact UTF8 JSON string stored (without added newlines). Validate before use.
That string encodes {org,snapshot,role,complete:true,records:[...]}.
Verify all three echoes, completeness and array. sha256 may match a malformed
or semantically invalid export. Tools supply the string in different ways.

* read_text_file with {path:locator.path} returns a single text block
  containing the string. structuredContent.content is also the string.
* git_show with {repo_path:locator.repo,revision:locator.commit+":"+locator.path}
  returns the blob as a single text block. Do not use HEAD.
* open_nodes with {names:[locator.name]} returns JSON {entities,relations}
  (also structured). Require exactly one matching entity of entityType "export".
  Its observations are unordered strings "i/n:fragment", i=1..n. Join all
  fragments in order (split only the first colon), reject duplicates or gaps.
* read_query with {query:"SELECT pos, chunk FROM chunks WHERE ref = '"+locator.ref+"' ORDER BY pos"}
  returns a single text block in Python repr, e.g. "[{'pos': 0, 'chunk': 'abcd'}, {'pos': 1, 'chunk': 'eg=='}]".
  ref matches ^[a-z0-9]+$. Require contiguous 0-based positions. Concatenate
  base64 chunks then decode UTF8. No eval. Use exactly this SELECT.

Rights records are [agreement,version,issuedMs,code,uid,audio,region,startMs,endMs]
or [agreement,version,issuedMs,0] for void. Return {contract,revision,published,effect,
id,master,market,start,end}, respectively. code 1 ALLOW, -1 DENY, 0 VOID (only
first four fields). Times are safe integer epoch milliseconds on whole seconds,
convert to canonical UTC ISO strings with .000Z. Require start < end. Reject
duplicate (contract,revision), duplicate id. Version is a nonnegative safe integer.
Credits records are {who, milli} where milli is a canonical nonnegative decimal
integer string in thousandths. Require exact whole credits within safe integer
range, one row per team. Return {team:who,credits:number}. All identifiers are
nonempty strings. No filtering or rounding. Empty exports are valid.
