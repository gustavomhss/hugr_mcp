# Reuse observations across provider sessions

Any of the 108 experimental questions can participate in a saved batch of up to 38 sources. For the original 38, a private store carries selected observations into the next collection for 13 decisions. A trusted local producer can refresh selected inputs for 22, including those 13. For the [70 fixed questions](README.md#fixed-questions) replay stores the validated answer and its digest. Twenty of those questions also offer encrypted comparison history or incremental records. The eight linked guides explain how to select each mode and when a first collection only seeds the next one. The [export guide](artifacts.md) covers JSON and JSON Lines imports without a custom producer. Replay requires the original selection and key. It does not recompute the answer from raw provider replies or reopen an external evidence file. Use the `evidenceFields` list from `--provider-schemas` for each permitted import. Producers are trusted to supply authorized records, including any identifiers used in provider requests. The default provider mode keeps no state. No background service runs and no provider writes are performed.

## Start with a baseline

Use a dedicated absolute directory under an existing private parent on a trusted local filesystem. Generate a random 32-byte key once, for example with `openssl rand -hex 32`, and keep it in a secret manager. Supply the same 64 hex characters as `HUGR_MCP_HISTORY_KEY` on each invocation. Keep provider credentials in the host environment as described in the [setup guide](README.md).

This Stripe example needs a platform key with read access to the selected capability. Replace the account ID and directory. Keep the file outside the repository.

```json
{
  "version": 1,
  "history": { "directory": "/absolute/private/stripe-history", "maxAgeSeconds": 2592000 },
  "sources": [{
    "id": "stripe/account_capability_inspector",
    "options": {
      "account": "shop", "id": "acct_A", "automatic": true,
      "capabilities": [{"id": "card_payments", "alias": "cards"}]
    }
  }]
}
```

From the repository root, collect the first observation without starting MCP.

```sh
node packages/runtime/bin/local-decisions.mjs --collect-once /absolute/private/selection.json
```

The result lists inventory IDs under `ready` and `seeded`. Stripe seeds the first reference without issuing a comparison. Later, start the usual client with `node packages/runtime/bin/local-decisions.mjs --providers /absolute/private/selection.json` and call `stripe_requirement_deadlines` with `{"account":"shop"}`. It compares the new observation to the previous one and advances the baseline. If you launch MCP first, a seeded tool is omitted on that run and stderr lists its ID. Other tools can still be used. Restart after a later observation becomes meaningful.

A local scheduler can invoke `--collect-once` with the same configuration. Both commands contact providers and advance history. Avoid back-to-back runs if the previous interval matters. No schedule is installed. By default, only the selected comparison checkpoints persist. Select intervals appropriate for retention, billing and API limits. Confirm that any independent producers have published the next batch first.

## Query a scheduled collection

To reuse a completed comparison without another provider read, add `"snapshotTtlSeconds": 900` inside the `history` object above. This enables 15 minutes of replay for the whole selection. Replay also works with a selection that has no comparison checkpoints. The host needs a private directory and key in either case.

Run these commands in the collector environment with the required provider credentials and history key.

```sh
node packages/runtime/bin/local-decisions.mjs --preflight /absolute/private/selection.json
node packages/runtime/bin/local-decisions.mjs --collect-once /absolute/private/selection.json
```

Preflight checks the selection, local evidence and migration inputs, credential settings and configured storage. It may read local files. It makes no provider calls, launches no AWS CLI, takes no lock and writes no history. A result of `providerAccess: "not_checked"` leaves CLI installation, identity, permissions, connectivity and actual responses unverified.

Once a tool is listed under `ready`, configure the MCP client to start the following process with the same selection and history key. Omit provider credentials from its environment.

```sh
node packages/runtime/bin/local-decisions.mjs --replay /absolute/private/selection.json
```

- Both `--collect-once` and `--providers` replace the saved batch on success. Replay reads one committed batch without advancing history, reopening evidence or migration files, or contacting providers. The original fixed query arguments still apply. Reconnect to see a newer batch.
- **Upgrading from beta 2.** Run `--upgrade-plan /absolute/private/selection.json` with the original history key to check compatibility offline. Older fixed reports may lack required fields. If any record fails validation, replay rejects the entire batch. Follow the [upgrade guide](../../../docs/upgrade.md) to prepare a separate selection and start fresh while retaining the original ciphertext and checkpoints. Use the original launcher for historical replay within the original lifetime.
- Choose 1 to 86400 seconds from collection start. The earliest external evidence expiration can shorten this window for every tool. The separate `maxAgeSeconds` setting controls reuse of comparison checkpoints. Expired copies reject calls even in an open replay session. Expiration does not erase the file.
- A reader with the key, selection and store can access retained observations even after provider credentials change. Replay cannot check current provider authorization. Keep a separate key and directory per authorized audience. Protect the selection too. Normalized data can include sensitive identifiers and independent records. The encrypted file shares the 5 MiB limit with checkpoints. Existing checkpoint files remain readable. Back up the store before enabling replay if older launchers must read it later.
- `snapshot_disabled` means no lifetime was configured. `snapshot_missing` means no copy was saved. A changed selection, including paths, order of sources or lifetime, gives `snapshot_mismatch`. A baseline-only batch gives `snapshot_unseeded`. Wait for the next meaningful interval before collecting again. A stale batch gives `snapshot_expired`. Replay never falls back to provider access.

## Choose which observations to retain

Enable history globally and opt in per source. The linked guides describe selectors, units, independent records, supported gaps and first-run results. The history examples alongside each adapter show two successive sets of inputs.

| Provider | Setting in options | Reused evidence |
| --- | --- | --- |
| [Stripe](stripe.md) | `automatic: true` | Previously observed capability requirements and deadlines |
| [AWS](aws-records.md) | `trackConfiguration: true` for RDS storage or cost, `trackRotations: true` for rotation | Conflicting configuration observations and witnessed rotation cycles |
| [Cloudflare](cloudflare.md) | `evaluationHistory: "incremental"` | Earlier device evaluation batches |
| [PagerDuty](pagerduty.md) | `rememberImpacts: true` or `rememberPolicies: true` | Affected service identities or corroborated policy versions |
| [Sentry](sentry.md) | `carryBaseline: true` | Prior issue state at adjacent deployment boundaries |
| [Supabase](supabase.md) | `rolling: true` for the pool or fleet | Prior timed readings with capacity or the prior period's statement |
| [Vercel](vercel.md) | `historyWindows: 2` through `16` | Canary counters, late drain receipts or membership changes |

[CloudWatch](aws-metrics.md) can separately read the evaluation window directly from an explicit transition record using `evaluationEnd: "from_history"`. The [Supabase migration decision](supabase.md) accepts `"migrations":{"directory":"/absolute/sql","revision":"v7"}` alongside `id` and `options` to compute the manifest from local files. Omit the inline manifest in that mode. See [filename rules](../../../evidence/operational-decisions/README.md#compare-a-real-migration-directory). Supply historical hashes independently if available. Rehashing today's files cannot establish what was applied.

## Feed independent records without editing the selection

For example, keep the charge and account fixed while your approvals system refreshes the requests. Use a private file written by a trusted producer. This sample is for Stripe test mode. Replace the resource, times and paths with your own authorized values.

```json
{
  "version": 1,
  "sources": [{
    "id": "stripe/ops_charge_refund_resolver",
    "options": {"account": "shop", "charge": "sale", "id": "ch_A", "live": false, "capturedAt": 1700000000},
    "evidence": {"file": "/absolute/private/approvals.json", "fields": ["requests"], "maxAgeSeconds": 900}
  }]
}
```

```sh
node packages/runtime/bin/local-decisions.mjs --provider-schemas
node packages/runtime/bin/local-decisions.mjs --evidence-templates /absolute/private/refund.json
```

The first command lists `evidenceFields`, `supportsHistory` and the final options schema. The second emits an array of templates without network access. The producer writes **one object per file**, keeping the template's version, ID and scope digest. Set `observedAt` to the actual capture time in Unix seconds and populate exactly the requested fields in `options`. For example the requests field can hold `[{"id":"approval1","at":1700000010,"currency":"usd","amountMinor":400,"state":"approved"}]`. Preserve the actual event times. Replace the file atomically. The next provider launch validates and imports it before making any requests. Never refresh a timestamp to conceal stale data.

- The digest binds the ID, explicit connection settings, inline options, migration selection and requested fields. Regenerate the template if those change. It detects mismatched files and cannot authenticate a producer. Use different files for different authorized audiences. The host must ensure the credential and records refer to the intended account.
- A field can come from only one source. The provider's complete schema still applies. Unknown keys, duplicate fields, expired snapshots, future timestamps, symbolic links to files and files over 1 MiB fail collection. The default evidence age limit is 24 hours, configurable from one second to 90 days.
- Approvals, application receipts, independent measurements and policy history still need an authoritative source. An observer seeing the same value twice cannot establish that nothing changed in between.

## Storage and recovery

The host creates a 0700 directory when absent, with a single 0600 encrypted file named `observations.bin`. A successful collection rewrites the complete batch using AES-256-GCM and a fresh random nonce. Slot identities use a keyed digest of the decision ID, stable selectors, connection settings and provider token or AWS access key ID. Credential rotation starts a new baseline. Use a separate directory per trust boundary. Some observations contain sensitive operational identifiers. The key must stay private.

The store retains up to 64 slots with 64 KiB per slot and a 5 MiB file limit. Expired slots are pruned at the next successful write. Default maximum age is 30 days, configurable from one second to 90 days. This age applies to the last checkpoint, not individual events within a rolling window. Each provider also limits its own retained observations. Stop using the directory and archive or remove it securely if you need to retire a history.

A single writer holds `.writer` during collection. A failed source leaves the previous batch intact. A crash can leave a lock or encrypted pending file. For `history_busy`, first check that no process is still collecting before removing a stale lock. For `history_clock`, check the system clock and avoid repeating a scope in the same second. For `history_unavailable`, check file access and the original key. Preserve the file for recovery. Use a new empty directory for a deliberate reset. Existing state is never silently discarded on authentication failure.

## Verify locally

From `packages/runtime`, run `node --import tsx --test providers/*.test.mjs` and `node --import tsx test/history-smoke.mjs`. These use synthetic provider responses, temporary files and separate CLI processes. They do not require credentials or access to a provider account.
