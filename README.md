# HuGR MCP

Free, open-source, self-hosted MCP tools for operational diagnosis, correlation and decision support.

**Standalone by design.** Use your own MCP client and provider credentials. HuGR Orchestra, a HuGR account, paid tiers, a HuGR-hosted gateway and mandatory telemetry are not requirements. Third-party infrastructure/API charges, if any, remain the user's responsibility.

## Project status

This is an extraction and qualification project, not a production-ready MCP server yet. The current source inventory has 108 imported tool implementations, 128 unimplemented unique designs, one implemented-but-unqualified design and 23 unresolved historical REFACTOR names. These categories are distinct and must not be added as a claim of shipped tools. The imported implementations are organized into provider workspaces with restored support code. Ninety-six IDs now have reviewed offline-only snapshot implementations; their original live handlers remain unqualified. The other 12 IDs still require individual qualification. There is no public runtime release at this stage.

Earlier bounded additions review [notification-policy associations](evidence/cloudflare/alert_notification_association_snapshot.md), [SSO membership evidence](evidence/vercel/sso_access_evidence_snapshot.md) and [IPv4 address/range membership](evidence/supabase/network_address_membership_snapshot.md). Their supplied observations retain explicit identities, source gaps and complete unscored evidence; they do not establish notification delivery, authentication or network reachability.

The preceding bounded additions review [warning/dispute reference associations](evidence/stripe/warning_dispute_association_snapshot.md), [issue-event detail evidence](evidence/sentry/issue_event_detail_snapshot.md) and [function error observations](evidence/supabase/function_error_evidence_snapshot.md). They retain every accepted observation, reciprocal association witnesses and independent context. Their shares describe supplied dispute rows, determinate detail lookups and known execution/error pairs respectively; they establish no fraud-prevention effectiveness, forensic completeness or incident cause. Local provider and isolated official-client checks passed. [Candidate Foundation CI 48923501797](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797) passed 18/18 jobs with the existing 90-tool production registry and the three isolated candidates. The separate final registration, 93-tool installation and merge receipt is tracked in [PR #42](https://github.com/gustavomhss/hugr_mcp/pull/42); the candidate result does not certify that later gate.

The latest bounded additions review [Prevent repository context](evidence/sentry/prevent_repository_context_snapshot.md), [auth identity chronology](evidence/supabase/auth_identity_chronology_snapshot.md) and [route configuration comparisons](evidence/vercel/route_configuration_comparison_snapshot.md). Their descriptive shares use explicitly scoped resolution labels, identity-checked sign-in timestamp pairs and requested configuration comparisons. Independent metadata, ownership and lookup disagreements, signed offsets, exact method differences and complete unscored findings remain available. They establish no secret exposure, session compromise, authentication enforcement or public route exposure. Local provider suites and four isolated official-client tests passed on their first executions. [Candidate Foundation CI 48927331719](https://github.com/gustavomhss/hugr_mcp/actions/runs/48927331719) passed **18/18 jobs** with the existing 93-tool production registry and a three-tool isolated fixture. Root and an independent code-agent reviewer verified the checkout, all nine new measurement markers and the separate production installation receipt. Final registration, 96-tool installation and merge are tracked in [the batch PR](https://github.com/gustavomhss/hugr_mcp/pull/47); a candidate result does not certify that later gate.

## Start here

- [Canonical inventory](catalog/inventory.json) — implementation and design lifecycle.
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

Install the runtime's production dependency closure from this checkout:

```sh
corepack enable
pnpm --filter @hugr/mcp-runtime... install --prod --frozen-lockfile
node packages/runtime/bin/hugr-mcp.mjs --catalog
```

Use an absolute path to `packages/runtime/bin/hugr-mcp.mjs` as the Node argument in your MCP client. See [standalone runtime and client configuration](packages/runtime/README.md). The explicit registry exposes only the reviewed offline Stripe, Vercel, Sentry, PagerDuty, CloudWatch, RDS, Lambda, Supabase, EC2, Cloudflare, IAM, AWS Security and AWS Security Ext snapshots (ninety-six tools). No live provider access or synthetic fixture is exposed.
