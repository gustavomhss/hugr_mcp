# Marketplace close replay · market/remit@1

Reconstruct one seller payout run from exactly three complete feeds, in order
`charges`, `returns`, `batches`. The run allocates capacity only to the requested
receipts. Organization and snapshot come separately from the host.

## Contract

Input is exactly `{asOf:T,receipts:[S,...]}` with 1–100 distinct receipt codes.
All objects have exactly the listed fields. Tuples have exact lengths. No nulls
except in output. Use JSON safe integers for all numeric fields. S is a
case-sensitive string matching `^[A-Za-z0-9_|:-]{1,40}$` in full, T is a UTC
epoch second 0–9999999999, C is cents 0–9000000000000. All ranges inclusive.
Reject invalid inputs, incomplete feeds, wrong organization, snapshot or
profile, malformed encodings and key collisions before making decisions.
Each feed has envelope `{org,snapshot,profile,complete:true,rows:[...]}` with
the supplied org and snapshot, selected profile ID and possibly empty row
array. Validate even irrelevant and future rows. No foreign key requirement.

Exact role claims (all string values) are

* charges `{"event":"capture","scope":"seller_order","fee":"residual_bps"}`
* returns `{"event":"claim_revision","scope":"seller_order_claim","clock":"posted"}`
* batches `{"event":"close","scope":"seller_lane","capacity":"net_cents"}`

Use the equivalent profiles matching the entire map. A named near miss has
the same layout but changes the one indicated claim and is ineligible.

## Normalization and uniqueness

* charges `{id:S,shop:S,order:S,receipt:S,lane:S,paid:T,gross:C,bps:0..10000}`
  with gross positive. Keys in order are [id], [shop,order], [receipt].
* returns `{id:S,shop:S,order:S,claim:S,rev:1..999999,trace:S,posted:T,state:"WAIT"|"ALLOW"|"DROP",amount:C}`.
  Keys are [id], [shop,order,claim,rev], [trace].
* batches `{id:S,shop:S,lane:S,close:T,wire:S,live:boolean,cap:C}`.
  Keys are [id], [shop,lane,close], [wire].

Within each feed each listed key is independently unique. Compare components
literally, preserving leading zeros and embedded delimiters. IDs are local
to a role. No other uniqueness or row ordering assumptions apply.

## Allocation

Select requested charges by receipt with paid <= asOf. Sweep live batches
with close <= asOf in increasing close order. Simultaneous batches have
disjoint participants. Each starts with its own cap. At each close, attempt
every still unpaid selected charge with identical shop and lane and paid <=
close, in ascending paid order then ascending receipt (ASCII byte order).

For that attempt take all return rows for the exact shop and order posted <=
close, including any posted before payment. Within each claim take the greatest
rev visible, even if a lower revision was posted later. Each revision replaces
the whole claim. Include all winners' IDs, even dropped claims, in evidence.
If any winner is WAIT the attempt is HELD with null net. Otherwise subtract
the sum of ALLOW amounts from gross, flooring the residual at zero. DROP
contributes zero. Fee is residual times bps divided by 10000, rounded to the
nearest cent, ties to even. Use exact arithmetic through all sums and
products. Net is residual minus fee.

A zero net gives ZERO. A positive net greater than remaining capacity gives
FULL. Otherwise mark PAID, deduct net and never reconsider this receipt.
All unsuccessful attempts consume nothing and retry at every subsequent
eligible close, recomputing from scratch. Continue even when capacity hits
zero. Cancelled batches (live false) never count as attempts.

Return exactly `{"decisions":[...]}` in input receipt order. Each decision
is exactly `{receipt,status,charge,batch,returns,net}`. Use the final attempt
with status string above, charge ID, batch ID, winner ID array sorted
ascending ASCII, and net in integer cents or null as specified.
When no selected charge exists use status MISSING and null charge. A
selected charge with no attempt gets UNCLOSED and its charge ID. In both
cases use null batch, empty returns and null net.
