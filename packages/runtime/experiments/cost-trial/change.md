# Observatory exchange • Second edition

Apply the following replacements to the first edition. General rules and example values still apply. The four feeds omitted here retain their original profiles and formats. Retired profile IDs are no longer issued.

## git_show

**Rights.** The publisher exchanged the meanings of the two existing profiles without a format change. slate-31 now carries full rights history by publication. slate-87 now timestamps ingestion. Milliseconds and numeric codes 41, 57, 62 remain in force.

```json
{"edition":{"owner":"OBS-35","tree":"cut-f8a"},"format.id":"slate-31","final":true,"grants":[{"deed":["C-82",7],"announced":"1775001600000","ruling":41,"target":{"observer":"ID-6","source":"M-54"},"zone":"CL","span":["1775779200000","1775952000000"]},{"deed":["C-82",8],"announced":"1775174400000","ruling":62}]}
```

## read_text_file

**Credits.** The new book replaces both fund profiles. fund-3L reports opening gross before deductions. fund-5N reports opening net. One credit now equals 20 ticks.

```json
{"header":["cut-f8a","OBS-35"],"book":{"variant":"fund-5N","complete":true,"lines":[{"for.team":"T-45","amount":{"ticks":"240"}},{"for.team":"T-29","amount":{"ticks":"60"}}]}}
```

## open_nodes

**Rights.** The new payload retires arc-C3 and arc-B9. arc-J4 identifies editions in place of masters. arc-H7 carries full rights history by publication with master identifiers. All instants now use microseconds since the Unix epoch. The new ALLOW, DENY, VOID codes are 3, 5, "X".

```json
{"view":{"tag":"arc-H7","graph.id":"cut-f8a","tenant":"OBS-35"},"payload":[true,[{"link":[7,"C-82"],"change":{"code":3,"issued":"1775001600000000"},"scope":{"id":"ID-6","plate":"M-54","territory":"CL"},"window":["1775779200000000","1775952000000000"]},{"link":[8,"C-82"],"change":{"code":"X","issued":"1775174400000000"}}]]}
```

## read_query

**Credits.** The balances report replaces the former share profiles. share-S9 reports opening net by team. share-K6 groups by project identifier instead of team. One credit now equals 10,000 quanta.

```json
{"report.id":"cut-f8a","basis":"share-S9","scope":["OBS-35",true],"body":{"balances":[{"position":["T-45",{"quanta":"120000"}]},{"position":["T-29",{"quanta":"30000"}]}]}}
```
