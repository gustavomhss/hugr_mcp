# Selected interface relationship snapshot

Original catalog ID: `aws-ec2/network_interface_diagnosis`.
Qualified offline MCP name: `aws_ec2_interface_relationship_snapshot`.

The imported live handler, input and regressions remain unchanged and unqualified.
This snapshot is a separate bounded offline analysis. It does not call an AWS
client, read credentials or discover interfaces.

## Operator question

Which explicitly selected pairwise interface relationships differ from my
supplied expectations, which agree, and which cannot be compared from these
observations?

The caller supplies anonymous interface observations and explicit `same` or
`different` expectations for selected pairs in the `vpc`, `subnet` or
`attached_instance` dimension. The analyzer joins each check to its two endpoint
observations and reports both endpoint availability and its independently
derived comparison. This is a comparison of supplied aliases, not a topology
validator or a diagnosis of network connectivity.

## Input and limits

- `scopeAlias` and every alias use the common 1–48 character ASCII identifier
  contract. They must be anonymous, with stable equality semantics within this
  snapshot. No account IDs, raw resource IDs, IP addresses, tags or credentials
  belong in the payload. The syntax constraint cannot prove anonymization.
- `capturedAt` is an explicit integer timestamp using the shared epoch-seconds
  bound. `basis` must be
  `supplied_selected_interface_relationship_expectations`.
- `selectionState` is `complete` or `partial`; it describes the selected check
  population. `interfacesState` is `complete`, `partial` or `unavailable`; it
  describes the supplied interface observation collection. These are caller
  assertions. Neither asserts completeness of an AWS account.
- At most 16 interface observations and 24 selected checks are admitted. Empty
  collections are valid and retain their declared states.
- Each interface has an alias, nullable VPC and subnet aliases, and an explicit
  attachment state. `attached` requires a non-null instance alias; `detached`
  and `unknown` require null. Null VPC/subnet values mean unknown observations.
- Each check has an alias, two distinct endpoint aliases, a dimension and an
  expected relation. Interface/check aliases are unique. Repeating the same
  undirected pair and dimension is rejected, including reversed pairs or
  conflicting expectations. Different dimensions for one pair are allowed.
- A check may reference an alias that was not supplied. The absence is retained
  in its findings. `unavailable` forbids nonempty interface observations.
- Objects are strict. Unknown fields, inconsistent attachment observations,
  invalid identifiers and values outside the collection bounds fail validation.

## Evidence and decision semantics

The findings retain every supplied interface and check, ordered by alias. Each
check records whether each endpoint is `supplied`, `not_in_complete_snapshot`
or `not_supplied`. An absent alias in a complete supplied selection is not proof
that a resource does not exist.

| Evidence | Result |
| --- | --- |
| Two known values in the requested dimension | `same` or `different`; compared with the explicit expectation |
| A required endpoint is absent | `inconclusive`, with `missing_interface_observation` |
| Both endpoints are supplied but a required value is unknown | `inconclusive`, with `missing_relation_attribute` |
| An attached-instance check has any known detached endpoint | `not_applicable`, with `known_detached_endpoint` |

The known detached witness remains sufficient for `not_applicable` even when
the other endpoint is absent or unknown. Two detached interfaces are never
treated as attached to a shared null instance. VPC/subnet checks remain
independent of attachment state.

The score is `100 × mismatched / comparable` checks, rounded to two decimal
places. Comparable means exactly `matches_expectation` or
`differs_from_expectation`. Inconclusive and not-applicable checks do not enter
that denominator. `comparisonFraction` and envelope confidence are the unrounded
comparable fraction of all selected checks. This is descriptive coverage, not
a probability, risk estimate or claim of complete provider evidence.

Selection/collection partiality or any unresolved/not-applicable check produces
a partial verdict while preserving every independently known comparison. If
the comparable denominator is zero, the analyzer returns `not_scored` with all
typed findings; its runtime adapter must publish the `hugr/unscored/1` record.
With zero selected checks, the comparison fraction is null; with selected but
wholly uncomparable checks, it is zero. Neither case invents a successful score.

The findings schema independently checks classification witnesses, totals,
ratios, deterministic ordering and input consistency before publication.
Affected interface aliases are the deduplicated endpoints of mismatched checks.
All recommendations are non-mutating review requests with no command or API
call.

## Interpretation limits

Different supplied dimensions are evaluated independently. For example, two
observations can assert the same subnet alias and different VPC aliases; the
report retains both comparisons rather than silently repairing their topology.
The caller must review alias normalization and provenance. No relation implies
actual route reachability, security-group behavior, traffic, effective access,
source/destination-check behavior, interface health, safe cleanup or operational
impact. Expectations describe the operator's supplied intent and are not
independently verified.

Provider pagination, permission errors, rate limits and provider timeouts are
outside this offline input contract. The runtime retains its generic admission,
validation, cancellation and timeout rules. No provider API calls or live
integration qualification are implied.

## Qualification evidence

`snapshot.test.ts` covers each comparison dimension, unknown and detached
observations, incomplete and known-empty collections, missing endpoints,
zero selected checks, contradictory supplied dimensions, duplicate/reversed
pairs, strict sanitized input, deterministic ordering, unscored retention,
tamper rejection and maximum-length bounded publication fixtures.

The scored and unscored fixtures exercise all 16 interface and 24 check slots,
maximum-length aliases and the 20,000 UTF-8 byte canonical publication limit.
Actual stdio, JSON/Summary equality and production-install results are linked
from [the qualification record](../../../../../evidence/aws-ec2/interface_relationship_snapshot.md).
Candidate and registration results remain distinct. Fixture byte measurements are
not token savings, live-provider latency or an exhaustive maximum-size proof.
