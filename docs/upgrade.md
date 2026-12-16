# Moving from 1.x to the 2.0 development build

This is a breaking CLI change. The last published 1.x package remains pinned at [1.4.0](https://github.com/gustavomhss/hugr_mcp/releases/tag/v1.4.0). Keep a separate server entry for any workflows that still depend on it. There is no automatic translation of a saved plan into a diagnostic.

| Previous entry | Migration |
| --- | --- |
| `--providers`, `--preflight`, `--collect-once`, `--replay` | Keep the same version 1 selection. Check history as described below before writing another batch. |
| Standard `--investigate` cases | Use `--investigation-plan` first. The original six names and summary/evidence modes remain available. |
| Smart Queries Studio, `--query-*`, `--compose`, `--compose-demand` | Stop scheduled runs. Keep old profiles and exports private. Create a new selection with `--init` and choose search or investigate. Review read scope before reconnecting. |
| `--ops-*`, `--release-*`, `--investigate-ops`, `--investigate-release`, revenue plans with `kind: "revenue"` | These optional query packs are retired. Use [the six investigations](investigations.md) where they cover the decision. Otherwise keep 1.4 pinned until you replace that use case. |
| Offline v0.1.0 | Keep the existing offline launcher pinned separately. |

The new launcher leaves old local profiles, plaintext query history and browser storage untouched. Back up any exports you need using the original client. The encrypted provider history below is separate. Refresh observations from the original sources to obtain new analysis fields. Older reports can lack them.

To try the [checkout](../README.md#try-the-development-build), use `node packages/runtime/bin/local-decisions.mjs` as the launcher. A durable local installation of the development tarball also works. Temporary package caches can yield a configuration that points at a future release URL.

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
next="$HOME/.hugr-mcp/v1"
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
