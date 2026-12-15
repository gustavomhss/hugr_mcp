# Replacement providers

Same SPEC envelope and business rules. Each equivalent profile carries precisely its role's SPEC claims. Each near miss changes only the claim shown.

## parties via open_nodes

Equivalent `relief-archive`. Near miss `relief-heads` has `history="latest"`.

```json
{"node":"EX7","stamp":{"audit":"JK9","at":"0800","version":2},"agent":"C","pnr":"007","class":2,"group":2,"stop":0,"origin":["MEL","0900"],"destination":["IVY","1200"],"funds":[10,5]}
```

node → event, stamp contains audit, at → posted and version → rev. agent → agency, pnr → ref, class → rank, group → size. stop integer 0/1 → WAIT/VOID (reject false). origin and destination are [from,ready] and [to,by]. Clocks are strings HHMM (00–23 and 00–59, two digits each). funds holds [whole currency units 0–9999, minor cents 0–99], budget = 100 × whole + minor.

## trains via read_query

Equivalent `ops-ledger`. Near miss `ops-patterns` has `service="multiple_stops"`.

```json
{"event":"RX4","source":["AX","08"],"receipt":"JT8","edition":3,"seen":[8,1],"code":"S","stations":["MEL","IVY"],"leaves":[9,10],"duration":5400,"free":"012","price":190}
```

event unchanged, source → [rail,run], receipt → audit, edition → rev, seen → posted, code "S"/"X" → RUN/OFF. stations → [from,to], leaves → depart. Both clocks are [hour 0–23, minute 0–59]. duration is positive integer seconds divisible by 60. arrive = depart + duration/60, no rollover. free → seats as exactly three ASCII decimal digits stored as a string (reject "12"). price → cents unchanged.
