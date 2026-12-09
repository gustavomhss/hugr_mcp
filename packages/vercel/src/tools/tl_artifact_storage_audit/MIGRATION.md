# Artifact storage audit — offline sample scope

The legacy handler and tests remain unchanged. An artifact sample is not a complete storage inventory; unavailable additional artifact reads and absent status fields must not become measured zero storage or a cost claim.

The candidate `vercel_artifact_storage_snapshot` accepts up to 50 selected unique non-sensitive aliases with measurement status, known byte size only when measured, optional tag alias, and a supplied size threshold. It does not fetch artifacts, read files, access cache contents or use credentials. Duplicate aliases or inconsistent measurement state/size are rejected.

Only measured sizes contribute to total, mean and tag breakdown; zero-byte measured artifacts are valid. Unavailable, not-found and unknown sizes stay distinct; no measured sample produces a not-scored outcome, not a fabricated zero. The threshold is strict (>), score = large / measured selected artifacts, coverage = measured / selected. Cache status is independent and does not imply storage or billing cost. The report makes no inference about physical deduplication, all-team storage, retention, prices or savings. No mutation or automatic cache deletion. This offline snapshot is the only proposed qualified implementation for the catalog ID; its legacy live handler is not registered. Publication requires the full production CLI CI gate.

See [acceptance evidence](../../../../../evidence/vercel/artifact_storage_snapshot.md).
