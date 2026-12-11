# Log signature recurrence — offline qualification

- Catalog ID: `aws-cloudwatch/log_error_investigation`.
- Explicit MCP name: `aws_cloudwatch_log_signature_recurrence_snapshot`.
- Scope: `offline_snapshot`; original live implementation remains unqualified.
- Source and strict schemas: [packages/aws-cloudwatch/src/tools/tl_log_error_investigation/snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/8716b08a11705cae825ecca89adaa915669bdb73/packages/aws-cloudwatch/src/tools/tl_log_error_investigation/snapshot.ts).
- Full operator contract: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/8716b08a11705cae825ecca89adaa915669bdb73/packages/aws-cloudwatch/src/tools/tl_log_error_investigation/MIGRATION.md).

## Operator question and bounds

Which normalized signatures recur among the supplied events whose times are known to fall within the explicit half-open window?

The input contains up to 24 unique anonymous event aliases, explicit nullable timestamps, signature aliases and stream aliases, an explicit window, a fixed observation basis and declared selection completeness. Aliases are ASCII and at most 48 characters. Normalization, source-event uniqueness and completeness are caller assertions.

## Evidence and score semantics

Every supplied event is retained in canonical order. Groups use exact case-sensitive signature equality and zero-based references to the canonical rows. A repeated signature has at least two distinct supplied event aliases with known in-window times. Unknown times and outside-window members remain visible but cannot establish chronology or in-window recurrence. Unknown signatures never form a synthetic common group. Tied timestamps can establish repeated observations but no elapsed span.

The score is recurrent in-window events divided by all in-window events with known signatures, rounded to two decimals; the first member of a repeated group is included. Confidence is `(knownOutsideWindow + inWindowKnownSignature) / supplied`, an eligibility-resolution fraction. It is not statistical confidence. Partial selection and relevant time, signature or stream gaps are explicit. Without an eligible denominator, the complete findings are retained without a decision; empty and all-outside selections remain distinct.

The adapter explicitly opts in to `hugr/unscored/1`. Unscorable input remains an error with the legacy first text block `{"error":"insufficient_evidence"}`; the structured record and second JSON text block retain the complete typed findings. Strict malformed inputs remain `invalid_arguments`; they do not become unscored evidence. The canonical 20,000-byte boundary fails explicitly rather than deleting findings. Cancellation and timeouts use the existing runtime; no new guarantees are introduced by these synchronous bounded analyses.

## Candidate validation and review

The exact candidate is [`8716b08a11705cae825ecca89adaa915669bdb73`](https://github.com/gustavomhss/hugr_mcp/commit/8716b08a11705cae825ecca89adaa915669bdb73), based on `6a812083e1040d86a6f204e9060c59fb25295d37`. Its published tree `0adf960e93c2988c738522ec2bacdee44ce81b6e` equals the locally reviewed tree. The CI checkout is merge `7783d6e5ed72a3ddf2f2d3bf3a08442abde17c85`, combining that base and candidate.

[Candidate Foundation CI 48855807708](https://github.com/gustavomhss/hugr_mcp/actions/runs/48855807708): **PASS, 18/18 jobs, first attempt**. Node 22 on Linux is the authoritative qualification environment.

- [Runtime job 150233223938](https://github.com/gustavomhss/hugr_mcp/actions/runs/48855807708/job/150233223938): **138/138 tests**, including four new official-client stdio tests. Discovery activates SDK output-schema validation; JSON/Summary retain identical structured findings; unscored results retain the exact first error block and complete typed evidence; invalid input does not echo supplied details; staged names and legacy names remain outside production at this candidate head.
- [Clean production-install job 150233137998](https://github.com/gustavomhss/hugr_mcp/actions/runs/48855807708/job/150233137998): **65 scored + 65 unscored fixtures + 3 distinction cases**, both modes, unrelated cwd, production dependencies only and 11 excluded live SDK clients. This is the existing 65-tool baseline, not evidence of registering these three additions.
- Separate implementation and source-review agents cross-reviewed all three analyzers. A separate reviewer checked the adapters and literal transport fixtures. No blocking findings. Original live handlers, original regressions, dependency versions and lockfile are unchanged.

The final catalog/registry and clean-install results are recorded in [PR #34](https://github.com/gustavomhss/hugr_mcp/pull/34). Candidate validation does not replace that separate registration gate.

## Provider regression evidence

[Provider job 150233224098](https://github.com/gustavomhss/hugr_mcp/actions/runs/48855807708/job/150233224098): typecheck and **93/93 tests PASS**, including **19 new analytical cases**. Tests cover the meaningful known/unknown/empty/partial boundaries, strict input, deterministic findings and bounded publication while preserving the imported regression suite.

## Serialization measurements

The same checked-in synthetic observation is invoked through the official client and actual stdio transport in JSON and Summary modes. The fixed cases and literal expected findings live in `packages/runtime/test/recurrence-relationship-threshold-cases.mjs`. The full response byte count includes text/structured duplication; canonical structured bytes measure one envelope only.

| Measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 10,202 |
| Summary MCP response | 5,267 |
| Identical scored structured content | 4,875 |
| Identical unscored structured content in both modes | 1,079 |

The 24-row fixtures with 48-character aliases measured **16,964 bytes** for distinct signatures, **13,541** for recurring signatures, **14,540** for mixed observations and **13,341** for complete unscored evidence. These are exercised fixtures, not an exhaustive proof of maximum output size. Source review confirms no provider calls; the harness's `providerCalls: 0` field is a literal label, not instrumentation. No token, latency, end-to-end model-utility or superiority claim follows from these byte measurements.

## Scope decision

This is a bounded local analysis of operator-supplied observations. It performs no provider call, credential lookup, file read, discovery, persistence or operational mutation. It introduces no dependency and preserves the MIT, free, standalone and self-hosted boundary. No automatic log normalization, raw messages, incident onset, severity inference, causality, service health, log completeness, persistent recurrence history or live CloudWatch integration is established.

Candidate qualification and final production registration are separate. The final decision and exact registration head/run are linked from [PR #34](https://github.com/gustavomhss/hugr_mcp/pull/34); the candidate standalone result above must not be presented as validation of 68 registered tools.
