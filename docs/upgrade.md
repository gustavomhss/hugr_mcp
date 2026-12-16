# Moving from 1.4.0 to 2.0.1

Version 2.0 changes the CLI and the default investigation response. The last published 1.x package remains pinned at [1.4.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v1.4.0). Keep a separate server entry for any workflows that still depend on it. There is no automatic translation of a saved plan into a diagnostic.

| Previous entry | Migration |
| --- | --- |
| `--providers`, `--preflight`, `--collect-once`, `--replay` | Keep the same version 1 selection. Check history as described below before writing another batch. |
| Standard `--investigate` cases | Use `--investigation-plan` first. The six names remain available. Request `{"detail":"evidence"}` to read timelines and measurements. |
| Smart Queries Studio, `--query-*`, `--compose`, `--compose-demand` | Stop scheduled runs. Keep old profiles and exports private. Create a new selection with `--init` and choose search or investigate. Review read scope before reconnecting. |
| `--ops-*`, `--release-*`, `--investigate-ops`, `--investigate-release`, revenue plans with `kind: "revenue"` | These optional query packs are retired. Use [the six investigations](investigations.md) where they cover the decision. Otherwise keep 1.4 pinned until you replace that use case. |
| Offline v0.1.0 | Keep the existing offline launcher pinned separately. |

The new launcher leaves old local profiles, plaintext query history and browser storage untouched. Back up any exports you need using the original client. The encrypted provider history below is separate. Refresh observations from the original sources to obtain new analysis fields. Older reports can lack them.

## Upgrading from 2.0.0 or RC2

Existing selections and cases still work. Add [dynamic discovery](clients.md#dynamic-discovery) with `--discover` or open the desktop extension without a case. Reconnect to refresh the investigation descriptions. Update pinned package and archive references to 2.0.1, then reconnect the client. No history conversion is required.

## Upgrading from RC1

Reconnect to refresh the [output schemas](public-contract.md) and collect fresh observations for corrected results. Existing version 1 selections still work. A Sentry recurrence checkpoint created by RC1 can seed the next window. RC1 did not save the preceding group IDs needed to repeat or extend the same window. For that case, rebuild the preceding window in separate history as described in the [Sentry guide](../packages/runtime/providers/sentry.md). Keep the original history for replay.

## Move a client safely

1. [Install 2.0.1](clients.md) alongside the old launcher and verify `--version`. The commands below use `hugr-mcp` to mean the absolute path to the new launcher. Start with `--demo` to check discovery before adding credentials.
2. Review the original selection with `--preflight` or the case with `--investigation-plan`. Check source IDs, collection modes and scope. The value `providerAccess: "not_checked"` leaves permissions and connectivity unverified. For encrypted snapshots, follow the offline checks below before collecting.
3. Reconnect to refresh the MCP schemas. For the six investigations, `{}` and `{"detail":"summary"}` now give a concise decision, uncertainty and next check. Consumers reading `findings.evidence`, `timeline` or `overlaps` must ask for `{"detail":"evidence"}` in the same session. The summary's `findings.evidenceSha256` identifies the full observation by its exact UTF-8 JSON text. Reformatting the JSON can change the digest.

For example, the [1.4.0 Vercel selection](../scripts/fixtures/v1.4.0/build-growth.json) still works with `--providers` and reads only local records. Call `vercel_artifact_growth_by_label` and `vercel_build_stage_regression` separately with `{}`. The app grew by 30 bytes while vendor files shrank by 30 bytes. Compilation took 50 seconds longer. The old [saved composition](../scripts/fixtures/v1.4.0/build-stage.json) cannot run with `--compose`. Review the two results together or keep that workflow pinned.

The [clean installation check](../scripts/check-rc-consumer.mjs) uses four files from [the 1.4.0 source](https://github.com/gustavomhss/hugr_mcp/tree/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1/packages/runtime/examples). It covers the refund source, the six-question incident, the Vercel selection and rejection of the saved composition. This covers synthetic input migration only. Verify private history separately.

## Upgrade encrypted provider snapshots

Keep the original launcher, selection, history directory and key together. Stop scheduled writes before taking a private backup. Both `--providers` and `--collect-once` can replace a saved batch. Run the checks below **before** pointing a new collector at any data. These steps concern the operational launcher. The separate v0.1.0 offline runtime needs no change.

## Coming from an earlier release

Use the new launcher for the plan. Even `replay_ready` means only that the saved answers remain readable. Replay preserves the original decisions. To use the [corrected analyses](releases/v1.0.0-rc.2.md), collect again into a separate store as described below. If the new launcher rejects an old selection, make changes in a private copy with a fresh history directory. Keep the original for rollback.

For investigation files with Vercel deployments, check the intended target explicitly. Remote collection supports production only. To analyze preview, use [local records](investigations.md#one-case-one-authorized-selection). Do not switch targets to bypass a validation error.

## Check a saved batch offline

Use the [verified operational launcher](experimental-package-readme.md) with the original `HUGR_MCP_HISTORY_KEY` supplied through the host environment. Omit provider credentials. Substitute the absolute path of your original selection.

```sh
old="$HOME/.hugr-mcp/selection.json"
hugr-mcp --upgrade-plan "$old"
```

The command authenticates the encrypted batch, checks the original selection and applies the same validation as replay to unexpired records. It never contacts providers, opens external evidence files or writes anything in this form. Beta 2 batches lack a writer version, so the result describes compatibility with this launcher. It cannot identify the writer or prove the provenance of a record.

A successful check exits zero. Inspect `status` before deciding what to do. For example, a mixed batch can produce this result.

```json
{
  "status": "recollect_required",
  "reason": "snapshot_invalid",
  "ready": ["pagerduty/escalation_resolver"],
  "incompatible": ["cloudflare/platform_incident_triage", "stripe/balance_fund_flow_reconciliation"],
  "seeded": [],
  "expiresAt": 1797194216,
  "selectionCreated": false
}
```

- **`replay_ready`** means the whole batch passed. Run `hugr-mcp --replay "$old"` over MCP stdio before `expiresAt` (Unix seconds). The IDs in `seeded` have only a baseline.
- **`recollect_required` with `snapshot_invalid`** means one or more records failed current validation. Some fixed reports gained required fields. The `ready` list identifies individually compatible records, but replay rejects the entire batch. Use the original trusted writer build for historical replay within its original lifetime. A new collection produces a separate observation.
- **`snapshot_expired`** skips answer validation and returns empty `ready` and `incompatible` lists. **`snapshot_unseeded`** means the batch has only baselines. Neither offers answers. Use the separate collection steps below to start fresh.
- An error exits nonzero. For `snapshot_mismatch`, recover the exact selection, including paths and source order. For `history_unavailable`, check permissions, key and backup integrity. For `snapshot_disabled` or `snapshot_missing`, there is no saved batch to check. To start fresh in that case, make a private copy of your selection manually and change only `history.directory` to a new private location. See [storage and recovery](../packages/runtime/providers/history.md#storage-and-recovery).

## Prepare a separate collection

Choose an unused absolute path outside the old history, under an existing directory owned by you with mode 0700. Use a trusted local filesystem and omit trailing slashes. The optional second argument creates a new 0700 directory, an empty 0700 `history` subdirectory and a 0600 `selection.json`. It works for either successful plan status.

```sh
next="$HOME/.hugr-mcp/v2-history"
hugr-mcp --upgrade-plan "$old" "$next"
```

Check for `selectionCreated: true`. The copy preserves all selected sources, connection settings, time bounds, inline records and external paths. Only `history.directory` changes. Protect this plaintext selection like the original. No checkpoint, saved answer or history key is copied. If creation fails with `upgrade_destination`, inspect the parent permissions and choose another unused path. An interrupted write may leave a partial directory. Existing destinations are never reused.

Review the copied settings and refresh any independent inputs from their authoritative sources. An old option may need new evidence. For example, a Vercel webhook absence check now requires dated checks and a validity period. Never infer a check time from a batch timestamp. Consult `--provider-schemas` and the [provider guides](../packages/runtime/providers/README.md).

In the authorized collector environment, supply the necessary credentials and a history key for the new store. Keep the old key for the original store. Check the new selection first.

```sh
hugr-mcp --preflight "$next/selection.json"
```

After preflight succeeds, explicitly collect when ready. This step can contact providers and incur charges.

```sh
hugr-mcp --collect-once "$next/selection.json"
```

Allow history-dependent tools to seed again and wait for the next meaningful interval before collecting a second time. Point the MCP client at `--replay` with the new selection and its key once answers are ready. Omit provider credentials from the replay process.
