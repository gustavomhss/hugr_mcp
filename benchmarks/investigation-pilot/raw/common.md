Write one reusable synchronous JavaScript function expression (plain JS for QuickJS, standard built-ins only, no imports or async). It receives the entire merchant fleet and policy. Keep each merchant isolated even when every provider ID repeats. Derive the whole report yourself. No data, tests or results are available in advance. The same artifact must work on fresh data, changed policy values and provider substitutions. Use no hardcoded answers.

Policy fields are jumpBp, slowMs, minLoss, threshold. Two equal contiguous UTC windows [start,split), [split,end) per merchant. Track merchants for review when all hold together:
* At least one successful deployment in the second window.
* Second nearest-rank p95 minus first p95 strictly exceeds slowMs.
* Failure fraction in window two minus that in window one strictly exceeds jumpBp basis points (10000 bp = 1). Compare without rounding. Counts are integers.
* First verified posted BRL centavos minus second verified posted centavos (loss) is at least minLoss.

All four sources required. Unknown overrides a nonmatch. Isolate each incomplete, conflicting, wrong-scope or unverified merchant as unknown. Return exactly {review,unknown,total,decision}. Both lists are ascending ASCII arrays of merchant scope strings without duplicates. Total is the sum of loss once per reviewed merchant. Decision is "hold" when total >= threshold, otherwise "investigate" if any unknown, else "clear".
