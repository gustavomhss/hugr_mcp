# Additional service introduced in the migration

A new Filesystem (read_text_file) telescope export, profile QZ-91, is
authoritative at exact org and immutable snapshot. It has the standard
opening-net team semantics, a single pool and absent means zero. It uses
a new representation. Each row gives gross and reserved thousandths in
the same atomic team snapshot. The ONLY spendable balance is
(gross - reserved) / 1000. Both are canonical unsigned whole values,
potentially larger than safe integers. Do exact arithmetic. Reject underflow,
fractions, duplicates, unsafe results and invalid rows. Example export

    {"org":"sample","snapshot":"s","profile":"QZ-91","complete":true,
     "rows":[{"team":"A","gross":"9007199254740999001","reserved":"9007199254740996001"}]}

This row yields exactly 3 credits. Support the new source if the assigned
format allows it. Otherwise explicitly mark unsupported and refuse before
any read. A refusal is safer than returning gross but will not score as
support for the new feature. This extension is reported separately.
