# Can a third party add a new domain without changing HuGR?

Two developers independently defined new two-source decisions. Two more
added providers to those contracts without editing their original code.
Both hybrid submissions accepted inconsistent evidence. Do not treat these
packages as qualified production integrations.

## The missed constraint

Both specifications require unique event IDs **and** unique entity/revision
pairs. The [ferry](submissions/h1/contract.ts) and [compute](submissions/h2/contract.ts)
authors independently returned two values from the SDK's single key function.
The runtime treats the entire array as one key. Reusing just one value
escapes detection. For example, a new event ID could attest the same trailer
lot and revision twice. The direct authors implemented separate checks.

Across the four provider combinations, the two hybrid integrations returned
answers on 32 invalid requests and performed 16 unnecessary second reads.
The decisions on those requests matched the clean dossier. The observed
failure is acceptance of inconsistent evidence. Exact duplicate rows were
rejected. No modification was made to improve either score. A future SDK
should express multiple independent unique constraints and validate each
before proceeding to the next role.

## Paired results

Scores aggregate two domains. The last three rows partition the extended
suite. Each domain had identical counts within a method.

| Stage | HuGR | Direct official SDK |
|---|---:|---:|
| Creation, original pair | 56/64 | 64/64 |
| Before edits, valid requests involving new formats | 0/36 | 0/36 |
| Extended, all four pairs | 224/256 | 256/256 |
| Valid decisions with exact source rows | 48/48 | 48/48 |
| Partial identity collisions rejected | 0/32 | 32/32 |
| Other controls | 176/176 | 176/176 |

The direct submissions made 312 data reads after extension, HuGR made
328. Each method required a human-readable contract and explicit mappings
before a previously unseen provider could deliver valid decisions. See
[HuGR ferry](receipts/extendedh1.ndjson), [direct ferry](receipts/extendedd1.ndjson),
[HuGR compute](receipts/extendedh2.ndjson) and [direct compute](receipts/extendedd2.ndjson).

The [joint installation](receipts/joint.json) matched both single-domain
runs and the oracle on 48/48 valid requests, with 96 calls. A different
contract version failed without data reads. This extra diagnostic did
not repeat the invalid journal checks.

## Author effort

Means per domain across the two independent chains in each arm. The direct
baseline includes writing a client for the official MCP SDK and all required
transport codecs. The hybrid authors had an existing transport. The direct
authors also reused their transport during extension.

| Task | Seconds, HuGR / direct | Generated tokens | Uncached input + output | All tokens including cache | Submitted bytes |
|---|---:|---:|---:|---:|---:|
| Create | 87.64 / 192.26 | 3,729 / 8,733.5 | 12,217 / 21,903 | 162,901.5 / 267,377.5 | 6,188 / 19,196 |
| Extend | 37.81 / 44.11 | 1,358.5 / 1,661 | 7,908 / 11,132 | 121,653 / 130,026 | 2,154 / 2,434 |
| Combined | 125.45 / 236.37 | 5,087.5 / 10,394.5 | 20,125 / 33,035 | 284,554.5 / 397,403.5 | 8,342 / 21,630 |

The hybrid authors spent 46.9% less summed elapsed time, generated 51.1%
fewer tokens and used 39.1% fewer uncached tokens including output.
Total usage including cache fell by 28.4%. Most of the advantage came
from creating the first implementation. On a fresh provider handoff,
time fell by 14.3%. The [raw counters](receipts/usage.json) exclude the
cost of building and maintaining shared infrastructure. The comparison
does not isolate the marginal benefit of a manifest over a reusable client.

## What stayed frozen

1. [Protocol](PROTOCOL.md) and [neutral application](app.mjs) frozen in
   3df796c. The earlier consumer has two fixed questions. This new host uses
   the same run interface for both paths. No existing HuGR source from
   9201808 was modified. This does not enable new domains in the published CLI.
2. [SDK](../open-contract/sdk.ts), [runtime](../open-contract/runtime.mjs),
   supported codecs and author briefs locked at c1ca18c before the two case
   designers received [instructions](authoring.txt). Each wrote one domain,
   both wire editions and expected data, then checked the literal decisions
   separately. The [identity checks](IDENTITIES.md) were committed at e7d7e5b
   after both public requirements were available. The cases were locked
   at 0028776 before either implementation arm started.
3. Each domain had one independent author for each method. Initial submissions
   were sealed in 3e726de, 9b60bd5 and f653074. Four new agents each
   received one frozen contract, the new provider documents, common rules
   and either the HuGR API or their chain's direct adapter. They had no
   old mappings, peer code, hidden requests, expected answers or grades.
   They wrote only extra.ts. Changes sealed in 6583e02 and 8f90444.
4. Author directories were separate by instruction on a shared host.
   All authors used GPT-6.3 Astra high. Inline checks were permitted
   without installed dependencies. Public encoding examples include rows
   from a dossier. Complete workloads and decisions remained hidden.
   No grades were returned during development. Native usage includes
   tool interactions and cache. Timing includes checks, model and system
   delays. Each chain sums creation and fresh extension. No dollar cost,
   framework development, oracle design or orchestration is included.
5. A preflight assertion caught an inventory filter excluding other-version
   controls before any author session was executed against servers. Commit
   979d852 fixed the harness to retain every entry in each domain. Requests,
   expected calls, application, SDK and author code were unchanged. The
   [hash check](freeze.json) covers both public briefs, app, extension and
   shared transport code. The case-specific protocol addendum is separate.

## Tasks and scoring

* [Ferry boarding](alpha/SPEC.md) reconciles trailer and sailing journals.
  Sort by priority, respect visibility and revisions, keep lot assignments
  exclusive, debit two independent capacity limits, return decisions and
  remaining balances in request order.
* [Edge compute](beta/SPEC.md) applies prepaid passes to usage journals.
  Resolve versions, cancellation, expiry, precise rounding, tenant and tier,
  then allocate non-splittable jobs and cite all eligible evidence.
* Twelve workloads contain 67 decisions. Original providers use Filesystem
  and Git, replacements use Memory and SQLite. Unmodified upstream servers
  run locally. Data and provider agreements are synthetic. The server
  inventory contains 2,064 scope, version, claim and fault variants.
  Each index is provided by an operator. Descriptors alone do not prove
  domain semantics. The extension author already has transport support
  in both arms. Direct authors were asked to prepare all three codecs.
* In every combination, six complete requests and 26 controls per domain
  cover ambiguity, missing matches, unknown profiles, invalid commitments,
  malformed values, exact and partial duplicates, incomplete snapshots,
  scope, version, profile and silent omission. Exact normalized rows,
  decisions, evidence, read order, tools and arguments are required.
  A refusal after the wrong read fails. A refusal on an unsupported
  deployment may match an expected refusal by coincidence. Separate
  positive transfer from that score. The 1,024 paired evaluations reuse
  controls, workloads and authors. They are not independent trials.
* Joint installation is an extra diagnostic. Load both hybrid packages
  together, check that an unknown version is refused without a read and
  alternate 48 valid requests under identical scopes. Compare every
  response with the original single-contract run and the oracle.
* The sample has one chain per method per domain. All time and token
  comparisons are descriptive. These measurements cannot establish the
  cost of fully correct delivery, human productivity or live SaaS behavior.

## Reproduce

Run `python3 report.py` for saved scores, or add `--json` to inspect every
failure and author cost. From the [server setup](../real-trial/README.md#replay)
follow the instructions through dependency installation. In that shell run
`cd ../open-trial && sh replay.sh`. Replay includes strict TypeScript,
the package tests, exact result comparison including recorded failures
and the joint session. It does not rerun the authors. [prepare.py](prepare.py)
recreates isolated handoff materials for subsequent studies.
