# Initial providers

Use the SPEC envelope and claims. Each example is one element of rows. Literal punctuation and case are mandatory. All unchanged values retain canonical types. Each profile in a pair uses the same layout.

## trailers via read_text_file

`yard_total` is equivalent. `yard_goods` changes only mass to "net".

```json
{"ticket":"A1","tag":"L-0012","version":3,"logged":980,"release":"Y","pickup":{"pier":"004","minute":1005},"high":false,"kg":"5500.125","cm":"1080.5"}
```

Map ticket to id, tag to lot (strip literal L-), version to rev, logged to seen, pickup.pier to port and pickup.minute to ready. Release Y/N/X means clear/held/void respectively. High is a boolean, true for tall and false for standard. Kg is kilograms with exactly three fractional digits, cm centimetres with exactly one. Both are unsigned decimal strings with a mandatory point and no redundant leading zeroes. Remove the point to obtain g and mm as integers. Reject e.g. kg "5500.12".

## sailings via git_show

`deck_free` is equivalent. `deck_design` changes only length to "total_lane".

```json
["F1","R0021@004",4,900,1,1050,"H",[10000,250],22500]
```

Fixed tuple in order of id, route, rev, seen, state number, depart, height letter, mass pair, mm. Route is literal R, run, literal @, port. State 1/0/-1 means open/closed/void respectively. Height H/S means tall/standard. Mass is [whole kilograms, residual grams], nonnegative integers with residual <= 999. Convert to g by multiplying kilograms by 1000 and adding residual. Reject e.g. state true.
