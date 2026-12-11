# Selected interface relationships — offline qualification

- Catalog ID: `aws-ec2/network_interface_diagnosis`.
- Explicit MCP name: `aws_ec2_interface_relationship_snapshot`.
- Scope: `offline_snapshot`; original live implementation remains unqualified.
- Source and strict schemas: [packages/aws-ec2/src/tools/tl_network_interface_diagnosis/snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/8716b08a11705cae825ecca89adaa915669bdb73/packages/aws-ec2/src/tools/tl_network_interface_diagnosis/snapshot.ts).
- Full operator contract: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/8716b08a11705cae825ecca89adaa915669bdb73/packages/aws-ec2/src/tools/tl_network_interface_diagnosis/MIGRATION.md).

## Operator question and bounds

Which selected pairwise interface relationships disagree with supplied same/different expectations, and which cannot be compared from the observations?

The input contains up to 16 anonymous interface observations and 24 pair-and-dimension checks, capture time, fixed basis, selection completeness and interface-collection state. Aliases are ASCII and at most 48 characters. Each check compares VPC, subnet or attached-instance aliases. Duplicate/reversed pairs in the same dimension and contradictory attachment-state fields are rejected.

## Evidence and score semantics

Every interface and check is retained in alias order. Missing observations distinguish absence from a declared complete selection from evidence not supplied. Known values are compared only within the requested dimension. Null is unknown, never a shared identity. Any known detached endpoint makes an attached-instance comparison not applicable, including when the other endpoint is missing. Supplied dimensions remain independent; inconsistent topology is retained rather than repaired.

The score is mismatched checks divided by comparable checks, rounded to two decimals. Comparable means matches or mismatches only; inconclusive and not-applicable checks remain outside that denominator. The findings comparisonFraction is comparable / all selected checks, or null for an empty check population. Scored confidence equals that fraction. With no comparable checks, all typed findings are retained without emitting a decision. Affected aliases are only deduplicated endpoints of observed expectation mismatches.

The adapter explicitly opts in to `hugr/unscored/1`. Unscorable input remains an error with the legacy first text block `{"error":"insufficient_evidence"}`; the structured record and second JSON text block retain the complete typed findings. Strict malformed inputs remain `invalid_arguments`; they do not become unscored evidence. The canonical 20,000-byte boundary fails explicitly rather than deleting findings. Cancellation and timeouts use the existing runtime; no new guarantees are introduced by these synchronous bounded analyses.

## Candidate validation and review

The exact candidate is [`8716b08a11705cae825ecca89adaa915669bdb73`](https://github.com/gustavomhss/hugr_mcp/commit/8716b08a11705cae825ecca89adaa915669bdb73), based on `6a812083e1040d86a6f204e9060c59fb25295d37`. Its published tree `0adf960e93c2988c738522ec2bacdee44ce81b6e` equals the locally reviewed tree. The CI checkout is merge `7783d6e5ed72a3ddf2f2d3bf3a08442abde17c85`, combining that base and candidate.

[Candidate Foundation CI 48855807708](https://github.com/gustavomhss/hugr_mcp/actions/runs/48855807708): **PASS, 18/18 jobs, first attempt**. Node 22 on Linux is the authoritative qualification environment.

- [Runtime job 150233223938](https://github.com/gustavomhss/hugr_mcp/actions/runs/48855807708/job/150233223938): **138/138 tests**, including four new official-client stdio tests. Discovery activates SDK output-schema validation; JSON/Summary retain identical structured findings; unscored results retain the exact first error block and complete typed evidence; invalid input does not echo supplied details; staged names and legacy names remain outside production at this candidate head.
- [Clean production-install job 150233137998](https://github.com/gustavomhss/hugr_mcp/actions/runs/48855807708/job/150233137998): **65 scored + 65 unscored fixtures + 3 distinction cases**, both modes, unrelated cwd, production dependencies only and 11 excluded live SDK clients. This is the existing 65-tool baseline, not evidence of registering these three additions.
- Separate implementation and source-review agents cross-reviewed all three analyzers. A separate reviewer checked the adapters and literal transport fixtures. No blocking findings. Original live handlers, original regressions, dependency versions and lockfile are unchanged.

The final catalog/registry and clean-install results are recorded in [PR #34](https://github.com/gustavomhss/hugr_mcp/pull/34). Candidate validation does not replace that separate registration gate.

## Provider regression evidence

[Provider job 150233223996](https://github.com/gustavomhss/hugr_mcp/actions/runs/48855807708/job/150233223996): typecheck and **136/136 tests PASS**, including **24 new analytical cases**. Tests cover the meaningful known/unknown/empty/partial boundaries, strict input, deterministic findings and bounded publication while preserving the imported regression suite.

## Serialization measurements

The same checked-in synthetic observation is invoked through the official client and actual stdio transport in JSON and Summary modes. The fixed cases and literal expected findings live in `packages/runtime/test/recurrence-relationship-threshold-cases.mjs`. The full response byte count includes text/structured duplication; canonical structured bytes measure one envelope only.

| Measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 10,822 |
| Summary MCP response | 5,566 |
| Identical scored structured content | 5,152 |
| Identical unscored structured content in both modes | 1,156 |

The 16-interface/24-check fixtures with 48-character aliases measured **19,250 bytes** for all-mismatch scored evidence, **19,778** for scored evidence with 16 affected interfaces and long missing-endpoint witnesses, and **14,029** for complete unscored evidence. These are exercised fixtures, not an exhaustive proof of maximum output size. Source review confirms no provider calls; the harness's `providerCalls: 0` field is a literal label, not instrumentation. No token, latency, end-to-end model-utility or superiority claim follows from these byte measurements.

## Scope decision

This is a bounded local analysis of operator-supplied observations. It performs no provider call, credential lookup, file read, discovery, persistence or operational mutation. It introduces no dependency and preserves the MIT, free, standalone and self-hosted boundary. No topology validity, route reachability, security-group behavior, traffic, effective access, source/destination-check behavior, resource nonexistence, health, safe cleanup or operational impact is established.

Candidate qualification and final production registration are separate. The final decision and exact registration head/run are linked from [PR #34](https://github.com/gustavomhss/hugr_mcp/pull/34); the candidate standalone result above must not be presented as validation of 68 registered tools.
