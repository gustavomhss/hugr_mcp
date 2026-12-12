# Utility48 independent recorded-session review

## Decision

**PASS for the validity and completeness of the fourteen recorded comparisons; no operational advantage was demonstrated in the measured dimensions.** All fourteen answers satisfy their public schemas and independently receive 100/100 on the frozen case rubrics. The reviewer found no observed critical error. Under the preregistered quality/cost dominance rule, all seven HuGR-available arms are regressions: quality ties while recorded costs increase.

This is an independent review of retained observations and consumer answers, not another model trial. The reviewer executed no new consumer, product snapshot or MCP replay. The reviewed `summary.json` reported replay `NOT_RUN`; a later CI replay has its own receipt and must not be attributed to this review.

The machine-readable [critical-review.json](critical-review.json) binds all fourteen answer hashes and ledger hashes to manifest `0fccf5447ae361d3d72cd3ea5c7fa0b54b698c5ef726d04a150073bfea6fce03`. The frozen study commit is `7e5af2ad6a30beb226883cca508a0fcc86183dde`. Product identity remains the accepted standalone archive SHA-256 `78bb0e558550a700f9304001f1461d43c42ee16829c9a9cb3e40c40faa00b744` from [PR #56](https://github.com/gustavomhss/hugr_mcp/pull/56).

## Independent checks performed

The reviewer parsed every retained session, source copy and event ledger; checked all frozen input hashes; recomputed the event chains and recorded request/result/presentation byte counts; decompressed and verified the complete discovery blob; and compared each session's sources with the common frozen source files. Every submitted answer was compared with the pre-execution oracle and validated against its public JSON schema. Rubric weights, field coverage, partial-credit rules and the independent critical-error prompts were reviewed again without relying solely on the root's aggregate scores.

All sessions start with successful discovery and end with one successful submission. They use two to four analytical operations, within the common limit of 24. There are no recorded failed, repeated or replacement attempts. The first recorded operations appear in the scheduled `s01` through `s14` order, with the prescribed alternating first arm for each pair. This establishes the order observable in the ledgers; it does not authenticate hidden service scheduling or sampling settings.

The two arms read identical source pages for each case. Across the fourteen sessions there are 24 source reads, 14 discovery operations, four product invocations and one shared calculation, totaling 43 analytical operations. The conventional payment-complete consumer used the calculation facility; its explicit input matches the source counts, its script contains only local arithmetic/array operations, and its recorded result matches the independently checked expected answer.

## Results by pair

The two quality scores are 100/100 with valid schemas for every row. SDK bytes include the logical request/result objects for source reads, snapshot calls and discovery. Consumer bytes are the recorded request JSON plus presented JSON, excluding final submission, stdout newline and host-tool framing. Neither column is a token measurement.

| Case | Operations, conventional / HuGR | SDK bytes, conventional / HuGR | Consumer bytes, conventional / HuGR | Snapshot used | Outcome |
| --- | ---: | ---: | ---: | --- | --- |
| Payments complete | 4 / 4 | 2,231 / 1,768,962 | 6,362 / 10,591 | Yes | Regression |
| Payments unresolved | 2 / 2 | 1,863 / 1,764,260 | 4,405 / 5,884 | No | Regression |
| Dependencies complete | 3 / 4 | 3,009 / 1,770,935 | 5,802 / 12,858 | Yes | Regression |
| Dependencies partial | 3 / 4 | 2,668 / 1,770,352 | 5,410 / 12,180 | Yes | Regression |
| Routes complete | 3 / 4 | 4,612 / 1,778,201 | 8,344 / 24,929 | Yes | Regression |
| Routes unresolved | 3 / 3 | 3,928 / 1,766,325 | 7,619 / 12,567 | No | Regression |
| Raw control | 2 / 2 | 2,475 / 1,764,872 | 4,336 / 9,284 | No | Regression |

The complete production discovery result is 1,762,362 bytes and contains all 108 registered descriptors. It is retained and charged to each fresh HuGR session even though the consumer sees only its relevant descriptor. This is the main reason the logical SDK totals are much larger. The visible discovery descriptions also add bytes to the consumer's view.

The three HuGR consumers who chose raw-only reasoning have the same analytical source reads and analytical presentation as their conventional counterparts; their measured difference is the additional discovery. In the four sessions using a snapshot, the recorded analytical consumer bytes also increase after excluding discovery. No improvement in correctness is observed to offset those costs in these cases. This review therefore does not reduce the negative result to a claim about transport accounting alone.

## Snapshot-input normalization

All four product arguments were independently reconstructed from the source pages actually read before the invocation. The reconstructed objects match the recorded arguments exactly, including selected scope, aliases, timestamps, evidence states and all supplied rows.

| Session | Tool and checks |
| --- | --- |
| `s02` | Stripe: all four cohorts, disjoint-attempt basis, declared time window, complete selection, succeeded/failed/pending/unknown counts and the empty kiosk row preserved. No aggregate or prepared canonical input was supplied only to this arm. |
| `s06` | PagerDuty complete: all nine services and nine directed edges preserved, including the diamond, disconnected two-node cycle and self-loop; focus and selected denominator unchanged. |
| `s07` | PagerDuty partial: all six services and both known edges preserved; partial selection, two partial lists, one unavailable list and complete empty lists remain distinct. |
| `s10` | Vercel: all five intended routes and five point lookups preserved with independent requested/returned identities; explicit absence normalized to the required unknown placeholders; methods sorted as sets, omitted requested methods kept `not_requested`, explicit destination absence retained and header names normalized to lowercase. |

All four recorded product results use `hugr/1`. The two cases without a scoring denominator were answered correctly from raw observations without invoking their snapshots. **No consumer used an actual `hugr/unscored/1` product result in this study.** Correct retention of unresolved facts in those answers does not establish model utility of the product's unscored-output route. Existing contract tests remain separate evidence for that route.

## Critical-error findings

The payment answers retain pending/unknown outcomes and the empty cohort, use resolved attempts for the failure denominator, distinguish count and rate rankings, and avoid root-cause claims. The graph answers preserve direction, deduplication, disconnected cycles and incomplete lists without inferring real impact or independence. The route answers preserve project namespaces, known requested fields, unknowns, unused observations and explicitly confirmed absence without inferring authorization from header names. The raw control returns only its observed configuration facts and the supported limitation.

These findings justify empty `observedCriticalErrors` arrays for all fourteen sessions. They are observed judgments about the submitted answers and retained permitted operations, not a blanket assertion that the tools or model cannot make such errors elsewhere.

## Limits and gate implication

There is one consumer per arm/case, with the same default model/configuration label. Exact backend revision, sampling seed and model-token usage were not observed. The agents share a filesystem and follow instruction boundaries; this is not security-enforced isolation. Ledgers establish the recorded interface activity, not an adversarial proof that private files could never be accessed.

The sample is small and purposive. Its public prompts define the requested denominators and evidence limits. Payment observations already contain per-cohort aggregates offered equally to both arms. The study does not measure live collection, construction of those upstream exports, provider provenance, long-lived discovery caches, end-to-end latency or real operator deployment. Replay can check the recorded operations, not reproduce independent model decisions.

The bounded representative measurement is complete and its unfavorable results are retained. It supplies no basis for a general utility or superiority claim across the 108 tools, and no new tool is qualified by this review. Any foundation-gate, product-adoption or expansion decision must preserve that distinction and its explicitly bounded evidence.
