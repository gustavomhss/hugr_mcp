# cf_identity_provider_application_snapshot

## Identity and operator question

- Existing catalog ID: `cloudflare/identity_incident_triage`.
- MCP name: `cf_identity_provider_application_snapshot`.
- Qualification scope: `offline_snapshot`; `hugr/1` with complete `hugr/unscored/1` findings when no denominator exists.
- Reviewed source: [`packages/cloudflare/src/tools/tl_identity_incident_triage/snapshot.ts`](../../packages/cloudflare/src/tools/tl_identity_incident_triage/snapshot.ts) at candidate `b2e79ee4849cd8aad8f9ced6d69c43922dadb108`.
- Contract SHA-256: `1c2eded41d9486241aed0c8b09540f0b194472add154cdced46fea97d4d2bf48`.

Which explicit application provider references have a matching scoped point lookup, explicit confirmed absence, or unresolved evidence?

## Semantics and limits

Present references / (present + confirmed-absent references). The application collection account must match the focal account before attribution. Requested account/provider selects a point lookup; both returned identities must match for presence. An omitted lookup stays unknown under complete selection. SCIM observations, unused rows and reverse witnesses remain independent.

Numerical confidence is determinate / supplied primary observations; empty populations have null coverage. Context quality is independent, including retained unknown/false/absent values and declared partial sources. Every accepted observation stays in scored and unscored findings, with strict reconstruction and recomputation of derived fields.

Bounds: **8 applications, 4 explicit references each, 8 scoped point lookups**, aliases up to 48 characters. Inputs are caller-supplied, alias-based observations; provenance and completeness are not independently attested. No provider access, credentials, live network probe, operational mutation, expression execution, causal verdict or remediation is performed. The canonical object is capped at 20,000 UTF-8 bytes; duplicated MCP text/structured transport may be larger.

The original six legacy module files remain byte-identical and unqualified. Author's isolated four-path handoff digest: `1fb1a0e2c8a1d05a21f34d7469903346451feebadda373911fd4e3771c8df262`. Per-module source/test/migration blobs remain identical to their handoffs. The Cloudflare integration manifest intentionally unions the two separately reviewed exports.

## Validation record

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install and provider typecheck | PASS | pnpm 10.32.1, frozen lock; provider typecheck exit 0 |
| Author's isolated full provider suite | PASS | 374 tests / 29 files, including 38 new cases; first actual execution in that worktree |
| Preserved legacy source | PASS | Six exact baseline blobs |
| Independent contract and literal review | PASS | independent WAF code agent; recalculation before analyzer review |
| Canonical bounds and full unscored findings | PASS | Full-suite measurements below; no trimming |
| Isolated official-client discovery/invocation | PASS | Four batch tests; complete literal scored/unscored parity in JSON and Summary |
| Candidate Linux CI | PASS | [Foundation 48990711948](https://github.com/gustavomhss/hugr_mcp/actions/runs/48990711948), 18/18 jobs, production registry 99 |
| Live provider permissions/integration | N/A | Offline-only scope; no live access qualified |
| Final registration and clean 102-tool install | Separate gate | [PR #54](https://github.com/gustavomhss/hugr_mcp/pull/54) records the later execution and merge |

## Measured size and comparison scope

The provider boundary fixtures use maximum declared cardinality and 48-character aliases. Byte counts are UTF-8 serialization measurements, not token counts, latency, or agent-accuracy benchmarks. Zero provider calls is established by source review, not network tracing.

```json
{
  "tool": "cf_identity_provider_application_snapshot",
  "applications": 8,
  "providerReferencesPerApplication": 4,
  "providerLookups": 8,
  "relationshipDomain": 32,
  "aliasLength": 48,
  "inputBytes": 6614,
  "denseBytes": 18034,
  "degradedDenseBytes": 18376,
  "sparseBytes": 13218,
  "mixedBytes": 18441,
  "unscoredBytes": 14679,
  "providerCalls": 0,
  "providerCallBasis": "source_review_only"
}
```

The isolated official-client fixture measured complete JSON-serialized MCP responses and canonical records separately:

| Measurement | UTF-8 bytes |
| --- | ---: |
| JSON response, with text and structured copies | 16616 |
| Summary response, with unchanged complete structured evidence | 8336 |
| Canonical scored object | 7935 |
| Canonical complete unscored object, identical in both modes | 4026 |

The independent complete runtime fixtures are [checked in](../../packages/runtime/test/bypass-identity-waf-cases.mjs), combined SHA-256 `fe170d2818013ce27fd2cd75cd417c12801db9df9b559218e885c0877178d1c6`. Official-client measurements compare JSON and Summary transport of the same complete canonical result. Full numerical evidence, unfavorable size cases and all unknown observations remain visible. No superiority or live operational-effectiveness claim is made.

## Qualification decision

The candidate passed its provider, contract, isolated MCP and Linux regression gates at `b2e79ee4849cd8aad8f9ced6d69c43922dadb108`. Promotion registers only this bounded offline surface; the original live tool name stays rejected. Final registry/install/merge evidence is recorded separately in [PR #54](https://github.com/gustavomhss/hugr_mcp/pull/54).
