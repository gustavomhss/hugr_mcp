# Incident automation definition associations — offline qualification

- Catalog ID: `pagerduty/incident_automation_triage`.
- Explicit MCP name: `pd_incident_automation_definition_snapshot`.
- Scope: `offline_snapshot`; the original live implementation remains unqualified.
- Strict input/findings and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/ae6ff680e2784f3943b2546e9abe62f5ed962012/packages/pagerduty/src/tools/tl_incident_automation_triage/snapshot.ts).
- Complete operator contract and migration boundary: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/ae6ff680e2784f3943b2546e9abe62f5ed962012/packages/pagerduty/src/tools/tl_incident_automation_triage/MIGRATION.md).

## Operator question and bounds

Which supplied action and workflow definitions have an explicit association with the supplied incident service, and what runner-assignment and recorded timestamp evidence accompanies those definitions?

The strict input accepts one scope and incident alias, nullable incident service alias, capture time, independent incident/action/workflow source states, the fixed explicit-association basis and an inclusive recency threshold of 1 through 2,678,400 seconds. Up to 12 action and 12 workflow definitions may each list up to four unique service aliases. Aliases use at most 48 ASCII characters. Future recorded timestamps, duplicate aliases within a definition family, duplicate service associations, unavailable sources with observations and unsupported fields are rejected.

## Evidence and decision semantics

A known service-alias set is compared exactly with the supplied incident service. Null mapping means unknown; an empty set explicitly means no listed association. Unknown incident service makes every comparison unknown. The score is matching definitions divided by comparable definitions, with each definition counted once. Confidence is comparable definitions divided by all supplied definitions. Both are descriptive selection statistics, not readiness, usefulness, success or incident coverage. Runner assignment remains independent of action kind. Capture-relative last-run and definition-update ages preserve the inclusive recency boundary without asserting an execution outcome.

When no definition has a comparable association, all source states, definition metadata, supplied mappings, runner states and recorded times remain visible without a decision. Empty complete, partial and unavailable sources remain distinct; a missing last-run timestamp is not converted to never executed. The original substring matching, fallback to all definitions and unsupported workflow-execution implication are not carried into this offline contract.

The runtime adapter opts in to `hugr/unscored/1`. Unscorable valid observations retain `isError: true`, the exact first text block `{"error":"insufficient_evidence"}` and the full typed findings in structured content and a second JSON text block. JSON and Summary preserve this evidence identically. Malformed input remains `invalid_arguments` and is not echoed or converted to unscored evidence.

The unchanged canonical 20,000-byte publication boundary fails explicitly instead of deleting rows or witnesses. These are bounded synchronous analyses using the existing runtime admission, timeout and cooperative-cancellation behavior; this batch introduces no new cancellation guarantee.

## Candidate validation and independent review

The exact candidate is [`ae6ff680e2784f3943b2546e9abe62f5ed962012`](https://github.com/gustavomhss/hugr_mcp/commit/ae6ff680e2784f3943b2546e9abe62f5ed962012), based on `7ec0c547adc272bd3c70373aa20a660765bcf355`. Its published tree `bede5214b56e23aa46d2e0139dbaada270eecc4e` equals the independently reviewed local tree. Linux CI tested merge `5d1f45150c26772dce5cd93483c3220290467f3e`, whose two parents are that base and candidate and whose tree is identical.

[Candidate Foundation CI 48874897560](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560): **PASS, 18/18 jobs, first attempt**. The observed qualification environment is Ubuntu 26.04 and Node 22.23.5. No rerun was required.

- [Provider job 150301066363](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560/job/150301066363): typecheck and **202/202 tests across 25 files PASS**, including **17 new analytical cases**. Original regressions remain intact.
- [Runtime job 150301066301](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560/job/150301066301): typecheck and **142/142 tests across 34 files PASS**. Four new official-client tests exercise exact candidate discovery, full expected findings, JSON/Summary parity, full unscored evidence, strict invalid-input rejection and production quarantine. Discovery activates the SDK output-schema validation.
- [Clean production-install job 150300876399](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560/job/150300876399): **68 scored + 68 unscored fixtures + 3 distinction cases**, both modes, unrelated cwd, production dependencies only and 11 excluded live SDK clients. This is the previous 68-tool production baseline; it is not evidence of registering the three additions.
- [Aggregate gate 150302534768](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560/job/150302534768): all required lanes succeeded.

Separate implementation and review agents cross-reviewed all three provider analyzers and the candidate adapters, literal fixtures and complete source diff. No blocking findings remained. The reviewer of this provider was distinct from its implementer. The independently audited candidate tree changes 17 files only; imported live handlers, schemas, metadata, original tests, dependency versions, lockfile and CI workflow are unchanged.

The final catalog/registry promotion and separate final installation gate are recorded in [PR #35](https://github.com/gustavomhss/hugr_mcp/pull/35). Candidate success does not substitute for that gate.

## Serialization measurements

The same checked-in synthetic observations are invoked through the official MCP client and actual stdio transport in JSON and Summary modes. Full expected findings are handwritten literals in `packages/runtime/test/finding-automation-access-group-cases.mjs`; no analyzer generates the expected values. Full MCP response size includes text/structured duplication; structured bytes measure one canonical record.

| Measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 11,396 |
| Summary MCP response | 5,887 |
| Identical scored structured content | 5,477 |
| Identical unscored structured content in both modes | 1,445 |

Maximum-cardinality fixtures with 12 actions, 12 workflows, four 48-character service aliases per definition and extreme accepted timestamp ages measured 14,592 bytes for the complete scored envelope and 10,898 bytes for the complete unscored outer record.

These are measurements of specified fixtures, not an exhaustive mathematical maximum for every accepted input. All tested rows and evidence are retained. Source review supports the absence of provider calls; the printed `providerCalls: 0` field is a label, not instrumented network tracing. There is no measured token, latency, model-utility or superiority claim.

## Scope decision and limits

No live PagerDuty lookup, verified provider relationship, runbook applicability, runner availability, execution status or outcome, incident coverage, operational readiness or invocation is established. Associations are caller-provided normalization assertions. The existing workflow rehearsal snapshot compares paired rehearsal outcomes; this contract accepts no such outcome evidence.

This is read-only local analysis of caller-supplied observations. It performs no provider request, credential lookup, file read, discovery, persistence or mutation and introduces no dependency. MIT, free, standalone and self-hosted operation is preserved. Aliases and completeness are caller assertions; syntax alone does not verify anonymization, authorization or provenance. Provider paging, permissions, denial, rate limits, retries and network timeouts remain outside this offline qualification.

Final registration is separate from this candidate record. The exact registration head, final run and green-merge result are maintained in [PR #35](https://github.com/gustavomhss/hugr_mcp/pull/35), alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`.
