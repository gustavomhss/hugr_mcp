# Edition 1

Same envelope, claims and settlement. Each first profile has exactly the role claims in SPEC.md. Its alternative differs only by the stated replacement.

## meters via open_nodes

`relay-node-v8` is equivalent. `grid-node-v8` has `clock="device"`.

```json
{"key":"read17","receipt":{"at":139,"id":"slip4"},"link":["S2","Pier"],"quarter":8,"quality":2,"reading":[1,82]}
```

Key is event. Receipt at and id are posted and audit. Link is [port,grid]. Multiply quarter by 15 to get start. Numeric quality 2/1/0 maps respectively to actual/estimate/void. Reading is [unit code,amount], with numeric 0 for mWh and 1 for Wh. Reject quoted quality such as `"2"`.

## offers via read_query

`tender-view-1` is equivalent. `tender-view-5` has `history="current"`.

```json
{"ref":"folio2","rev":"bid34","net":"Pier","tap":"S2","name":"summer","received":139,"status":"OPEN","begin":100,"duration":60,"price":["mega","37"],"budget":83000}
```

Ref, rev, net, tap, name, received are audit, event, grid, port, plan, posted. Status OPEN/CLOSED maps to live/withdrawn. Begin is from. Add duration in minutes for to. Budget is cap. Price is [basis code,rate string], kilo/mega for kWh/MWh. Rate string is 0 or ASCII digits with no leading zero. Reject `["mega",37]` with a numeric rate.
