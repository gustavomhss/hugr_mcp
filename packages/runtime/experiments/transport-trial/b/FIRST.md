# Original provider mappings

For each role the equivalent profile comes first. The second profile has the
stated single replacement to the role claims in SPEC. Examples are raw rows.
All fields are mandatory. Objects and arrays have exactly the illustrated
shape. Preserve identifiers literally. Numbers below are integers. A time in
milliseconds must be nonnegative and divisible by 1000, then divide by 1000.
Money in dollars is a string of unsigned decimal digits, no leading zeros
except a lone integer zero, a dot and exactly two fractional digits. Convert
to cents exactly. Enforce all canonical limits.

## charges · read_text_file

`store/captures-v3` and `store/original-v3` (fee = "gross_bps").

```json
{"event":"CG","merchant":{"code":"Zoo","sale":"A-01"},"ticket":"q9","route":"east","paidMs":245000,"dollars":"14.07","rate":125}
```

Map event to id, merchant.code to shop, merchant.sale to order, ticket to
receipt, route to lane, paidMs to paid, dollars to gross and rate to bps.
Reject dollars "14.7".

## returns · git_show

`review/posted-v1` and `review/opened-v1` (clock = "opened").

```json
["RV","SIG",["Zoo","A-01","refund"],3,250,2,-410]
```

Positions are id, trace, [shop,order,claim], rev, posted in seconds, state
code (1 WAIT, 2 ALLOW, 3 DROP), and nonpositive ledger cents. Negate
ledger cents for amount in every state. Reject state code "2".

## batches · open_nodes

`bank/room-v2` and `bank/sales-v2` (capacity = "gross_cents").

```json
{"node":"BX","edge":["Zoo","east"],"transfer":"ack1","second":260,"mode":"RUN","room":"23.00"}
```

node is id, edge is [shop,lane], transfer is wire, second is close,
mode is RUN for live true or VOID for false. room in dollars gives cap.
Reject mode true.
