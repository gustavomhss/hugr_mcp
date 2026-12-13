# Vercel operator questions

Use the [experimental launcher](../README.md) with one of the twelve existing `vercel/` IDs below. Copy the host options from the [executable synthetic examples](./vercel.examples.mjs) and replace the sample values with authorized records. The MCP argument is always `{}`. All examples are simulations. Live compatibility is unverified.

Use Unix seconds for host times and opaque aliases for projects, commands, people, owners, routes and destinations in local records. Keep native IDs, fingerprints, check names, credentials and webhook URLs private. Generated `ref_` labels contain the first 24 hexadecimal digits of SHA-256 of the exact native ID or flag slug, so the operator can reproduce them locally. Keep evidence files private. The tables name the fields eligible for import.

## Team-scoped provider reads

Use a least-privilege `VERCEL_TOKEN` for the selected team with read access to the listed resources. Every request includes `teamId`. Scope disagreement, denied or failed reads, invalid responses and exceeded bounds fail collection. Responses can include sensitive metadata that is discarded. Requests are sequential, so assignments may change between calls. Use one Git repository per project and standard deployment environments.

GET paths and fields follow [Vercel's OpenAPI specification](https://openapi.vercel.sh/). Deployment detail below means `GET /v13/deployments/{id}`.

| ID suffix | Importable records | Reads and interpretation |
| --- | --- | --- |
| `access_group_restructure_audit` | Optional `plan` | Read `/v1/access-groups/{id}` and its `members` and `projects` lists for two groups. Each list follows up to three pages of ten. Remaining cursors and group count discrepancies prevent inferring absence. Compare exact changes by assignment type and ID. Member team roles are context, project roles are assignments. Omit the plan for unclassified differences. An empty plan approves nothing. |
| `canary_rollback_context` | `approved` | Read `/v1/projects/{projectId}/rolling-release`, `/v4/aliases/{aliasId}` and deployment details. Select the active canary and one non-redirecting alias by ID. Compare stage and alias targets independently to the approved deployment, full Git SHA and environment. Missing revisions stay unknown. The percentage is the stage target. No traffic measurement or rollback. |
| `check_gated_promotion` | `policy` | Read deployment detail and `/v2/deployments/{id}/check-runs` (128 runs). Require matching project and full revision. Match required check IDs to the newest creation timestamp on this deployment. Ties remain unresolved. Only succeeded checks clear the result column. Timing uses completed minus started milliseconds and a strict greater-than comparison. A late success remains a success. No promotion authorization. |
| `feature_flag_deployment_state` | `plan` | Read details and `/v1/deployments/{id}/feature-flags` for each selected deployment. Compare up to 48 discovered definitions per side with the approved transitions in one environment. Non-boolean defaults, project mismatches and absent discovery status leave values unknown. A count discrepancy prevents inferring omissions. This describes default definitions only. |
| `ssl_cert_health` | `inventory` | Read `/v8/certs/{id}` for up to 32 distinct authorized certificates. Provide observed bindings and validity starts independently. The provider's creation time cannot substitute for a validity start. Expiration at the observation instant counts as expired. A registered replacement never clears a bound certificate's warning. The review cutoff `by` is inclusive. No network probes. |
| `webhook_registration_check` | `destinations`, optional `snapshot` | Read [project webhooks](https://vercel.com/docs/rest-api/webhooks/get-a-list-of-webhooks) with `projectId` (64 hooks, 12 selected IDs, 32 events each). Only explicit project membership confirms presence. Supply contemporaneous `confirmedAbsent` event names for independently verified omissions. Other omitted expected events stay pending. The comparison covers selected IDs only. It cannot establish delivery. |

To compare prior webhook observations without any API request, omit `confirmedAbsent` and include an authorized `snapshot` with the same team and project. Use one status per event. The [test case](./vercel.test.mjs) demonstrates that dropping the explicit absence makes the event pending.

```json
{
  "teamId": "team_demo",
  "projectId": "prj_demo",
  "destinations": [{"destination": "chat", "webhookId": "hook_a", "expected": ["deployment.ready"]}],
  "snapshot": {
    "teamId": "team_demo", "projectId": "prj_demo", "at": 1700000000,
    "subscriptions": [{"webhookId": "hook_a", "events": [{"event": "deployment.ready", "status": "confirmed_absent"}]}]
  }
}
```

## Local records only

These comparisons need independent historical evidence. They use no token, contact no service and perform no remediation. Each manifest or capture accepts up to 24 items unless specified.

| ID suffix | Importable records | Interpretation |
| --- | --- | --- |
| `artifact_storage_audit` | `baseline`, `revised` | Supply two same-scope CI manifests with stable logical keys, fixed labels and byte sizes. Contributions are sorted by known signed change. Incomplete inventories preserve measured changes and leave the total unknown. Logical size excludes billing and physical deduplication. |
| `build_cache_health` | `records` | Choose one build ID among up to 32 timed builds. Compare each of up to 12 stages per build against at least three earlier observations with matching command, environment and execution profile. Stage medians use available timings. Durations may overlap. Cache evidence stays separate. |
| `edge_config_investigation` | `baseline`, `revised` | Use one Edge Config scope. Export anonymized key aliases and 64-character lowercase hexadecimal content fingerprints under the same convention, including serialization and salt. Partial manifests cannot prove omissions. No content values or causal inference. |
| `firewall_bypass_audit` | `capture`, `approvals`, `approvalsComplete` | Compare documented exceptions against up to 128 approvals. The latest approval for the same project and exception effective by capture supersedes earlier approvals. Ties, incomplete history, expiry at capture, missing owners and uncertain references require review. |
| `firewall_incident_state` | `baseline`, `revised`, `policies` | Select the unique policy covering each capture in a start-inclusive, end-exclusive interval. Foreign control identities, null values, policy gaps and overlapping policies prevent definitive comparisons. This covers configuration records only. |
| `route_exposure_audit` | `approved`, `baseline`, `revised` | Compare approved routes only, against two reports for one project and manifest. Method order is irrelevant. Each field has independent history. Persistent means that the field diverged at both captures. Unknown destinations never establish reachability. |
