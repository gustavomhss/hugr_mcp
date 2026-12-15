# Original adapters

For each role the first profile carries the SPEC claims. The second changes only the indicated claim. Examples are raw rows inside the shared envelope. Map positionally as described. All SPEC constraints apply after decoding. Reject other types and codes even for inactive data.

## orders · read_text_file

`loom9` / `loom6` (due = "latest_start")

`{"receipt":["ra","oa"],"ticket":{"at":11,"key":["NE","007"],"sku":"seal"},"span":[10,40],"urgent":true,"active":1}`

receipt = [ref,event]. ticket contains tick, [site,job] and part. span = [ready,due]. urgent boolean true/false → rush/normal. active numeric 1/0 → live/void. Reject active true.

## routes · git_show

`clay2` / `clay7` (history = "active_only")

`{"change":["rb",12,"ob"],"path":["NE","C","seal"],"cycle":[2,9],"grade":"B"}`

change = [ref,tick,event]. path = [site,model,part]. cycle = [whole minutes, remaining seconds], nonnegative integers with remainder 0..59. Convert to seconds. grade A/B/X → main/alt/off. Reject cycle [1,69].

## slots · open_nodes

`pike5` / `pike3` (speed = "percent_derating")

`{"stamp":{"id":"oc","rev":9,"check":"rc"},"bay":["P","NE","C"],"run":["S",15,20],"factor":1250,"blocked":false}`

stamp supplies event, tick, ref respectively by name. bay = [press,site,model]. run = [slot, open, length in positive whole minutes]. close = open + length. factor is integer per mille divisible by 10. speed = factor / 10. blocked boolean false/true → free/hold. Reject factor 1255.
