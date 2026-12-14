# REL/1 — implementation candidate (checkout only)

This branch adds actual deterministic analysis, scoped API collection, and an MCP stdio entrypoint for the four selected decisions. It does not change the stable 108 diagnostics, six investigation names, published archive or public 1.x contracts.

| Candidate | MCP name | Required data |
| --- | --- | --- |
| REL-01 | `investigate_canary_evidence_integrity` | Vercel rolling-release, alias, deployment details, check runs, host approval and required-check policy |
| REL-02 | `investigate_retry_evidence_recovery` | Vercel retained production history, outcome timestamps, exact attempt check runs and same-policy attestation |
| REL-06 | `investigate_rollout_exposure_reconciliation` | Existing CloudWatch paired Count collector with an independent total, approved schedule, population/ingestion attestations |
| REL-10 | `investigate_release_obligation_reconciliation` | Exact Vercel deployment and an acyclic host plan, plus selected Supabase migration, Vercel flag/build-key and/or Cloudflare pinned Worker binding observations |

## Try the actual candidate

Install checkout dependencies according to the root README (Node 22.12+, pinned pnpm). From the repository root:

```sh
node packages/runtime/bin/release-intelligence.mjs --schema
cd packages/runtime
node --import tsx --test providers/release-intelligence.test.mjs
```

The first command prints the host-only plan schema. Use an MCP client for the server, not a shell invocation that waits on stdio. For example, the synthetic control demonstrates a contradiction rather than an approval:

```json
{
  "mcpServers": {
    "release-intelligence": {
      "command": "node",
      "args": ["/absolute/checkout/packages/runtime/bin/release-intelligence.mjs", "--demo", "C01"]
    }
  }
}
```

The other fixed demos are R01, E01 and G01. They never read accounts. They are marked synthetic in discovery and findings. Each process exposes only the selected question; call it with `{}`. No arguments can expand scope. The live candidate uses `--case /absolute/private/plan.json`. Credentials remain in the host environment, as for the existing adapters. The plan file must be created by the authorized operator; the following is an illustrative configuration, not a runnable account:

```json
{
  "version": 1,
  "candidate": "REL-01",
  "scope": {
    "service": "checkout",
    "environment": "production",
    "mappingRef": "map-1",
    "planRef": "approved-plan-1"
  },
  "mappingVerified": true,
  "policyEffective": true,
  "vercel": {
    "teamId": "team_example",
    "projectId": "prj_example",
    "repository": "org/checkout",
    "singleRepositoryAttested": true
  },
  "aliasId": "alias_example",
  "approved": {
    "deployment": "dpl_stable",
    "sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "environment": "production"
  },
  "expectedCandidate": {
    "deployment": "dpl_canary",
    "sha": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "environment": "production",
    "stage": 2
  },
  "required": [
    {
      "nativeCheckId": "native_check_id",
      "checkId": "contract",
      "budgetSeconds": 60,
      "hardBudget": false
    }
  ]
}
```

Never set an attestation to true without independent evidence. Vercel ownership and project are checked on returned records; the single-repository mapping is host-attested, not inferred from SHA or a deployment name. The current Vercel and Cloudflare API shapes are based on the pinned provider contracts; live compatibility is not established. For REL-02, retention and policy equivalence are explicit host attestations. An attempt with no defensible terminal timestamp withholds ordered-history conclusions rather than making an older green retry appear definitive. REL-01 checks are bounded to a closed cutoff at the start of the check-list read, bracketed by the control reads; this does not prove continuity between them. 

REL-06 requires a real independent total and a census of the same final-request population. The optional second census is a local host receipt, not automatic Sentry collection; the optional current Vercel control comparison is not implemented in this increment and is reported as not selected. REL-10 does not infer an applied migration's bytes from its version; a matching independent scoped receipt is required to compare content or establish explicit absence. Worker observations are version-pinned D1/KV declarations, not traffic or execution observations. The declared DAG prioritizes evidence gaps and differences, not causes.

## Code and evidence

- `packages/runtime/providers/release-intelligence.mjs`: pure decision logic, independent of network and credentials.
- `packages/runtime/providers/release-collection.mjs`: strict host plans, bounded sequential collection using existing read-only transport, normalized evidence and scoped SHA-256 receipts. No raw provider bodies in the response.
- `packages/runtime/providers/release-mcp.mjs`: typed observation envelope and one explicitly selected read-only tool; expiring live snapshots.
- `packages/runtime/bin/release-intelligence.mjs`: opt-in checkout stdio launcher.
- `packages/runtime/providers/release-intelligence.test.mjs`: replay all 75 frozen oracles, mock direct provider calls for the four decisions, verify fail-closed configuration and SDK stdio discovery/invocation for the four demos. The Foundation workflow already runs the provider test glob on Linux.

No release is approved, promoted, rolled back or otherwise modified. No telemetry or new external dependency. Transport uses the existing 15 s per-read/60 s session deadline/32-read limit, plus one global 60 s deadline and a 64-read ceiling. No automatic retry. The observation adapter enforces the existing 20,000-byte atomic envelope limit. Host files are not selected by the MCP client. Evidence digests identify the normalized projection; they do not authenticate its origin.

The pure analyzer was checked against all 75 frozen cases before committing. The mocked provider and stdio suite must pass the actual Linux CI before integration. Live provider compatibility, historical replay support, comparative utility benchmark, stable registry exposure and publication remain separate qualification gates. This is code, not only a design, but it is explicitly an isolated checkout candidate.

## Subsequent product integration

See [QUALIFICATION.md](QUALIFICATION.md) for the shared operational CLI, additive discovery catalog, optional direct corroboration and package acceptance path. This original implementation receipt is historical; its checkout-only limitations describe PR #86 before the follow-up. Published releases and live-account qualifications remain separate.
