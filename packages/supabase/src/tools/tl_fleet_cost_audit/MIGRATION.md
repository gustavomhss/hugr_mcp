# Fleet cost audit — offline normalized gross-charge review scope

The original live handler and regression tests remain unchanged. Failed add-on observations are not evidence of zero add-ons. Organization labels and project status do not establish idleness, waste or pause eligibility.

The candidate `supabase_project_charge_review_snapshot` accepts up to 24 unique selected non-sensitive project aliases, a single explicitly supplied billing interval and common currency/minor-unit basis, and nonnegative normalized gross charges before credits and refunds. Complete and partial observations have a numeric observed gross amount; unavailable observations have null amounts. An optional observed add-on amount must be a subset of the same observed gross, never an additional charge. Optional budgets must use the same period, currency and gross-charge basis. The operator attests comparable observations, source completeness and normalization.

Complete charge/budget pairs produce signed differences and the exact above-budget fraction among comparable selected projects. Partial gross amounts are lower bounds; an observed partial amount above budget is retained separately, not admitted to the complete-pair denominator. Missing budget or charge is not zero. Totals describe observed selected amounts, with exact selected gross only when every selected charge is complete. A partial selection is not a fleet total. No comparable complete pair yields an explicit insufficient-evidence result.

No billing API, price lookup, FX, net invoice, credit/refund accounting, savings estimate, idle or pause classification, resource discovery, credentials, file access or mutation. This is an offline charge review, not qualification of the live fleet audit.

Only this offline implementation is proposed for qualification; publication requires full production CLI and clean standalone installation CI. See [acceptance evidence](../../../../../evidence/supabase/project_charge_review_snapshot.md). The live handler remains unregistered.
