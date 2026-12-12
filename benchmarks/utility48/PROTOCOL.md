# Utility48: preregistered operational comparison

## Question and scope

This block measures how model consumers answer bounded operational questions when a qualified offline HuGR snapshot is available, compared with access to the same conventional observation tools. Acquisition and preparation of snapshot inputs belong to the measured workflow. Correctness, calls and bytes are separate outcomes.

The product baseline is main commit `613e82816b7db87e6eec9dc2fb06b137d07539e0`, tree `c048dc6efcfd942c71e1a7156289e869e6f87075`. Its standalone archive has SHA-256 `78bb0e558550a700f9304001f1461d43c42ee16829c9a9cb3e40c40faa00b744`; [PR #56](https://github.com/gustavomhss/hugr_mcp/pull/56) and [Foundation run 49019979152](https://github.com/gustavomhss/hugr_mcp/actions/runs/49019979152) bind the packaging evidence. The benchmark records the actual launcher and immutable product identity it uses.

There are seven task pairs and fourteen fresh consumer sessions. Sources are synthetic and read-only. The sample covers three existing snapshots and one simple control; it is not a random sample of the 108-tool registry. No product analyzer, contract, catalog entry or legacy implementation changes are authorized by this protocol. Live provider collection, public publication and new designs remain separate decisions.

| Case | Operational distinction |
| --- | --- |
| `payments-complete` | Correct aggregation and descriptive denominators for supplied payment-attempt outcomes. |
| `payments-unresolved` | Known outcomes, pending outcomes and missing evidence remain distinct. |
| `dependencies-complete` | Directed dependency paths, deduplication and observed cycles. |
| `dependencies-partial` | Known paths remain useful without asserting independence from missing edges. |
| `routes-complete` | Requested configuration comparisons use the correct route/project identities. |
| `routes-unresolved` | Unresolved comparisons preserve known facts without inventing a score or confirmed absence. |
| `raw-control` | A source observation can answer the question directly; composite analysis is optional. |

The qualified names are `stripe_payment_attempt_outcome_snapshot`, `pd_dependency_reachability_snapshot` and `vercel_route_configuration_comparison_snapshot`. Existing contract and serialization evidence is reused within its original scope; this study addresses the separate operational-evidence gap.

## Freeze before consumers

The immutable study manifest must bind this protocol, all task prompts, source data, public interpretation rules, answer schemas, private expected answers and rubrics, harness code, consumer instructions, product identity and execution order by content hash before any measured consumer starts. The case author derives expected answers from observations and public semantics, not from executed analyzer outputs. A different reviewer independently checks those answers before the freeze.

Syntax, harness-integrity and schema preparation may precede the freeze. Do not use candidate output to rewrite an expected answer. A discovered substantive case, oracle or harness defect requires a versioned correction, retention of the original record and explicit disclosure. Do not silently replace failed sessions or add favorable tasks after seeing results.

Case order is fixed by the manifest. Conventional runs first in odd-numbered pairs and HuGR first in even-numbered pairs. Start each session in a new agent context with `fork_turns="none"`, using the same available default model/configuration. Neither arm receives previous answers or another session's history. A service label is not proof of an exact backend version, seed or sampling configuration; record what is actually observable.

## Arms and common resources

Both arms receive the identical operator task, observation-source descriptions, domain interpretation rules, answer schema, budget and access to all raw observations relevant to that case. Source tools describe ordinary synthetic observations; they do not secretly supply a prepared HuGR result or the answer rubric.

Here, raw means the unmodified synthetic source observation, not an authenticated provider API response. Payment sources already contain per-cohort outcome counts available equally to both arms. The study measures retrieving and transforming those observations, not the upstream work of collecting individual payment events, verifying provider provenance or producing the source exports.

- **Conventional:** observation reads and the shared calculation facility.
- **HuGR available:** those same facilities plus discovery and invocation of the relevant qualified production snapshot.

Consumers choose which observations to read and whether calculation is useful. HuGR use is optional, including in the simple control. Do not force the conventional consumer to read an entire source if fewer observations answer the task. Do not suppress a valid conventional calculation or require an unnecessary composite invocation.

The HuGR consumer must obtain its observations and prepare the snapshot arguments. No prebuilt canonical snapshot input, precomputed aggregation, hidden alias mapping or free normalizer is supplied only to that arm. Public mappings and interpretation rules are identical in both arms. The ledger retains source reads, calculation scripts, calculation results, snapshot arguments, errors and retries so preparation is visible.

The shared `calculate` facility accepts explicit JSON input and a JavaScript function body returning JSON, evaluates it with Node's `vm` facilities and returns JSON. It is a bounded convenience for arithmetic, graph traversal and input transformation, not a claimed security sandbox. Both arms have the same interface, limits and logging. It has no authorized role in reading repository files, expected answers, another run or external services. Any permitted transformation is recorded; unobserved cognitive effort is not assigned a numeric cost.

## Consumer boundary and budget

Consumers receive only their case prompt, the public tool interface, the allowed source descriptions and the final-answer contract. They must use the provided bridge for observations, calculations and snapshot calls. Reading implementation files, private expected answers, other sessions or unpublished reviewer notes is outside the allowed study workflow. They must not invoke unrelated tools, network sources or provider accounts.

The fixed budget is 24 recorded analytical operations per session, including `discover`, `read`, `calculate`, `call` and rejected attempts. A successful `submit` is allowed outside that cap, records one final answer and preserves it verbatim. Invalid submission attempts count toward the analytical budget and interaction metrics. A session that reaches the budget must submit its best supported answer with remaining uncertainty; the budget is not extended after observing difficulty. Setup and final submission are recorded separately from analytical operations.

The shared filesystem and instruction boundary do not provide adversarial isolation. The study claims independently initialized contexts and audited permitted operations, not security-enforced blindness. Any observed access outside the allowed interface invalidates that session and must be reported. A replacement is allowed only for a documented infrastructure failure or invalid session, never to improve a valid low-scoring result. Retain the original attempt and the reason; permit at most one replacement per affected session before reporting the pair as incomplete.

## Capture and measurement

Each ledger entry preserves its ordered operation, explicit input, result or error, and the exact content presented to the consumer. The official MCP client invokes the actual production launcher for HuGR calls. Conventional source reads use the same documented MCP/bridge presentation policy. The bridge does not summarize or edit one arm's result selectively.

| Dimension | Frozen interpretation |
| --- | --- |
| Decision correctness | Apply the case's frozen expected answer and rubric to the submitted answer. Preserve item-level passes, omissions and errors, including unsupported claims and lost distinctions. |
| Operations | Count discovery, source reads, calculations, snapshot calls and rejected attempts separately; also report their total. These are local study operations, not measured provider API calls. |
| SDK request/result bytes | UTF-8 bytes of the serialized SDK request/result objects recorded by the bridge. Report requests and results separately and summed. This excludes unobserved JSON-RPC framing, handshake and operating-system transport overhead. |
| Presented bytes | UTF-8 bytes of the serialized JSON result emitted to the consumer, excluding the final stdout newline and host-tool framing, under the same fixed rendering policy for both arms. Report separately from SDK object bytes. |
| Preparation | Preserve input transformations, explicit data and snapshot arguments. Do not estimate mental effort or equate script length with cognitive cost. |
| Tokens | `NOT_MEASURED`; no conversion from bytes and no claim about provider billing. |
| End-to-end latency | `NOT_MEASURED`; execution scheduling and tool timestamps are not substituted for controlled consumer latency. |
| Live provider behavior | `NOT_RUN`; no credentials, account traffic or live collection are exercised. |

MCP results can contain both text and structured content. Their duplicated representation remains visible in the object-byte accounting. The product's 20,000-byte cap applies to the canonical scored or unscored object, not the complete SDK result or study ledger. Do not trim findings to improve a metric.

Discovery and schema information have a cost when requested. Record whether relevant tool descriptions are supplied initially or discovered, and apply one consistent policy across cases. Report discovery and analytical costs separately as well as together. Extra tool availability in the HuGR arm is part of its setup; do not conceal that material in a purported full-context saving.

The discovery presentation contains the conventional `source_read` descriptor and, in the HuGR arm, only the snapshot descriptor relevant to that case. Both descriptors use the same client projection: name, description, inputSchema and annotations. The actual production `tools/list` result contains all 108 registered descriptors, including output schemas; retain that full SDK object as a content-addressed blob and charge its original serialized size to the session's discovery total. Presented discovery bytes describe the filtered view actually shown, not the entire SDK object. This is a fresh-session discovery cost; the experiment does not measure a long-lived client's cross-task cache. Invocation results retain their complete text and structured content.

## Evaluation and outcome rules

The independent evaluator sees frozen expected answers, full submitted answers and ledgers after consumers finish. It checks that the evidence used was available to both arms and applies the same rubric. Exact typed fields are compared after only the ordering or numeric tolerance explicitly allowed by the case contract. Do not reward verbosity, unstated assumptions, invented causes or unsupported operational guarantees. Report any manual interpretation or disagreement rather than silently overriding an automatic result.

The grader validates the public answer schema and awards each rubric item only when every named field exactly matches the frozen expected value. Object-key order is irrelevant; array order follows the public task rule. Every expected field must occur exactly once across a 100-point rubric. A fully correct answer requires both a valid schema and 100 points. Schema validity remains a separate quality dimension: an answer with unsupported extra fields cannot tie a valid answer merely because both receive 100 field points. The oracle's `criticalErrors` are prompts for an independent manual review, not automatically asserted failures; record the review's actual findings separately.

Publish every pair, including the control, invalid attempts and unfavorable outcomes. Give the raw numerator and denominator for rubric correctness; do not pool different tasks into a claim of calibrated accuracy on the full product. Do not apply the HuGR-Lean reduction floor or any other project's target.

For each pair, report whether HuGR correctness improved, tied or regressed and show the separate changes in calls, SDK bytes and presented bytes. Dominance uses rubric points, schema validity and independent critical-error review as separate quality dimensions; its cost dimensions are total recorded analytical operations, total logical SDK request-plus-result bytes including discovery, and total consumer request-plus-presented JSON bytes. Report the individual byte/call components as well, without assigning a separate vote to every decomposition of the same total. A **gain** requires no worse correctness or unsupported-claim outcome, no increase on those cost dimensions and at least one strictly better measured dimension. A **regression** is the reverse dominance relation. A **tie** means all of those measured dimensions tie. All other combinations are a **tradeoff**; no arbitrary exchange rate between correctness, calls and bytes is introduced. An availability arm that never invokes HuGR remains a valid availability-policy observation, but cannot demonstrate the utility of an executed snapshot.

Seven pairs with one consumer per arm provide descriptive evidence for these tasks and this model configuration. There is no significance test, population estimate, causal generalization to all users or superiority claim across the 108 tools. Favorable results do not erase regressions. A valid result with no demonstrated gain is still a completed comparison and must be reported as such.

## Completion and integration

The bounded block is complete when all fourteen sessions have valid retained records, the independent rubric review is finished, a per-pair report includes preparation and unfavorable outcomes, and Linux CI verifies the checked-in evidence and replay machinery. An incomplete or invalid pair is reported as such and prevents a claim that all seven comparisons completed. There is no search for additional victories after execution.

Replay checks source identity, recorded transformations, production invocation, stable semantic results and metric calculations. It does not recreate a fresh model decision or establish repeatability of consumer behavior. Dynamic nonsemantic report metadata must be identified explicitly if excluded from replay comparison; task findings and decision fields cannot be excluded to make a replay pass.

The implementation PR must preserve the 108 contracts and inventory, pass the required Foundation lanes and identify the reviewed, tested and merged trees. Existing qualification is reopened only for a specific discovered defect or code change. The final gate decision records **representative operational evidence measured**, its actual outcome and scope. Any expansion or adoption decision must state those limits explicitly; this protocol does not certify every tool's utility or change their existing qualification status.
