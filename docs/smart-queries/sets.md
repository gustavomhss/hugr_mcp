# Compare populations and rank hypotheses

Did earlier warnings cover all disputes in the selected decisions? Use two [version 2](engine-v2.md) sources and join their redacted dispute references. This comparison requires a shared dispute namespace, account, time bounds and population. Verify that the selected diagnostics report the entire cohort. A difference only identifies a gap in the supplied records. It cannot prove that no other warning existed.

The following request uses the [composition server](composition.md). The host must select both diagnostics. This example compares only the selected rows and checks currency, mode and common start. The operator must independently confirm the account, follow-up horizon and selection policy. Use `linked: true` when requiring a shared host review. Unknown scope or missing host review then prevents a conclusion.

```json
{
  "plan": {
    "version": 2,
    "match": "all",
    "steps": [
      {
        "id": "stripe/dispute_portfolio_review",
        "checks": [
          { "field": "unmatchedRevisions", "op": "eq", "value": 0, "guard": true },
          { "field": "lostMinor", "op": "gt", "value": 0 }
        ]
      },
      {
        "id": "stripe/fraud_coverage_gap_analysis",
        "checks": [{ "field": "withPrior", "op": "gt", "value": 0 }]
      }
    ],
    "align": ["currency", "live", {
      "kind": "time",
      "fields": [
        { "id": "stripe/dispute_portfolio_review", "field": "since" },
        { "id": "stripe/fraud_coverage_gap_analysis", "field": "since" }
      ]
    }],
    "sets": [{
      "name": "without_prior",
      "operation": "difference",
      "left": { "id": "stripe/dispute_portfolio_review", "rows": "decisions", "key": "dispute" },
      "right": {
        "id": "stripe/fraud_coverage_gap_analysis",
        "rows": "disputes",
        "key": "dispute",
        "where": [{ "field": "before", "op": "gt", "value": 0 }]
      },
      "op": "gt",
      "value": 0
    }],
    "hypotheses": [
      { "name": "coverage_gap", "support": [{ "set": "without_prior" }] },
      {
        "name": "broad_coverage",
        "support": [{ "id": "stripe/fraud_coverage_gap_analysis", "check": 0 }],
        "against": [{ "set": "without_prior" }]
      }
    ]
  }
}
```

## Read the result

The step checks and set predicates jointly determine the plan outcome using `match`. A set predicate compares a **distinct key count** to a nonnegative integer with `eq`, `lt` or `gt`. Each side filters whole rows with up to four conditions, then selects an exact string or safe integer key. Keys and group labels stay local.

| Operation | Meaning | Additional evidence |
| --- | --- | --- |
| `join` | Match keys one to one. A duplicate on either side makes the join inconclusive. | Up to eight matched index pairs |
| `intersection` | Count common keys once each | Counts unique to each side |
| `difference` | Count keys present on the left and absent on the right | Counts unique to each side |
| `dedup` | Count distinct left keys | Rows before filtering, selected rows and distinct count |
| `group_by` | Count distinct left groups | Up to eight largest groups with size and first row index |

Binary operations require a right side, matching final key field names and compatible types. Separate sources require an identity alignment covering both. Equal field names alone cannot establish a shared namespace. The engine checks selected common dimensions including currency, unit, mode and window. Each side accepts at most 2,048 rows. Incomplete coverage markers, omitted rows, an unresolved filter, an invalid key or an empty table without declared completeness withhold the count. Output indices refer to the original zero-based rows. The `omitted` count reports summaries beyond the eight shown. These omissions never change the computed count.

## Control collection and review priority

A step can use `"when": {"id":"stripe/dispute_portfolio_review","check":1,"outcome":"not_observed"}` to run only if the referenced ordinary check failed and that source's guards passed. Use `observed` for the positive branch. Cycles and invalid references fail before on-demand collection. An unmet condition appears in `blocked`, withholding a conclusion and any ranking. Only [demand collection](1.4.md) can skip provider reads on that branch.

Supply up to four sets and six named hypotheses, each with one to four supporting references and optionally one to four opposing references. References use set names or a source ID and zero-based check index. A guard cannot serve as a signal. Repeating the same reference within one hypothesis is invalid.

A hypothesis reports `supported`, `opposed`, `mixed`, `no_signal` or `inconclusive` and lists the evidence in each role. Only unopposed hypotheses with positive evidence receive a rank. Rank is one plus the number of eligible alternatives with a greater fraction of observed supporting checks. Equal fractions tie. Incomplete evidence, failed prerequisites and mismatched scope suppress all ranks. Hypotheses never change the underlying decision. The ordering is a review aid and carries no statistical probability or causal claim.
