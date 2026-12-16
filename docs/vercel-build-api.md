# Vercel build and Edge Config reads

Use these examples as individual entries in the host's `sources` array. Give the host a team-scoped `VERCEL_TOKEN` with read access to only the selected resources. Each request goes to Vercel with the selected `teamId`. Use aliases for logical keys, releases and projects. Keep native IDs, hashes, digests and sanitized manifests in private host configuration or [scoped evidence files](../packages/runtime/providers/README.md). MCP arguments stay `{}`.

These options are separate from the [existing local inputs](../packages/runtime/providers/tasks/vercel.md). Missing permissions, missing records, wrong scope, invalid responses or a pagination signal fail collection. Each source has a 32-request budget. The [synthetic checks](../packages/runtime/providers/tasks/vercel-build-api.test.mjs) use simulated HTTP responses. Live compatibility remains unverified.

## Which cached artifacts grew?

`vercel_artifact_growth_by_label` uses [cache object headers](https://vercel.com/docs/rest-api/artifacts/check-if-a-cache-artifact-exists) for the [stored artifact byte size](https://vercel.com/docs/rest-api/artifacts/download-a-cache-artifact). Grant Remote Cache read access. CI supplies the mapping from each logical build output to its cache hash in both releases. The host can import `baseline` and `revised`.

```json
{
  "id": "vercel/artifact_storage_audit",
  "options": {
    "source": "remote_cache", "teamId": "team_demo", "project": "shop",
    "baseline": {
      "teamId": "team_demo", "project": "shop", "release": "v1", "complete": true,
      "rows": [{"key": "web", "label": "frontend", "hash": "041f35d69212a01f"}]
    },
    "revised": {
      "teamId": "team_demo", "project": "shop", "release": "v2", "complete": true,
      "rows": [{"key": "web", "label": "frontend", "hash": "9454094ce41a8407"}]
    }
  }
}
```

Choose at most 16 objects per release and at least one across the pair. Use distinct hashes within each release and a stable label for each logical key. Vercel scopes the cache by team and hash. CI must independently verify project ownership, release membership and comparable packaging. Each distinct hash receives one HEAD request. The collector requires a successful unencoded response with a valid `Content-Length`. It never downloads the artifact. An evicted object fails the read.

The result compares logical cache object sizes. It cannot establish deployed file sizes, decompressed sizes, physical storage or billing. Mark incomplete inventories with `complete: false` to withhold net change. Keep using local manifests or webpack stats for file-level comparisons.

## Did the time to readiness change?

`vercel_build_stage_regression` reads [deployment details](https://vercel.com/docs/rest-api/deployments/get-a-deployment-by-id-or-url) with Git information for a focal deployment and 1–31 distinct comparison IDs. Grant access to the full deployment records. Choose deployments in a single-repository project.

```json
{
  "id": "vercel/build_cache_health",
  "options": {
    "source": "deployments", "teamId": "team_demo", "projectId": "prj_demo", "project": "shop",
    "deploymentId": "dpl_current",
    "compareIds": ["dpl_alpha", "dpl_beta", "dpl_gamma"]
  }
}
```

The collector requires matching owner, project and ID, a full Git SHA, a successful non-skipped build without a prebuilt flag set, a standard target, an explicit build command and a named build machine. The cohort matches build and install command settings, framework, effective Node version, build machine and target. The provider's settings cannot verify unreported overrides inside a build. A comparison must finish in an earlier second than the focal build. At least three comparable samples are needed for a median.

Both stages start when the deployment enters BUILDING. `building_to_ready` uses `duration.timeToReady`. `building_to_exit` uses the uncapped `duration.timeToContainerExit`. The collector cross-checks timestamps, floors durations to whole seconds and orders builds by the later endpoint. These intervals overlap. Never add them. Neither interval isolates compilation or installation. The cache state stays unknown. Deployment IDs and revisions become hashed aliases. Use local step records for finer phases or measured cache hits.

## Which Edge Config release is current?

`vercel_edge_config_release_diff` reads [Global Config metadata](https://vercel.com/docs/rest-api/global-config/get-a-global-config) for one Edge Config ID. Grant access to this metadata. Neither item values nor backup contents are requested. The provider supplies one digest for the entire configuration. A trusted release process supplies the per-key fingerprints and binds the project alias to this team and configuration.

```json
{
  "id": "vercel/edge_config_investigation",
  "options": {
    "source": "global_config", "teamId": "team_demo", "project": "shop",
    "edgeConfigId": "ecfg_demo", "baselineRelease": "v1",
    "inventory": {
      "teamId": "team_demo", "project": "shop", "edgeConfigId": "ecfg_demo", "convention": "shopV1",
      "manifests": [
        {"release": "v1", "complete": true, "digest": "demoDigestA", "updatedAt": 1700000000000,
         "rows": [{"key": "banner", "fingerprint": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}]},
        {"release": "v2", "complete": true, "digest": "demoDigestB", "updatedAt": 1700001000000,
         "rows": [{"key": "banner", "fingerprint": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}]}
      ]
    }
  }
}
```

Import `inventory` from a private release archive. Supply up to 32 complete manifests, each with at most 24 unique key aliases and 64-character lowercase hexadecimal fingerprints under one serialization and salt convention. Use the exact Vercel digest and update timestamp in milliseconds for each release. Duplicate release labels or timestamps are rejected. The current digest and timestamp select the manifest, and its row count must match `itemCount`. The metadata cannot independently verify each fingerprint. The explicit baseline must be an earlier release of the same configuration. An optional independent [plan](../packages/runtime/providers/tasks/vercel.md) still applies.

To compare observed releases over time, replace `baselineRelease` with `"track": {"environment": "production", "series": "shop"}` and enable [encrypted history](../packages/runtime/providers/history.md). The first successful read saves the baseline. Each later comparison requires a new release label and a strictly later update second. Repeated, stale or unrecognized observations cannot overwrite the checkpoint. Use local mode for partial manifests.
