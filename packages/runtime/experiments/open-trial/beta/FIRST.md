# Initial providers

The example rows map to the canonical examples in SPEC. All canonical constraints also apply after decoding.

## bursts via read_text_file

Profile `rill-41` has the required bursts claims. Profile `rill-42` differs only in `meter` = `rounded` (already rounded runtime).

```json
{"trace":"B1","run":"RUN4#2","at":89,"op":"+","account":"acct/0017","class":"accelerated","ended":80,"duration":"1001ms"}
```

trace → eid, run → job and decimal version separated by one #, at → posted, op + / - → live / void. account is literal acct/ plus tenant. class standard / accelerated → CPU / GPU. ended → end. duration is decimal millis immediately followed by ms. Reject e.g. `"duration":"1001s"`.

## passes via git_show

Profile `cedar-9` has the required passes claims. Profile `cedar-7` differs only in `balance` = `remaining` (capacity after reservations).

```json
{"hash":"P1","grant":{"code":"FLEX","rev":1},"saved":70,"revoked":false,"owner":17,"scope":0,"window":[80,99],"units":6}
```

hash → eid, grant.code → pass, grant.rev → version, saved → posted, boolean revoked true / false → void / live. owner is integer 0–9999 padded on the left with zeros to form tenant. Numeric scope 0 / 1 / 2 → ALL / CPU / GPU. window is exactly [start,stop]. units → credits. Reject e.g. `"revoked":"false"`.
