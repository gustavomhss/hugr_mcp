# Initial adapters

Each equivalent profile carries exactly its role's SPEC claims. Each near miss changes only `history` to `"latest_only"` and uses the same row layout.

## pools via read_text_file

Equivalent `press/archive@1`, near miss `press/balance@1`.

```json
{"ref":"e17","journal":"j20","job":["P9","R7"],"version":4,"days":{"posted":76,"used":73},"art":["S3","M8"],"usd":"37.40","void":false}
```

ref → event, journal → trace, job is [press,run], version → rev, days contains posted and used, art is [series,plate]. usd is a string fully matching `(0|[1-9][0-9]*)[.][0-9]{2}`, exact dollars to cents. Boolean void false → LIVE, true → VOID. Reject e.g. usd `"37.4"`.

## splits via git_show

Equivalent `folio/ledger@1`, near miss `folio/current@1`.

```json
{"log":["e6","j31",67,2],"credit":{"plate":"M8","series":"S3","artist":"X"},"inclusive":[60,81],"percent":"25.50%","action":"grant"}
```

log is [event,trace,posted,rev]. credit holds plate, series and artist → payee. inclusive is [start,end−1]. percent is a string fully matching `(0|[1-9][0-9]*)[.][0-9]{2}%`, hundredths of a percent give bps directly. action string grant → ON, revoke → OFF. Reject e.g. percent `"25.5%"`.
