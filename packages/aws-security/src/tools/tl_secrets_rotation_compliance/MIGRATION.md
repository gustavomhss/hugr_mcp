# Secrets rotation compliance — supplied timing observations

The catalog candidate is `aws-security/secrets_rotation_compliance`. Its bounded offline implementation is `aws_secrets_rotation_timing_snapshot`, exported through `@hugr/aws-security/rotation-timing-snapshot`. It answers: what do selected supplied records show about completion age and recorded rotation deadlines at an explicit assessment time, and which observations are absent or unknown?

The original `aws_security_secrets_rotation_compliance` live handler and its regression tests remain unchanged and unqualified. The snapshot does not invoke that handler, instantiate an AWS client, read credentials or files, retrieve secret values, inspect an AWS account, or change configuration. Its calculation imports only Zod and shared snapshot primitives.

## Scope and normalization

The imported handler reads one `ListSecrets` response, falls back from `LastRotatedDate` to `CreatedDate`, substitutes 999 days for unavailable timestamps, and combines enabled configuration and age into a compliance judgment. The offline implementation uses independently supplied completion, deadline and configuration observations. It provides no creation-time fallback, default age, automatic compliance judgment, or inferred success.

[AWS SecretListEntry](https://docs.aws.amazon.com/secretsmanager/latest/apireference/API_SecretListEntry.html) documents creation time separately from the most recently completed rotation. It describes the next rotation date as an on-or-before deadline and the enabled flag as automatic scheduled-rotation configuration. [AWS DescribeSecret](https://docs.aws.amazon.com/secretsmanager/latest/apireference/API_DescribeSecret.html) documents different null circumstances for the completion field and explains that a next date may remain in the past. These source distinctions motivate the independent observations; this contract does not implement an AWS response parser or a live collector.

The caller must normalize its evidence explicitly. `recorded` means the supplied evidence includes a timestamp. `none_recorded` means the caller explicitly reports that no such record is present in its supplied evidence. `unknown` means the caller cannot determine the observation. Absence of a completion record does not establish that rotation has never occurred. An enabled configuration does not establish a completed rotation, and a disabled configuration does not by itself establish a policy violation.

A deadline record can coexist with disabled or unknown configuration. Completion and deadline records are compared independently; the contract does not assert that they describe the same attempt, that a recorded deadline remains an active schedule, or that a past deadline proves a failed rotation. No inferred relationship overwrites either observation.

## Strict input and retained evidence

The strict input contains:

- Anonymous `scopeAlias` and 1–24 selected rows with unique anonymous aliases.
- Integer epoch-second `asOf` and explicit `maxCompletionAgeSeconds` and `reviewHorizonSeconds` thresholds.
- Complete/partial `selectionState` and fixed basis `supplied_rotation_timing_observations`.
- For each row: `alias`; enabled/disabled/unknown `configuration`; recorded/none_recorded/unknown `completionState` and `deadlineState`; and nullable `lastCompletedAt` and `nextDeadlineAt`.

Scope and row aliases use the shared 1–48 character `[a-zA-Z0-9_-]` contract. All timestamps are integer epoch seconds from 1 through 4,102,444,800 inclusive. The age limit is an integer from 0 through 31,622,400 inclusive; the review horizon is an integer from 0 through 2,678,400 inclusive. These are explicit local input bounds, not a claim about AWS service limits or a recommended rotation policy. Both thresholds are required.

Each timestamp must be non-null exactly when its corresponding state is `recorded`. Absent and unknown states require null. Missing fields, invalid enum values, duplicate aliases, fractional or out-of-range values, empty selections, selections over 24 rows and unsupported fields fail validation. A future recorded completion remains valid supplied evidence with an explicit chronology classification; it is excluded from age scoring.

Raw secret values, `SecretString`, `SecretBinary`, provider names, ARNs, account identifiers, credentials, descriptions, creation timestamps, rotation expressions and other provider fields are outside the strict schema. Anonymous aliases and the absence of sensitive information are caller responsibilities; an alias grammar is not independent redaction or provenance verification.

Findings retain scope, assessment time, thresholds, selection state, basis, every original row field and both independently known signed differences:

- `secondsSinceCompletion = asOf - lastCompletedAt`.
- `secondsUntilDeadline = nextDeadlineAt - asOf`.

A null difference preserves unavailable or explicitly absent evidence through its original state. Zero is a known timestamp equal to the assessment time. Negative differences remain negative. The bounded timestamps keep differences within -4,102,444,799 through 4,102,444,799. Rows are sorted by alias using the shared comparator, without locale or input-order dependence. The reporting clock supplies only the envelope's generation time; it does not supply `asOf`.

## Classifications

### Completion age

| Observation | `completionCheck` |
| --- | --- |
| Recorded time after `asOf` | `after_assessment` |
| Recorded time at/before `asOf`, age at most the age limit | `within_age_limit` |
| Recorded time at/before `asOf`, age greater than the age limit | `over_age_limit` |
| Explicitly no supplied completion record | `none_recorded` |
| Unknown completion observation | `unknown` |

The age limit is inclusive. With a zero limit, completion exactly at `asOf` is within the limit. A recorded completion after `asOf` retains its negative difference and is never treated as a fresh completed rotation at the assessment time.

### Recorded deadline

| Observation | `deadlineCheck` |
| --- | --- |
| Deadline before `asOf` | `past_deadline` |
| Deadline exactly at `asOf` | `at_deadline` |
| Positive time remaining at most the horizon | `within_review_horizon` |
| Positive time remaining greater than the horizon | `beyond_review_horizon` |
| Explicitly no supplied deadline record | `none_recorded` |
| Unknown deadline observation | `unknown` |

The positive horizon is inclusive. A zero horizon still distinguishes exact deadline equality from a past deadline; every future deadline is then beyond the horizon.

## Score, coverage and unscored results

Counts preserve three independent partitions of the selected population. Configuration counts enabled, disabled and unknown rows. Completion counts within-limit, over-limit, after-assessment, none-recorded and unknown rows. Deadline counts past, at-assessment, within-horizon, beyond-horizon, none-recorded and unknown rows. `ageComparable` is the sum of within-limit and over-limit completions; `deadlineRecorded` is the sum of its four temporal deadline classifications.

`overAgeSharePercent`, and the canonical decision score, are:

`100 * ageOverLimit / ageComparable`, rounded to two decimal places using the shared helper.

The denominator contains only supplied completion timestamps at or before `asOf`. Unknown observations, explicit absent completion records and future completion timestamps do not enter it. Configuration and deadlines are retained independently and never enter the age percentage. The percentage describes the selected comparable completion records; it is not a compliance, security, risk, credential-usability or rotation-success score.

Confidence is `ageComparable / selected`: coverage for that specific age denominator. It is not calibrated confidence in the underlying records. A partial selection, any completion without a comparable age, unknown configuration or unknown deadline causes `partial_rotation_timing_observations` and a degraded source. Otherwise the verdict is `observed_rotation_timing`. Complete selected-row age coverage can coexist with a partial verdict because selection or another observation is unknown. A known absent deadline remains an explicit observation without fabricating a schedule.

The envelope's affected aliases identify rows with over-age or future completion records, or recorded deadlines past, at or inside the review horizon. They identify temporal review evidence only. The envelope makes no claim of actual operational impact and contains no executable or automatic next action.

When no completion age is comparable, the analyzer returns `not_scored` with `insufficient_evidence`, null `overAgeSharePercent`, and complete schema-validated findings. Known configuration, deadline states and differences, future completion records, and absent-versus-unknown distinctions remain visible. The adapter must opt into the existing [`hugr/unscored/1` publication contract](../../../../../docs/unscored-evidence.md). It must preserve `isError: true`, the original error text block, complete structured findings and matching JSON fallback in both text modes. No score, successful verdict or confidence is invented for the empty age denominator.

## Dependencies, tests and qualification gates

The narrow package export exposes only this snapshot. All six SDK dependencies used by preserved unqualified live handlers move unchanged to development dependencies: GuardDuty, Inspector2, KMS, Secrets Manager, SecurityHub and WAFV2, each pinned at 3.1055.0. Runtime dependency admission, lockfile changes and clean production-install absence checks are separate root-owned integration work. These changes do not qualify any AWS live adapter.

The analytical suite covers every classification; exact, zero and maximum thresholds; one-second neighbors; future completion exclusions; independent configuration and deadlines; explicit absence versus unknown; unscored evidence retention; strict state/null refinements and input bounds; duplicate aliases; ordering and clock determinism; and 24 maximum-length aliases with both scored and unscored payload-size checks. The maximum-selection fixtures assert less than 20,000 UTF-8 bytes for the canonical scored envelope and unscored record. They log actual serialized sizes under `HUGR_ACTION_ROTATION_REFERENCE` when executed. Their literal `providerCalls: 0` is supported by source inspection and is not network instrumentation.

No fleet-wide conclusion, policy compliance, successful rotation, ongoing secret security, real provider integration or public distribution release is certified.

## Recorded candidate gate

Candidate `08e6eddbf582cf77d2629b4bebc19713b00bcb08` passed [Foundation CI 48825832601](https://github.com/gustavomhss/hugr_mcp/actions/runs/48825832601) with 18/18 jobs. This provider passed 34 tests, including 25 new analytical cases; the runtime passed 126 tests. Full semantics, observed byte measurements, independent review and dependency-isolation evidence are recorded in [the qualification record](../../../../../evidence/aws-security/rotation_timing_snapshot.md).

The separate production-registration commit and its final CI gate are recorded in [PR #30](https://github.com/gustavomhss/hugr_mcp/pull/30). Registration must retain every original live-name rejection and exercise all 61 scored and unscored tools in the clean production installation before merge.
