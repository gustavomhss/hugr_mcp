# PagerDuty grouping — local capture preparation

## Decision and scope

This block prepares a checkout-only command for one explicitly selected PagerDuty capture through the official MCP client. It reuses the session, provider findings, observation adapter and runtime accepted in [PR #64](https://github.com/gustavomhss/hugr_mcp/pull/64), at main `15031322ec31592a88cb4700d9a84510f142d200`, tree `67f1555051e5bd380a5794c42fee9b29e002d390`.

**Live acceptance is `NOT_RUN`.** The four explicit PagerDuty variables were absent in the working environment, and no authorized account/service was available for this block. No real PagerDuty requests were made. The implementation and installation checks use synthetic transports with no network fallback. Preparing and testing the command does not change the provider's qualification status.

**Utility of the current REST/report contract is `NOT_MEASURED`.** The [applicability review](../agent-utility/pagerduty-current-contract-review.md) preserves the older receipts and explains their different input scope, evidence shape and conventional baseline. No model consumer, fixed-pass campaign, benchmark threshold or new historical design was selected here.

## Concrete delivery

The [capture guide](../../docs/pagerduty-live-capture.md) describes the command and receipt. Default execution and `--preflight` validate only configuration, without starting a child or issuing provider requests. Capture requires `--live --output-dir <new directory>` with complete configuration. The token is not an argument or output field.

The isolated host uses the existing candidate in a one-entry map, fixed JSON mode and `maxActive: 1`. It consumes one invocation attempt; a later attempt returns `acceptance_already_invoked` without reads. The existing runtime's `busy` response retains precedence for overlapping calls. Unknown names and discovery do not invoke the provider. The host reports only monotonically increasing attempt numbers for calls to its selected fetch transport; no headers, request URLs, response bodies or raw cursors are included in that channel.

The runner discovers and checks the expected descriptor, then makes one official-client call with `{}`. It forwards only explicit provider configuration and the SDK's safe platform defaults. It does not retry, launch a model, mutate provider resources or make a second live call to compare text modes. Existing JSON/Summary parity and session failure/boundary coverage are reused from the [observation evidence](service_grouping_observation.md).

The output directory and filenames are reserved before provider work, with owner-only permissions and no overwrite. `result.json` retains the complete received SDK result, including an MCP error, even when a subsequent check fails. `receipt.json` binds exact file bytes to a SHA-256 and records source/runtime identity, configuration region, typed outcome summary, actual HTTP-attempt count and byte measurements. If no result is received, the failure receipt does not invent one.

The receipt distinguishes live and synthetic execution. A synthetic capture keeps `liveAcceptance: not_run`; a future live capture keeps `liveAcceptance: not_assessed`. Both retain `utility: not_measured`. An observation report containing an unavailable source is not converted to acceptance, and `payload_too_large` is not counted as a completed operator task. The captured result is local evidence, not an automatic catalog or release action.

## Reused limits and excluded changes

The collection still permits at most six GETs, four setting pages, five seconds per request, one MiB per response and six MiB for the complete programmatic session report. The unchanged observation publisher admits the whole canonical wrapper up to 20,000 UTF-8 bytes or rejects it atomically. Capturing the duplicated MCP result does not apply the canonical cap to the transport representation or trim findings.

No change is made to session/collector/REST behavior, shared protocols, the 108 offline contracts or descriptors, the canonical catalog, the production registry or CLI, or the public archive builder. The new command is not part of the v0.1.0 archive. Recording another catalog variant was considered and deferred: the isolated capture works without that metadata change, and current `connected` metadata continues to allow only the previously reviewed contract version.

## Verification and review

The work is split across isolated host and runner branches, with a third agent reviewing the utility applicability and the implementations. Root integrates the branches, reviews behavior and records the exact Linux CI and merged tree in the implementation PR.

The new host's local runtime typecheck and **15 tests in two files** passed. The tests cover opt-in before imports, fixed startup errors, discovery with zero reads, single-use admission, existing busy precedence, counted transport failures, failed counter callbacks and cancellation on explicit close, transport close, EOF, SIGINT, SIGTERM and protocol errors. The subprocess lifecycle cases stop a pending synthetic fetch before the existing five-second HTTP timeout. Independent source review found no blocking issue.

The first host typecheck found a test-fixture module marker missing for top-level await (`TS1375`); adding `export {}` corrected that fixture. No product assertion was weakened, and the earlier provider/108-tool matrices were not repeated locally for that correction.

The runner's **seven focused tests** and final runtime typecheck passed. They cover configuration with zero reads, descriptor verification, complete result retention, controlled trace parsing, cancellation/deadline behavior, private/exclusive output files and truthful receipts. The first typecheck identified SDK return-type inference and closure-narrowing errors; using the existing result schema and an equivalent guard fixed those errors. No product assertion was weakened.

Root review found three issues before freezing the runner: discovery needed to compare the full descriptor; cancellation needed an observed rejection before a test transport could synchronously abort and throw; and a write failure after a possible live call could not claim `not_run`. All three were corrected. The official SDK still validates the output schema, while a schema refinement captures the complete parsed result before that later validation. Both independent reviewers found no remaining blocker in the frozen host and runner.

A reviewer also ran two independent, in-memory write-failure probes with zero HTTP. Failure to write the result rejected the capture without a false success receipt. Failure to write only the receipt preserved the complete result already saved and rejected the capture. Both closed the host after one invocation. The first probe command had an incorrect import path and did not execute; the corrected probes passed.

The clean local production-only installation passed with 95 packages across 16 workspaces and no TypeScript or Vitest. The Node-only smoke ran from an unrelated working directory and checked four preflight executions, exclusive owner-only files, three synthetic captures and nine HTTP attempts. It reuses already known observation sources as regression material, not a new utility holdout. The same smoke is added after the existing Linux production-only install in Foundation.

| Reused synthetic source | Capture status | HTTP attempts | Canonical bytes | Saved result bytes |
| --- | --- | ---: | ---: | ---: |
| `configured` | `observation` | 3 | 760 | 1,724 |
| `late_page_failure` | `observation` | 3 | 840 | 1,868 |
| `budget_exceeded` | `mcp_error` | 3 | Not applicable | 87 |

The introducing PR records the exact integrated Linux run and merged tree. A synthetic pass never changes `NOT_RUN` for the live gate.

## Gate status

| Gate | Status and boundary |
| --- | --- |
| Prior session, observation contract and isolated MCP compatibility | Reuse the accepted PR #62/#64 evidence; no reopening without a specific change |
| Local capture host/runner and production-dependency installation | New bounded implementation and regression gate, with exact acceptance receipts in the introducing PR |
| Authorized real-account execution | **NOT_RUN — no account/service available** |
| Review of a future real capture | **NOT_ASSESSED by the command**; reviewers must state which paths and data were actually observed |
| Utility for current REST/full-report contract | **NOT_MEASURED**; historical model gains are not transferred |
| Production catalog/registration | **Not promoted**; the candidate remains isolated |

No failed, missing or synthetic live gate is relabeled as production qualification. An account without a particular strategy or multiple pages cannot exercise those paths live; keep their existing synthetic evidence and state the limitation of a later capture. No account mutation or additional account purchase is required to complete this preparation block.
