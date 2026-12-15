# Replacement provider mappings

Same contract, roles and allocation. The first profile for each role is
equivalent. The second replaces just the indicated claim. Examples show
exact mandatory raw shapes. Keep identifiers unchanged. All numbers are
integers. Unsigned integer strings use ASCII digits with no leading zero
unless exactly "0". Millisecond values must be divisible by 1000, then
divide by 1000. Enforce canonical ranges.

## charges · open_nodes

`counter/seller-v2` and `counter/network-v2` (scope = "network_order").

```json
["q9","CG",["east","A-01","Zoo"],245,1407,12500]
```

Positions are receipt, id, [lane,order,shop], paid in seconds, gross cents,
fee parts per million. Last value must be divisible by 100. Divide by 100
for bps. Reject 12501 parts per million.

## returns · read_query

`claims/history-v4` and `claims/latest-v4` (event = "claim_snapshot").

```json
{"ref":"SIG","change":"RV","sale":["A-01","Zoo"],"issue":{"code":"refund","version":"3"},"at":250000,"result":"credit","cents":410}
```

ref is trace, change is id, sale is [order,shop], issue.code is claim,
issue.version is an unsigned integer string for rev, at is posted in
milliseconds. Map result "open" to WAIT, "credit" to ALLOW and "denied"
to DROP. cents is amount. Reject version "03".

## batches · read_text_file

`remit/lane-v1` and `remit/shared-v1` (scope = "seller").

```json
["ack1",260000,"BX",{"channel":"east","seller":"Zoo"},true,"2300"]
```

Positions are wire, close in milliseconds, id, an object giving lane
(channel) and shop (seller), live as a strict boolean, and cap in cents as
an unsigned integer string. Reject live 1.
