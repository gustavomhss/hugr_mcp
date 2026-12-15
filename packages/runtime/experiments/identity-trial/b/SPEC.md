# Circuit cup seeding

Contract `circuit/seeding@1`. Obtain exactly two complete histories in order, `results` then `permits`. Their required claims, respectively, are

```json
{"scope":"series","history":"all_revisions","clock":"publication","scores":"raw_units"}
{"scope":"series","history":"all_revisions","clock":"publication","window":"half_open"}
```

The first role supplies official game revisions with unrounded scores. The second supplies team licenses with an exclusive end. Both include superseded and future publications. Match all claims exactly, independent of profile name.

## Validation

Business input is `{series,at,teams,places}`. The host supplies org and snapshot separately. Every feed is a JSON object `{org,snapshot,profile,complete,rows}` matching host org, snapshot and selected profile exactly, with literal true completeness and an array of raw rows. Require exact shapes throughout, including tuple lengths, mandatory fields and types. Reject malformed data and duplicates for the whole request, even in unrelated or future rows. No coercion. Empty histories are valid.

All business identifiers are case-sensitive strings matching ASCII `[A-Za-z0-9:._|-]{1,40}` in full. Times (including at) are integer seconds from 0 through 4000000000. Teams is an ordered array of 2–100 distinct team identifiers. Places is an integer from 1 through its length. All numeric fields must be safe integers. Canonical objects are

* results `{event,series,game,rev,receipt,posted,home,away,h,a,state}`. Home and away are distinct team identifiers. Scores h and a are integers from 0 through 1000000000 each. State is "final" or "void". Even voids carry scores, ignored after validation.
* permits `{event,series,team,rev,receipt,posted,start,end,state}`. Require start < end. State is "allow" or "bar".

Posted, start and end are times. Rev is an integer from 1 through 999999. All remaining fields are identifiers. Within each role independently enforce three unique keys in order

1. event
2. tuple (series, game, rev) for results or (series, team, rev) for permits
3. receipt

Compare components exactly. Delimiters can occur in identifiers. No other uniqueness or continuity rules apply.

## Decision

Keep the requested series with posted <= at. For each game and separately each team, choose the greatest remaining rev, regardless of row or publication order. A revision fully replaces earlier data including participants. Never fall back after choosing.

For each requested team, status is "missing" without a selected permit, "outside" if at is outside [start,end), then "barred" for bar, in that priority. Otherwise the team is eligible, even without games. Count only selected final games between two eligible requested teams. A win earns 3 points, a draw 1 each, a loss 0. Compare h against a, home first.

Rank eligible teams by total points descending. Resolve each tied group by recomputing points using only counted games with both teams in that group. Split by these points descending. If any split occurred, apply this same rule recursively inside each remaining tie. If no split occurred, order that group by the **exact** ratio (1 + total score for)/(1 + total score against) descending over all counted games for each team. Break equal ratios by ascending ASCII team identifier. Products can exceed safe integer precision. Ranks start at 1 with no shared ranks. The first places teams get "advance", all other eligible teams "reserve".

Return exactly `{decisions:[{team,status,rank,points,permit,games},...]}` in input team order. Rank and total points are integers, both null for ineligible teams. Permit is the selected permit event ID even if outside or barred, null if missing. Games lists only event IDs of counted games involving that team, sorted ascending ASCII (empty for ineligible teams).
