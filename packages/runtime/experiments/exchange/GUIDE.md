# Exchange CLI

Use Node 22 in the supplied directory. The local catalog contains public
JSON and published batches. No accounts or external requests are involved.

- `node cli.mjs search terms here` ranks records by distinct matching words in IDs, titles, tags, claims or fields. Use alternative words or no terms for all. A ranking is not proof of compatibility.
- `node cli.mjs show ID ...` prints the exact records and qualified links. An offer describes the supplier's data. A contract specifies the required meaning, canonical rows and tests. An integration qualifies an offer against a contract. Check scope, clock, completeness, units and keys. IDs use lowercase namespace/name@1 with digits, dots and hyphens allowed.
- `node cli.mjs check batch.json` checks a proposed JSON array of **new** records. `node cli.mjs publish batch.json` installs the entire batch or fails. Never replace existing records or create a second link between the same endpoints.
- `node cli.mjs subscribe roles.json` creates subscription.json from a JSON object mapping your own distinct aliases to exact contract IDs. Each alias becomes an array of canonical rows for that contract. This locks only contract hashes. The operator separately approves qualified bindings. A contract without an available matching binding cannot supply data.
- `node cli.mjs export new.json` writes the combined static registry for another reader.

An integration is exactly
`{"kind":"integration","id":"pier/net@1","contract":"freight/scale@1","offer":"pier/export@1","map":{"box":"B","mass":"M"}}`.
Map every canonical field to a distinct wire column, covering all columns.
The runtime supports flat renames without coercion. Exact claims and ordered
provider samples must match the contract's positive vectors. Use each
provider's declared column meanings. Never compensate for different semantics
by changing names. No executable code belongs in the registry.

A new contract is exactly
`{"kind":"contract","id":"freight/scale@1","title":"Gate mass","tags":["freight"],"claims":{"basis":"net","unit":"kg"},"fields":{"box":"id","mass":[0,90000]},"keys":[["box"]],"valid":[{"box":"one","mass":12},{"box":"two","mass":25}],"invalid":[{"box":"bad","mass":-1}]}`.
Use at least two distinct valid rows from the supplier's conformance examples,
in order, with values that distinguish different columns. Include one or
more invalid examples with the same fields, each failing a type or range.
Fields are required and use "id" (nonblank text up to 256 characters),
"int" (safe integer), [min,max] inclusive integers or a list of enum strings.
Keys are independent unique tuples enforced over each whole journal.
Preserve the required canonical names, exact types, claims and identity.
