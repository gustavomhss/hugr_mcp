# Email URL / existing scan verdicts — offline migration contract v1

Candidate implementation of the approved v1 contract, frozen before code at SHA-256 `cbe3428a7cb01e1489de12a7a42f394f6da25a1149957c5196bca81a366afb7c`. Base: `e69c8946ef7f0b7e2bc69723da71470ffd1435c2`. Existing live handlers remain preserved and unqualified. Runtime exposure requires its separate qualification and installation gates.

## Operator question and boundary

Which URL references in the supplied email findings resolve to identity-matched observations from existing caller-selected scans, and which of those observations actually supply a malicious flag? Reference identity, reported email labels, scan verdict availability, malicious booleans and chronology remain separate facts. This does not classify the email, infer a bypass, recommend containment, determine scan accuracy or establish incident cause.

No scan is initiated and no URL, domain, email address, content, payload or credential is accepted. The caller provides consistent non-sensitive aliases and prior observations. There are no requests, probes, live collectors, persistence, mutations or automatic actions. Caller-declared identities/completeness/provenance are not independently verified.

Public surface:

- MCP name / `TOOL`: `cf_email_url_verdict_snapshot`.
- Export: `@hugr/cloudflare/email-url-verdict-snapshot`.
- Symbols: `EmailUrlVerdictInput`, `EmailUrlVerdictFindings`, `assessEmailUrlVerdict`, `TOOL`.
- New implementation/test: `packages/cloudflare/src/tools/tl_threat_triage/snapshot.ts` and `snapshot.test.ts`; `MIGRATION.md` in the same directory.
- Evidence: `evidence/cloudflare/email_url_verdict_snapshot.md`.
- Basis literal: `supplied_email_url_scan_observations`.

## Grounding and deliberate projection

Legacy `handler.ts` joins message/detection observations to a selected scan, while deriving severity from unrelated signals and picking the latest supplied task without enforcing its URL identity. The new contract makes reference identity and verdict availability explicit and retains all observations without severity synthesis.

Current official email detection responses contain findings and links; they are not the legacy flat `detected:boolean` list. Existing URL scan results expose `verdicts.overall.hasVerdicts` and `malicious`, and a scan result's timing is distinct from message timing. Verified references: <https://developers.cloudflare.com/api/resources/email_security/subresources/investigate/subresources/detections/>, <https://developers.cloudflare.com/api/url-scanner/scans/methods/get/>, <https://developers.cloudflare.com/radar/investigate/url-scanner/>. The input is an explicit normalized caller projection, not a raw API response schema or approval of the old collector. The caller selects at most one existing scan observation per requested account/URL tuple; no newest-scan or complete search claim is made. WHOIS information is outside this question.

## Strict input

All fields below are required and all objects strict. Shared `Alias=observationId` (1–48 ASCII alphanumeric/underscore/hyphen); shared `Time=epochSeconds` (integer 1–4,102,444,800); `State=complete|partial|unavailable`. No coercion, defaults, trimming or unknown-key acceptance.

```text
Label = "MALICIOUS" | "MALICIOUS-BEC" | "SUSPICIOUS" | "SPOOF" |
        "SPAM" | "BULK" | "ENCRYPTED" | "EXTERNAL" | "NONE" |
        "OTHER" | "UNKNOWN"
Input {
  scopeAlias: Alias,
  accountAlias: Alias,
  messageAlias: Alias,
  capturedAt: Time,
  basis: "supplied_email_url_scan_observations",
  message: {
    outcome: "found" | "confirmed_absent" | "unknown",
    returnedAccountAlias: Alias | null,
    returnedMessageAlias: Alias | null,
    sentAt: Time | null,
    disposition: Label
  },
  detections: {
    state: State,
    accountAlias: Alias | null,
    messageAlias: Alias | null,
    records: {
      alias: Alias,
      urlAlias: Alias | null,
      verdict: Label,
      categoryAlias: Alias | null
    }[0..8]
  },
  scans: {
    state: State,
    lookups: {
      requestedAccountAlias: Alias,
      requestedUrlAlias: Alias,
      outcome: "found" | "confirmed_absent" | "unknown",
      returnedAccountAlias: Alias | null,
      returnedUrlAlias: Alias | null,
      scanAlias: Alias | null,
      hasVerdicts: boolean | null,
      malicious: boolean | null,
      scannedAt: Time | null
    }[0..8]
  }
}
```

Invariants: detections have unique aliases; scan lookups have unique requested account/URL tuples. Unavailable detection collection has null account/message identities and no records. Unavailable scans have no lookups. A non-found message has both returned aliases and sentAt null, disposition UNKNOWN. A non-found scan has all returned aliases, scanAlias, flags and scannedAt null. A found scan may retain any combination of null/true/false flags, including conflicting hasVerdicts=false and malicious=true: the raw contradiction remains visible and cannot supply a usable verdict. A missing lookup is always unknown, even when the collection is complete. Confirmed absence is an explicit supplied observation of the requested selection, not inferred from omission.

## Canonical findings and independent identities

Retain the five context fields in declaration order. Retain all three raw input sections. Sort detection records lexicographically by alias. Sort scan lookups by requestedAccountAlias then requestedUrlAlias. Index arrays are canonical ascending unique zero-based indexes, each 0–7.

Message appends `accountIdentity`, `messageIdentity`, then `sentAgeSeconds`. For each identity, a non-found message is `not_returned`; otherwise null is unknown, exact focal equality is matched, and known inequality is mismatch. Age is capturedAt minus sentAt, or null.

Detections appends collection `accountIdentity` and `messageIdentity` after its records. These are matched/mismatch/unknown against focal account/message, with null→unknown. Each detection row appends, in this order:

```text
lookupIndex: index | null,
referenceStatus: "matched" | "confirmed_absent" | "unknown",
referenceReason: one of the reference precedence labels below,
verdictStatus: "malicious" | "not_malicious" | "unavailable" | "unknown",
verdictReason: one of the verdict precedence labels below,
scanOffsetFromMessageSeconds: integer | null
```

Each scan lookup appends `returnedAccountIdentity`, `returnedUrlIdentity`, `scannedAgeSeconds`, then `referencedBy:index[0..8]`. Returned identities compare each found record to its own requested account/URL; non-found→not_returned, null→unknown, equal→matched, unequal→mismatch. Scan age is capturedAt minus scannedAt or null.

For every detection with a known urlAlias, select the scan lookup with exact requested tuple `(focal accountAlias, detection.urlAlias)`; otherwise lookupIndex=null. Preserve that selection and its reverse `referencedBy` indexes even when primary scope validation blocks the reference, email label is unknown, or scan metadata is incomplete. The unused lookup indexes are those with empty referencedBy. No scan is selected from an unrelated requested account. Multiple detection aliases referencing the same URL remain distinct rows, all represented by reciprocal indexes.

`scanOffsetFromMessageSeconds = selected found lookup.scannedAt - found message.sentAt` when both timestamps exist, otherwise null. Compute this raw signed context independently of reference/identity validity. Future times and scans preceding the email remain visible. There is no chronology admission gate or causal claim.

## Reference precedence

For each detection, choose the first applicable condition:

| Condition | referenceStatus | referenceReason |
| --- | --- | --- |
| Message outcome unknown | unknown | message_outcome_unknown |
| Message explicitly absent | unknown | message_confirmed_absent |
| Known returned message account mismatch | unknown | message_account_mismatch |
| Known returned message identity mismatch | unknown | message_identity_mismatch |
| Known detection collection account mismatch | unknown | detection_account_mismatch |
| Known detection collection message mismatch | unknown | detection_message_mismatch |
| Returned message account null | unknown | message_account_unknown |
| Returned message identity null | unknown | message_identity_unknown |
| Detection collection account null | unknown | detection_account_unknown |
| Detection collection message null | unknown | detection_message_unknown |
| Detection urlAlias null | unknown | url_reference_unknown |
| No exact requested account/URL lookup | unknown | lookup_not_supplied |
| Selected lookup outcome unknown | unknown | lookup_outcome_unknown |
| Selected lookup explicitly absent | confirmed_absent | lookup_confirmed_absent |
| Known returned scan account differs from requested | unknown | scan_account_mismatch |
| Known returned scan URL differs from requested | unknown | scan_url_mismatch |
| Returned scan account null | unknown | scan_account_unknown |
| Returned scan URL null | unknown | scan_url_unknown |
| Otherwise | matched | identity_matched |

Known scope mismatches precede unknown scope identities within the message/detection group and within the selected-scan group. Scan alias, verdict flags and times do not decide literal identity matching. A found matching observation remains usable under partial collection selection. Email disposition and finding verdict labels never decide the scan reference status.

## Verdict precedence

For each detection, after deriving referenceStatus, choose the first condition:

| Condition | verdictStatus | verdictReason |
| --- | --- | --- |
| Reference explicitly absent | unknown | lookup_absent |
| Reference is not matched | unknown | reference_unresolved |
| Selected scan hasVerdicts=false | unavailable | scan_has_no_verdicts |
| Selected scan hasVerdicts=null | unknown | verdict_availability_unknown |
| Selected scan malicious=null | unknown | malicious_flag_unknown |
| Selected scan malicious=true | malicious | reported_true |
| Otherwise (hasVerdicts=true, malicious=false) | not_malicious | reported_false |

`not_malicious` means only the supplied scanner flag is false. It does not mean the email or URL is safe. A reported malicious=true with hasVerdicts=false stays raw context and yields unavailable. Unknown flag availability cannot be replaced by an email label or a non-null malicious value.

## Summary, metrics and quality

After the three source sections append `unusedLookupIndexes`, `summary`, `maliciousVerdictSharePercent`, `referenceResolutionCoverage`, `verdictCoverage`, then `dataQuality`.

`summary` fields, in exact order:

```text
detectionRows, referencedUrlRows, matchedReferences, absentReferences,
unresolvedReferences, maliciousVerdicts, nonMaliciousVerdicts,
unavailableVerdicts, unknownVerdicts, lookups, usedLookups, unusedLookups,
foundLookups, absentLookups, unknownOutcomeLookups, rawHasVerdictsTrue,
rawHasVerdictsFalse, rawMaliciousTrue, rawMaliciousFalse,
emailMaliciousFindingRows
```

`referencedUrlRows` counts non-null URL aliases. Reference/verdict counts follow their derived enum values. usedLookups counts nonempty reverse arrays. Raw flag counts include every found scan, even unused or mismatched ones. `emailMaliciousFindingRows` counts supplied verdict labels MALICIOUS or MALICIOUS-BEC independently of scope, URL joins and scan verdicts. The raw message disposition is never folded into that finding-row count.

Let `N=detectionRows`, `D=maliciousVerdicts+nonMaliciousVerdicts`.

- Share = shared `pct(maliciousVerdicts,D)` when D>0, else null.
- Reference coverage = `(matchedReferences+absentReferences)/N` when N>0, else null.
- Verdict coverage = `D/N` when N>0, else null, without rounding.
- The unit is a supplied detection row, not a unique URL or scan. Duplicate URL references in distinct findings remain separate score units.

Quality is unavailable exactly when message outcome is unknown and both detection and scan collections are unavailable. Otherwise partial if any of the following holds: message not found; message account/message identity not matched; sentAt null; disposition UNKNOWN; either collection not complete; either detection collection identity not matched; any detection has null URL, UNKNOWN verdict or null category; any lookup has outcome unknown; any found lookup has unmatched/unknown returned identity, null scanAlias, null scannedAt, null hasVerdicts, hasVerdicts=true with malicious=null, or hasVerdicts=false with malicious=true; any referenceStatus unknown; or any matched reference has verdictStatus unknown. A matched scan with hasVerdicts=false and malicious=false or null is a known absence of a usable verdict, not by itself incomplete metadata. Explicit scan absence also does not independently degrade quality; its verdict is unavailable for comparison, with the distinct lookup_absent reason. Known OTHER labels and future times do not independently degrade quality.

When share is null, return `{kind:"not_scored",reason:"insufficient_evidence",findings}` with every accepted field and derived fact. Otherwise use the shared snapshot envelope, score=share, confidence=verdictCoverage. Verdict is `partial_email_url_verdict_observations` when quality is not complete, else `observed_email_url_verdict_observations`. Headline describes reported malicious flags among comparable supplied URL finding rows. Sources separately describe supplied message, detections and existing scan selections. Their degraded/ok statuses follow each source's incomplete/identity/unknown-context rules above; overall degraded record uses confidence penalty `1-confidence`. Use empty affected resources and shared onset/memory defaults. No live risk, effectiveness, severity, cost or impact claim and no automatic next action.

Source status formulas are explicit. `messageGap` is outcome not found, either message identity not matched, sentAt null or disposition UNKNOWN. `detectionGap` is state not complete, either collection identity not matched, or any row with null URL/category or UNKNOWN verdict. `scanGap` is state not complete, any unknown lookup outcome, any found lookup with the identity/metadata/flag gaps listed above, or any known detection URL lacking the exact requested focal-account/URL lookup (regardless of message/detection scope). Each source status is degraded iff its own gap is true, otherwise ok; record counts are message found ? 1 : 0, detectionRows and lookups respectively. Overall quality still uses the full rule above.

The findings schema reconstructs complete strict input and recomputes canonical order, each identity, reference, verdict, offset, reverse index, unused index, count, coverage/share and quality. Any mutation, dropped field, altered reason, noncanonical order, extra key, false-as-null substitution or invented finding is rejected. Shared protocol primitives remain unchanged.

## Bound and tests

Keep 8 detection rows and 8 lookups with 48-character aliases. The canonical scored envelope and full unscored outer record must each remain under 20,000 UTF-8 bytes without truncation or field removal. Measure dense, degraded dense, sparse, mixed and unscored cases. Emit `HUGR_EMAIL_URL_VERDICT_BOUND` with `tool`, `detections:8`, `scanLookups:8`, `aliasLength:48`, `inputBytes`, five report byte counts, `providerCalls:0`, `providerCallBasis:"source_review_only"`. Root measures duplicated MCP text/structured transport separately.

Tests must cover every reference/verdict precedence branch; unknown versus explicit absence; complete collection omission staying unknown; wrong requested account versus returned account/URL mismatch; known mismatch preceding another unknown identity; matching reference with unavailable verdict; hasVerdicts false/null independent of malicious true/false/null; email labels independent of scan facts; partial positive/negative observations; duplicate tuple rejection; unknown URL; reciprocal references from scope-blocked rows; unused lookups; repeated URL references in distinct findings; raw counts including mismatched/unused scans; chronology before/after message and future capture values; empty, unavailable and full unscored findings; malformed/incompatible states and extra fields; canonical permutation invariance and findings tampering; publication limits and input non-reflection. No scanning or live endpoint execution.


## Implementation validation receipt

The first implementation validation completed successfully in the isolated
`qualification/intel46` worktree. No provider test or analyzer execution preceded
these gates, and no repeat was needed to extract measurements or repair failures.
The external batch46 expected findings and runtime drafts were not consulted.

- `corepack pnpm --filter @hugr/cloudflare typecheck`: exit 0.
- `corepack pnpm --filter @hugr/cloudflare test --reporter=verbose`: exit 0;
  **501 tests passed in 32 files**, including **50** tests in this new
  snapshot test file. The unchanged provider baseline was 411 tests in 30 files;
  both new snapshots together contribute 90 tests across two files.
- Full typecheck log: `/workspace/scratch/fc043a014cd4/batch46-intel-typecheck.log`,
  SHA-256 `92f9aaf8a257f74414585b1648dafb10e2c5212a03cdb43033ef5bb1fe09329b`.
- Full verbose provider log: `/workspace/scratch/fc043a014cd4/batch46-intel-provider-suite.log`,
  SHA-256 `10f3aff12d512d3a8e92147b57279a0bdc0d63b5f097599320e204b779d63d79`.

The first provider run emitted this measurement before its assertions:

```json
{
  "marker": "HUGR_EMAIL_URL_VERDICT_BOUND",
  "tool": "cf_email_url_verdict_snapshot",
  "detections": 8,
  "scanLookups": 8,
  "aliasLength": 48,
  "inputBytes": 5898,
  "denseBytes": 12540,
  "degradedDenseBytes": 12850,
  "sparseBytes": 9109,
  "mixedBytes": 12821,
  "unscoredBytes": 9187,
  "providerCalls": 0,
  "providerCallBasis": "source_review_only"
}
```

The values measure UTF-8 canonical JSON for the contract's maximal dense,
degraded, sparse, mixed, and unscored cases. They remain below the 20,000-byte
publication limit while preserving every observation and derived relationship.
`providerCalls: 0` is a source-review statement: these modules import schemas and
pure report helpers only; it is not an instrumented network trace. No live calls,
credential access, scan requests, payloads, target probing, actions, or automated
remediation are part of either module.

The 15 pre-existing files belonging to these two legacy tools were checked against
the pre-implementation blob and SHA-256 inventory and remained byte-for-byte intact.
No dependency, lockfile, workflow, runtime, catalog, or shared protocol file changed.
Qualification and runtime exposure remain separate gates.
