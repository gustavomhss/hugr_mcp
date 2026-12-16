# Vercel decision sources

Use a team-scoped Vercel token with read access only to the resources listed below. See [Vercel REST authentication](https://vercel.com/docs/rest-api) and [Vercel's OpenAPI schema](https://openapi.vercel.sh/) for the GET operations and response fields. The [six examples](./vercel.examples.mjs) show host options, matching queries and synthetic responses. Live accounts have not been tested.

Every request includes the configured `teamId`. Member search takes it in the path only. Other calls use a query parameter. Project collectors normally require `projectId` and a non-sensitive `project` alias. Supply host times in Unix seconds and only aliases for evidence IDs. Native timestamps are floored from milliseconds. Generated aliases use the first 24 hex characters of SHA-256 of the native ID or lowercase Git SHA. Keep raw provider responses private. Collection fails on unexpected scope, denied reads or exceeded limits, including the shared 32-request budget.

## First checks without independent records

The [six executable tasks](./vercel.tasks.mjs) show the full options, queries and expected answers with simulated data. Choose one shortcut in place of the corresponding manual fields below. These modes reject mixed evidence and rolling history.

| Question | Host choice | Interpretation |
| --- | --- | --- |
| Did a required key disappear? | Give two builds and `"requiredAtBoth":["API_HOST"]` instead of dates and rules. | You declare 1–24 distinct names required at both builds. Build times set the bounds. `key1`, `key2`, … follow input order. Values stay private. |
| Did a production retry recover? | Replace `from` with `"lookbackSeconds":600`. | The inclusive interval starts 600 seconds before collection. The retained history and single-repository limits still apply. |
| Which canary checks failed? | Set `"mode":"checks_only"` with the project, stage alias and expected index. | The active release supplies the deployment. Read `canaryChecks`. With no traffic counters, the rate comparison stays inconclusive. |
| Is delivery health failing? | Set `"mode":"probe_only"` with project and drain selectors. | Read `probe` for 24-hour health. The host binds the event query to the snapshot second with zero grace. Both event streams are unavailable, so delivery remains inconclusive. |
| Which commands have recorded exits? | Set `"mode":"starts_only"` with team ID, sandbox alias and session ID. | The session list supplies up to 32 starts. An exit code indicates completion, including a nonzero exit. A null exit leaves state unknown. Queue time, execution duration and limit breaches remain unresolved. |
| Is there a recorded SSO event? | Set `"mode":"events_only"` with team, member and exact second. | Only a unique visible event yields `recorded`. Effective membership remains unknown. Outcome requires independent IdP evidence. |

## vercel/broken_env_recovery_check – direct with host policy

Read two full production deployment details with `GET /v13/deployments/{id}` (getDeployment). Configure `baselineId`, `revisedId`, inclusive policy `from` and `through`, plus 1–24 rules mapping native variable names to aliases and required/forbidden presence. The comparison covers only exact names in each deployment's `build.env` list at `buildingAt`. Skipped builds and redacted responses are unsupported. Values and runtime behavior remain outside scope.

Optionally set `laterId` or `laterHost` to read one more production build. The three deployments must be distinct, in increasing build-second order and covered by the same policy. With `requiredAtBoth`, the same rule applies through the third build. `clearedAtLaterBuild` lists revised-build deviations that match the policy in that build. The original decision and transition stay intact. Without this selection, later presence remains unknown.

## vercel/deployment_failure_triage – direct

For local records, `successfulPreviewRevisions` lists observed preview successes in the selected window. A successful preview cannot resolve a production failure or identify which revision served traffic. The direct collector requests production only, so its empty list provides no evidence about preview deployments.

Read `GET /v7/deployments` (getDeployments) and getDeployment for errors. Set `from` to the inclusive outcome cutoff start. End is collection start. The scan walks up to eight pages of 48 production deployments and uses the remaining calls from a 32-read budget for failure details. Name resolution consumes one read. Up to 48 attempts with outcomes in the interval are retained, including deployments created earlier. An unvisited page, an unfetched error detail or additional relevant attempts make history partial and withhold recovery and persistence. Cancellation is ignored. ERROR uses `buildErrorAt`, READY uses `ready`, and pending attempts use observation time. A deleted deployment, missing outcome time or missing in-window Git SHA makes history partial. Only use this for projects with one Git repository and retained history covering the requested period. Deleted history cannot be recovered. Revision aliases start with `r_` and deployment aliases with `d_`.

## vercel/canary_health_snapshot – partial

Read `GET /v1/projects/{projectId}/rolling-release` (getRollingRelease) and `GET /v2/deployments/{canaryId}/check-runs` (listDeploymentCheckRuns, up to 40 runs). The current ACTIVE stage index and both deployment IDs must match. Supply the stage alias, independently verified interval [start, end), matching canary and stable traffic counts, common error definition and coverage. The API verifies the current assignment only. Checks reflect the deployment at collection time and may predate the stage.

Each run must have a unique run ID and a check ID. Multiple runs for the same `checkId` count as one unresolved check and make `canaryChecks.complete` false. This applies to both traffic comparisons and checks-only reads.

`differencePoints` compares pooled request error rates. Each `windows` entry gives the aligned time bounds, request counts and canary minus stable percentage points. `adjustedDifferencePoints` averages those differences by elapsed duration, applying the same time weights to both deployments. `reversal` flags opposite signs between the pooled and adjusted comparisons. The adjustment requires complete aligned coverage, the minimum total volume on both sides and traffic on both sides in every window. An unavailable adjustment leaves the adjusted comparison inconclusive and the reversal flag null.

## vercel/log_drain_health_check – partial

Read `GET /v1/drains/{drainId}?includeDeliveryStats=true` (getDrain) for a single-project log drain. Supply drain alias, eligible emissions, recorded receipts, inclusive interval and both coverage declarations. The independent probe reports the provider's rolling 24-hour delivery health (healthy → positive, failing → negative, absent or unknown → unknown). It cannot certify individual deliveries or establish historical eligibility. No probe is sent.

`deliveredCount` counts events with at least one valid receipt. Any confirmed missing or late event sets `deadline.status` to `missed`. Otherwise complete nonempty all-received evidence gives `met`, a complete empty set gives `empty`, and unresolved evidence gives `inconclusive`. The deadline fields `lateCount`, `firstLateEvent` and `maxExcessSeconds` cover confirmed late first arrivals. The latter two are null when none arrived late. Emission time orders events, with event ID breaking ties. Events with conflicting emission times have a null `emittedAt` and appear last in event ID order.

## vercel/sandbox_incident_inspector – partial

Read `GET /v2/sandboxes/sessions/{sessionId}/cmd/{id}` (getSessionCommand) for 1–32 selected attempts. Configure sandbox alias, session ID, capture time, command and attempt aliases, queue creation time and independently observed state at capture. Vercel supplies execution start. A null exit code may persist after completion. Supply unknown when running status is uncertain. Only commands already started at capture are supported. No command execution, argument export, logs or waiting.

### Could waiting time or disputed starts change the count above the limit?

For supervised attempts, `limitSensitivity.ageAboveLimit` measures age from creation across `runningConsidered`. `queueExplains` counts timed attempts over budget by age but within budget by execution. Among measured attempts still within budget, `nextTimedExcessInSeconds` and `nextTimedRows` give the earliest crossing and all ties assuming continuous execution. At exactly 60 seconds on a 60-second budget, one more whole second crosses the limit. Row numbers index `attempts` from zero.

`minimumAboveLimit` and `maximumAboveLimit` include conditional scenarios for `unresolved` rows. A missing start could be anywhere from creation through capture. For disputed starts, assume one of the supplied valid times for that same running attempt is correct. Check `excludedConflictsOrClocks` for incompatible records outside these bounds. Only measured excesses appear in `aboveLimit`. Partial sources can omit attempts and a starts-only snapshot has no such analysis.

## vercel/sso_lockout_diagnosis – partial

Read `GET /v3/events` (listUserEvents) filtered to one team, user principal, `sso-login` and one second. Supply anonymous team/user aliases, user ID, exact recorded event second, inclusive history interval, up to 32 independent effective membership changes and coverage. Only visible, non-delegated login events count. Outcome defaults to unknown. An empty response cannot exclude an attempt. The collector rejects a full 20-event page and unexpected pagination. Event generation time is the reference second. Provider retention and logging can omit failed attempts.

Optional `idpResults` accepts up to 32 independent identity-provider records such as `{"teamId":"team_demo","userId":"uid_example","eventId":"evt_demo","at":1699999700,"outcome":"failure"}`. Use only a verified cross-reference to the Vercel event ID, its exact second and the selected team and principal. One matching record supplies `success` or `failure` for a unique event. Duplicate or unmatched results leave the event outcome unknown. The result does not determine membership and is never accumulated across history windows.

### Did membership records support continuous confirmation after the attempt?

For a uniquely recorded attempt, `historyCoverage` splits elapsed time until the window end into confirmed, unconfirmed, absent and unknown seconds. `firstSupportedConfirmationInSeconds` is zero for confirmation at the attempt. `endingConfirmedSeconds` measures the uninterrupted confirmed interval at the end. It is zero for a first confirmation exactly at the endpoint and null without confirmation there.

A repeated confirmation preserves continuity. A conflicting ID, a same-second disagreement or an explicit unknown breaks it. Each break from confirmed to any other state counts in `interruptedConfirmations`, even when the new state is uncertain. A clear record strictly after the dispute can start a fresh interval, including before the attempt. Earlier conflicts remain in `conflictingChanges`. Partial change history leaves all elapsed time unknown even when `firstLaterConfirmation` reports an observed row. These durations concern membership records only and cannot explain the outcome of an attempt.

## Optional host lookups

The host can replace specific options in the [six examples](./vercel.examples.mjs). Each choice is exclusive with the corresponding explicit selectors. MCP query aliases stay fixed. See the [Vercel OpenAPI specification](https://openapi.vercel.sh/) for the operations below.

- **Build environment** — replace either deployment ID with `baselineHost` or `revisedHost`, e.g. `"first.vercel.app"`. Use the unique lowercase deployment hostname. The same getDeployment request goes to Vercel and must return that exact URL and the configured team and project. Each selected deployment ID must be distinct. Domain aliases are unsupported.
- **Deployment retries** — replace `projectId` with `projectName`, e.g. `"store-prod"`. Allow project reads for `GET /v9/projects/{name}`. The returned name and account must match before the ID is used for deployment history.
- **Canary** — replace `canaryId`, `stableId`, `canary` and `stable` with `"discoverPair":true` and `"trafficByDeployment":[{"deploymentId":"dpl_first","requests":1000,"errors":10},{"deploymentId":"dpl_second","requests":200,"errors":20}]`. The latter field can come from host evidence. The active stage determines the roles of exactly two measured deployments. Keep the expected index and independently verify assignment throughout the window.
- **Log drain** — replace `drainId` with `drainName`, e.g. `"Log destination"`. Allow `GET /v1/drains?projectId=...` for up to 32 drains. One exact match must reference only this project. Its detail must confirm identity and name. Verify that both event streams refer to this drain.
- **Sandbox** — replace `commands` with `"discoverCommands":true` and supervisor `observations`, e.g. `[{"id":"cmd_demo","command":"build","createdAt":1699999700,"state":"running"}]`. The host can import these observations without maintaining a separate command list. An omitted attempt alias is hashed from the command ID. Allow `GET /v2/sandboxes/sessions/{sessionId}/cmd` for one session. The list can contain arguments, which are discarded. Supply 1–32 observations and expect at most 32 session starts by the capture time. At least one ID must match to establish the join. Unpaired records yield partial coverage. `unmatchedStarts` contains the hashed attempts without supervision. Running attempts missing a start remain unresolved. Only paired, verified running attempts are timed against the limit.
- **SSO** — replace `userId` with `username` for a current team member. Allow `GET /v3/teams/{teamId}/members` with a username search and limit of 20. A single exact match on a complete page supplies the event principal. The roster supplies no historical membership evidence. Use an explicit ID for former members or renamed accounts.

Names can be reassigned. Use IDs when stable selection is essential. Rolling history rejects changes to the resolved deployment pair, drain ID or member ID within a saved series. Keep names, native IDs and response payloads private. List responses may contain unrelated records, credentials or contact details. Only use these modes when authorized to read those resources.

## Host evidence and rolling history

The host can import the following option fields from a scoped evidence file. Keep selectors, aliases identifying the configured resources and API credentials outside the file. Publish each independent measurement with its actual timestamps and coverage in the same update.

| Decision | Eligible fields | Independent source |
| --- | --- | --- |
| Canary | `start`, `end`, `canary`, `stable`, `trafficComplete` | Deployment-attributed traffic counters for one verified stage window |
| Log drain | `from`, `through`, `emissions`, `receipts`, `originCoverage`, `destinationCoverage` | Eligible source events and destination arrivals with stable aliases |
| SSO | `from`, `through`, `changes`, `changesCoverage`, `idpResults` | Effective membership change journal and optional linked authentication outcomes |
| Sandbox | `capturedAt`, `observations` | Queue and process supervisor records at the stated capture time |

To accumulate the first three sources, enable the host history store and set `options.historyWindows` to 2–16. See [two-cycle examples](./vercel.history.examples.mjs). The first collection analyzes one window. Each later collection appends an independently measured interval and keeps the newest configured number of windows. The newest interval may be resubmitted unchanged. Overlap, conflicting replay or reversed order fails collection. Gaps remain visible as incomplete coverage. Canary intervals are half-open, so the next start equals the previous end. Drain and SSO intervals include both endpoints, so the next start is the previous end plus one second. The retained total must fit 40 emissions and 80 receipts or 32 changes. An SSO attempt outside retained history returns `outside_window`.

Canary history verifies the same deployment pair, active index and rollout start. Each counter window needs independent evidence of stage assignment throughout. Only the latest checks and drain probe are used. A later drain window may supply receipts for earlier emissions. Membership changes after the queried login remain separate from membership at that time. Retain only non-sensitive aliases and never reuse an alias for a different event. These modes automate merging host evidence. They cannot reconstruct missing measurements from polling.

For sandbox imports, keep `commands` static as e.g. `[{"id":"cmd_demo","command":"build","attempt":"attempt1"}]`. Supply both `capturedAt` and `observations` with exactly one observation per configured attempt, e.g. `[{"attempt":"attempt1","createdAt":1699999700,"state":"running"}]`. An earlier running state cannot certify a later one, so sandbox observations are never carried forward. The original inline command format remains supported.
