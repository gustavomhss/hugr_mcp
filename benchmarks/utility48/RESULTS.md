# Utility48 operational results

**The seven paired tasks showed no measured advantage from making the HuGR snapshots available.** All fourteen consumers submitted schema-valid answers scoring **100/100** against the frozen rubrics. The independent review found no observed critical error. Quality tied in every pair. Under the preregistered comparison, which includes discovery, the HuGR-available arm had greater recorded byte costs in all seven pairs and more operations in three. All seven full-cost comparisons therefore classify as **regressions** for this sample.

This answers the bounded operational-evidence question with a negative result; it does not show that the 108 qualified contracts are incorrect. The consumers actually performed the tasks. A later CI replay verifies their retained calls and evidence without generating new model decisions. Integration acceptance additionally requires the required Linux lane and the implementation PR's tested/merged-tree receipt.

## Evidence and scope

The [protocol](PROTOCOL.md), [independent case review](CASE_REVIEW.md), [consumer instructions](CONSUMER.md) and [freeze manifest](freeze.json) were fixed before the measured sessions. The [machine-readable summary](results/summary.json), [orchestration receipt](results/orchestration.json) and [complete session ledgers](results/sessions/) retain all fourteen results. The [independent result review](results/REVIEW.md) and [critical-error receipt](results/critical-review.json) separately verify the submitted answers, source equivalence, input normalization, byte accounting and observed critical-error outcomes.

- Frozen study commit: `7e5af2ad6a30beb226883cca508a0fcc86183dde`.
- Study manifest SHA-256: `0fccf5447ae361d3d72cd3ea5c7fa0b54b698c5ef726d04a150073bfea6fce03`.
- Product baseline: `613e82816b7db87e6eec9dc2fb06b137d07539e0`.
- Accepted standalone archive SHA-256: `78bb0e558550a700f9304001f1461d43c42ee16829c9a9cb3e40c40faa00b744`.

The sample covers payment-attempt aggregation, directed dependency reachability, route configuration comparison, missing-evidence cases and one direct-read control. It contains seven task pairs and one fresh consumer per arm in each pair. Each consumer started with `fork_turns="none"`, the same inherited default model selection, the same frozen instruction template and a budget of 24 recorded analytical operations. No replacement session was used. The platform did not expose an exact backend model revision or sampling seed.

Both arms received the same synthetic observations, interpretation rules, answer schema and optional local calculation interface. The HuGR arm additionally had the relevant published snapshot available. Reading observations and preparing snapshot arguments were part of the recorded work. Raw observations remained available to both arms, and using the snapshot was optional. In particular, the payment source already contained per-cohort outcome counts for both arms; this study did not measure upstream collection of individual payment events or production of those exports.

## Results by task

“Operations” includes discovery, source reads, local calculations, snapshot invocations and rejected attempts; a successful final submission is separate. “Analysis bytes” below is the sum of consumer request and presented-result JSON bytes **excluding discovery and final submission**. It is not a token count or an estimate of reasoning effort. All fourteen answers scored 100/100 and passed their answer schema.

| Case | Conventional operations | HuGR operations | Conventional analysis bytes | HuGR analysis bytes | HuGR snapshot invocations |
| --- | ---: | ---: | ---: | ---: | ---: |
| `payments-complete` | 4 | 4 | 3,270 | 6,020 | 1 |
| `payments-unresolved` | 2 | 2 | 1,316 | 1,316 | 0 |
| `dependencies-complete` | 3 | 4 | 2,407 | 8,047 | 1 |
| `dependencies-partial` | 3 | 4 | 2,066 | 7,420 | 1 |
| `routes-complete` | 3 | 4 | 4,010 | 15,647 | 1 |
| `routes-unresolved` | 3 | 3 | 3,326 | 3,326 | 0 |
| `raw-control` | 2 | 2 | 1,928 | 1,928 | 0 |
| **Total** | **20** | **23** | **18,323** | **43,704** | **4** |

The conventional payment consumer used one local calculation; its HuGR counterpart used one snapshot call instead, so both took four operations. The two dependency cases and the complete route case each added a snapshot invocation without avoiding either source-page read. Their conventional counterparts answered correctly from the same observations.

Three HuGR consumers chose the raw observations alone: `payments-unresolved`, `routes-unresolved` and `raw-control`. Their analysis bytes and operation counts tied the conventional arm. Their full costs were higher because discovery also retrieved and presented the additional HuGR interface. These are valid observations about optional tool availability, but they do not demonstrate the utility of an executed snapshot.

There were **four snapshot invocations**, all returning scored `hugr/1` results: one payment call, two dependency calls and one route call. The partial dependency case retained a descriptive denominator and returned a scored result with partial evidence. **No consumer invoked an unscored response path.** The two cases without a determinate denominator were answered directly from raw evidence. Existing unscored contract and installation tests remain separate evidence; this operational study does not add consumer-use evidence for that response path.

## Aggregate operations and bytes

The following counts describe the seven sessions in each arm. They are local study operations and logical MCP calls, not live provider API requests.

| Count | Conventional | HuGR available |
| --- | ---: | ---: |
| Recorded analytical operations, including discovery | 20 | 23 |
| Recorded analytical operations, excluding discovery | 13 | 16 |
| Discovery operations | 7 | 7 |
| Source-page calls | 12 | 12 |
| Snapshot invocations | 0 | 4 |
| Local calculations | 1 | 0 |
| Repeated operations, rejected attempts and transport errors | 0 | 0 |
| Successful final submissions | 7 | 7 |

The SDK figures count UTF-8 bytes of serialized logical request/result objects recorded by the bridge. They exclude transport handshakes, JSON-RPC framing and operating-system overhead. The consumer figures count the bridge request and the JSON result actually presented under the frozen projection policy, excluding host-tool framing and the stdout newline. These are distinct measurements and must not be added together as a purported total context size.

### Logical SDK objects

| Scope | Arm | Request bytes | Result bytes | Request + result bytes |
| --- | --- | ---: | ---: | ---: |
| Including discovery | Conventional | 1,795 | 18,991 | 20,786 |
| Including discovery | HuGR available | 6,834 | 12,377,073 | 12,383,907 |
| Excluding discovery | Conventional | 1,550 | 15,827 | 17,377 |
| Excluding discovery | HuGR available | 6,344 | 37,375 | 43,719 |

### Consumer requests and presented results

| Analytical scope | Arm | Request bytes | Presented bytes | Request + presented bytes |
| --- | --- | ---: | ---: | ---: |
| Including discovery | Conventional | 2,415 | 39,863 | 42,278 |
| Including discovery | HuGR available | 6,602 | 81,691 | 88,293 |
| Excluding discovery | Conventional | 2,142 | 16,181 | 18,323 |
| Excluding discovery | HuGR available | 6,329 | 37,375 | 43,704 |

Successful final submissions are outside the analytical budget and those tables. Each arm submitted 3,871 bytes of answer objects. Their submission-command requests added 4,582 bytes and their presented submission receipts added 3,969 bytes per arm. Including those terminal interactions, all recorded consumer request-plus-presented bytes total **50,829** for conventional and **96,844** for HuGR available. Setup instructions and unobserved model activity are not included in that bridge accounting.

The four HuGR calls contained **4,411 bytes of normalized snapshot arguments**. The ledger preserves those arguments together with the observations used to prepare them. The conventional arm's single calculation retained 387 input bytes and 779 code bytes. These records make explicit transformations inspectable; they do not quantify the mental effort of interpreting sources or constructing arguments.

## Discovery and what remains after excluding it

The production `tools/list` response contained all 108 registered descriptors and occupied **1,762,362 bytes** per fresh HuGR session. The entire object is retained as a content-addressed blob; storage deduplication does not reduce the bytes charged to each observed discovery. The conventional source descriptor added 452 result bytes in either arm. Consequently, discovery results across seven sessions totaled 3,164 bytes for conventional and 12,339,698 bytes for HuGR available, before counting their requests.

Consumers did not receive all 108 schemas. The frozen client projection presented the source descriptor and, in the HuGR arm, only the relevant snapshot's name, description, input schema and annotations. Across the seven sessions, presented discovery totaled 23,682 bytes for conventional and 44,316 bytes for HuGR. Both the complete SDK object and the smaller presented view are reported; neither substitutes for the other.

This was fresh-session discovery. A long-lived client's cross-task cache was **not measured**, and no cached-performance conclusion follows from these numbers. Excluding discovery is a useful decomposition of the observations, not a measured cache experiment. That decomposition still shows higher analytical bytes in all four cases that invoked a snapshot, with unchanged answer quality. The other three cases tie once discovery is removed. No measured advantage emerges from the recorded invocation work after excluding discovery.

## Real consumption and CI replay

The fourteen submitted answers came from fourteen independently initialized consumers executing the task interface. They were not scripted answers produced by the oracle or by deterministic replay. The [orchestration receipt](results/orchestration.json) records the launch order, context policy, consumer identities and absence of replacement sessions. The [independent review](results/REVIEW.md) separately checked the retained operations, answer schemas, rubrics, normalization and critical errors without executing new consumers or snapshots.

The checked-in summary records **`replay: "NOT_RUN"`** for every session because it was generated before the required CI replay. That historical status must remain honest. The Linux checker verifies the frozen inputs, the exact historical product archive retained in [product/](product/), complete ledgers, independent receipts and recomputed metrics, and replays the recorded source, calculation and snapshot operations. It requires the recomputed report to equal the recorded summary apart from the replay flag. Its generated `verification.json` and the implementation PR's CI receipt establish the observed replay/integration result; this report does not invent a run ID or declare a future run successful.

This is replay of the product version that generated the recorded evidence. It does not qualify a future product version or require future distribution archives to retain this historical hash. Current distribution acceptance remains a separate required gate, independent of the historical replay lane. A changed product needs evidence applicable to its actual changes rather than a relabeling of this study.

Replay preserves the original measured bytes. Only the nonsemantic `generated_at` clock field of scored `hugr/1` envelopes is normalized for result comparison. Findings, decision fields, errors and unscored evidence are not normalized away. A successful replay validates the recorded calls and calculations; it does not establish that fresh model consumers would make the same choices or answers again.

## Decision and limits

F3-U1's limited evidence question is answered: **representative operational utility was measured, and this sample demonstrated no advantage.** Its required Linux integration gate is a separate verification of that retained result. A negative comparison is not a reason to replace valid sessions, tune the rubric after execution or add tasks in search of a victory.

The experiment does not establish utility across all 108 tools, production provider behavior or performance across models and users. It is a small, selected sample with one consumer per arm, synthetic source exports and perfect rubric scores in both arms. Tokens, end-to-end latency, model cost and cognitive effort were not measured. The shared filesystem was constrained by instructions, not by a security-enforced information boundary; the ledgers do not attest to hidden model activity.

The result supports a concrete design requirement: a proposed tool must justify the operator work it removes after accounting for observation acquisition, input preparation, discovery and result interpretation. Adding another callable name or reproducing a result the consumer can already obtain from a small source is not evidence of operational benefit. Future designs need their own task-level qualification and an honest comparison, including unfavorable outcomes. This report does not promote a design, change the existing 108 contracts or select another expansion batch.
