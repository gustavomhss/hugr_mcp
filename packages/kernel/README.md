# Local kernel

Neutral support code recovered from the pinned HuGR_Tools revision. Provides tool/context types, provider HTTP client, retry/circuit breaker and formatting/error primitives. No hosted identity implementation, subscription enforcement, payment module, network gateway or tool registration was imported.

Legacy plan, scopes, premium and required_scope fields in compatibility types are not entitlement checks. Do not add paid gating. Runtime availability will depend on user-configured providers and qualification, not on a commercial plan.

Recovery is not qualification. Error handling, bounds and output quality still require review before tool exposure. The local stdio transport will be a separate package.
