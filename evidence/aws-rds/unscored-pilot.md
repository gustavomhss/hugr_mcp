# Selected RDS observations with no score

**Staged only.** The [original acceptance record](db_cost_optimizer.md) still applies. No change to the production catalog, CLI, existing candidate or offline error policy. The new [adapter](../../packages/runtime/src/candidates/rds-cost-evidence.ts) receives a host-owned RDS session. Its only registration is in a synthetic test process.

A configuration may have a visible gp2 storage flag while lacking the other fields required for a denominator. Losing that observation forces the caller to repeat work. A zero would suggest a valid assessment. Keep the error and attach the bounded report only when the RDS builder explicitly returns insufficient observations.

| Input from the existing session | Expected SDK result |
| --- | --- |
| Scorable selection | Same qualified hugr/1 response as the original adapter |
| One partial gp2 observation, second read denied | Unscored error, visible gp2 flag, field gap and access gap, null share |
| Both reads denied | Unscored error, no observations, explicit gaps, null share |
| No configuration, invalid arguments, cancellation, thrown failure, inconsistent report or payload over the cap | Fixed error only |

The adapter trusts the host's RDS builder to normalize provider fields and generate gap descriptions. It checks report shape, selection, counts, missing observations and the absence of a denominator. The published union describes the two structured forms. Runtime checks enforce additional consistency rules. The fixed error text stays first. Full JSON follows as text and as structured content in both output modes. The existing byte cap applies to one canonical payload. The MCP message contains two copies. Clients that hide tool errors or only display the first text item may still lose information.

## Reproduce from the workspace

```sh
cd packages/runtime
../../node_modules/.bin/tsc --noEmit -p tsconfig.json
../../node_modules/.bin/vitest run --config vitest.config.ts test/rds-cost*.test.ts test/unscored-evidence.test.ts
```

The [stdio tests](../../packages/runtime/test/rds-cost-stdio.test.ts) use an official SDK client, a separate server process, synthetic settings and a replaced SDK send method. [Adapter tests](../../packages/runtime/test/rds-cost-evidence.test.ts) cover parity and failure boundaries. No AWS request, host UI, model visibility, cost estimate, latency target or production promotion is established. Keep activation pending a scoped live acceptance run and client review.
