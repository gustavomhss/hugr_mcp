# Vercel decision sources

Use a team-scoped Vercel token with read access only to the resources listed below. See [Vercel REST authentication](https://vercel.com/docs/rest-api) and [Vercel's OpenAPI schema](https://openapi.vercel.sh/) for the GET operations and response fields. The [six examples](./vercel.examples.mjs) show host options, matching queries and synthetic responses. Live accounts have not been tested.

Every request includes the configured `teamId`. Project collectors also require `projectId` and a non-sensitive `project` alias. Supply host times in Unix seconds and only aliases for evidence IDs. Native timestamps are floored from milliseconds. Generated aliases use the first 24 hex characters of SHA-256 of the native ID or lowercase Git SHA. Keep raw provider responses private. Collection fails on unexpected scope, denied reads or exceeded limits, including the shared 32-request budget.

## vercel/broken_env_recovery_check – direct with host policy

Read two full production deployment details with `GET /v13/deployments/{id}` (getDeployment). Configure `baselineId`, `revisedId`, inclusive policy `from` and `through`, plus 1–24 rules mapping native variable names to aliases and required/forbidden presence. The comparison covers only exact names in each deployment's `build.env` list at `buildingAt`. Skipped builds and redacted responses are unsupported. No decryption, runtime environment or later capture.

## vercel/deployment_failure_triage – direct

Read `GET /v7/deployments` (getDeployments) and getDeployment for errors. Set `from` to the inclusive outcome cutoff start. End is collection start. The cohort includes up to 48 retained production deployments across pages, even those created before the interval. Cancellation is ignored. ERROR uses `buildErrorAt`, READY uses `ready`, and pending attempts use observation time. Missing outcome time or Git source makes history partial. Only use this for projects with one Git repository and retained history covering the requested period. Deleted history cannot be recovered. Revision aliases start with `r_` and deployment aliases with `d_`.

## vercel/canary_health_snapshot – partial

Read `GET /v1/projects/{projectId}/rolling-release` (getRollingRelease) and `GET /v2/deployments/{canaryId}/check-runs` (listDeploymentCheckRuns, up to 40 runs). The current ACTIVE stage index and both deployment IDs must match. Supply the stage alias, independently verified interval [start, end), matching canary and stable traffic counts, common error definition and coverage. The API verifies the current assignment only. Checks reflect the deployment at collection time and may predate the stage.

## vercel/log_drain_health_check – partial

Read `GET /v1/drains/{drainId}?includeDeliveryStats=true` (getDrain) for a single-project log drain. Supply drain alias, eligible emissions, recorded receipts, inclusive interval and both coverage declarations. The independent probe reports the provider's rolling 24-hour delivery health (healthy → positive, failing → negative, absent or unknown → unknown). It cannot certify individual deliveries or establish historical eligibility. No probe is sent.

## vercel/sandbox_incident_inspector – partial

Read `GET /v2/sandboxes/sessions/{sessionId}/cmd/{id}` (getSessionCommand) for 1–32 selected attempts. Configure sandbox alias, session ID, capture time, command and attempt aliases, queue creation time and independently observed state at capture. Vercel supplies execution start. A null exit code may persist after completion. Supply unknown when running status is uncertain. Only commands already started at capture are supported. No command execution, arguments, logs or waiting.

## vercel/sso_lockout_diagnosis – partial

Read `GET /v3/events` (listUserEvents) filtered to one team, user principal, `sso-login` and one second. Supply anonymous team/user aliases, user ID, exact recorded event second, inclusive history interval, up to 32 independent effective membership changes and coverage. Only visible, non-delegated login events count. Outcome remains unknown. An empty response cannot exclude an attempt. The collector rejects a full 20-event page and unexpected pagination. Event generation time is the reference second. Provider retention and logging can omit failed attempts.
