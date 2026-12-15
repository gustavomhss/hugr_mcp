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
