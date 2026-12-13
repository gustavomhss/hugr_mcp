# HuGR MCP

Free, open-source, self-hosted MCP tools for operational diagnosis, correlation and decision support.

**Standalone by design.** Use your own MCP client and provider credentials. HuGR Orchestra, a HuGR account, paid tiers, a HuGR-hosted gateway and mandatory telemetry are not requirements. Third-party infrastructure/API charges, if any, remain the user's responsibility.

## Project status

The [v0.1.0 offline preview](https://github.com/gustavomhss/hugr_mcp/releases/tag/v0.1.0) provides the standalone runtime and 108 individually qualified offline snapshots. Callers supply the observations; original live handlers remain unqualified. The historical design list contains 128 name/provider ideas without an identified implementation on main and one broader implemented-but-unqualified design linked to an existing imported ID; it is not a 109th tool. There are 22 unresolved historical REFACTOR names and one explicitly resolved rename. These categories must not be added as a claim of shipped tools. This preview does not establish production readiness for live provider integrations.

The [reconciled project inventory](docs/inventory-status.md) also records the development consolidated in [PR #52](https://github.com/gustavomhss/hugr_mcp/pull/52): scoped discovery, schema factoring, optional compiled checkout startup and the existing read-pilot campaign. The campaign covers the same 108 imported IDs through 76 partial pilots and 32 documentary reviews. Those pilots remain outside the production registry and archive. Their inclusion in the repository does not qualify live collection or add shipped tools.

The offline foundation now includes an accepted [standalone archive](docs/distribution.md) and a [representative operational comparison](benchmarks/utility48/RESULTS.md). In seven paired synthetic tasks, both paths produced fully correct answers; the HuGR-available path incurred more recorded cost. This is measured evidence with a negative utility result for that sample, not a superiority claim for the 108 tools. See the [current foundation gates](docs/foundation-gates.md) for accepted scope and the separate publication, live-collection and design-expansion decisions.

The [PagerDuty grouping candidate](docs/pagerduty-grouping-session.md) now connects a host-bound HTTP session to an isolated MCP adapter using a [successful observation contract](docs/observation-result.md), without inventing a score. A [local capture command](docs/pagerduty-live-capture.md) prepares one explicitly authorized execution and preserves the returned result with a receipt. Its implementation and installation are verified synthetically; live acceptance remains unexecuted without an account, and production registration remains separate. It does not add a 109th shipped tool.

The separate [experimental decision launcher](packages/runtime/providers/README.md) offers an operator question for each of the 108 existing inventory IDs. The [first 38](https://github.com/gustavomhss/hugr_mcp/pull/65) support host-bound observations and parameterized analysis. The [other 70](packages/runtime/providers/README.md#fixed-questions) use a host-selected question and return a bounded answer with evidence. Some require independent records or work entirely offline. An [experimental CI archive](docs/experimental-distribution.md) packages the same launcher for use without a checkout, pnpm or TypeScript loader, and includes a credential-free local refund example. All provider examples use simulated responses. Live compatibility, comparative effort and production adoption remain unverified.

### Historical qualification receipts

These batch records preserve earlier checkpoints. The [current foundation gate map](docs/foundation-gates.md) records the completed 108-tool offline baseline and the separate packaging and operational-utility work.

Earlier bounded additions review [notification-policy associations](evidence/cloudflare/alert_notification_association_snapshot.md), [SSO membership evidence](evidence/vercel/sso_access_evidence_snapshot.md) and [IPv4 address/range membership](evidence/supabase/network_address_membership_snapshot.md). Their supplied observations retain explicit identities, source gaps and complete unscored evidence; they do not establish notification delivery, authentication or network reachability.

The preceding bounded additions review [warning/dispute reference associations](evidence/stripe/warning_dispute_association_snapshot.md), [issue-event detail evidence](evidence/sentry/issue_event_detail_snapshot.md) and [function error observations](evidence/supabase/function_error_evidence_snapshot.md). They retain every accepted observation, reciprocal association witnesses and independent context. Their shares describe supplied dispute rows, determinate detail lookups and known execution/error pairs respectively; they establish no fraud-prevention effectiveness, forensic completeness or incident cause. Local provider and isolated official-client checks passed. [Candidate Foundation CI 48923501797](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797) passed 18/18 jobs with the existing 90-tool production registry and the three isolated candidates. The separate final registration, 93-tool installation and merge receipt is tracked in [PR #42](https://github.com/gustavomhss/hugr_mcp/pull/42); the candidate result does not certify that later gate.

The preceding batch43 additions review [Prevent repository context](evidence/sentry/prevent_repository_context_snapshot.md), [auth identity chronology](evidence/supabase/auth_identity_chronology_snapshot.md) and [route configuration comparisons](evidence/vercel/route_configuration_comparison_snapshot.md). Their descriptive shares use explicitly scoped resolution labels, identity-checked sign-in timestamp pairs and requested configuration comparisons. Independent metadata, ownership and lookup disagreements, signed offsets, exact method differences and complete unscored findings remain available. They establish no secret exposure, session compromise, authentication enforcement or public route exposure. Local provider suites and four isolated official-client tests passed on their first executions. [Candidate Foundation CI 48927331719](https://github.com/gustavomhss/hugr_mcp/actions/runs/48927331719) passed **18/18 jobs** with the existing 93-tool production registry and a three-tool isolated fixture. Root and an independent code-agent reviewer verified the checkout, all nine new measurement markers and the separate production installation receipt. Final registration, 96-tool installation and merge are tracked in [the batch PR](https://github.com/gustavomhss/hugr_mcp/pull/47); a candidate result does not certify that later gate.

The preceding bounded additions review [firewall control comparisons](evidence/vercel/firewall_control_comparison_snapshot.md), [fleet interval/event associations](evidence/cloudflare/fleet_interval_event_association_snapshot.md) and [DLP profile configuration](evidence/cloudflare/dlp_profile_configuration_snapshot.md). They compare explicit expected flags, supplied event/location/time relationships and reported validation configuration respectively. Raw false values, identity disagreements, unknown observations, independent metadata and complete unscored evidence remain available. Their descriptive shares establish no incident state, connectivity cause, detection accuracy or effective enforcement. Local provider typechecks/full suites and **4 isolated official-client tests** passed on their first actual executions. The candidate preserves the existing **96-tool** production registry and exposes exactly three additions through an isolated test fixture; final promotion has a separate **99-tool** registration and installation gate. The [initial candidate CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48932433884) failed a clock-sensitive legacy Sentry test despite the new suites and installation passing. Its isolated test correction preserves all product code and is documented in the evidence records. The [corrected candidate CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698) passed **18/18 jobs and 190/190 steps**, with the 96-tool production registry and the three isolated candidates. Root verified the checkout, all nine new measurement markers and the complete installation receipt; an independent reviewer confirmed all 18 complete logs and 17 checkout records. Local promotion typecheck and 18 tests passed on their first executions. Final 99-tool registration, installation and merge are tracked separately in [the batch PR](https://github.com/gustavomhss/hugr_mcp/pull/50). No later gate is certified by an earlier receipt.

The preceding batch45 snapshots review [firewall exception references](evidence/vercel/firewall_exception_reference_snapshot.md), [application identity-provider references](evidence/cloudflare/identity_provider_application_snapshot.md) and [WAF group configuration](evidence/cloudflare/waf_group_configuration_snapshot.md). They retain exact supplied references, independent source identities, explicit absence, unknown observations and complete unscored findings. They do not infer effective bypass, authentication success or WAF enforcement. [Candidate Foundation CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48990711948) passed **18/18 jobs**, including the existing **99-tool** production installation and the three isolated candidates. The separate **102-tool** registration, production installation and merge gate is recorded in [PR #54](https://github.com/gustavomhss/hugr_mcp/pull/54).

The final Cloudflare batch adds [account actor reference](evidence/cloudflare/account_actor_reference_snapshot.md), [campaign indicator issue](evidence/cloudflare/campaign_indicator_issue_snapshot.md), [route tunnel reference](evidence/cloudflare/route_tunnel_reference_snapshot.md), [email url verdict](evidence/cloudflare/email_url_verdict_snapshot.md), [waf custom rule state](evidence/cloudflare/waf_custom_rule_state_snapshot.md), [radar period comparison](evidence/cloudflare/radar_period_comparison_snapshot.md). These six individually specified implementations close offline qualification of all **108 imported IDs**. Complete supplied observations, independent context and unresolved findings remain available. Candidate `142a87dcfdabd0ae6e09930b8779767a56ab255e`, tree `7945ce6ac17176af33e4bc0886927138830cae8f`, passed [candidate Foundation](https://github.com/gustavomhss/hugr_mcp/actions/runs/49006103504) with **18/18 jobs and 190/190 steps**, the existing **102-tool** production installation and six isolated candidates. [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55) records the separate **108-tool** registration, production installation and merge gate. Public distribution and live collection remain separate work.

## Start here

- [Download and try the experimental archive](docs/experimental-package-readme.md) — existing diagnostics, a local credential-free example, and optional provider collection/replay. Node.js 22.12+ required; AWS collection also requires AWS CLI v2. The [source checkout](packages/runtime/providers/README.md) remains available.
- [Try 108 operator questions without credentials](packages/runtime/providers/README.md#try-an-operator-question) or run the [Stripe refund demonstration over stdio](packages/runtime/providers/stripe.md#current-refund-status). These experimental diagnostics use simulated responses in tests and remain separate from the offline release.
- [Automate recurring questions](packages/runtime/providers/README.md#automate-recurring-questions) using scoped reads, existing JSON exports and optional encrypted history.
- [Download the offline preview](https://github.com/gustavomhss/hugr_mcp/releases/tag/v0.1.0) — public archive, checksums and build/acceptance receipts; Node.js 22.12+ required.
- [Install and try v0.1.0](docs/releases/v0.1.0.md) — client configuration and a complete synthetic payment example.
- [Current foundation gates](docs/foundation-gates.md) — accepted offline baseline and concrete remaining gates.
- [Standalone archive distribution](docs/distribution.md) — packaging contract and acceptance status; no public release is implied.
- [Select tools for a session](docs/tool-selection.md) — optional exact-name startup selection; all 108 remain available by default.
- [Operational utility results](benchmarks/utility48/RESULTS.md) — frozen tasks, independent consumers, preparation costs and unfavorable outcomes.
- [Canonical inventory](catalog/inventory.json) — implementation and design lifecycle.
- [Reconciled project inventory](docs/inventory-status.md) — main, unmerged work and historical names, with overlap and rename provenance.
- [Architecture](docs/architecture.md) — standalone boundaries and runtime plan.
- [Tool standard](docs/tool-standard.md) — requirements for a qualified tool.
- [Qualification workflow](docs/qualification-workflow.md) — repeatable per-tool review and evidence.
- [Protocol migration](docs/protocol-migration.md) — canonical result boundary and legacy migration.
- [Unscored evidence](docs/unscored-evidence.md) — retain findings when valid offline observations cannot support a score.
- [Foundation and expansion roadmap](docs/roadmap.md) — phase gates.
- [Provenance](docs/provenance.md) — source commit, scope and historical ledgers.
- [Contributing](CONTRIBUTING.md) and [security policy](SECURITY.md).

## Repository layout

```text
catalog/               # canonical lifecycle inventory
designs/               # historical triage and design evidence
docs/                  # architecture, standards, roadmap
packages/kernel/      # neutral HTTP and tool contracts
packages/shared/      # protocol, analysis and compatibility primitives
packages/runtime/     # local MCP transport and explicit qualified registry
packages/<provider>/   # adapters, build/test config and imported candidates
scripts/               # deterministic repository checks
```

## Development — foundation only

Requires Node.js 22.12+ and pnpm 10.32.1.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

These checks cover the inventory, all provider workspace manifests, kernel and shared typechecks, provider typechecks and existing mocked test suites. A green run is a build and regression baseline, not proof of production qualification or MCP runtime availability. See the roadmap for those gates.

## License

[MIT](LICENSE). Free for personal and commercial use, modification and self-hosting. No paid tool tier.

## Local installation (source checkout)

This is the verified checkout route. The archive route has its own acceptance gate, described in the [distribution contract](docs/distribution.md) and [foundation gates](docs/foundation-gates.md).

Install the runtime's production dependency closure from this checkout:

```sh
corepack enable
pnpm --filter @hugr/mcp-runtime... install --prod --frozen-lockfile
node packages/runtime/bin/hugr-mcp.mjs --catalog
```

Use an absolute path to `packages/runtime/bin/hugr-mcp.mjs` as the Node argument in your MCP client. See [standalone runtime and client configuration](packages/runtime/README.md). The explicit registry exposes only the reviewed offline Stripe, Vercel, Sentry, PagerDuty, CloudWatch, RDS, Lambda, Supabase, EC2, Cloudflare, IAM, AWS Security and AWS Security Ext snapshots (108 tools). No live provider access or synthetic fixture is exposed.
