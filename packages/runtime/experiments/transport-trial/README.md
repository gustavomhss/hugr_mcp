# What does HuGR add beyond an MCP client?

The full SDK required less author time than the reusable transport in
each of three paired domains. First implementation accounted for 52.90
seconds of the 63.41 second average difference. The advantage narrowed
during handoff. The trial measures implementation work. It provides no
evidence that HuGR executes a completed decision more cheaply.

## Outcomes

| Per method across three domains | HuGR | Transport | Direct |
|---|---:|---:|---:|
| Strict TypeScript, submitted chains | 3/3 | 3/3 | 3/3 |
| Original providers at creation | 150/150 | 150/150 | 150/150 |
| Valid new combinations before editing | 0/126 | 0/126 | 0/126 |
| After independent handoff | 1,200/1,200 | 1,200/1,200 | 1,200/1,200 |
| Valid requests after handoff | 144/144 | 144/144 | 144/144 |
| Identity collisions refused | 216/216 | 216/216 | 216/216 |
| Other controls | 840/840 | 840/840 | 840/840 |
| Data calls after handoff | 1,872 | 1,872 | 1,872 |
| Unexpected answers or reads | 0 | 0 | 0 |

All nine initial implementations refused every request involving an
unmapped replacement before data access. Each needed an explicit mapping
to answer. After fresh handoff, all three methods achieved identical
behavior on the measured requests. This does not establish automatic
transfer to new providers or superiority in production reliability.

The supplemental manifest inspection found all twelve expected profiles
per domain. All nine journal key sets matched the independent specifications.
Input, requirements and output were stable across each handoff.


## Author effort

Means per domain. Each chain has an initial author and a separate maintainer.
The comparison uses GPT-6.3 Astra high throughout.

| Measure | H · HuGR | T · Transport | D · Direct |
|---|---:|---:|---:|
| Initial author seconds | 126.07 | 178.97 | 222.69 |
| Fresh extension seconds | 42.20 | 52.71 | 55.89 |
| Summed seconds | 168.27 | 231.68 | 278.58 |
| Generated tokens | 6,393 | 9,163 | 11,009 |
| Uncached input plus output | 23,981 | 29,733 | 38,124 |
| All tokens including cache | 291,940 | 383,107 | 451,308 |
| Submitted bytes | 11,441 | 18,154 | 25,908 |

Moving from D to T saved 46.90 seconds per domain (16.8%). Moving from
T to H saved another 63.41 seconds (27.4% of T). The total H versus D time
difference was 39.6%. The two percentage changes have different denominators.
For initial creation H took 29.6% less time than T. During provider handoff
the gap was 19.9%. H used 30.2% fewer generated tokens, 19.3% fewer
uncached tokens including output, 23.8% fewer total tokens and 37.0%
fewer submitted bytes than T.

| Domain | H · seconds | T · seconds | D · seconds | H time reduction versus T |
|---|---:|---:|---:|---:|
| Cloud | 155.02 | 247.48 | 301.89 | 37.4% |
| Marketplace | 149.58 | 221.74 | 250.08 | 32.5% |
| Manufacturing | 200.21 | 225.83 | 283.77 | 11.3% |

The ordering by time held in all three domains. It did not hold for
every metric. On marketplace, T used 394,424 tokens including cache
and D used 393,773. Extension alone generated 4.8% more output on
average with T than D. These are measured runs without a pricing model.

## What was controlled

The [protocol](PROTOCOL.md), exact [consumer](../open-trial/app.mjs),
[v2 contracts](../open-contract/v2/sdk.ts), [transport](transport.mjs),
graded call sequence and public author briefs were locked at 97fc3d9
before the three designers received their [instructions](authoring.txt).
The consumer is identical to the previous study. The HuGR SDK was frozen
at ac45aff. Only the author guide adds a reminder about literal unions.
All methods received the same reminder in their [common brief](COMMON.md).

| Path | Already supplied | Each initial author implements |
|---|---|---|
| H · HuGR | Approved MCP client, wire codecs, envelope, semantic selection, orchestration, schema validation and uniqueness engine | Input, canonical schemas, claims, keys, output, decision and decoders |
| T · Transport | The same MCP client, preflight, descriptor pins, locator arguments, codecs, digest, echo, completeness and array checks | Selection, validation, sequencing, identity, contract, decision and decoders |
| D · Direct | Official MCP SDK, fixed tool descriptors and documented codecs | Entire adapter including transport, contract, decision and decoders |

All authors could use Zod. T checks the generic envelope before returning
raw rows. T does not know which claims match, which role to read, or how
to normalize a record. It is a control built from the same bridge and
codecs that HuGR uses. The H versus T comparison estimates the incremental
effect of the entire contract SDK and its guidance. It cannot isolate the
effect of JSON metadata alone.

## Cases and execution

Each designer provided public requirements, encoders, six hidden workloads
and expected decisions. The designers independently checked the expected
answers before their respective authors started. Each domain was committed
before authoring. Three independent initial authors per domain worked in
fresh sessions. A second set of nine agents received the contract plus
SDK or adapter, public rules and replacement specifications. They could
only add extra.ts. No existing mappings, oracle, scores or peer submissions
were supplied. Directory isolation was by instruction on a shared host.
Authors could self-test in memory with Node, without local dependencies.
Code was committed before its graded run. No fixes were applied to scored
files. Strict builds are a separate measurement from esbuild execution.

The initial three sources use Filesystem, Git and Memory. Replacement
sources use Memory, SQLite and Filesystem. All are real unmodified packages
running locally. Mapping agreements, records and operator commitments
are synthetic. Mixed combinations may reuse the same server for distinct
roles. Selection must distinguish contract, version, scope and profile
before a single data call.

Each of eight combinations has six positive requests and 44 controls.
The scorer checks the complete normalized exports, decisions, evidence,
exact tool arguments, call order and count. Controls include unsupported
and ambiguous sources, unrecognized profiles, invalid input, incomplete
or tampered exports, malformed data, wrong scope and exact duplicates.
Each of three identities per journal is violated in isolation. A refusal
after a prohibited data read fails. Unsupported replacement formats may
produce refusals by coincidence, so positive zero-edit transfer is separate.

Across all methods there are 7,200 executions, including repeated controls,
deployment variants and before/after checks. There are only 18 distinct
business workloads and one author chain per method in each of three
domains. Timings include inline checks and system variation. The native
[usage records](receipts/usage.json) include tools and cached context.
The figures exclude SDK/library development, orchestration, case creation,
external grading and post-study work. No prices or human productivity
estimates were applied.

### Previously unseen workloads

| Domain | Decisions | Difficult features |
|---|---:|---|
| [Cloud evacuation](a/SPEC.md) | 34 | Global assignment, replacement history, route limits, tenant isolation and exact capacity |
| [Marketplace close](b/SPEC.md) | 32 | Historical return revisions, closure deadlines, retries, exhausted capacity and exact settlement |
| [Press reservations](c/SPEC.md) | 35 | Overlapping slots, global contention, alternate routes and five ordered objectives |

Marketplace was locked at 765934b. The other two workloads were locked
at 2cd4161. Cloud and manufacturing designers checked 811 feasible
plans and 1,088 candidate combinations respectively. The marketplace
designer used a separate integer calculation. These are designer-reported
checks. The public artifacts include the canonical data and literal answers.

## Reproduction

From this folder, `python3 report.py` reproduces the comparison without
dependencies. Use `--json` for individual submissions and failure groups.
Use `node catalog.mjs` to inspect v2 manifest identity declarations and
contract stability without executing any submission. This supplemental
diagnostic has no effect on the scores.

For live local execution, follow the [MCP server setup](../real-trial/README.md#replay)
through installation, then `cd ../transport-trial && sh replay.sh`. This
checks the frozen files, strict TypeScript, a transport smoke test using
prior records, and every request against the saved results. Each domain
uses a separate data directory. CI processes domains concurrently.
No accounts or additional model calls are required. Timings and token
counters are historical observations, outside the replay.
