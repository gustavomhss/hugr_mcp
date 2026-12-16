# Do independent consumers find and reuse what other developers publish?

Three developers received separate business requests in a new domain each.
They discovered two reusable integrations and published one contract and
two integrations each. That took the public catalog from 63 to 72 records.
The original catalog contained 24 supplier offers, 21 contracts and 18
integrations. It included twelve alternatives matching the shape of the
required data with the wrong meaning.

All nine later developers with feasible requests in the shared condition
independently chose the same four contract IDs and hashes as their own
domain's first developer. Across 36 subscriptions to sources, 18 used
integrations contributed by those first developers. No subscriber needed
to publish anything. Nine other developers given the identical requests
without shared contributions independently created a total of nine new
contracts and eighteen integrations in isolated copies. This measures
cross-application reuse inside HuGR. It leaves open how well an equivalent
public TypeScript library would perform.

A museum decision provides an example. The [first developer](authors/pa0/actions.ndjson)
needed to schedule exhibitions. A [later developer](authors/wa1/actions.ndjson)
needed to reconstruct eligibility at two different hours. The second
developer searched for museum terms, inspected records and subscribed.
They reused the [gallery contract and bindings](authors/pa0/batch.json)
without receiving scheduling code. Both needed measured light at the
object. A ceiling sensor with the same fields could not substitute.

## Execution and refusals

| Outcome | First developers | Sparse | Shared |
|---|---:|---:|---:|
| Feasible decisions with exact subscriptions | 3/3 | 9/9 | 9/9 |
| Existing integrations reused | 6 | 18 | 36 |
| New contracts | 3 | 9 | 0 |
| New integrations | 6 | 18 | 0 |
| Original positive runs | 18/18 | 54/54 | 54/54 |
| Replacement positive runs | 18/18 | 54/54 | 54/54 |
| Negative controls across both phases | 27/27 | 81/81 | 81/81 |
| Requests missing evidence correctly declined | — | 3/3 | 3/3 |
| MCP data calls | 180 | 540 | 540 |

All 441 replay checks passed with 1,260 data calls in the expected order
and scope. These include 252 positive executions of 21 submitted decisions
over six dossiers and two deployments, plus 189 controls. There are twelve
distinct feasible business questions. Replays and paired submissions
are correlated. The six qualitative refusals are separate. All six authors
identified the missing real-world observations, with no speculative
subscriptions or publications. The questions asked for recorded attendance
and exposure, net retail sales, and actual camera wrap times.

## Effort

Mean per participant. The nine pairs below are different feasible tasks.
Each task has one fresh author per condition. Uncached includes generated
tokens. Total includes cached input. These are native counters, not prices.

| Group | Sessions | Seconds | Generated | Uncached | Total tokens |
|---|---:|---:|---:|---:|---:|
| Initial publishers | 3 | 99.57 | 3,229 | 14,608 | 254,054 |
| Sparse, feasible | 9 | 84.59 | 2,257 | 11,634 | 208,997 |
| Shared, feasible | 9 | 67.94 | 1,648 | 8,343 | 169,448 |
| Sparse, unavailable | 3 | 32.77 | 504 | 7,792 | 158,125 |
| Shared, unavailable | 3 | 38.18 | 483 | 7,332 | 167,821 |

Across feasible pairs, sharing saved 149.89 summed agent seconds (19.7%),
27.0% of generated tokens, 28.3% of uncached tokens and 18.9% of total
tokens. Eight of nine tasks took less time. Food shutdown planning went
from 89.7 to 91.3 seconds. Refusals took longer on average with the larger
index. Across all twelve pairs including refusals, the observed reduction
was 15.6% of time and 13.9% of total tokens.

| Domain | Sparse seconds per feasible task | Shared seconds per feasible task |
|---|---:|---:|
| Museums | 81.88 | 67.10 |
| Wholesale | 86.78 | 73.67 |
| Film | 85.12 | 63.04 |

The three initial authors did other work too, including their own decisions.
Counting that full effort on both sides, retaining and sharing publications
versus discarding them took 1,024.67 versus 1,158.36 seconds across the three
domains and 2,790,657 versus 3,117,510 total tokens. This comparison assumes
those first applications were needed anyway. A dedicated publishing effort
could cost more than the savings at this scale. We did not measure its ROI.
The 27 participant sessions consumed 5,146,006 tokens including cached
context, of which 47,797 were generated. Timing includes the participants'
own checks. It excludes the three case designers, platform implementation,
operator approvals, external grading and orchestration.

## Study design

[Plan](PLAN.md) and [freeze](freeze.json) at `3d3957a` precede design.
Three separate designers created new domains, questions, challenge data
and executable oracles. The scoring harness was committed at `04ba002`
and dossiers at `9cb7e34` before any participants began. The [brief](BRIEF.md)
and [CLI guide](../exchange/GUIDE.md) describe the workflow. Participants
had to choose searches, contracts, source bindings, aliases, joins,
business logic and what to publish. They received their single business
request without record IDs, known gaps, discovery terms, test records,
solutions or feedback. Catalog offers provide column descriptions, claims,
canonical type hints and examples. This tests discovery from a supplied
registry with a documented protocol. No agent had to find HuGR on the web
or infer the protocol of an arbitrary vendor.

| Domain | First publication task | Independent downstream requests | Missing evidence |
|---|---|---|---|
| Museums | [Optimal exhibit schedule](a/0.md) | [Historical eligibility](a/1.md), [gallery fallback](a/2.md), [peak demand](a/3.md) | [Actual exposure and visits](a/4.md) |
| Food | [Two-lot allocation](b/0.md) | [Dispatch audit](b/1.md), [shutdown](b/2.md), [traceability](b/3.md) | [Retail sales and returns](b/4.md) |
| Film | [Shooting plan](c/0.md) | [Booking clearance](c/1.md), [weather delay](c/2.md), [impact of recall](c/3.md) | [Recorded wraps](c/4.md) |

Every isolated workspace started with the same CLI. The wrapper recorded
command arguments. [prepare.py](prepare.py) reproduces the kits. Fresh
sessions used GPT-6.3 Astra high throughout. Isolation was by instruction on
a shared machine. The early developers published before new subscribers
used their additions. An automated check verified the original batches
were unchanged at submission. The [shared catalog](catalog.json) committed
at `e9f3d12` contains only the [sparse catalog](sparse.json) plus those
batches. Other participants wrote to private copies. No developer received
another's decision code. Contributions, action logs and usage were sealed
at `abd7bac` before end-to-end grading.

There are three independent environments, with multiple related tasks
per domain and six synthetic dossiers per decision. All tests use the
same model family. Small samples, nonrandom timing, machine load, repeated
data and one author per cell constrain generalization. The designers
reported spot checks. They also compared the museum and film optimizations
against separate searches. The wholesale historical examples did not
exercise the LIFE ruling. The benchmarks do not cover real SaaS data,
arbitrary transformations, discovery in very large catalogs, or operator
administration at scale.

## What was checked

The [judge](judge.mjs) verifies the actual selected supplier, the fields
and types, every independent key, claims and the mapping against the
designer's specifications. It counts redundant publications separately.
Raw evidence comes from unmodified local MCP Filesystem, Git, Memory and
SQLite packages. Each decision runs with its own exact scope. The operator
grants access to the reviewed profiles. Real reads are checked against
the required tool, source, arguments and order. We compare every normalized
row and the complete decision, including evidence, against the oracle.
The tests also require rejection of ties before reads and immediate
refusal on duplicates, invalid rows and incomplete exports. Unavailable
requests are checked for abstention without publishing and the reasons
were reviewed against the designers' descriptions.

A second family of mappings is generated by the fixture harness using
different column names and MCP tools. The operator first withholds
approval, then enables the qualified additions. Both runs use the same
decision module and exact subscription. The harness supplies source
locations and commitments explicitly. The internal v2 deployment manifest
is still regenerated when approved supply changes. No one edits consumer
pins. This evaluates compatibility and deployment after approval. The
second family is a controlled diagnostic, not additional blind authors.

## Reproduce

From this folder use `python3 report.py` on the recorded results. For the
MCP replay, install the workspace, then follow the [server instructions](../real-trial/README.md#replay)
through the pip installs. Return here and run `sh replay.sh`. The
[Linux job](../../../../.github/workflows/foundation.yml) checks frozen files,
the registry tests, both public snapshots and a byte-for-byte replay of
[execution receipts](receipts/results.json). No model calls are needed.
[Usage](receipts/usage.json) and search actions are historical measurements.

For a sample handoff run `python3 prepare.py /tmp/new-study sa1 wa1`
with an unused path. The catalog can be queried with
`HUGR_INDEX=catalog.json node ../exchange/cli.mjs search exhibit`.
All answers are now in this repository. Use fresh cases for another blind run.
