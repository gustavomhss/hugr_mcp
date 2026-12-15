# Semantic export 1

A publisher distributes plain UTF-8 JSON. The operator separately attests the
exact bytes, resolves deployment-specific resources and restricts which MCP
tools can run. No server modifications, account or HuGR library required.
A profile describes a single read-only JSON export. It must carry truthful
claims about its data. This specification cannot verify those claims externally.
No commands, credentials, executable expressions or free-form SQL belong in it.

## Portable file

The object has version "semantic-export/1" and profiles (1..256). Each profile
has a unique id, role, claims, tool name in tool, descriptor, args, codec,
envelope and fields. Rights also have time and codes. Credits also have
unitsPerCredit. See manifest.schema.json for exact keys, sizes and types.
Unknown keys are errors. Maximum file size is 1 MiB. JSON objects require
unique keys. Producers must use strings for integers beyond safe precision.

The descriptor is lowercase SHA-256 of the complete public MCP tool JSON,
serialized with recursively UTF-16 sorted object keys, preserved array order,
JSON.stringify primitive encoding and no spaces. Recheck against tools/list
after connecting. Codecs are text (one text block), graph or chunks. Each args
key is an actual MCP argument name. Its value is one variable from this list.

* path or repo takes the operator locator property of the same name.
* org or snapshot takes the exact requested string.
* revision joins locator.commit (40 or 64 lowercase hex) and locator.path
  with one colon. Never use HEAD.
* names means the array [locator.name].
* select means the single query below. Replace REF by locator.ref only
  when it consists of lowercase ASCII letters or digits and is nonempty.

```
SELECT pos, chunk FROM chunks WHERE ref = 'REF' ORDER BY pos
```

Graph replies use structuredContent or one JSON text block containing
{entities, relations}, both arrays. Require exactly one entity with name
equal to locator.name and entityType "export". Each observation is
"i/n:fragment", i=1..n canonical decimal, total n equals observation count.
Require a nonempty, gapless, unique sequence. Join by i, splitting at the
first colon only. Chunks replies are a single Python repr text block, e.g.
"[{'pos': 0, 'chunk': 'abcd'}, {'pos': 1, 'chunk': 'eg=='}]". Require
contiguous positions from 0. Join chunks before strict base64 and UTF-8
decoding. Never evaluate data as code. Verify the lowercase SHA-256 of the
exact reassembled UTF-8 string against source.sha256 before parsing JSON.

## Logical records

Paths in envelope are relative to the parsed document, paths in fields
relative to each row. Use nonempty arrays of literal string keys for objects
and nonnegative integer indices for arrays. No dot syntax, wildcards or
inherited properties. Paths must be distinct within each map. Envelope must
locate org, snapshot, profile (three exact echoes of source properties),
complete (boolean true) and rows (array of at most 20000 records). Ignore
unmapped properties. Reject any row error for the entire export. Preserve
order and exact case. Every ID is a nonempty string. All whole values are
nonnegative safe JSON integers or canonical unsigned decimal strings up to
40 digits. Exact conversion required, including very large intermediate values.
Normalized credits and revision must be safe JS numbers.

* rights requires claims exactly {"scope":"org","version":"snapshot","coverage":"all-revisions","identity":"contract-revision","clock":"published","interval":"half-open"}.
  Normalize to {contract,revision,published,effect,id,master,market,start,end}.
  Contract, id, master and market are IDs. Revision is a whole value. Resolve
  effect using codes, a map from ALLOW, DENY and VOID to three distinct
  literal values with exact types. VOID has only the first four normalized
  fields. Published, start and end are UTC instants with whole-second precision.
  time is s, ms, us (unsigned epoch whole values) or iso (canonical UTC e.g.
  2025-12-31T23:59:59.000Z). Return canonical ISO with four-digit year and
  .000Z. Require start < end, unique (contract, revision) and unique nonvoid id.
* credits requires claims exactly {"scope":"org","version":"snapshot","coverage":"opening-net","identity":"team","pool":"all-telescopes","absent":"zero"}.
  Normalize to {team,credits}. Team is a unique ID. Divide raw whole credits
  by unitsPerCredit (positive safe integer), rejecting any remainder.

Other claim values (including plausible alternatives) are legal to publish
and never equivalent. The host owns these requirements.

## Operator boundary and execution

index is {manifestSha256,sources}. Verify the exact raw file hash before
loading it. Sources are {profile,server,org,snapshot,locator,sha256}. Match
org and snapshot exactly. Resolve profile by id. Unknown profile in scope is
an error. Select exactly one matching role with exact claims before any data
read. Zero or multiple matches must fail without calling a tool. A missing
allowlisted server/tool, changed descriptor, invalid commitment or invalid
locator also fails before reading. A selected tool error is final. No
fallback. Only the operator may bind local launch commands and trusted
locations. Scope servers to the intended local data. A file digest from the
same unverified publisher cannot independently establish completeness.
