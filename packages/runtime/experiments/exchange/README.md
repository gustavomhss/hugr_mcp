# HuGR Exchange pilot

A static, public, data-only registry of contracts, provider offers and
qualified mappings. [Try the CLI](GUIDE.md) from this directory with Node 22.

```sh
export HUGR_INDEX=example.json
node cli.mjs search cargo
node cli.mjs show freight/scale@1
node --test registry.test.mjs
```

Use a writable copy for publication. A single publisher appends a batch by
atomic hard link next to the catalog on a local filesystem. A concurrent
writer fails. If the writer is interrupted, check for a stale .publishing
file before retrying. Export a new snapshot to share on any static host.
Readers can download the JSON and point HUGR_INDEX at their local copy.
Rebuild the registry from it and verify pins locally. There is no service,
account or code download during execution.

## Operator boundary

Import registry from registry.mjs and openSubscriptions from runtime.mjs.
The first takes the export array. Persist index.subscribe({alias:contractId})
and the trusted decision module separately. The module supplies an id,
input and output Zod schemas and decide(data,input). Review a binding's
claims, tests and tool, then store its {id,pin} from index.inspect(id).qualified
in an operator-owned approval list. The pin covers the contract, mapping and
offer. Keep the approval list separate from the public index. Do not grant
automatic approval to search results.

Call openSubscriptions(servers,operator,index,approvals,[{subscription,decision}])
to open a v2 session. Its ordinary run and close methods are unchanged.
The existing scoped source index must name the exact decision ID in contract
and the integration ID in profile. The provider envelope echoes profile, org
and snapshot. No new service, data access or scope is granted by subscribing.
At session creation approved providers are resolved afresh. Adding one
approval can serve many existing subscribers. Remove an approval and reopen
to revoke it. Ambiguous or missing matches fail. Provider changes require
fresh approval. Contract drift needs explicit resubscription. The runtime
uses a derived internal v2 manifest for each decision at install time.

This experiment supports flat, lossless renames and four pinned read tools.
Conformance uses declared metadata, ordered sample values, negative rows
and independent identity constraints. It cannot prove a supplier's truth,
authenticate the owner of a namespace or predict unseen errors. Semantic
changes require new versions. Publish synthetic test vectors only.
See the [study](../exchange-trial/README.md) for the public catalog, decisions
and exact session setup. This is separate from the production registry.
