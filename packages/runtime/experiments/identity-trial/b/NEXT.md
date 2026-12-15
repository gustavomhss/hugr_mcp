# Second edition

Only mappings change. Use SPEC.md throughout. Each pair lists the equivalent profile then a near miss with the single indicated claim replacement.

## results via open_nodes

`score-nodes` and `score-display` (changes scores to "rounded").

```json
{"node":"E7","ledger":"R2","route":["q4",2,"lake"],"published":37,"visitor":{"club":"eel","units":"3"},"host":{"club":"fox","units":"8"},"kind":10}
```

Node is event, ledger receipt, route [game,rev,series], published posted. Visitor gives away and a, host gives home and h. Units are unsigned decimal ASCII strings without leading zeros except "0". Kind is integer 10 for final or 20 for void. Reject "10" as kind.

## permits via read_query

`license-audit` and `license-intake` (changes clock to "submission").

```json
{"pk":{"pool":"lake","club":"eel","seq":12},"trace":["U8","L4"],"times":[42000,30000,80000],"blocked":false}
```

Pk gives series, team and rev respectively. Trace is [receipt,event]. Times are [posted,start,end] each multiplied by 1000 and must encode whole seconds. Blocked is boolean true for bar, false for allow. Reject 80001 in the example's last time slot.
