# Collecting records for the 26 previously local diagnostics

All 26 keep their original local inputs. A provider token alone never turns collection on. Select a documented option in the host configuration, then restart the server. Client calls still take `{}`. A missing credential or failed read does not switch the tool to a local example.

**Nine** offer a direct mode. The provider supplies the observations for that mode. Some require instrumentation, a previous collection or a narrower question. **Seventeen** require independent evidence alongside the API. In either case, the host chooses the account, resources and time bounds. Follow the links below for required permissions and limits.

## Try a build comparison

Save this selection privately and replace the example IDs with four authorized deployments of the same project.

```json
{
  "version": 1,
  "bindScope": true,
  "sources": [{
    "id": "vercel/build_cache_health",
    "options": {
      "source": "deployments",
      "teamId": "team_demo",
      "projectId": "prj_demo",
      "project": "shop",
      "deploymentId": "dpl_current",
      "compareIds": ["dpl_alpha", "dpl_beta", "dpl_gamma"]
    }
  }]
}
```

With the host's `VERCEL_TOKEN` available, check the selection offline and collect once.

```sh
node packages/runtime/bin/local-decisions.mjs --preflight /absolute/path/build.json
node packages/runtime/bin/local-decisions.mjs --collect-once /absolute/path/build.json
```

Preflight checks configuration and credential availability. It leaves access unverified. A one-off collection reports readiness. Use `--providers /absolute/path/build.json` as the MCP server and call `vercel_build_stage_regression` for the answer. Startup makes a fresh collection. See [encrypted replay](../packages/runtime/providers/history.md) to reuse a saved collection instead.

## Choose the source

The option column identifies the distinguishing host field or value. The linked guides describe the complete selection.

| Diagnostic | Mode available | Host option | What the read establishes and what is still needed |
| --- | --- | --- | --- |
| [aws_lambda_work_boundary_review](../packages/runtime/providers/tasks/aws-records.md) | Direct | `readLedger` | Five application counters in CloudWatch for two adjacent periods. Lambda invocation totals cannot substitute for the application ledger. |
| [aws_detective_reference_changes](../packages/runtime/providers/tasks/aws-records.md) | Direct | `readCaseLinks` | Selected OpsCenter case links against a saved checkpoint or supplied baseline. Requires mapped OpsItems. No native Detective feed. |
| [aws_inspector_ticket_handoff](../packages/runtime/providers/tasks/aws-records.md) | Hybrid | `readAssignments` | OpsCenter ownership and due dates from configured fields. Bring the selected tickets and alert labels. No native Inspector feed. |
| [cf_service_notice_timeline](continuity.md) | Hybrid | `api.source=notification_history` | Dispatch times for selected policies. Supply single-prefix mappings and dated assignments. Dispatch times are point observations. |
| [cf_campaign_issue_queue](../packages/runtime/providers/tasks/cloudflare.md) | Hybrid | `caseAudit` | Recorded status changes for known issue IDs. Provide the approved reference links. Absent changes leave status unknown. |
| [cf_observed_interruption_time](continuity.md) | Direct | `api.source=dex_http` | Availability buckets from the selected HTTP test. Mixed buckets and missing samples leave timing uncertain. |
| [cf_queue_balance](continuity.md) | Direct | `api.source=queue_metrics` | Approximate backlog between saved checkpoints. This does not measure arrivals, completions or discards. |
| [cf_message_review_queue](../packages/runtime/providers/tasks/cloudflare.md) | Hybrid | `reviewWorkflow` | Completed instances from an instrumented review workflow. Supply the selected findings and instance IDs. |
| [cf_package_mode_changes](../packages/runtime/providers/tasks/cloudflare.md) | Direct | `managedTags` | Compare explicit category settings across managed ruleset versions. Legacy group captures stay local. |
| [cf_category_share_and_volume](continuity.md) | Direct | `api=radar_http_device_type` | Global HTTP device mix. Supply independent counts for volume comparisons. Global share cannot establish account traffic. |
| [pd_rehearsal_regressions](../packages/runtime/providers/tasks/pagerduty.md) | Hybrid | `rehearsalStream` | Change events carrying structured rehearsal steps. Requires a dedicated stream and an operator coverage statement. |
| [pd_shift_ack_deadlines](../packages/runtime/providers/tasks/pagerduty.md) | Hybrid | `assignmentHandoffs` | Recorded assignments and acknowledgements for selected transfers. Supply the single-assignee handoff convention. |
| [pd_incident_pair_review_queue](../packages/runtime/providers/tasks/pagerduty.md) | Direct | `relatedIncident` | Observed incident links. First observation sets a lower bound on age. Only supplied review records establish votes. |
| [sentry_incident_phase_review](../packages/runtime/providers/tasks/sentry.md) | Direct | `incidentLogs` | Structured milestone timestamps. Alternatively, select specific issue notes with `issueNotes` and supply their meaning. |
| [sentry_prevent_batch_scope](../packages/runtime/providers/tasks/sentry.md) | Hybrid | `repositoryScope` | Resolve the repository ID within its organization. The labeled batches still come from the operator. |
| [sentry_synthetic_replay_check](../packages/runtime/providers/tasks/sentry.md) | Hybrid | `syntheticIndex` | Match allowlisted test issue metadata to synthetic CI links. No replay content is collected. |
| [stripe_destination_delivery_trend](../packages/runtime/providers/tasks/stripe.md) | Hybrid | `endpointId` | Destination identity and event creation times. Supply the receiver's HTTP attempts. An event alone cannot prove delivery. |
| [supabase_compare_edge_builds](../packages/runtime/providers/tasks/supabase.md) | Hybrid | `source=deployed_ezbr` | Active function deployment identity and bundle digest. Supply matching build evidence from CI. |
| [supabase_reconcile_storage_partitions](../packages/runtime/providers/tasks/supabase.md) | Hybrid | `source=storage_metadata` | Object sizes and pseudonymous indexes for one bucket. Supply the expected inventory and partition boundaries. |
| [supabase_reconcile_login_times](../packages/runtime/providers/tasks/supabase.md) | Hybrid | `source=login_metadata` | Profile and identity timestamps for one authorized account. Supply the independent timestamp ledger. |
| [vercel_artifact_growth_by_label](vercel-build-api.md) | Hybrid | `source=remote_cache` | Cache object sizes from response headers. Supply team, release labels and object hashes. Cache bytes differ from deployment bytes. |
| [vercel_build_stage_regression](vercel-build-api.md) | Direct | `source=deployments` | Compare elapsed time from build start to readiness and container exit. These measurements overlap. |
| [vercel_edge_config_release_diff](vercel-build-api.md) | Hybrid | `source=global_config` | Select matching CI fingerprints by configuration digest and timestamp. Individual values stay outside the collector. |
| [vercel_exception_approval_review](vercel-release-api.md) | Hybrid | `deploymentId` | Compare an explicitly published deployment metadata register with approved exceptions. The approval record remains external. |
| [vercel_control_policy_history](vercel-release-api.md) | Hybrid | `settings` | Compare selected deployment settings with policies effective at each capture. Requires a policy timeline. |
| [vercel_route_manifest_history](vercel-release-api.md) | Hybrid | `manifest` | Compare deployment route records to an approved manifest. Missing or unsupported records cannot establish a match. |

## Request boundaries

The [operation inventory](../packages/runtime/providers/contracts/README.md) lists the official references and remaining uncertainties. The Vercel cache adapter uses [HEAD](https://vercel.com/docs/rest-api/artifacts/check-if-a-cache-artifact-exists) and requires an unencoded length. Two Supabase options use [the read-only Management endpoint](https://supabase.com/docs/reference/api/v1-read-only-query) with a POST body. The runtime chooses one of [two fixed SELECT statements](../packages/runtime/providers/tasks/supabase-queries.mjs), binds one parameter and keeps the statement timeout enabled. The client cannot supply a query. Use these modes only with permission to read the selected metadata.

Integration tests use simulated API responses. Provider availability, plan eligibility, deployment instrumentation and real account permissions have to be checked in the selected environment.
