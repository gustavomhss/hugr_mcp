# Macie bucket finding thresholds — offline qualification

- Catalog ID: `aws-security-ext/macie_finding_summary`.
- Explicit MCP name: `aws_macie_bucket_finding_threshold_snapshot`.
- Scope: `offline_snapshot`; original live implementation remains unqualified.
- Source and strict schemas: [packages/aws-security-ext/src/tools/tl_macie_finding_summary/snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/8716b08a11705cae825ecca89adaa915669bdb73/packages/aws-security-ext/src/tools/tl_macie_finding_summary/snapshot.ts).
- Full operator contract: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/8716b08a11705cae825ecca89adaa915669bdb73/packages/aws-security-ext/src/tools/tl_macie_finding_summary/MIGRATION.md).

## Operator question and bounds

Which selected buckets definitely reach or remain below operator-supplied qualifying-finding thresholds, and which remain indeterminate?

The input contains one to 12 anonymous bucket aliases, positive integer thresholds, at most 24 unique normalized finding observations, capture time, fixed basis, declared completeness and an inclusive minimum severity. Aliases are ASCII and at most 48 characters. Severity is normalized to low/medium/high; attribution and severity can explicitly be unknown.

## Evidence and score semantics

Known matching counts require both exact bucket attribution and qualifying known severity. A known count at least equal to the threshold proves reach even under partial evidence. Below requires a complete supplied finding list and a finite upper bound below threshold. Unknown attribution or severity contributes only to possible supplied matches; a known outside-selection bucket contributes to neither bound. Alternative per-bucket upper bounds cannot be summed. Partial and unavailable lists retain null upper bounds, including empty lists.

The score is reached thresholds divided by determinate selected buckets. Confidence is the determinate fraction of selected buckets. Indeterminate buckets remain visible and outside the score denominator. A complete empty list yields measured zero threshold reach; partial-empty and unavailable lists are distinct unscored observations. When no bucket is determinate, all findings and bounds are retained without a decision.

The adapter explicitly opts in to `hugr/unscored/1`. Unscorable input remains an error with the legacy first text block `{"error":"insufficient_evidence"}`; the structured record and second JSON text block retain the complete typed findings. Strict malformed inputs remain `invalid_arguments`; they do not become unscored evidence. The canonical 20,000-byte boundary fails explicitly rather than deleting findings. Cancellation and timeouts use the existing runtime; no new guarantees are introduced by these synchronous bounded analyses.

## Candidate validation and review

The exact candidate is [`8716b08a11705cae825ecca89adaa915669bdb73`](https://github.com/gustavomhss/hugr_mcp/commit/8716b08a11705cae825ecca89adaa915669bdb73), based on `6a812083e1040d86a6f204e9060c59fb25295d37`. Its published tree `0adf960e93c2988c738522ec2bacdee44ce81b6e` equals the locally reviewed tree. The CI checkout is merge `7783d6e5ed72a3ddf2f2d3bf3a08442abde17c85`, combining that base and candidate.

[Candidate Foundation CI 48855807708](https://github.com/gustavomhss/hugr_mcp/actions/runs/48855807708): **PASS, 18/18 jobs, first attempt**. Node 22 on Linux is the authoritative qualification environment.

- [Runtime job 150233223938](https://github.com/gustavomhss/hugr_mcp/actions/runs/48855807708/job/150233223938): **138/138 tests**, including four new official-client stdio tests. Discovery activates SDK output-schema validation; JSON/Summary retain identical structured findings; unscored results retain the exact first error block and complete typed evidence; invalid input does not echo supplied details; staged names and legacy names remain outside production at this candidate head.
- [Clean production-install job 150233137998](https://github.com/gustavomhss/hugr_mcp/actions/runs/48855807708/job/150233137998): **65 scored + 65 unscored fixtures + 3 distinction cases**, both modes, unrelated cwd, production dependencies only and 11 excluded live SDK clients. This is the existing 65-tool baseline, not evidence of registering these three additions.
- Separate implementation and source-review agents cross-reviewed all three analyzers. A separate reviewer checked the adapters and literal transport fixtures. No blocking findings. Original live handlers, original regressions, dependency versions and lockfile are unchanged.

The final catalog/registry and clean-install results are recorded in [PR #34](https://github.com/gustavomhss/hugr_mcp/pull/34). Candidate validation does not replace that separate registration gate.

## Provider regression evidence

[Provider job 150233224055](https://github.com/gustavomhss/hugr_mcp/actions/runs/48855807708/job/150233224055): typecheck and **42/42 tests PASS**, including **18 new analytical cases**. Tests cover the meaningful known/unknown/empty/partial boundaries, strict input, deterministic findings and bounded publication while preserving the imported regression suite.

## Serialization measurements

The same checked-in synthetic observation is invoked through the official client and actual stdio transport in JSON and Summary modes. The fixed cases and literal expected findings live in `packages/runtime/test/recurrence-relationship-threshold-cases.mjs`. The full response byte count includes text/structured duplication; canonical structured bytes measure one envelope only.

| Measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 8,936 |
| Summary MCP response | 4,677 |
| Identical scored structured content | 4,291 |
| Identical unscored structured content in both modes | 1,008 |

The 12-bucket/24-finding fixtures with 48-character aliases measured **11,382 bytes** for scored evidence and **8,176** for complete unscored evidence. These are exercised fixtures, not an exhaustive proof of maximum output size. Source review confirms no provider calls; the harness's `providerCalls: 0` field is a literal label, not instrumentation. No token, latency, end-to-end model-utility or superiority claim follows from these byte measurements.

## Scope decision

This is a bounded local analysis of operator-supplied observations. It performs no provider call, credential lookup, file read, discovery, persistence or operational mutation. It introduces no dependency and preserves the MIT, free, standalone and self-hosted boundary. No calibrated risk, safe/unsafe judgment, scan or classification-job completeness, sensitive-data exposure, compliance, affected objects or people, incident cause, remediation success or live Macie integration is established.

Candidate qualification and final production registration are separate. The final decision and exact registration head/run are linked from [PR #34](https://github.com/gustavomhss/hugr_mcp/pull/34); the candidate standalone result above must not be presented as validation of 68 registered tools.
