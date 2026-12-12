# cf_waf_group_configuration_snapshot

## Identity and operator question

- Existing catalog ID: `cloudflare/waf_rule_investigation`.
- MCP name: `cf_waf_group_configuration_snapshot`.
- Qualification scope: `offline_snapshot`; `hugr/1` with complete `hugr/unscored/1` findings when no denominator exists.
- Reviewed source: [`packages/cloudflare/src/tools/tl_waf_rule_investigation/snapshot.ts`](../../packages/cloudflare/src/tools/tl_waf_rule_investigation/snapshot.ts) at candidate `b2e79ee4849cd8aad8f9ced6d69c43922dadb108`.
- Contract SHA-256: `6905c920ec4210c0ed674a2e7af67dd44a11c6a94c0fb5b324c797e038cf6bbe`.

Which supplied WAF groups report on, off or default_off after independent package, collection and row identity checks?

## Semantics and limits

(Comparable off + comparable default_off groups) / comparable groups. This is a descriptive reported-mode share. Raw modes, separate memberships, rulesets, override counts and signed capture offsets remain visible when a lookup or identity gate blocks comparison.

Numerical confidence is determinate / supplied primary observations; empty populations have null coverage. Context quality is independent, including retained unknown/false/absent values and declared partial sources. Every accepted observation stays in scored and unscored findings, with strict reconstruction and recomputation of derived fields.

Bounds: **8 groups, 8 rulesets, 8 overrides**, aliases up to 48 characters. Inputs are caller-supplied, alias-based observations; provenance and completeness are not independently attested. No provider access, credentials, live network probe, operational mutation, expression execution, causal verdict or remediation is performed. The canonical object is capped at 20,000 UTF-8 bytes; duplicated MCP text/structured transport may be larger.

The original six legacy module files remain byte-identical and unqualified. Author's isolated four-path handoff digest: `93b9e867cb36af17e7af49e6d40bf777bbba1b41e7dd025e1b343a956bfda1bb`. Per-module source/test/migration blobs remain identical to their handoffs. The Cloudflare integration manifest intentionally unions the two separately reviewed exports.

## Validation record

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install and provider typecheck | PASS | pnpm 10.32.1, frozen lock; provider typecheck exit 0 |
| Author's isolated full provider suite | PASS | 373 tests / 29 files, including 37 new cases; first actual execution in that worktree |
| Preserved legacy source | PASS | Six exact baseline blobs |
| Independent contract and literal review | PASS | independent bypass code agent; recalculation before analyzer review |
| Canonical bounds and full unscored findings | PASS | Full-suite measurements below; no trimming |
| Isolated official-client discovery/invocation | PASS | Four batch tests; complete literal scored/unscored parity in JSON and Summary |
| Candidate Linux CI | PASS | [Foundation 48990711948](https://github.com/gustavomhss/hugr_mcp/actions/runs/48990711948), 18/18 jobs, production registry 99 |
| Live provider permissions/integration | N/A | Offline-only scope; no live access qualified |
| Final registration and clean 102-tool install | Separate gate | [PR #54](https://github.com/gustavomhss/hugr_mcp/pull/54) records the later execution and merge |

## Measured size and comparison scope

The provider boundary fixtures use maximum declared cardinality and 48-character aliases. Byte counts are UTF-8 serialization measurements, not token counts, latency, or agent-accuracy benchmarks. Zero provider calls is established by source review, not network tracing.

```json
{
  "tool": "cf_waf_group_configuration_snapshot",
  "groups": 8,
  "rulesets": 8,
  "overrides": 8,
  "aliasLength": 48,
  "inputBytes": 5446,
  "denseBytes": 12635,
  "degradedDenseBytes": 13005,
  "sparseBytes": 11538,
  "mixedBytes": 12803,
  "unscoredBytes": 7927,
  "providerCalls": 0,
  "providerCallBasis": "source_review_only"
}
```

The isolated official-client fixture measured complete JSON-serialized MCP responses and canonical records separately:

| Measurement | UTF-8 bytes |
| --- | ---: |
| JSON response, with text and structured copies | 17810 |
| Summary response, with unchanged complete structured evidence | 8835 |
| Canonical scored object | 8484 |
| Canonical complete unscored object, identical in both modes | 3667 |

The independent complete runtime fixtures are [checked in](../../packages/runtime/test/bypass-identity-waf-cases.mjs), combined SHA-256 `fe170d2818013ce27fd2cd75cd417c12801db9df9b559218e885c0877178d1c6`. Official-client measurements compare JSON and Summary transport of the same complete canonical result. Full numerical evidence, unfavorable size cases and all unknown observations remain visible. No superiority or live operational-effectiveness claim is made.

## Qualification decision

The candidate passed its provider, contract, isolated MCP and Linux regression gates at `b2e79ee4849cd8aad8f9ced6d69c43922dadb108`. Promotion registers only this bounded offline surface; the original live tool name stays rejected. Final registry/install/merge evidence is recorded separately in [PR #54](https://github.com/gustavomhss/hugr_mcp/pull/54).
