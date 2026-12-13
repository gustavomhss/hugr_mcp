# Protocol migration and publication contract

## Canonical boundary

The 108 qualified offline tools publish explicit `hugr/1` envelopes using the tool-specific findings schema. This is a versioned machine-readable contract, not a Markdown convention. `prepareQualifiedEnvelope` validates the schema, tool identity, basic cross-field invariants and JSON serialization without discarding fields. The default payload limit is 20,000 UTF-8 bytes (not a token count). Oversize results fail explicitly rather than silently deleting evidence. A tool that needs a compact result must supply a deliberately bounded evidence summary and state its source limits; the runtime must not guess how to shrink it. The legacy renderer remains unchanged for imported tests.

This boundary does not certify truth, redaction, causal inference, provider permissions, completeness or calibrated confidence. Those are tool-level review and test requirements. Recommendation fields are advisory data only; the host never executes them.

## Existing formats

| Source | Representation | Migration |
| --- | --- | --- |
| `shared/src/protocol` | hugr/1 envelope, often rendered as fenced JSON | Pass the explicit envelope and findings schema at the tool boundary; verify parity with existing output. |
| `shared/src/incident` | incident result with structured payload and skill | Map typed analysis results into the canonical contract inside each reviewed tool; preserve data gaps and recurrence semantics. |
| `shared/src/incident/protocol` | typed incident verdict rendered into Markdown and a separate skill | Use the original typed verdict before rendering. Do not reconstruct verdicts by scraping human text. |
| Older handlers | prose, CSV, hints, pagination | Reconstruct the operator question and implement an explicit typed contract using original observations. Keep legacy behavior covered until migration. |

Never fabricate a score, timestamp, source join, financial estimate or memory observation merely to populate a field. If a required v1 field has no defensible semantics, leave the candidate unqualified and resolve the contract through a separately reviewed version change. A zero is a measured zero, not a placeholder for missing data.

## Qualification sequence

1. Identify the source format for each catalogued candidate.
2. Establish deterministic semantics, permissions, evidence and limitations in its specification.
3. Produce an explicit envelope before rendering, with a dedicated findings schema.
4. Validate using the publication boundary; preserve existing regression tests and add parity, missing-source and bounded-output tests.
5. Add a reviewable evidence record and the catalog's qualified contract version and name. Runtime registration remains a separate gate.

All 108 imported Stripe, Vercel, Sentry, PagerDuty, CloudWatch, RDS, Lambda, Supabase, EC2, Cloudflare, IAM, AWS Security and AWS Security Ext catalog IDs have explicitly scoped offline snapshot implementations; their original live handlers remain unqualified. The staged RDS live collector remains unqualified. No automatic promotion or generic legacy converter is authorized. A scope-limited qualification does not certify unsupported live integration. The standalone runtime exposes only the explicitly reviewed local implementations.

The notification, SSO-access and IPv4-membership contracts retain complete supplied evidence within their explicit bounds. Notification association requires an exact policy reference and inclusive time-window membership; SSO membership confirmation depends on identity-checked member lookups; IPv4 nonmembership requires a complete known range set. Independent alert types, invitations, SAML flags and reported configuration status do not fill those denominators. Their strict findings validators recompute classifications, counts and witnesses; no source row is trimmed to fit the canonical boundary.

The batch42 contracts preserve a maximum 8-by-8 warning/dispute pair domain, 8 selected events with 8 detail lookups, and 8 function statistics with 8 inventory observations. A dispute no-match requires complete warnings and no unresolved compatible reference; an explicit matched warning remains a positive witness under partial selection. Detail presence requires both returned-event and focal-issue identity matches, while confirmed absence requires an explicit lookup observation. Function error shares use execution-weighted complete pairs; known `0/0` pairs count toward evidence coverage without creating a rate denominator. None of their independent labels, metadata or API counts supplies a missing primary fact. All three retain full typed unscored findings under the same 20,000-byte canonical-object cap.

The batch43 contracts bound Prevent evidence to 8 findings plus 8 integrations, auth chronology to 8 identities, and route comparison to 8 expectations plus 8 lookups. Findings collection scope governs the Sentry resolution denominator; repository lookup and integration metadata remain independent. Supabase compares known sign-in times only after checking both profile identity and row ownership, retaining all capture offsets and provider-group indexes when comparison is blocked. Vercel checks the requested project/route tuple and returned identities before exact requested configuration comparisons, preserving missing/unexpected method sets and unused lookup observations. Numerical coverage and contextual quality are separate. No accepted evidence is removed from an unscored result, and known future timestamps are preserved rather than silently excluded. The unchanged 20,000-byte bound covers the canonical envelope or complete unscored outer record; duplicated MCP text-plus-structured transport can be larger.

The batch44 contracts bound firewall evidence to three explicitly requested control states, eight rules and eight bypass entries; fleet evidence to eight explicit intervals and eight events; and DLP configuration to eight entries plus eight gateway rules with at most four profile aliases per rule. Firewall absence never substitutes for false, and known wrong identities block comparison before unknown identities. Fleet association uses all bounded interval/event pairs, inclusive endpoints and exact location identity; known time exclusions require both valid interval bounds, while reversed intervals and missing bounds remain unresolved unless identity already excludes a pair. DLP keeps configured, none and unknown validation separate, retains disabled entries, and uses explicit profile-reference membership with false-component precedence for rule conjunctions. Shares use comparable controls, determinate events and comparable enabled entries respectively. Numerical coverage and contextual quality stay separate, including complete unscored context and full coverage with degraded metadata. Strict validators recompute all counts, reasons, offsets, memberships and reciprocal indexes. Every accepted row remains under the unchanged 20,000-byte canonical-object boundary.

The batch45 contracts bound exception evidence to eight rows and eight rules with four conditions each; identity evidence to eight applications with four references each and eight scoped point lookups; and WAF configuration to eight groups, eight rulesets and eight overrides. Known false rule components and known literal inequality remain decisive, while negative collection conclusions require complete selection. Identity lookups distinguish confirmed absence from omission and retain SCIM true/false/null independently. WAF mode comparisons require package, collection and row identity checks, preserving off and default_off separately. Every accepted field and reciprocal witness survives scored and unscored output. The unchanged 20,000-byte canonical-object boundary rejects oversize results without trimming; duplicated MCP transport is measured separately.

## Valid but unscorable offline observations

The separately versioned [hugr/unscored/1 contract](unscored-evidence.md) preserves tool-specific findings when valid observations cannot support a score. It retains the existing error code and first text block, adds schema-validated structured evidence and a JSON fallback, and explicitly extends the advertised output schema. Successful hugr/1 semantics and catalog contract versions are unchanged. No generic exception or invalid input is converted into evidence. This resolves the transport limitation previously tracked in issue #16 for all currently qualified offline adapters.

## Successful observation candidate

The separate [hugr/observation/1 contract](observation-result.md) supports a completed observation report when a score has no defensible meaning. The isolated PagerDuty grouping adapter uses a strict `{ protocol, tool, findings }` wrapper; its findings retain the bound scope, typed answer and every accepted read projection. Unavailable sources remain explicit findings when the full report validates. Unexpected exceptions do not become evidence.

This additive factory leaves `hugr/1`, `hugr/unscored/1`, production descriptors and catalog versions unchanged. It applies a fixed 20,000-byte cap to the whole canonical object, retaining full JSON in both text modes and rejecting overflow atomically. The isolated official-client and production-dependency installation gates do not register or qualify a live integration. Production adoption needs its own reviewed lifecycle metadata and acceptance decision.

## Final Cloudflare snapshot contracts

Actor references use the declared member/token namespace and retain multiple matches. Route references retain both endpoint roles. Campaign membership uses exact dataset/event tuples before typed indicator/issue references. Email observations separate lookup identity, verdict availability and raw flags. Custom-rule comparisons require a supplied scope-matched ruleset of the correct kind and phase. Radar uses integer microunits and percentage-point differences across explicitly selected windows; missing categories remain unknown. Known false and zero observations stay distinct from unknown and unavailable. Strict findings schemas recompute the complete accepted observations and derived results.

The [six scored and six unscored literal fixtures](../packages/runtime/test/cloudflare-final-cases.mjs), SHA-256 `f7510f5ae7f6f5f46d77b7c84a17b1affeae6515d761064aa404b7648c57534d`, were frozen before target-source review. Four pairs were authored by root from approved contracts; WAF/Radar pairs were independently authored by a non-owner agent and fully reviewed by root. Every implementation and its author tests were frozen before access to its external expectations. Provider and isolated official-client checks precede the production gate in [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55).

The existing 20,000 UTF-8-byte cap applies to each canonical scored or unscored publication object. The full MCP transport duplicates text and structured representations and can exceed that size without violating the object cap. No accepted record is truncated.
