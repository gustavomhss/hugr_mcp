# Independent identities across four unseen domains

The [v2 SDK](../open-contract/v2/README.md) now declares independent unique
constraints over typed canonical fields. The previous trial treated two
distinct obligations as a single compound key. Migrating only those key
declarations restored **256/256** earlier requests. All 32 formerly
accepted collisions stopped at the required point, saving 16 unwarranted
second reads. The [original v1 failure record](../open-trial/README.md)
remains unchanged.

## Blind comparison

| Stage | HuGR v2 | Direct official SDK |
|---|---:|---:|
| Creation on original pairs | 144/144 | 144/144 |
| Unedited, valid requests needing new formats | 0/72 | 0/72 |
| Extended across all four pairs | 576/576 | 576/576 |
| Valid requests after extension | 96/96 | 96/96 |
| Isolated identity collisions after extension | 96/96 | 96/96 |
| Other controls after extension | 384/384 | 384/384 |
| Total data reads after extension | 672 | 672 |
| Unexpected answers / excess reads | 0 / 0 | 0 / 0 |
| Strict TypeScript at first submission, full chains | 2/4 | 4/4 |

Each extension added mappings without modifying the original decision or
transport. Before extension both methods refused all new-format requests
without reading. This tests explicit provider publication and reuse.
Neither method independently inferred a replacement.

### Authoring defect

The execution results above use unedited submissions bundled with esbuild.
Four TS2345 errors across two HuGR files prevented a clean strict build.
The royalties creator and tournament maintainer both inferred a broad
string for a literal state union. See [diagnostics](receipts/strict-original.txt).
The runtime behavior alone overstates first-pass readiness.

The [post-study repair](repair.mjs) adds explicit return types to four
decoder functions in temporary copies. It compares emitted JavaScript
before and after each edit. The original files, times, SDK and test
receipts stay frozen. The repair time is excluded from author figures.
Use `sh check.sh` for the original strict failures and
`sh check.sh --repair` for the separate corrected build.

## Effort by phase

Means per domain across four pairs. Each cell gives HuGR / direct.
One chain combines the initial author with a different extension author.

| Phase | Seconds | Output tokens | Uncached input + output | All tokens including cache | Source bytes |
|---|---:|---:|---:|---:|---:|
| Create | 86.61 / 183.31 | 3,397.25 / 7,671.75 | 10,820.75 / 20,536.5 | 141,809.75 / 241,845.25 | 7,257 / 19,894.5 |
| Extend | 37.75 / 45.39 | 1,148.25 / 1,528.5 | 7,427.25 / 10,982.25 | 107,752.75 / 121,499 | 2,070 / 2,279.5 |
| Sum | 124.36 / 228.70 | 4,545.5 / 9,200.25 | 18,248 / 31,518.75 | 249,562.5 / 363,344.25 | 9,327 / 22,174 |

With GPT-6.3 Astra high, HuGR reduced summed author time by 45.6%,
output by 50.6%, uncached input plus output by 42.1%, total tokens by
31.3% and submitted bytes by 57.9%. The time difference was 52.7% on
initial creation and 16.8% when both sides already had transport. Most
of the difference involves the initial client and validation work.
There is no control isolating a reusable transport library from the
semantic contract itself. The [raw counters](receipts/usage.json)
include tool interactions. Elapsed time is host dependent.

## What the comparison measures

The [original application](../open-trial/app.mjs) stays at the exact bytes of
3df796c. The [identity rules](../open-contract/v2/runtime.mjs), SDK, public
instructions, scoring and app were frozen in ac45aff before four independent
designers received the [brief](authoring.txt). The two older v1 implementations
and their original failed results are still replayed in the preceding job step.

Each designer wrote the public specification, two pairs of provider contracts,
a private encoder, six hidden workloads and expected decisions, then checked
the answers independently. One rail itinerary was corrected during oracle
verification before authorship. Domains were locked at 9f1c252 (B),
24a648b (A and C) and 57c83a5 (D) before the corresponding authors started.

| Domain | Workloads | Decisions | Examples of traps |
|---|---:|---:|---|
| [Illustration royalties](a/SPEC.md) | 6 | 30 | Historical splits, reversals, remainder allocation |
| [Cup seeding](b/SPEC.md) | 6 | 28 | Retroactive corrections, licenses and tiebreaks |
| [Energy settlement](c/SPEC.md) | 6 | 33 | Competing quotas, large products, rounding to even |
| [Replacement rail journeys](d/SPEC.md) | 6 | 35 | Transfers, availability, priority and shared seats |

The 16 authors had separate directories and fresh contexts on a shared
machine, isolated by instructions. Each domain used one initial HuGR author
and one initial direct author, then one new maintainer per implementation.
Both received the same requirements. The direct path used the official MCP
SDK and implemented transport, validation, business logic and mappings.
The HuGR path used the frozen runtime. Both had access to Zod. Authors
could self-test with Node builtins, without local dependencies or scores.

Initial code was committed before each handoff. Each new maintainer had
the inherited contract, public requirements, SDK or direct adapter, and
replacement provider specifications. No original mapping code or answers
were provided. Only extra.ts was added. Runs began as each submission
was locked. No grader feedback was provided to any author. Exact elapsed
author time and native token counters include inline checks and service
variation. Figures exclude benchmark creation, SDK development, grading
and orchestration. Context includes cache. No price or human productivity
claim follows from four paired observations.

## Scoring

Each domain has two ordered roles, two real MCP tools per role and four
possible combinations. Filesystem and Git supply the first pair, Memory
and SQLite the replacements. The upstream servers are unmodified local
packages. Record content, service agreements and operator attestations
are synthetic. The operator supplies the trusted index and tool permissions.

For every pair require six valid requests and 30 controls. Each role has
three independent keys. An append operation violates just one constraint,
and the generator checks that every other key is fresh. Other controls
include exact duplicates, unsupported and ambiguous sources, unknown
profiles, malformed commitments and wire values, wrong scope, revision or
profile, partial exports, silent omission, invalid input and unknown contract
versions. The grader compares normalized records, decisions, evidence,
data call order and exact arguments. Refusals after a forbidden read fail.

Creation is scored on the 36 original-pair requests. Before edits, count
valid transfer separately for the other three pairs. Rejections caused by
missing mappings can match negative controls by accident. After extension
score all 144 requests per domain, including the original pair. The 2,304
executions repeat workloads and controls. Only 24 business workloads
are independent cases. The 256 earlier regression checks are separate.

## Replay

Run `python3 report.py` for summaries or add `--json` for costs and failure
IDs. Follow the [upstream server setup](../real-trial/README.md#replay)
through dependency installation. In that shell run
`cd ../identity-trial && sh replay.sh` for SDK checks, both regression
suites and exact reproduction of recorded behavior. Use `sh check.sh`
for strict TypeScript diagnostics on the authored files. Replay uses
esbuild to execute original submissions and makes no new model calls.
