# Reviewing Action text across two documents

Two versions can list the same terms while grouping them differently. Suppose one version has two single-term statements with the same Effect. Combining them into one statement keeps both terms. A reviewer still has two original statement positions and one new position to compare.

In [aws_iam_compare_action_clauses](../packages/runtime/providers/tasks/aws-metrics.md), `findings.answer.clauseReview` compares the supported Effect and Action text from the two existing reads. Earlier recordings can omit this field. The [synthetic tests](../packages/runtime/providers/tasks/clause-review.test.mjs) include reordered copies, regrouping and incomplete documents.

Each term pairs the Effect with one case-folded Action string. Wildcards remain text. Comparison includes supported terms outside the concrete action catalog without listing them. Statement order and order within Action arrays are ignored. Repetitions are retained.

| `difference` | What to inspect |
| --- | --- |
| `terms` | Distinct term pairs appeared or disappeared. Check `addedTerms` and `removedTerms`. |
| `copies` | The distinct terms stayed the same but their occurrence counts changed. |
| `regrouped` | Occurrence counts stayed the same but the terms were grouped into different statements. |
| `same` | The supported statement projections pair exactly. |
| `no_supported_rows` | Both versions lack comparable statements. |

`extraCopies` and `fewerCopies` count changes in repetitions beyond the first occurrence of each term, including when a term appears or disappears. Two copies of a new term contribute one added term and one extra copy.

`unmatchedBefore` and `unmatchedAfter` give one-based source positions after pairing equal statements in source order. Equivalent copies are interchangeable. These positions are one possible reconciliation. With reordering free and each statement insertion, deletion or replacement costing one, `minimumEdits` is the larger unmatched count. Each replacement pairs one unmatched position on each side. In the example above, one replacement and one deletion suffice. This describes the documents only. No edits run.

Check each version's `skipped` positions for incomplete coverage. Resources, conditions, principals and other context are outside the comparison, including when `ignoredContext` is empty. Equality says nothing about effective permissions or full document equivalence.
