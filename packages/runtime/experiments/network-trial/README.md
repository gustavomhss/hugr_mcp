# Does an independent integration help existing subscribers?

One developer supplied three replacement mappings for a domain. Four
separately written decisions gained seven additional deployment options
each, without editing the decisions. This happened in all three domains
on **both** HuGR (H) and the shared TypeScript adapter (T). Both stacks
had the same result for every tested request.

The evidence supports reuse across a small installed base. It does not
establish a network effect specific to HuGR. The measurable advantage
was upstream. Publishing and integrating took 35.4% less time and 47.4%
fewer generated tokens on H. Once the common layer existed, consumer
effort was similar. The study did not observe whether more consumers
attract publishers or make an existing consumer's decision better.

## Reach of a supply update

| Per method across three domains | H | T |
|---|---:|---:|
| Subscribers with distinct decision implementations | 12 | 12 |
| Original positive requests | 72/72 | 72/72 |
| Original control requests | 132/132 | 132/132 |
| Positive requests using unmapped replacements | 0/504 | 0/504 |
| Same requests after publication | 504/504 | 504/504 |
| Positive requests across all eight mixes after publication | 576/576 | 576/576 |
| Controls after publication | 1,056/1,056 | 1,056/1,056 |
| Including independent identity collisions | 216/216 | 216/216 |
| Data calls after publication | 3,168 | 3,168 |
| Unexpected reads or wrong answers | 0 | 0 |

All 504 requests per method needing an unknown profile initially refused
without a data call. Successful coverage per path grew from 12 to 96
decision and deployment combinations. Each had to pass all six dossiers.
Of the 84 additional combinations, 36 replace one journal, 36 replace two
and 12 replace all three. These were measured after installing the full
set of mappings together. The providers are chosen explicitly by the
operator's scoped catalog. This is not automatic compatibility.

## Operating cost outside the consumer code

HuGR had nine distinct journal requirements and eighteen matching profiles
after the change. The twelve separately installed decision manifests
expanded those to 36 requirement references and 72 matching profile
references. All 12 retained their input, output and source requirements.
All 12 manifest hashes changed. The harness recomputes trusted SHA-256
pins and grants each decision access to the same physical sources. Neither
a public registry nor an approval workflow was tested. In a deployed
system, signing off on a mapping once and showing the affected subscribers
would matter. This trial did not measure that work.

## Where work went

Mean per author in each row. The last two rows sum the indicated work
per domain. Time is summed session duration in seconds. Uncached includes
generated tokens. Total includes cached input.

| Stage | H seconds | T seconds | H output | T output | H uncached | T uncached | H total | T total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Publish reusable contract | 46.12 | 102.03 | 758 | 3,027 | 3,998 | 8,688 | 88,064 | 157,330 |
| Original integration | 49.15 | 60.12 | 1,312 | 1,614 | 5,987 | 5,871 | 123,501 | 113,972 |
| New integration | 41.88 | 50.24 | 1,344 | 1,848 | 5,806 | 6,421 | 114,966 | 122,633 |
| Consumer | 75.23 | 77.48 | 2,609 | 2,668 | 8,275 | 7,676 | 140,544 | 134,082 |
| All supply per domain | 137.15 | 212.40 | 3,414 | 6,489 | 15,791 | 20,980 | 326,531 | 393,936 |
| Including four consumers | 438.07 | 522.31 | 13,849 | 17,162 | 48,892 | 51,682 | 888,707 | 930,263 |

A consumer used less time on H in 7 of 12 pairs. Median seconds were
70.13 on H and 78.39 on T. H consumers used 4.8% more total tokens and
7.8% more uncached tokens on average. Including publishers and both
integrations, H used 16.1% less summed time, 19.3% fewer generated tokens,
5.4% fewer uncached tokens and 4.5% fewer total tokens. Of the 84.24
seconds saved per domain, 75.25 came from upstream work. The full
difference ranged from 35.57 seconds on freight to 110.91 on music.

### Observed cost per consumer as more decisions share the same supply

Each row allocates both integrations plus the shared contract once, then
adds the actual consumer submissions in fixed task order 1 through N.
First tasks include allocation optimizers. The changing task mix affects
the observed means. The fixed component is arithmetic amortization.

| Consumers per domain | H fixed seconds each | T fixed seconds each | H all seconds each | T all seconds each | H all tokens each | T all tokens each |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 137.15 | 212.40 | 228.14 | 302.39 | 477,610 | 534,219 |
| 2 | 68.57 | 106.20 | 152.30 | 188.69 | 314,066 | 337,369 |
| 3 | 45.72 | 70.80 | 121.51 | 147.64 | 248,265 | 265,800 |
| 4 | 34.29 | 53.10 | 109.52 | 130.58 | 222,177 | 232,566 |

Both approaches amortize the same way. Time excludes external grading,
design, orchestration, operator approvals and development of both frozen
stacks. Parallel runs and host load affect variability. These [native
counters](receipts/usage.json) include tool context. This is a single
paired sample per task with three shared upstream environments. Treat
small differences as inconclusive. No prices, human productivity, user
adoption or savings at runtime are inferred.

## Design and audit trail

We froze the [application and both stacks](freeze.json) at `0ab2773`
before three independent designers began. The run protocol is in
[PLAN.md](PLAN.md). Public instructions, scoring and host assembly were
committed at `e81ebb8`. Hidden dossiers and the public business briefs
were committed at `91da05b` before publishers started. Each designer
delivered an executable oracle, six synthetic dossiers and four tasks.
They reported spot checks across their tasks. These are independent of
the answers submitted by participants, with no independent human audit.

| Domain | Downstream decisions using the same three sources |
|---|---|
| [Freight](a/CORE.md) | [Global allocation](a/1.md), [continuity](a/2.md), [disruption impact](a/3.md), [independent fallbacks](a/4.md) |
| [Music rights](b/CORE.md) | [Scarce licences](b/1.md), [retroactive clearance](b/2.md), [withdrawal cascades](b/3.md), [royalty runs](b/4.md) |
| [Energy](c/CORE.md) | [Firm retirements](c/1.md), [historical close](c/2.md), [stress test](c/3.md), [fair sharing](c/4.md) |

The 42 timed authors include six publishers, six original integrators,
24 decision writers and six fresh integrators. Each had a fresh session
of GPT-6.3 Astra high. The three case designers are additional. Authors
worked in separate handoff folders under instructions to read only their
kit, on a shared host. They could run their own in-memory checks. They
did not receive grades, hidden cases or peer solutions. The two consumer
groups received the same tasks and interface, their own publisher's
contract and its type dependencies. They never needed wire layouts. The
experiment tests a known subscription. It does not test marketplace
discovery or whether strangers independently agree on a vocabulary.

The host installs local modules in both arms. H shares typed source
declarations and uses the existing SDK to build a separate contract
per decision. T shares a typed TypeScript adapter with the same transport
capabilities, validating data and selecting providers once in reusable
code per domain. Consumers on both paths write a schema and decision.
The host explicitly supplies each contract ID, grants access via scoped
index records and assembles bindings. Integrators get no other mappings
or consumer code. Initial submissions were frozen at `61db648`, `23d37ac`
and `676ca52`. Through `c165eaf` only six extra.ts files were added.
The graders never corrected submissions. Strict TypeScript and runtime
scoring with esbuild are separate.

Each provider family covers all three journals. The first reads tuples
via Filesystem, Git and Memory. The second uses a new nested format via
Memory, SQLite and Filesystem. Each equivalent profile has a close
alternative differing in one semantic claim. Each deployment uses
a distinct selection of new versus original profiles per journal.
An operator can call four decisions against a common physical dataset.
All servers are actual local upstream packages. No commercial APIs or
customer records were used.

We require the exact normalized journals and answer along with exact
MCP tool arguments, call counts and order. Valid requests run for each
subscriber at every mix. The 44 negative controls per mix rotate among
the four consumers. They cover scope, completeness, digest, ambiguity,
unknown versions, bad inputs, malformed rows and isolated violations of
each of three keys per journal. The first phase runs controls only on the
original mix. A correct refusal is insufficient if a prohibited read
occurred. The 4,680 executions reuse 72 distinct decision and dossier
pairs. They are correlated. Data is small and source membership is fixed.
This study cannot establish performance at scale.

## Reproduce

From this folder run `python3 report.py` to inspect the recorded results
and `node network.mjs` to inspect the published manifests. For a fresh
run install the workspace and follow the [server setup](../real-trial/README.md#replay)
through the two pip installs, then use `cd ../network-trial && sh replay.sh`.
This checks the frozen files, compiles all submissions and compares the
exact live results and published manifests with saved receipts. The
[Linux job](../../../../.github/workflows/foundation.yml) runs the domains
in parallel. No additional model calls are involved.

[prepare.py](prepare.py) recreates author handoffs. For example,
`python3 prepare.py /tmp/study pha iha uha1 rha` creates kits for a
publisher, initial integrator, one consumer and the replacement integrator
on H in freight. Use an empty destination. The repository now includes
the hidden answers, so reuse the machinery with new cases for a blind
comparison. [collect.py](collect.py) extracts counters from the original
parent's local child-session logs only. The repository contains aggregate
session counters without prompts or private logs.
