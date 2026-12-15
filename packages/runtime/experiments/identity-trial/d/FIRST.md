# Initial providers

Use the SPEC envelope. Below each equivalent profile carries exactly the corresponding SPEC claims. Its near miss changes only the stated claim.

## parties via read_text_file

Equivalent `desk-manifest`. Near miss `desk-coupons` has `budget="per_passenger"`.

Raw row example

```json
{"id":"EX7","journal":"JK9","booking":["C","007",2],"logged":28800,"flag":"open","priority":2,"travellers":2,"route":"MEL>IVY","window":[32400,43200],"limit":"10.05"}
```

id → event, journal → audit, booking → [agency,ref,rev], logged → posted, flag "open"/"withdrawn" → WAIT/VOID, priority → rank, travellers → size. route is precisely from then ">" then to. window holds [ready,by]. All clocks are integer seconds from midnight divisible by 60. limit → budget in cents using decimal currency text, exactly 1–4 whole digits (no leading zeros except 0 itself), period and two fractional digits. Reject e.g. "10.5".

## trains via git_show

Equivalent `dispatch-spare`. Near miss `dispatch-stock` has `seats="installed"`.

```json
{"log":["RX4",3,"JT8"],"line":"AX","service":"08","published":"08:01","enabled":true,"start":["MEL","09:10"],"end":["IVY","10:40"],"vacancies":12,"mills":1900}
```

log → [event,rev,audit], line → rail, service → run, published → posted, enabled true/false → RUN/OFF. start and end hold [from,depart] and [to,arrive]. All clocks are strings HH:MM (00–23 and 00–59, two digits each). vacancies → seats. mills is integer thousandths of currency, divisible by 10, yielding cents by division by 10. Reject e.g. 1901.
