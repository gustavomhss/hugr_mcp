# Compare Vercel release records

These three optional hybrid modes use the existing [fixed Vercel questions](../packages/runtime/providers/tasks/vercel.md). The host selects the team, project, deployment IDs and expected target. The MCP call still takes `{}`. The original local forms still work without credentials.

Put the following source objects in the launcher's `sources` array, replacing the synthetic IDs, aliases and times. Give the host a `VERCEL_TOKEN` limited to reading the selected deployments. Each request uses [Get a deployment by ID](https://vercel.com/docs/rest-api/deployments/get-a-deployment-by-id-or-url) with `teamId`. The response must match the owner, project, ID and target. Set `target` to `"production"`, `"staging"` or `null` for preview. Custom environments are unsupported. Only READY records qualify. Readiness alone says nothing about traffic or promotion.

Reviews use the deployment's `createdAt` in milliseconds converted to Unix seconds. Choose releases created in different seconds, earlier first. Failed, paginated, malformed, future or conflicting reads stop the batch. Use non-sensitive host aliases. Keep team IDs, deployment IDs, source patterns and destination strings out of chat.

## Which release exceptions need approval review?

```json
{
  "id": "vercel/firewall_bypass_audit",
  "options": {
    "teamId": "team_A", "projectId": "prj_A", "project": "shop",
    "target": "production", "deploymentId": "dpl_B",
    "approvalsComplete": true,
    "approvals": [{
      "project": "shop", "exception": "festival", "revision": "v1",
      "owner": "ops", "approvedAt": 1699999900, "expiresAt": 1700000060
    }]
  }
}
```

`vercel_exception_approval_review` requires a release register already recorded by the operator in [deployment metadata](https://vercel.com/docs/cli/deploy#meta). Vercel provides key-value storage. The key `releaseExceptionsV1` and its format are an operator convention. A plain deployment without that metadata cannot supply this evidence.

The value is a JSON string encoding a pair. For example, the following value declares complete coverage of the operator's register with one exception.

```json
[true, [["festival", "v1", "known"]]]
```

The first element states completeness. Each row gives a unique exception alias, its revision alias or `null`, and the reference state `known`, `missing` or `unknown`. The limit is 24 rows and 4,096 characters. Missing or invalid metadata stops collection. Even an explicitly empty register describes only the operator's declaration. It cannot demonstrate the absence of other exceptions.

Supply up to 128 independent approvals for this project. Reserve the `ref_` prefix for generated references. The tool uses aliases from the ledger and hashes unmatched metadata identifiers. Approvals effective at creation are compared by exception and revision. Ties remain ambiguous. The tool reads no enforcement or runtime data.

## Did deployment settings match the policy at each release?

```json
{
  "id": "vercel/firewall_incident_state",
  "options": {
    "teamId": "team_A", "projectId": "prj_A", "project": "shop",
    "target": "production", "baselineId": "dpl_A", "revisedId": "dpl_B",
    "settings": ["prebuilt"],
    "policies": [
      {"project":"shop","revision":"v1","start":1699999880,"end":1699999980,
       "controls":[{"project":"shop","control":"prebuilt","value":false}]},
      {"project":"shop","revision":"v2","start":1699999980,"end":1700000100,
       "controls":[{"project":"shop","control":"prebuilt","value":true}]}
    ]
  }
}
```

`vercel_control_policy_history` reads the selected Boolean fields from each deployment. Choose one or more of `prebuilt`, `previewCommentsEnabled` and `connectBuildsEnabled`. An omitted field is unknown. The operator supplies up to 24 dated policies. Each interval includes its start and excludes its end. Gaps, overlaps and conflicting project identities prevent definitive matches. A change in requirements between observations does not establish a deployment change.

## How do the declared route fields compare with an approved manifest?

```json
{
  "id": "vercel/route_exposure_audit",
  "options": {
    "teamId": "team_A", "projectId": "prj_A", "project": "shop",
    "target": "production", "baselineId": "dpl_A", "revisedId": "dpl_B",
    "manifest": "published",
    "approved": [{
      "route": "checkout", "src": "^/checkout$", "dest": "/store",
      "methods": ["GET", "POST"], "type": "initial"
    }]
  }
}
```

`vercel_route_manifest_history` accepts deployments whose `routes` array follows the [Build Output Source and Handler syntax](https://vercel.com/docs/build-output-api/configuration#routes). The REST schema leaves item structure open. Coverage remains partial, so an omitted route cannot establish absence. A null or missing array, unrecognized entry, duplicate source pattern or oversized report stops collection.

Select up to 24 approved Source records with unique `route` aliases and exact `src` strings. Reserve the `ref_` prefix for generated references. Each deployment can have up to 128 entries including at most 24 Source records. The `type` field denotes the routing phase. It starts as `initial` and follows each Handler's `handle` value (`rewrite`, `filesystem`, `resource`, `miss`, `hit` or `error`). Only Source records become rows. The tool compares explicit method sets and hashes the exact destination text. Missing destinations and omitted method lists remain unknown in this comparison. The latter may permit any method and cannot be represented as an explicit set. Patterns are never evaluated and destinations are never contacted. Conditions and runtime behavior are outside this comparison.

## Reuse a checked observation

For settings or routes, enable [encrypted history](../packages/runtime/providers/history.md), omit `baselineId` and add `"track":{"environment":"production","series":"weekly"}` to the options. Each run reads only `revisedId`. The first successful read seeds the series. On the next run choose a later deployment. A change to team, project, target, track, selected settings or approved manifest starts a separate series. Supply the policy windows needed for both release times on each settings comparison.
