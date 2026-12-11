# GuardDuty finding details — offline qualification

- Catalog ID: `aws-security/guardduty_finding_details`.
- Explicit MCP name: `aws_guardduty_finding_detail_snapshot`.
- Scope: `offline_snapshot`; the original live implementation remains unqualified.
- Strict input/findings and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/ae6ff680e2784f3943b2546e9abe62f5ed962012/packages/aws-security/src/tools/tl_guardduty_finding_details/snapshot.ts).
- Complete operator contract and migration boundary: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/ae6ff680e2784f3943b2546e9abe62f5ed962012/packages/aws-security/src/tools/tl_guardduty_finding_details/MIGRATION.md).

## Operator question and bounds

Which supplied detector finding details meet an explicit numeric minimum severity, how are those observations grouped by supplied finding type and resource type, and which details remain unknown?

The strict input accepts one scope alias, capture time, caller-declared complete/partial/unavailable collection state, fixed basis, an explicit finite numeric minimum from 0 through 10 and at most 24 unique finding observations. Each row retains nullable severity, type alias, resource-type alias and update time. Aliases are bounded to 48 ASCII characters; update times after capture are rejected. The numeric range is the local observation contract and does not assert official severity bands.

## Evidence and decision semantics

Known severities are compared with the inclusive supplied minimum. Unknown severity remains null and outside the score denominator; known zero remains a real observation. The score is at-or-above-threshold rows divided by rows with known severity. Confidence is known-severity rows divided by supplied rows, a coverage fraction rather than risk probability. The retained rows validate all classifications, capture-relative update ages, type/resource groups, counts, ordering and ratios. A partial collection or any missing detail keeps degradation visible even when severity coverage is one. Update age is arithmetic, not incident onset or a freshness verdict.

With no known severities, the complete rows, known detail fields, groups and counts remain available without a decision. Complete-empty, partial-empty and unavailable-empty preserve their different source states. This retires the original formatter's conversion of missing severity to zero without modifying the original live handler.

The runtime adapter opts in to `hugr/unscored/1`. Unscorable valid observations retain `isError: true`, the exact first text block `{"error":"insufficient_evidence"}` and the full typed findings in structured content and a second JSON text block. JSON and Summary preserve this evidence identically. Malformed input remains `invalid_arguments` and is not echoed or converted to unscored evidence.

The unchanged canonical 20,000-byte publication boundary fails explicitly instead of deleting rows or witnesses. These are bounded synchronous analyses using the existing runtime admission, timeout and cooperative-cancellation behavior; this batch introduces no new cancellation guarantee.

## Candidate validation and independent review

The exact candidate is [`ae6ff680e2784f3943b2546e9abe62f5ed962012`](https://github.com/gustavomhss/hugr_mcp/commit/ae6ff680e2784f3943b2546e9abe62f5ed962012), based on `7ec0c547adc272bd3c70373aa20a660765bcf355`. Its published tree `bede5214b56e23aa46d2e0139dbaada270eecc4e` equals the independently reviewed local tree. Linux CI tested merge `5d1f45150c26772dce5cd93483c3220290467f3e`, whose two parents are that base and candidate and whose tree is identical.

[Candidate Foundation CI 48874897560](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560): **PASS, 18/18 jobs, first attempt**. The observed qualification environment is Ubuntu 26.04 and Node 22.23.5. No rerun was required.

- [Provider job 150301066341](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560/job/150301066341): typecheck and **80/80 tests across 6 files PASS**, including **19 new analytical cases**. Original regressions remain intact.
- [Runtime job 150301066301](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560/job/150301066301): typecheck and **142/142 tests across 34 files PASS**. Four new official-client tests exercise exact candidate discovery, full expected findings, JSON/Summary parity, full unscored evidence, strict invalid-input rejection and production quarantine. Discovery activates the SDK output-schema validation.
- [Clean production-install job 150300876399](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560/job/150300876399): **68 scored + 68 unscored fixtures + 3 distinction cases**, both modes, unrelated cwd, production dependencies only and 11 excluded live SDK clients. This is the previous 68-tool production baseline; it is not evidence of registering the three additions.
- [Aggregate gate 150302534768](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560/job/150302534768): all required lanes succeeded.

Separate implementation and review agents cross-reviewed all three provider analyzers and the candidate adapters, literal fixtures and complete source diff. No blocking findings remained. The reviewer of this provider was distinct from its implementer. The independently audited candidate tree changes 17 files only; imported live handlers, schemas, metadata, original tests, dependency versions, lockfile and CI workflow are unchanged.

The final catalog/registry promotion and separate final installation gate are recorded in [PR #35](https://github.com/gustavomhss/hugr_mcp/pull/35). Candidate success does not substitute for that gate.

## Serialization measurements

The same checked-in synthetic observations are invoked through the official MCP client and actual stdio transport in JSON and Summary modes. Full expected findings are handwritten literals in `packages/runtime/test/finding-automation-access-group-cases.mjs`; no analyzer generates the expected values. Full MCP response size includes text/structured duplication; structured bytes measure one canonical record.

| Measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 8,762 |
| Summary MCP response | 4,532 |
| Identical scored structured content | 4,169 |
| Identical unscored structured content in both modes | 940 |

The 24-row fixtures with unique 48-character finding/type/resource aliases measured 5,539 input bytes and 18,057 scored-envelope bytes; the all-unknown-severity fixture measured 5,587 input bytes and 13,943 bytes for the complete unscored outer record.

These are measurements of specified fixtures, not an exhaustive mathematical maximum for every accepted input. All tested rows and evidence are retained. Source review supports the absence of provider calls; the printed `providerCalls: 0` field is a label, not instrumented network tracing. There is no measured token, latency, model-utility or superiority claim.

## Scope decision and limits

No live GuardDuty collection, detector/account completeness, calibrated risk, compromise probability, remediation priority, resource identity, threat taxonomy, event onset or operational impact is established. The existing Inspector snapshot uses separate categorical criteria; its score is not comparable with this numeric threshold share.

This is read-only local analysis of caller-supplied observations. It performs no provider request, credential lookup, file read, discovery, persistence or mutation and introduces no dependency. MIT, free, standalone and self-hosted operation is preserved. Aliases and completeness are caller assertions; syntax alone does not verify anonymization, authorization or provenance. Provider paging, permissions, denial, rate limits, retries and network timeouts remain outside this offline qualification.

Final registration is separate from this candidate record. The exact registration head, final run and green-merge result are maintained in [PR #35](https://github.com/gustavomhss/hugr_mcp/pull/35), alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`.
