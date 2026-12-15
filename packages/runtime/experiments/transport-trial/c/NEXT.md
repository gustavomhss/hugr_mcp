# Replacement adapters

Use unchanged SPEC rules and envelope. First profile per pair has the required claims. Second differs only as shown. Examples are raw rows. Decimal strings below use only ASCII digits with no sign, spaces or leading zeros except "0" itself. Validate every decoded row against SPEC.

## orders · open_nodes

`maple3` / `maple7` (history = "live_only")

`{"log":["qa",14,"ca"],"work":["cup","006","N"],"bounds":{"from":120,"through":2400},"class":"R+","released":true}`

log = [event,tick,ref]. work = [part,job,site]. bounds give ready and due in integer seconds divisible by 60. class R+/R → rush/normal. released boolean true/false → live/void. Reject through 2401.

## routes · read_query

`tide8` / `tide1` (duration = "elapsed_seconds")

`{"row":"qb","trace":["cb","15"],"match":{"tool":"Z","item":"cup","works":"N"},"ms":61000,"rank":2}`

row is event. trace = [ref,tick as decimal string]. match.tool, item, works give model, part, site. ms is integer milliseconds divisible by 1000. rank numeric 1/2/0 → main/alt/off. Reject rank "2".

## slots · read_text_file

`stone4` / `stone9` (scope = "global_press_slot")

`{"key":["N","s1","X"],"event":["cc","qc"],"rev":5,"period":[40,2],"config":{"family":"Z","percent":"95","availability":"Y"}}`

key = [site,slot,press]. event = [ref,event]. rev gives tick. period = [close,open] in minutes. config supplies model, speed as decimal string and state Y/N → free/hold. Reject percent "095".
