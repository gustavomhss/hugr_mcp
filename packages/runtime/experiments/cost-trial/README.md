# Cost of publishing and maintaining four integrations

Two authors wrote portable manifests for the reader frozen at 4c62a3d.
Two others implemented direct adapters with the official TypeScript MCP
SDK. Each group had to infer the business mapping from the same examples.
The initial manifests were quicker to author in this sample. Updating
existing mappings took about the same time. Only the adapters could
subtract reserved funds from a gross balance.

## Measured author effort

Mean per author. Input includes cached reads. Fresh volume means uncached
input plus output. This accounting separates context reuse from generation.
It is not a model price.

| Phase | Method | Seconds | All tokens | Cached input | Output | Fresh volume |
|---|---|---:|---:|---:|---:|---:|
| Create | Manifest | 65.5 | 146,200 | 132,688.5 | 2,576 | 13,511.5 |
| Create | SDK | 107.7 | 196,125.5 | 181,216.5 | 4,462 | 14,909 |
| Migrate | Manifest | 35.2 | 101,253.5 | 95,997.5 | 1,333.5 | 5,256 |
| Migrate | SDK | 35.0 | 113,188.5 | 108,951.5 | 1,192.5 | 4,237 |
| Create + migrate | Manifest | 100.7 | 247,453.5 | 228,686 | 3,909.5 | 18,767.5 |
| Create + migrate | SDK | 142.7 | 309,314 | 290,168 | 5,654.5 | 19,146 |

Through ordinary migration, manifests took 29.4% less elapsed author
time, 30.9% fewer output tokens, 20.0% less total token volume and 2.0%
less fresh volume. Migration alone took 24.1% more fresh volume and
11.8% more output for manifests. The per-author ranges overlap. Two
authors per method cannot establish a population advantage.

| Author | Initial fresh volume | Migration fresh volume | Extension fresh volume | Extension seconds |
|---|---:|---:|---:|---:|
| M1 | 13,361 | 5,610 | 2,475 | 21.4 |
| M2 | 13,662 | 4,902 | 2,151 | 17.8 |
| D1 | 16,557 | 4,005 | 2,984 | 30.9 |
| D2 | 13,261 | 4,469 | 3,557 | 33.4 |

The two manifest authors independently wrote generators in JavaScript and
Python. The initial generators were 4,836 and 4,502 bytes and each produced
19,738 bytes of JSON. Direct authors wrote 11,331 and 11,690 bytes of source,
including their own tables of profiles. Generated size is a poor proxy for
author effort. Both methods reused their code and changed mappings when
the provider changed. Shared transport metadata is excluded from source
size. The manifest reader, official SDK and operator infrastructure were
available beforehand. Developing those dependencies is outside this trial.

## Procedure and scope

* The [protocol](PROTOCOL.md) and consumer were locked at bb60bc4.
  An independent agent supplied [six dossiers](setter.mjs) and checked
  all 43 expected rows. A different agent wrote [provider encoders](vendor.mjs)
  and [initial documentation](initial.md). The documents and [grader](grade.mjs)
  were locked at 50010d0 before recruitment. No author-supplied manifest
  generated the test data. At 617b40f the extension was separated into
  its own measured turn before disclosing any changes.
* Four independent GPT-6.3 Astra High sessions received the [common
  task](COMMON.md), documents, transport metadata and either [manifest
  instructions](manifest.md) with the [specification](../portable/SPEC.md)
  and schema or [SDK instructions](direct.md) with [wire rules](TRANSPORT.md).
  Isolation relied on instructions and separate directories in a shared
  machine. Authors could run inline self-tests without live servers.
  No hidden cases, answers or results were given to them. They knew the
  integration might evolve. The same authors continued in their own contexts.
* Initial submissions were locked at eb768f6 before the [change notice](change.md).
  Four of eight feeds changed. One switched the meaning of two existing IDs
  without changing shape. Other changes included time precision, enum types,
  unit scales, field moves and retirements. Migration submissions were locked
  at dec2d97 before the [extension](extension.md), then preserved at 1c06292.
  No repairs following grader feedback. All submitted source and generators
  are under [submissions](submissions).
* Filesystem, Git, Memory and SQLite were unmodified local MCP servers with
  controlled synthetic exports. The first two inputs to the frozen application
  were fixtures. All arms shared the same operator data, tool allowlists
  and source digests. The test host approves the submitted manifest bytes
  as part of installation. Real deployments need separate approval and
  authoritative inventories. The benchmark does not measure live SaaS work.
* Each ordinary phase has 24 valid transfers, 8 absent and 8 ambiguous
  bindings and 64 faulty exports. These reuse six business dossiers across
  servers. A correct transfer needs the exact normalized records and decision
  with evidence and one correct call. Unsupported and ambiguous sources
  require refusal before a read. Runtime faults require refusal after the
  correct read. Cases are correlated.

## Execution and the uncovered case

| Arm | Initial | Original migration | Extension regression | New feature |
| --- | ---: | ---: | ---: | ---: |
| Manifest M1 | 104/104 | 104/104 | 104/104 | 0/8 |
| Manifest M2 | 104/104 | 104/104 | 104/104 | 0/8 |
| Direct D1 | 104/104 | 104/104 | 104/104 | 8/8 |
| Direct D2 | 104/104 | 0/104 | 104/104 | 8/8 |

**Startup failure retained.** During overlapping local migration runs D2
failed before reading any replacement data. The consumer returned 52
sheet and 52 requests errors. This is consistent with an unavailable
front end during initialization. The exact cause was not captured.
[Original parallel results](receipts/parallel) include the failed run.
The unchanged D2 submission reached 104/104 in isolation. No author was
consulted or charged a repair turn. The serialized replay compares D2
against its isolated receipt and the others against their first receipts.
Successful replay does not certify startup reliability under load.

The [new export](extension.md) requires exact subtraction of a reserve
before division. Its large gross and reserve amounts can cancel to a
very small spendable balance. Both direct adapters returned all three
valid reports and rejected all five invalid exports after reading them.
The manifest grammar only permits scaling one input field. Both publishers
declared the feature unavailable and refused all eight cases before
reading. Those refusals caused no unsafe report. They do not satisfy the
requested capability. No participant returned an incorrect actionable
report during these runs. The cheaper refusals cannot be treated as an
equivalent maintenance service.

## Reproduction and limits

Read [native usage counters](receipts/usage.json) or run
`python3 report.py` here. [collect.py](collect.py) captured only usage
deltas and elapsed milliseconds from the four child sessions. Each phase
includes reading, edits, tool interactions, inline checks and the final
reply. Background context, cache reuse and variable worker load affect
these numbers. These are observed model-session counters, excluding
orchestration, fixture design, live grading, waiting between turns and
the initial cost of building the reader. No per-token prices were assumed.
The optional `estimate.py` accepts --input, --cached and --output rates per
million tokens in the same currency. Use your own rates. No conversion
from token counts to subscription charges is implied.

For fresh execution, follow the [server setup](../real-trial/README.md)
from its directory. Keep SERVER_HOME and SERVER_NODE exported. Run
`sh replay.sh` here on Linux or macOS. It regenerates all manifests,
runs the frozen app and actual servers with each submitted version
and compares every individual result. It does not repeat agent inference.
