# Replay issue associations — offline qualification

- Catalog ID: `sentry/replay_evidence_harvest`.
- Explicit MCP name: `sentry_replay_issue_association_snapshot`.
- Scope: `offline_snapshot`; the original live implementation remains unqualified.
- Strict input/findings and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19/packages/sentry/src/tools/tl_replay_evidence_harvest/snapshot.ts).
- Complete operator contract and migration boundary: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19/packages/sentry/src/tools/tl_replay_evidence_harvest/MIGRATION.md).

## Operator question and bounds

For one selected replay, which supplied error references have explicit associations to supplied issue observations, which have confirmed association-evidence gaps, and which remain unresolved?

The strict input accepts one scope alias, replay alias, capture time and fixed observation basis. Three independent complete/partial/unavailable collections contain at most 16 selected error aliases, 16 association observations and 16 issue observations. Each collection has unique keys; aliases contain 1–48 ASCII letters, digits, underscores or hyphens. Unavailable collections must be empty.

Association outcomes are linked, confirmed unlinked or unknown. Only an explicitly linked observation may carry an issue alias. Issue presence is present, confirmed absent or unknown; status is unresolved, resolved, other or unknown. Absent or unknown-presence issues must retain unknown status, while a present issue may independently have unknown status. Dedicated raw identifiers, personal data, URLs, titles, stack traces, payloads and credentials are rejected.

## Evidence and decision semantics

Error and issue aliases have separate namespaces. Identical text never establishes a relationship. Each selected reference first joins an explicitly supplied association by error alias and then, only for a linked association, joins issue evidence by the supplied issue alias. Missing associations and missing issue observations remain unresolved even when the declared collections are complete. Confirmed-unlinked and confirmed-absent require explicit scoped observations; a failed, denied or omitted lookup cannot establish either state.

References and associations sort by error alias; issues sort by issue alias. Every reference retains association and issue indexes or null. Each association retains a selected-reference index or null, and every issue retains all sorted selected-reference indexes that reach it. Several distinct references may map to one issue without duplicating issue detail. Unused associations and issue observations remain visible with null or empty reverse witnesses.

Determinate references are confirmed unlinked, explicitly linked to a present issue, or explicitly linked to a confirmed-absent issue observation. The score is confirmed-unlinked plus linked/confirmed-absent references divided by determinate references, multiplied by 100 and rounded to two decimal places. Confidence is determinate references divided by selected references. Distinct selected error aliases count separately even when they share one issue. Issue status, issue count and unused records do not enter either denominator. These are association-evidence shares, not error, incident, failure or resolution rates.

Coverage state is partial when any source is incomplete, a selected reference is unresolved, or any supplied association/presence/present-issue status is unknown, including unused metadata. Full reference coverage may therefore coexist with independent degradation and a zero numerical confidence penalty. The required unknown status of a confirmed-absent issue is not an extra metadata defect. Findings validation reconstructs exact sorted observations, mappings, reverse indexes, usage counts, classifications, coverage and share.

The handwritten scored fixture contains one linked/present reference, one linked/confirmed-absent reference, one confirmed-unlinked reference and one omitted association. Its score is 66.67 and confidence 0.75; an unused association and independent resolved issue remain visible. Selecting only the omitted reference yields complete unscored findings with all four associations and all three issue observations retained as unused.

Without a determinate reference, no score is invented. An empty selected-reference denominator has null coverage, while a nonempty wholly unresolved selection has zero coverage. Complete-empty, partial-empty and unavailable selections retain their states and never establish an error-free session.

The adapter opts in to `hugr/unscored/1`: `isError: true`, the exact compatible first text block `{"error":"insufficient_evidence"}` and complete typed findings in structured content plus a matching second JSON text block. JSON and Summary preserve identical unscored evidence. Invalid input remains `invalid_arguments` and is neither echoed nor converted into evidence. The unchanged 20,000-byte canonical boundary fails explicitly instead of dropping observations or witnesses. Existing runtime admission, timeout and cooperative cancellation apply without a new guarantee.

## Candidate validation and independent review

The published candidate is [`1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19`](https://github.com/gustavomhss/hugr_mcp/commit/1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19), based on `bd41d1b8129a4380936926de7bd9c21246de5b3d`. Its tree `9b8c5eb9e48ad8640d59c189604339d1bfb80ea7` matches the locally reviewed candidate `b65105fb4962b34e8b9ebf02bb67111bf099b8da`.

Linux CI tested merge `058904c8dfb708fbb71633eea1330bb2975bdd83`, whose ordered parents are that base and published candidate and whose tree is identical.

[Candidate Foundation CI 48886856090](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090): **PASS, 18/18 jobs, attempt 1**, on Ubuntu **26.04** with Node **22.23.5**.

- [Sentry job 150342969405](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150342969405): typecheck and **828/828 tests across 23 files PASS**. Original regressions remain intact.
- [Runtime job 150342969467](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150342969467): typecheck and **150/150 tests across 36 files PASS**. Four new official-client tests cover candidate discovery, complete handwritten expected findings, JSON/Summary parity, unscored retention, strict invalid-input rejection and production quarantine. Discovery activates SDK output-schema validation.
- [Clean production-install job 150342830138](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150342830138): **74 scored + 74 unscored fixtures + 3 distinctions**, both text modes, production dependencies only, unrelated working directory and 11 excluded live SDK clients. This is the previous 74-tool production baseline; it does not establish registration of the three additions.
- [Inventory job 150342830544](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150342830544): the candidate catalog remained at **74 qualified out of 108 imported IDs**.
- [Aggregate gate 150344489320](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150344489320): all required plan, core, workspace and standalone results succeeded.

Local provider typecheck passed, and the full Sentry suite passed 828 tests across 23 files. Analytical cases cover independent namespaces, explicit associations, shared issues, complete versus missing evidence, metadata degradation, strict source consistency, reconstructed output and full bounded retention. Independent agents cross-reviewed the provider analyzers, root adapters and complete literal fixtures. This provider's reviewer was distinct from its implementer; no blocking findings remained. Imported live handlers, schemas, metadata, original tests, dependency versions, lockfile and workflow remain unchanged by the candidate.

[PR #37](https://github.com/gustavomhss/hugr_mcp/pull/37) is the durable record for final catalog/registry promotion and the separate final production installation gate. The candidate's 74-tool production baseline does not substitute for the registration gate covering 77 tools.

## Serialization measurements

The official MCP client invokes checked-in synthetic observations through actual stdio in both text modes. Full expected findings are handwritten literals in [posture-replay-config-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19/packages/runtime/test/posture-replay-config-cases.mjs); no analyzer generates them. Full response bytes include text/structured duplication, while structured bytes measure one canonical record.

| Measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 13,612 |
| Summary MCP response | 6,957 |
| Identical scored structured content | 6,536 |
| Identical unscored structured content in both modes | 1,565 |

The actual official-client receipts report findings parity true and two text modes for every tool.

The fixture with 16 selected references, 16 associations, 16 issue observations, 48-character aliases and partial source states measured **5,383 input bytes** and **13,301 bytes for the complete scored envelope**. Replacing each confirmed-absent issue observation with unknown presence produced an **8,317-byte complete unscored outer record**. All 48 observations and their exact forward/reverse witnesses remain under the 20,000-byte canonical cap.

These are measurements of specified fixtures, not an exhaustive maximum-size proof, token count, latency measurement or model-utility comparison. Source review establishes the absence of provider calls; the printed zero-provider-call label is not instrumented network tracing. No superiority claim follows from response bytes.

## Scope decision and limits

The legacy handler queries and joins replay error identifiers directly to issue identifiers, computes a so-called issue resolution rate from matched records and emits clean-session and escalation guidance. Its same-string test fixtures do not establish that identity relationship. The migration contract cites primary Sentry documentation and requires explicit normalized associations instead of assuming identifier equality. Original live collection, identity assumptions and escalation behavior remain preserved and unqualified.

This is read-only local analysis of caller-supplied normalized evidence. It introduces no SDK or dependency and performs no provider request, credential lookup, file read, account discovery, persistence, escalation or remediation. MIT, free, standalone and self-hosted operation is preserved. No session health, issue-resolution outcome, severity escalation, customer impact or causal explanation is established. Alias syntax and declared completeness cannot establish anonymization, authorization, provenance or organization-wide coverage. Live paging, denied access, retries, rate limits and network timeouts remain outside this qualification.

Consult [PR #37](https://github.com/gustavomhss/hugr_mcp/pull/37) for the exact final registration head, final gate and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This candidate record does not claim that its own CI validated the later registration head or a public runtime release.
