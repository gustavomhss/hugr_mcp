# Measuring agent work on imported workflows

Each catalog ID can have several distinct questions. Track the operator's input, the reads and transformations the agent would otherwise perform, and the evidence needed for the answer. An offline contract qualifies only its declared question. Keep the integrated workflow isolated until it has its own proof.

The next selected source path is the [PagerDuty grouping session](pagerduty-grouping-session.md): one explicitly configured service, bounded HTTP reads and retained source observations. It remains a connected candidate. Its observation-result contract and installed/live acceptance gates are explicit; earlier normalized model results are not silently applied to the REST implementation.

The [current-contract applicability review](../evidence/agent-utility/pagerduty-current-contract-review.md) identifies the changed starting scope, source representation and full-evidence delivery. Utility for that REST/report contract remains `NOT_MEASURED`. The [one-execution capture command](pagerduty-live-capture.md) prepares local account evidence, but its synthetic proof is neither a consumer comparison nor live acceptance.

## Pilot contracts

| Catalog ID | Starting input and operator question | Reads and checks to move out of the agent | Existing offline boundary |
| --- | --- | --- | --- |
| [aws-rds/db_cost_optimizer](../evidence/aws-rds/db_cost_optimizer.md) | Configured region and selected instances. Which configurations need review? | Read scoped instances and optional reservation pages, bind identities and show unavailable context. No inferred savings. | Configuration observations supplied by caller. The staged collector still needs installed and authorized integration evidence. |
| [pagerduty/alert_grouping_diagnosis](../evidence/pagerduty/grouping_observation_snapshot.md) | Service name or ID. Which grouping setting applies? | Resolve one service, list settings and check the referenced detail. Distinguish empty, ambiguous, truncated and unavailable. | Grouping percentage from supplied alert and group counts. Cannot identify a configuration. |
| [vercel/check_gated_promotion](../evidence/vercel/check_duration_snapshot.md) | Project, selected deployment and required checks. Which check is blocking? | Confirm candidate identity and check state. Skip list discovery for an explicit ID. Require positive evidence for each required check. No promotion action. | Durations against supplied budgets. Cannot prove approval. |
| [sentry/release_regression_analysis](../evidence/sentry/release_issue_delta_snapshot.md) | Organization, version and project scope. What changed? | Resolve release and comparable issue sets. Preserve error type, filters, magnitude, pagination and coverage. | Arithmetic on supplied new and resolved counts. No release attribution. |
| [stripe/transaction_dispute_evidence_chain](../evidence/stripe/issuing_evidence_chain_snapshot.md) | Dispute or transaction ID. Which links are supported? | Resolve references in order, verify identities, retain separate absent, unknown and partial states. | Caller supplies dispute-first observations. Transaction-first discovery remains separate. |

## Comparison protocol

1. Freeze operator questions, policies, known inputs, synthetic observations and expected answers before testing a candidate. Keep the characterization of the imported handler separate. The [baseline record](../evidence/agent-utility/baseline.md) specifies the scenarios.
2. Compare an agent using existing operations including native batches, an agent preparing a snapshot where the question is equivalent, and an agent calling a composite. Mark non-equivalent paths inapplicable. Include discovery and all preparation. Report the already-prepared input case separately.
3. Use identical scope, model, client, time window, budget and data. Separate mock and authorized provider runs. Pair and randomize paths, split cold and warm runs, reserve unseen examples and record every failed attempt. Start with five repetitions per path to estimate variance before sizing a comparative run.
4. Count correct and complete answers, appropriate abstentions, wrong approvals and false absence. Record model rounds, input/output/cached tokens including secondary models, MCP calls, logical reads, actual HTTP attempts and pages, latency to useful answer and total latency. Keep serialized bytes separate. Retain the exact source SHA, client versions, fixtures, CI run and artifact for each result.
5. Block any critical false approval, unsupported causal assertion, false absence, scope leak or silent evidence loss. Require at least baseline accuracy and reproducible task-level benefit. Proposed initial targets are one fewer median agent round, 20% fewer total tokens or 20% less median end-to-end time. Investigate increases above 10% in provider reads, latency or tokens. Freeze thresholds before confirmatory trials. A green replay suite alone cannot establish these gains.

Track the offline qualification, connected qualification and measured utility separately. Any promotion still requires the [tool standard](tool-standard.md) and [qualification workflow](qualification-workflow.md).

The [local model sweep](../evidence/agent-utility/local-model.md) measures tool choice, evidence coverage and answer correctness separately on the synthetic PagerDuty and Vercel pilots.

## Retained exploratory model receipts

The [Sentry comparison](../evidence/agent-utility/sentry-model.md) retains 18 attempts on six selected cases. The [eight-pilot comparison](../evidence/agent-utility/eight-model.md) retains 48 attempts on sixteen selected cases across five providers. Both compare individual observations, a normalized batch and calculated text with complete evidence retained by the local client. Their checked-in receipts replay recorded calls through the official MCP client without contacting a model or provider.

These are single-pass exploratory studies on synthetic, already selected inputs. Both miss the proposed 20% token-saving target against the normalized batch; unsuccessful answers and unfavorable cases remain included. They do not satisfy a repeated confirmatory study, measure source selection or live collection, qualify another contract, or replace the separate [Utility48](../benchmarks/utility48/RESULTS.md) evidence. Receipt replay verifies consistency with the frozen tasks and reported usage; it cannot independently authenticate upstream token counts.
