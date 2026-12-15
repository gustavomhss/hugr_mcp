# First edition

Use the envelope and all validation rules in SPEC.md. In each pair the first profile has the exact required claims. The second changes only the stated claim. Examples show one raw row each.

## results via read_text_file

`arena-ledger` and `arena-board` (changes history to "latest_only").

```json
{"ref":["E7","R2"],"match":{"pool":"lake","code":"q4","version":2},"postedMs":37000,"sides":[["fox",8],["eel",3]],"official":true}
```

Ref is [event,receipt]. Match gives series, game and rev respectively. PostedMs is posted multiplied by 1000, requiring an exact whole second. Sides are [home,h] then [away,a]. Official is boolean true for final, false for void. Reject numeric 1 for true.

## permits via git_show

`club-register` and `club-renewals` (changes window to "closed").

```json
{"ticket":"L4","audit":"U8","holder":["eel","lake"],"change":"v12","issued":42,"span":{"from":30,"until":80},"flag":"Y"}
```

Ticket is event, audit receipt, holder [team,series]. Change is lowercase v followed by rev as unsigned decimal ASCII without leading zeros. Issued is posted. Span gives start and end. Flag "Y" means allow and "N" bar. Reject "v012" for change.
