# Elastic IP inventory — supplied address binding reconciliation

The original `aws_ec2_elastic_ip_inventory` live handler and its tests remain unchanged and unqualified. The bounded candidate `aws_ec2_address_binding_snapshot` answers: **For these selected addresses, which supplied association observations differ from their supplied expectations?** It performs pure analysis of operator-supplied aliases. It makes no provider calls and requires no credentials.

## Input and scope

The strict input contains `scopeAlias`, `capturedAt` in epoch seconds, `selectionState` (`complete` or `partial`), the fixed basis `supplied_selected_address_binding_expectations`, and 1–24 rows. Each row contains a unique address `alias`, an explicit nullable `expectedTargetAlias`, `observationState` (`associated`, `unassociated`, or `unknown`) and an explicit nullable `observedTargetAlias`.

Aliases use the shared `observationId` contract: 1–48 letters, digits, underscores or hyphens. They must represent synthetic or normalized labels, not raw provider identifiers. Unexpected input fields are rejected. Address aliases must be unique within the selection. Expected and observed target aliases may be reused across different addresses; this tool does not impose one-address-per-target topology.

`expectedTargetAlias: null` explicitly means that the selected address is expected to be unassociated. It never means that the expectation is missing. An `associated` observation requires a non-null observed target. Both `unassociated` and `unknown` require a null observed target; their different states retain the distinction between a known lack of association and unavailable evidence.

## Deterministic assessment

| Expectation | Observation | Classification | Score contribution |
| --- | --- | --- | --- |
| Named target | Associated with that target | `matched_association` | Known match |
| Explicit null | Unassociated | `matched_unassociated` | Known match |
| Named target | Unassociated | `missing_association` | Known mismatch |
| Explicit null | Associated with a named target | `unexpected_association` | Known mismatch |
| Named target | Associated with a different named target | `different_target` | Known mismatch |
| Named target or explicit null | Unknown | `unknown` | Excluded from the denominator |

The score is `100 × mismatches / known observations`, rounded to two decimals. Mismatches are the sum of missing associations, unexpected associations and associations to a different target. Confidence is `known / selected` without rounding. A declared partial selection or any unknown row produces the partial verdict and a degraded source. A partial declaration does not invent a count for unselected addresses or further alter the defined coverage ratio.

Findings retain the supplied scope, capture time, basis, selection state and all row fields, add the classification, and include selected/known/unknown counts, each class count, total mismatches and a nullable mismatch percentage. Rows and affected address aliases are sorted deterministically by alias. Only known mismatches enter the affected list.

If every observation is unknown, the analytical core returns `not_scored` with `insufficient_evidence`, a null mismatch percentage and complete typed findings. It does not create a zero score or a successful envelope. An opted-in runtime adapter publishes those findings through the separate `hugr/unscored/1` error record described in [the unscored evidence contract](../../../../../docs/unscored-evidence.md). Provider tests validate those unscored findings locally without importing runtime implementation code.

## Example interpretation

One row from each class gives six selected addresses, five known observations, three mismatches and one unknown. The mismatch score is 60, confidence is 5/6, and the verdict is partial because one observation is unknown. An explicitly expected and observed unassociated address is a match. Two addresses associated with the same supplied target can both be matches.

This reconciles supplied bindings only. It does not discover unused resources, establish network health or connectivity, produce live inventory, estimate charges or savings, advise releasing an address, infer onset, or execute a change. The supplied expectations and observations are not independently verified and do not establish operational intent. The original handler's cost and release statements are not carried into this candidate.

## Qualification boundary

The analytical suite covers every classification, unknown versus known unassociated observations, explicit target nullability, repeated target aliases, strict input fields, duplicate address aliases, selection and alias limits, complete and partial selections, unscored findings, rounding, deterministic permutations and non-mutating result semantics. Its 24-row fixture uses maximum-length address and target aliases and validates the complete envelope with `prepareQualifiedEnvelope` below the 20,000-byte bound. The executed fixture logs `HUGR_BINDING_TOPOLOGY_VALIDITY`; its measured envelope is 11,430 UTF-8 bytes. The literal zero-provider-call field is supported by source inspection, not network instrumentation.

The module is available through `@hugr/aws-ec2/address-binding-snapshot`. The [qualification record](../../../../../evidence/aws-ec2/address_binding_snapshot.md) records the reviewed offline scope, 22 analytical cases and scored/unscored stdio evidence from [candidate Foundation CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48813899768), which passed 18/18 jobs. The exact production-registration commit and final 55-tool standalone installation gate are recorded in [PR #28](https://github.com/gustavomhss/hugr_mcp/pull/28) before merge. This qualification does not extend to the original live handler or its name.
