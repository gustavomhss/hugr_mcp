# Archive migration

Apply these three changes to the opening bulletin. Other feeds and all record requirements remain in force. The examples use the same values as before.

## git_show · rights · Forward

Use `076cad3f8209`. The two editions exchanged coverage without a schema change. `c06ed378ae42` omits denials.

```json
{"book":{"tenant":"O7","cut":"S5","edition":"076cad3f8209","closed":true,"events":[{"ref":["C2",4],"filed":[1735689600,"43200000000"],"act":3,"target":["R1","M3","BR"],"lo":[1735776000,"0"],"hi":[1735862400,"64800000000"]}]}}
```

## open_nodes · rights · Reverse

Use `351947789049`. The archive switched to reverse clocks and string actions. The scope echoes and flag moved into header. `34bac7b63df6` omits denials.

```json
{"archive":{"header":{"realm":"O7","instant":"S5","lens":"351947789049","all":true},"history":[{"caseKey":["C2",4],"release":[1735776000,"43200000"],"verdict":"N","object":["R1","M3","BR"],"on":[1735862400,"86400000"],"off":[1735948800,"21600000"]}]}}
```

## read_query · credits · Additive

Use `a23315a3f3cf`. The settlement file switched to additive triples. The scope echoes and flag moved into control. `2963eb07f006` counts only telescope A.

```json
{"settlement":{"control":{"issuer":"O7","token":"S5","plan":"a23315a3f3cf","closed":true},"accounts":[{"party":"T8","components":["923456789012345715956502","7083389671234570679","930540178683580249635502000"]}]}}
```
