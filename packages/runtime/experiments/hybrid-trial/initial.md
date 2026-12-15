# Opening archive exports

Each example shows the literal paths for the organization "O7", snapshot "S5", requested profile (opaque string), completeness flag (boolean true required) and records array. Echoes must match exactly. Each alternate profile uses the same layout with the one coverage difference indicated. Read each row independently and preserve one record per row.

## Rights

Keep all revisions, denials and withdrawals at their exact publication times. The example is contract C2 revision 4, published 2025-01-01 at noon UTC, denying R1 / M3 / BR from January 2 at midnight through January 3 at 18:00 UTC, end excluded. In every rights example the first pair is [contract string, revision integer], the triple is [id, master, market] of strings. The three clocks are publication, inclusive start and exclusive end respectively. VOID omits the triple and both bounds. Object key order is immaterial.

* Forward clocks are [Unix seconds at UTC day start, elapsed microseconds]. Integer actions 2, 3 and 9 mean ALLOW, DENY and VOID respectively.
* Reverse clocks are [Unix seconds at next UTC midnight, milliseconds remaining until that midnight]. Subtract the second component in its stated unit. String actions "P", "N" and "X" mean ALLOW, DENY and VOID respectively.

Each epoch is a nonnegative JSON integer and each offset is an unsigned decimal string. Require whole seconds after 1970 in UTC with .000Z. Reject subsecond values and unknown actions.

## git_show · rights · Forward

Use `c06ed378ae42`. `076cad3f8209` omits denials.

```json
{"book":{"tenant":"O7","cut":"S5","edition":"c06ed378ae42","closed":true,"events":[{"ref":["C2",4],"filed":[1735689600,"43200000000"],"act":3,"target":["R1","M3","BR"],"lo":[1735776000,"0"],"hi":[1735862400,"64800000000"]}]}}
```

## read_text_file · rights · Reverse

Use `dca0b336b697`. `6a091fe26e6e` omits denials.

```json
{"registry":{"group":"O7","asof":"S5","copy":"dca0b336b697","whole":true,"changes":[{"doc":["C2",4],"stamp":[1735776000,"43200000"],"kind":"N","asset":["R1","M3","BR"],"begin":[1735862400,"86400000"],"expire":[1735948800,"21600000"]}]}}
```

## open_nodes · rights · Forward

Use `351947789049`. `34bac7b63df6` omits denials.

```json
{"licence":{"unit":"O7","at":"S5","mode":"351947789049","ready":true,"trail":[{"key":["C2",4],"issue":[1735689600,"43200000000"],"flag":3,"link":["R1","M3","BR"],"first":[1735776000,"0"],"stop":[1735862400,"64800000000"]}]}}
```

## read_query · rights · Reverse

Use `67556f27442d`. `4e4fdc80e9c4` omits denials.

```json
{"audit":{"firm":"O7","point":"S5","basis":"67556f27442d","total":true,"lines":[{"pair":["C2",4],"known":[1735776000,"43200000"],"op":"N","terms":["R1","M3","BR"],"lower":[1735862400,"86400000"],"upper":[1735948800,"21600000"]}]}}
```

## Credits

Each row gives a team string and three unsigned decimal strings. Every example yields 37 credits for T8. Use the opening balance pooled across all telescopes. Missing teams have zero. Compute the exact net before converting to a JSON integer. Reject fractional credits or totals outside 0 through 9007199254740991. All decimal strings throughout these exports contain only digits without leading zeros except "0".

* Additive triples give funding in microcredits plus returns in millicredits minus holds in nanocredits.
* Deductive triples give balance in nanocredits minus charges in microcredits minus reserves in millicredits.

One credit equals 1,000,000,000 nanocredits. A microcredit equals 1,000 nanocredits and a millicredit equals 1,000,000.

## git_show · credits · Additive

Use `716f19e93b6a`. `8d0196af7217` counts only telescope A.

```json
{"cash":{"desk":"O7","seal":"S5","view":"716f19e93b6a","full":true,"balances":[{"owner":"T8","lots":["923456789012345715956502","7083389671234570679","930540178683580249635502000"]}]}}
```

## read_text_file · credits · Deductive

Use `d2ad188365ea`. `d1c9af8fac4a` counts only telescope A.

```json
{"balances":{"office":"O7","freeze":"S5","list":"d2ad188365ea","final":true,"entries":[{"crew":"T8","stack":["930540178683580323635502000","923456789012345715956502","7083389671234570679"]}]}}
```

## open_nodes · credits · Additive

Use `8db763517c82`. `44d231a78a53` counts only telescope A.

```json
{"fund":{"branch":"O7","mark":"S5","scope":"8db763517c82","done":true,"items":[{"cell":"T8","parts":["923456789012345715956502","7083389671234570679","930540178683580249635502000"]}]}}
```

## read_query · credits · Deductive

Use `a23315a3f3cf`. `2963eb07f006` counts only telescope A.

```json
{"reserve":{"company":"O7","epoch":"S5","model":"a23315a3f3cf","entire":true,"postings":[{"costCenter":"T8","buckets":["930540178683580323635502000","923456789012345715956502","7083389671234570679"]}]}}
```
