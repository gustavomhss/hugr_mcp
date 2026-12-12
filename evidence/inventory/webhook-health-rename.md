# Historical Stripe webhook identity resolution

The historical REFACTOR name `webhook_health_investigation` has an explicitly documented successor: the existing imported tool ID `stripe/webhook_delivery_lag_vs_edge`. This record resolves that identity; it does not establish operational qualification or introduce another tool.

## Source evidence

The following preserved files were checked on main `42ec60ed8811295cdb1f6b020f2159ffeb237fc2`:

| Source | Evidence |
| --- | --- |
| [Original design ledger](../../designs/APPROVED_LEDGER.md), Stripe top REFACTOR candidates | Maps `webhook_health_investigation` to `webhook_delivery_lag_vs_edge`. |
| [Successor metadata](../../packages/stripe/src/tools/tl_webhook_delivery_lag_vs_edge/meta.ts) | Names `stripe_webhook_delivery_lag_vs_edge` and explicitly identifies `stripe_webhook_health_investigation` as the predecessor. |
| [Preserved handler](../../packages/stripe/src/tools/tl_webhook_delivery_lag_vs_edge/handler.ts) | Documents the v1-to-v2 parameter mapping and maps the old endpoint/time-range parameters. |
| [Preserved input schema](../../packages/stripe/src/tools/tl_webhook_delivery_lag_vs_edge/schema.ts) | Retains deprecated v1 parameters under the predecessor's name. |

The canonical inventory therefore moves this one name from `unresolvedRefactorNames` to `resolvedRefactorNames`, with resolution `renamed` and an explicit target and evidence path. The historical ledgers remain unchanged. The remaining unresolved-name count is 22.

## Qualification remains scoped

The same imported ID already has the qualified offline MCP implementation `stripe_delivery_duration_distribution_snapshot`. Its [migration](../../packages/stripe/src/tools/tl_webhook_delivery_lag_vs_edge/MIGRATION.md) and [qualification record](../stripe/delivery_duration_distribution_snapshot.md) limit it to supplied aggregate duration bands for completed deliveries.

The broader design `webhook_delivery_lag_vs_edge` remains `implemented_unverified`. Its preserved live handler's endpoint, backlog, retry and edge/app claims are outside that offline qualification. Resolving the predecessor name neither qualifies those claims nor registers the old name. The linked design and the qualified snapshot share one of the existing 108 imported IDs; they are not two independently shipped tools.
