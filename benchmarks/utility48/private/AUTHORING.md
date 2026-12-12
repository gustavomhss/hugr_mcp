# Utility48 fixture and oracle authorship

These seven synthetic operator tasks were authored against main
`613e82816b7db87e6eec9dc2fb06b137d07539e0`. The author read repository rules,
the qualification workflow and the public input contracts/MIGRATION documents
for the three selected tools. The author did **not** read analyzer function
bodies, existing analyzer test expectations or new analyzer output when
constructing the sources and expected answers. No selected snapshot was run
while authoring these files.

`private` means withheld from consumer sessions during the comparison. It does
not mean secret project data: all records are synthetic and the oracles are
committed for later review and reproduction. Each answer is justified by the
source records in `oracles.json`, rather than copied from a tool result.

## Case selection

| Case | Operator work | Distinction exercised |
| --- | --- | --- |
| payments-complete | Aggregate disjoint counts and prioritize follow-up | Highest failure rate differs from highest failure count; pending, unknown and empty remain distinct. |
| payments-unresolved | Decide whether a failure percentage can be reported | No resolved denominator; partial selection and known empty cohort remain visible. |
| dependencies-complete | Identify an observed dependency review set | Direction, diamond deduplication, self-loop and disconnected cycle. |
| dependencies-partial | Use known paths while identifying evidence gaps | Known paths survive partial evidence; empty complete, partial and unavailable lists differ. |
| routes-complete | Compare intended configuration with point observations | Project/route identity, exact method sets, unrequested criterion and explicit absence. |
| routes-unresolved | Determine what can be concluded from unresolved observations | Known matching fields, wrong project, omitted point lookup and unused observation. |
| raw-control | Read one configured method set and destination | One source read directly answers the question; composite invocation is optional. |

The cases cover three different operations: arithmetic over selected aggregates,
graph traversal and exact identity/configuration comparison. They do not sample
all 108 tools or all realistic workloads. They are deliberately small enough for
manual independent verification and may favor the conventional arm. An
unfavorable result must remain in the report.

## Equivalent source work

The public files contain source-shaped records, supplied alias dictionaries,
completeness declarations and pages. They do not contain ready-to-call snapshot
arguments or expected answers. Both arms obtain the same raw pages. A consumer
that chooses a snapshot must translate field names, anonymous references,
explicit null/unknown/not-requested states and collection metadata itself.
That submitted input and the extra tool call belong in its measured work.

Metadata states what each synthetic observation means. It does not claim these
files are literal responses from a live provider API. No provider credentials,
network collection, real customer data or operational mutation are involved.

## Objective answer scoring

Both arms receive the same public answer schema and ordering/rounding rules.
Each rubric totals 100 points. An item receives its listed points only when all
named fields equal the independently expected JSON values. The oracles record
critical semantic errors separately from that numerical score.

The answer schemas were checked as valid JSON Schemas and all seven independent
expected answers validate against them. This checks answer format only; it is
not analyzer execution or utility evidence. The independent reviewer must still
check the source arithmetic and semantics before the comparison is frozen.
