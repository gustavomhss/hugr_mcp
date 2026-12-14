# Upgrade to HuGR MCP 1.4

## Choose the right launcher

- **1.3.0.** Pin 1.4.0 and reconnect. Existing profiles and version 1 plans keep their semantics. Copy the MCP configuration again if the launcher path changed. For comparisons on the same row, [edit a version 2 plan](smart-queries/engine-v2.md). Studio accepts earlier recipes and can export the original recipe format for older clients. The new [demand server](smart-queries/1.4.md) requires an explicit launcher change. Existing snapshot servers still collect at startup.

- **1.2.0.** Pin 1.4.0 and reconnect. Existing selections and recipes still work. To carry a browser-only recipe forward, export it from the original browser origin while available, import it in 1.4 Studio and save it again. Private profiles and query history use owner-only plaintext files under `~/.hugr-mcp`. These files are separate from encrypted provider replay. See [profile storage](smart-queries/saved.md).

- **1.1.0.** Pin 1.4.0 in your client and restart. Keep existing selections. To try [Smart Queries Studio](smart-queries/README.md), run `npx --yes --ignore-scripts hugr-mcp@1.4.0 studio` separately in a terminal.
- **1.0.1.** Pin 1.4.0 and restart. Keep your selection and permissions. Recompute investigations from the original observations to see the [new analysis](releases/v1.1.0.md). Saved answers do not gain fields on replay.
- **1.0.0.** Pin 1.4.0 and restart. Recreate guided incident cases with an exclusive end after launch for a current PagerDuty reading. Keep historical cases for replay. See the [patch notes](releases/v1.0.1.md) for synthetic markers and new coverage gaps.
- **RC2, RC1 or beta 2.** Update both the archive URL and the executable name. Replace `hugr-mcp-experimental` with `hugr-mcp`. Preserve the original mode and absolute path. Use [client examples](clients.md) for the new prefix. Check `--version` for `1.4.0` before connecting.
- **Offline v0.1.0.** Keep that archive pinned or use its extracted launcher. A global install can shadow the command. Its tool names and observation format differ from 1.4. Use a new server entry for operational questions.
- **Investigation cases.** Recheck existing cases with `--investigation-plan`. The plan now rejects invalid local query fields before contacting any remote provider.

## Upgrade encrypted provider snapshots

Keep the original launcher, selection, history directory and key together. Stop scheduled writes before taking a private backup. Both `--providers` and `--collect-once` can replace a saved batch. Run the checks below **before** pointing a new collector at any data. These steps concern the operational launcher. The separate v0.1.0 offline runtime needs no change.

## Coming from an earlier release

Use the 1.4 launcher for the plan. Even `replay_ready` means only that the saved answers remain readable. Replay preserves the original decisions. To use the [corrected analyses](releases/v1.0.0-rc.2.md), collect again into a separate store as described below. If the new launcher rejects an old selection, make changes in a private copy with a fresh history directory. Keep the original for rollback.

For investigation files with Vercel deployments, check the intended target explicitly. Remote collection supports production only. To analyze preview, use [local records](investigations.md#one-case-one-authorized-selection). Do not switch targets to bypass a validation error.

## Check a saved batch offline

Use the [verified 1.4 launcher](experimental-package-readme.md) with the original `HUGR_MCP_HISTORY_KEY` supplied through the host environment. Omit provider credentials. Substitute the absolute path of your original selection.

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
