# Is a typed manifest cheaper to maintain than direct adapters?

The [preview](../hybrid/README.md) helped most on the first implementation.
An unfamiliar author extended the direct versions faster. The cumulative
difference in uncached tokens was small. This run supports a shared
validation layer and a local TypeScript escape hatch. It does not establish
a general cost advantage.

## What it cost

Means over two chains per method, GPT-6.3 Astra high. Each chain has an
initial author, the same author for migration, then a new maintainer.
The direct arm used the official MCP SDK, without the HuGR reader.
Each cell shows hybrid / direct.

| Author task | Elapsed seconds | Output tokens | Uncached input plus output | All tokens including cached input |
| --- | ---: | ---: | ---: | ---: |
| Create | 81.83 / 123.87 | 3,193 / 5,244 | 13,003.5 / 14,466.5 | 184,884 / 196,101 |
| Migrate | 30.92 / 31.38 | 1,087 / 1,181.5 | 4,576.5 / 3,784 | 130,072 / 108,776 |
| Extend in a fresh session | 47.19 / 36.86 | 1,515.5 / 1,106 | 9,897.5 / 10,046 | 141,169.5 / 129,354 |
| Sum per chain | 159.93 / 192.10 | 5,795.5 / 7,531.5 | 27,477.5 / 28,296.5 | 456,125.5 / 434,231 |

The hybrid chains took 16.7% less summed time and generated 23% fewer
tokens. They consumed 2.9% fewer uncached tokens including output and 5%
more tokens overall. During migration hybrid uncached usage rose 20.9%
relative to direct. The fresh handoff took 28% longer and generated 37%
more tokens for hybrid. Both groups had the same access to public
examples. Native [turn counters](receipts/usage.json) include context,
tools and inline checks. Timing includes service and machine variation.
Totals exclude building the SDK, orchestration, case design and grading.
Cache pricing varies. These counts are not a bill.

## What worked

Results per submitted reader. Both authors in each arm obtained the
same scores. Counts include exact refusals and repeated controls.

| Stage | Hybrid | Direct | Required behavior |
| --- | ---: | ---: | --- |
| First submission | 104/104 | 104/104 | Eight feeds on four servers |
| After migration | 104/104 | 104/104 | Changed coverage, clocks, units and nesting |
| Unedited, original formats | 112/112 | 112/112 | Includes eight held-out requests |
| Unedited, additional formats | 4/28 | 2/28 | Neither handled any of eight valid requests |
| After fresh extension, entire suite | 140/140 | 140/140 | Ten feeds, 120 reads per reader |

The four and two matches on new formats were refusals. Both hybrid
submissions declined all 28. On q117 and q131 each direct implementation
discarded an unknown profile, read another candidate and returned a
decision where ambiguity required zero reads. A direct implementation
could enforce the same rule. The unknown formats were deliberately
unannounced. This is evidence about default behavior under change, not
automatic support for new providers. Inspect [hybrid](receipts/transfer-h1.ndjson)
and [direct](receipts/transfer-d1.ndjson) call records.

## Design and limits

* [Protocol](PROTOCOL.md) at ab9f63f, [SDK](../hybrid/sdk.ts) and reader
  frozen at e2b63ec before new provider contracts and case design.
  The [consumer](grade.mjs) checks the unchanged application and CLI hashes.
  The optional local packaging command was added after the trial.
* Independent [provider encoding](vendor.mjs) and [business oracle](setter.mjs)
  locked at 0556986 with 62 expected decisions. Opening dossiers cover
  broadcast rights and telescope allocations. The migration swaps which
  identically shaped feed includes denials. Split UTC clocks run in both
  directions. Large quantities in multiple units must cancel exactly.
  [Initial](initial.md), [change](change.md) and [extension](reuse.md)
  briefs were disclosed in sequence.
* First submissions locked at 16ec114, migrations at bb80ead, fresh
  extensions at deef1a1. Authors had separate working directories and
  instructions on a shared machine, without OS isolation. No peer code,
  oracle or intermediate scores were provided. Fresh agents each inherited
  only their own chain and public instructions. The transfer control runs
  the migrated submissions unchanged on the extension data.
* Real unmodified Filesystem, Memory, Git and SQLite MCP servers run
  locally. Business data, operator commitments and two fixed inputs are
  synthetic. The third input changes. No live SaaS or production credentials.
  [Scoring](grade.mjs) checks normalized rows, decisions, evidence and
  tool arguments. A corrupt export requires one intended read and refusal.
  Unsupported or ambiguous requests require no data reads.
* The 1,952 evaluations reuse cases across servers, authors and revisions.
  There are only two independent author chains per method. These times
  cannot establish human productivity or a reliable population effect.

## Replay

Run `python3 report.py` here to recompute the tables from saved records
without dependencies. Use `python3 report.py --json` for individual results
and submitted bytes. For execution, follow the [server setup](../real-trial/README.md#replay)
in the real-trial directory through Python dependencies, then run
`cd ../hybrid-trial && sh replay.sh` in that shell. Replay type-checks
submissions, runs SDK tests and compares every result with saved receipts,
including failures. It does not recreate agent times or usage.
