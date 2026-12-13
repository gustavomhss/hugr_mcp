# PagerDuty grouping observation — isolated MCP candidate

## Question and accepted scope

For one explicitly host-bound PagerDuty service, which grouping strategy and time window are reported, and which observations are missing or inconsistent?

This block connects the existing [bounded HTTP session](../../docs/pagerduty-grouping-session.md) to the shared runtime through the additive [hugr/observation/1 contract](../../docs/observation-result.md). It introduces no score for a question that has no numerical quality denominator. It does not register a production tool, change the canonical inventory, publish a release or call a real account.

Base main is `4891b34c4d2e8fc0e48374371cbd3bfc4a2db781`, tree `0f63869e5017c1339b0feaeaf3c816a1dcc5ecee`, which contains the reviewed session from [PR #62](https://github.com/gustavomhss/hugr_mcp/pull/62). That session's configuration, HTTP, cancellation and source limits are reused rather than implemented again.

## Inputs, source and output contracts

- The operator owns the read credential and binds one service ID, exact name and explicit `us` or `eu` region. Only the four documented environment variables enter the original session factory. The new context snapshots them once and freezes its public service scope; credentials are not part of that scope.
- MCP input is exactly `{}`. The caller cannot select another service, endpoint, cursor, credential or result mode. The explicit one-entry candidate registry exposes `pd_service_grouping_observation` for existing imported ID `pagerduty/alert_grouping_diagnosis`.
- Collection retains the original maximum of six GETs, four setting pages, five seconds per request, one MiB per response and six MiB per complete session result. This block changes none of those limits and adds no source-admission profile.
- Successful findings contain exactly `scope`, `answer` and `observations`. The provider schema validates normalized projections, including sorted shared membership IDs; it does not reapply the raw REST transformations. It recomputes the read sequence, coverage, identity checks, page/detail associations and answer. Complete observed pages remain even when a decision stops at an earlier row. Explicit null and omitted metadata remain distinct.
- Successful publication requires the full `{ protocol, tool, findings }` object to fit 20,000 UTF-8 bytes. The runtime returns identical structured evidence and full JSON text in both JSON and Summary modes. Overflow returns only the fixed `payload_too_large` error; no members, pages or findings are deleted to fit.
- Source gaps such as denied reads or unknown coverage remain typed findings. Missing host configuration returns `not_configured`; unexpected exceptions return `tool_failed`; cancellation and the existing runtime deadline retain precedence over late findings. `outside_scope` is not a successful findings state for this empty-input adapter.

The session preserves accepted projections, not arbitrary upstream bodies. It discards unrelated metadata and credentials, retains cursor equality as SHA-256 fingerprints, and keeps validated evidence from earlier reads after a later failure. This candidate does not infer grouping effectiveness, incident cause, real-account availability or improved operator performance.

## Independent expectations and division of work

Three isolated implementation branches split the shared protocol/factory, provider findings/context and candidate host/installation integration. Root integrated those branches and authored eleven complete literal expected reports before reading the new provider validator. The provider implementation and its own tests were frozen before access to those expectations.

The [literal oracle file](../../packages/runtime/test/pagerduty-grouping-observation-oracles.mjs) has SHA-256 `5560297162af045c918249b182a2b4bf14936f59cafe108e9ea9846fe8c3e5ae`. It does not execute an analyzer to obtain expected values. Its cases are timed configuration, grouping until resolved, non-time strategy, complete absence, omitted total, null total, later-page denial, mismatching detail, malformed service, mismatching service and multiple settings. Separate upstream HTTP fixtures construct real `Request`/`Response` interactions and never import expected findings or the analyzer.

Boundary expectations independently preserve all 100 shared member IDs in an accepted report and reject a valid 200-member report atomically. The accepted case has 99 long IDs plus the bound service ID. The provider's own larger case retains all 1,000 members under the unchanged session contract; its complete findings occupy 106,519 bytes before the canonical wrapper. These are synthetic size fixtures, not measurements of a real account.

## Recorded local verification

| Gate | Observed result |
| --- | --- |
| Initial shared protocol and runtime factory | Shared and runtime typechecks passed; 8 shared tests and 11 factory tests passed before independent review |
| Corrected shared boundary | Shared typecheck and 13 shared tests plus 11 factory tests passed after both no-loss corrections |
| Provider contract/context | Typecheck passed; all 74 new tests and the full 645-test / 42-file PagerDuty suite passed |
| Official-client subprocess integration | Runtime typecheck and the new integration test passed on the first execution against the frozen oracle |
| Clean production-dependency installation | The candidate smoke passed from an unrelated working directory with TypeScript and Vitest absent; both text modes matched |
| Existing production discovery | All 108 descriptors retained SHA-256 `bd021e1d17006cc9780be88af44cdab36fdb5ef3fb58becba3405c1e33e288ce` for serialized `listTools()`; candidate and legacy live names remained rejected |

The official-client and installed checks each exercise eleven literal cases, two size cases and one missing-configuration case in both modes: 62 validated synthetic GETs and 196 rejected input attempts. Discovery and rediscovery precede invocations. Each synthetic request checks the origin, path, query, method, headers, redirect policy and absence of a request body. Ambient synthetic configuration and loader variables are excluded from the fixture's selected configuration.

The accepted large report occupies **13,967 canonical bytes and 28,526 MCP transport bytes**. Every accepted member occurs in both complete source projections. The oversized case returns `payload_too_large` with no structured report. This establishes the object/transport distinction without weakening the fixed cap. The generic boundary additionally checks exactly 20,000 accepted bytes and 20,001 rejected bytes.

Provider tests initially encountered a package-manager launcher failure before TypeScript or Vitest executed: the ambient pnpm attempted installation and requested a non-TTY purge. The actual validation used the already installed binaries and passed. No test expectation was changed to resolve that launcher failure.

Local implementation receipts were recorded before integration. The runtime typecheck, official-client test and clean installation below belong to commit `c8c4f13eaef78cc27e3178767880e2d86f577aa2`, tree `1c0ba17fde36d3c8b6e8ede96434232a1d0194a5`, before the shared-boundary review correction. They establish that implementation checkpoint, not acceptance of the subsequent correction. The provider receipt belongs to `d2248acdbc23f145c2029e643f64e244e3b6cfae`.

| Receipt | SHA-256 |
| --- | --- |
| Full PagerDuty suite | `f545f9f864a5febee1b4e78a512638f8ef882bb2357c41b6a6107d212d0938a8` |
| Runtime typecheck | `0698a60639e6ff2eb8a77887dff82960498a6382ad4d3fe9f30703ef2de25d16` |
| Official-client integration | `e0c909ea4bd0d1fa48e8c5cd07ca000aba96855d3c812e2b98ba0f034383305c` |
| Fresh production-dependency install | `4afed361698725ec1519f6b03d7250a706d578feb77f4d6dd0af289b832ede6d` |
| Installed candidate smoke | `a1b2dccd9d93a56dba010d6e109a6e70256ac6033e9dd9cfeb4a8e7b87287b43` |

These local receipts identify the reviewed implementation checkpoints; final acceptance belongs to the exact integrated Linux CI tree recorded by the implementation PR. The required Foundation workflow adds one candidate smoke step after its production-only install and retains the full existing source, compiled and archive matrices. It does not rerun model consumers or replace the historical utility evidence.

## Review and remaining qualification

Independent review found a real no-loss boundary defect in the initial new shared helper: Zod's JSON parser can omit an own `__proto__` key, so comparing two already parsed copies could falsely accept lost evidence. Correction `8ecacacdac0868a2d165425c4da1022ddc275730` compares the original JSON tree directly, including unusual own keys. Root and the independent reviewer also identified a serialization gap involving a non-enumerable `toJSON` method. Correction `43fdcd6fdc23977dca090d9451d12dfc7c4913d6` validates the actual serialized JSON against the original and returns the validated JSON tree, preserving later text/structured parity even if the source object changes. Focused verification after both corrections passed the shared typecheck and all 13 shared plus 11 factory tests. These corrections affect only the new observation boundary; the 108 existing contracts and historical receipts are unchanged.

Cross-review of the provider derivation found no disagreement with the preserved REST inspector. Ten independently constructed cases checked failure precedence, complete page retention after an early conflicting row, unknown totals, later-page denial, zero-until-resolved and non-time strategies. Adapter/host review found no blocking issue. The introducing PR records final independent review and the integrated CI outcome separately from the earlier implementation receipts.

The production catalog, qualified registry, CLI, existing output schemas, Summary renderer, legacy handlers and public archive builder remain unchanged. No candidate is marked qualified, and no new imported ID is counted. The release remains the existing v0.1.0 offline preview.

Production adoption still requires authorized real-account validation, an operational utility decision for this REST/host contract and reviewed catalog metadata/registration. The catalog currently accepts `hugr/1` for connected metadata; this candidate does not bypass that restriction. Previous synthetic model results prioritize this operator question but do not certify this session or supply new token, latency or task-level gain claims.
