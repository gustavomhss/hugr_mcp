# vercel_firewall_exception_reference_snapshot

## Identity and operator question

- Existing catalog ID: `vercel/firewall_bypass_audit`.
- MCP name: `vercel_firewall_exception_reference_snapshot`.
- Qualification scope: `offline_snapshot`; `hugr/1` with complete `hugr/unscored/1` findings when no denominator exists.
- Reviewed source: [`packages/vercel/src/tools/tl_firewall_bypass_audit/snapshot.ts`](../../packages/vercel/src/tools/tl_firewall_bypass_audit/snapshot.ts) at candidate `b2e79ee4849cd8aad8f9ced6d69c43922dadb108`.
- Contract SHA-256: `2e97cf00bd74187ec7938ea8c8e218ce1290933934f603436d76b8fe4ed0cbd3`.

Which supplied firewall exceptions have exact address-alias references in explicitly active blocking-rule configuration?

## Semantics and limits

Referenced exceptions / determinate exceptions. Both exception and rule collection identities must match the focal team/project before attribution. Known positive references survive partial selections; complete no-reference requires complete rules and no unresolved pair. Rule activity and literal condition equality use independent three-valued predicates; operators/negation remain raw context.

Numerical confidence is determinate / supplied primary observations; empty populations have null coverage. Context quality is independent, including retained unknown/false/absent values and declared partial sources. Every accepted observation stays in scored and unscored findings, with strict reconstruction and recomputation of derived fields.

Bounds: **8 exceptions, 8 rules, 4 conditions per rule; 64 rule pairs and 256 condition pairs**, aliases up to 48 characters. Inputs are caller-supplied, alias-based observations; provenance and completeness are not independently attested. No provider access, credentials, live network probe, operational mutation, expression execution, causal verdict or remediation is performed. The canonical object is capped at 20,000 UTF-8 bytes; duplicated MCP text/structured transport may be larger.

The original six legacy module files remain byte-identical and unqualified. Author's isolated four-path handoff digest: `b710f139d601ca746bc30bd827adc9feb9af4812e8d7de8325999485e6dbb01a`. Per-module source/test/migration blobs remain identical to their handoffs.

## Validation record

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install and provider typecheck | PASS | pnpm 10.32.1, frozen lock; provider typecheck exit 0 |
| Author's isolated full provider suite | PASS | 607 tests / 37 files, including 37 new cases; first actual execution in that worktree |
| Preserved legacy source | PASS | Six exact baseline blobs |
| Independent contract and literal review | PASS | independent identity code agent; recalculation before analyzer review |
| Canonical bounds and full unscored findings | PASS | Full-suite measurements below; no trimming |
| Isolated official-client discovery/invocation | PASS | Four batch tests; complete literal scored/unscored parity in JSON and Summary |
| Candidate Linux CI | PASS | [Foundation 48990711948](https://github.com/gustavomhss/hugr_mcp/actions/runs/48990711948), 18/18 jobs, production registry 99 |
| Live provider permissions/integration | N/A | Offline-only scope; no live access qualified |
| Final registration and clean 102-tool install | Separate gate | [PR #54](https://github.com/gustavomhss/hugr_mcp/pull/54) records the later execution and merge |

## Measured size and comparison scope

The provider boundary fixtures use maximum declared cardinality and 48-character aliases. Byte counts are UTF-8 serialization measurements, not token counts, latency, or agent-accuracy benchmarks. Zero provider calls is established by source review, not network tracing.

```json
{
  "tool": "vercel_firewall_exception_reference_snapshot",
  "bypasses": 8,
  "rules": 8,
  "conditionsPerRule": 4,
  "rulePairDomain": 64,
  "conditionPairDomain": 256,
  "aliasLength": 48,
  "inputBytes": 9847,
  "denseBytes": 18778,
  "degradedDenseBytes": 19154,
  "sparseBytes": 16400,
  "mixedBytes": 19190,
  "unscoredBytes": 14727,
  "providerCalls": 0,
  "providerCallBasis": "source_review_only"
}
```

The isolated official-client fixture measured complete JSON-serialized MCP responses and canonical records separately:

| Measurement | UTF-8 bytes |
| --- | ---: |
| JSON response, with text and structured copies | 15508 |
| Summary response, with unchanged complete structured evidence | 7817 |
| Canonical scored object | 7399 |
| Canonical complete unscored object, identical in both modes | 3152 |

The independent complete runtime fixtures are [checked in](../../packages/runtime/test/bypass-identity-waf-cases.mjs), combined SHA-256 `fe170d2818013ce27fd2cd75cd417c12801db9df9b559218e885c0877178d1c6`. Official-client measurements compare JSON and Summary transport of the same complete canonical result. Full numerical evidence, unfavorable size cases and all unknown observations remain visible. No superiority or live operational-effectiveness claim is made.

## Qualification decision

The candidate passed its provider, contract, isolated MCP and Linux regression gates at `b2e79ee4849cd8aad8f9ced6d69c43922dadb108`. Promotion registers only this bounded offline surface; the original live tool name stays rejected. Final registry/install/merge evidence is recorded separately in [PR #54](https://github.com/gustavomhss/hugr_mcp/pull/54).
