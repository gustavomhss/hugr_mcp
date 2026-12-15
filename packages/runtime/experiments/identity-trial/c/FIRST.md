# Edition 0

Use the common envelope. Each first profile below has exactly the role claims in SPEC.md. Its alternative differs only by the stated replacement.

## meters via read_text_file

`quay-log-v3` is equivalent. `pier-log-v3` has `interval="end"`.

Raw row example in field order:

```json
{"refs":["read17","slip4"],"point":{"grid":"Pier","port":"S2"},"minutes":[120,139],"flag":"A","energy":"82 Wh"}
```

Refs are [event,audit]. Minutes are [start,posted]. Flag A/E/V maps respectively to actual/estimate/void. Energy is a decimal amount, one ASCII space and canonical unit. Decimal here and below means 0 or ASCII digits with no leading zero. Reject e.g. `"82.0 Wh"`.

## offers via git_show

`auction-book-2` is equivalent. `auction-book-4` has `quota="day"`.

```json
["bid34","folio2",["S2","Pier","summer"],139,true,[100,160],{"micros":37,"per":"MWh","limit":83000}]
```

In order, event, audit, [port,grid,plan], posted, live boolean (false means withdrawn), [from,to], and terms. Micros, per and limit give rate, basis and cap. Reject a numeric 1 as a live boolean.
