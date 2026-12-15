# Observatory exchange • First edition

Each export covers one exact organization and one immutable snapshot. The examples use organization OBS-35 and snapshot cut-f8a. The boolean true certifies a complete export. A false flag indicates a partial delivery. Profile IDs are case sensitive. Within a feed both profiles have identical layout, units and codes. Only the stated business meaning differs. Object keys containing a dot are literal names. Array positions are fixed except for the list of records, which may be empty.

Full rights history includes every revision, including denials and voids. A contract and its revision number jointly identify a record. Revisions are nonnegative safe JSON integers. Publication is the instant the revision became public. The validity interval includes its start and excludes its end. A void retracts the contract and carries only its contract, revision, publication and effect. All times use UTC whole seconds. Numeric times are unsigned decimal strings counted from the Unix epoch. ISO times end in .000Z. Effect codes below appear in ALLOW, DENY, VOID order and JSON types matter.

Each rights example shows contract C-82 revision 7, published April 1, 2026, granting ID-6 access to master M-54 in market CL from April 10 until April 12. Revision 8 voids the contract on April 3. All example times are midnight UTC.

Opening net credits belong to the team and form a single pool across all telescopes. An absent team has zero. Each example gives team T-45 twelve credits and T-29 three. Stored amounts are unsigned decimal strings in the stated units. Amounts must convert exactly to nonnegative whole credits within the safe integer range. All unsigned decimal strings use ASCII digits with no leading zeros except zero itself.

## git_show

**Rights.** slate-87 carries full rights history by publication. slate-31 timestamps ingestion instead of publication. All instants use milliseconds. Codes are 41, 57, 62.

```json
{"edition":{"owner":"OBS-35","tree":"cut-f8a"},"format.id":"slate-87","final":true,"grants":[{"deed":["C-82",7],"announced":"1775001600000","ruling":41,"target":{"observer":"ID-6","source":"M-54"},"zone":"CL","span":["1775779200000","1775952000000"]},{"deed":["C-82",8],"announced":"1775174400000","ruling":62}]}
```

**Credits.** mint-85 reports the forecast closing net. mint-53 reports opening net. One credit equals 1,000 units.

```json
{"stamp":["mint-53","cut-f8a","OBS-35"],"ledger":{"sealed":true,"entries":[{"beneficiary":"T-45","balance.mC":"12000"},{"beneficiary":"T-29","balance.mC":"3000"}]}}
```

## read_text_file

**Rights.** survey-X9 timestamps signature instead of publication. survey-X6 carries full rights history by publication. All instants use seconds. Codes are "G", "D", "R".

```json
{"agency":"OBS-35","journal":{"version":"cut-f8a","schema":"survey-X6","closed":true,"assertions":[{"agreement":"C-82","amendment":7,"public.at":"1775001600","action":"G","scope":["M-54","CL","ID-6"],"validity":{"from":"1775779200","until":"1775952000"}},{"agreement":"C-82","amendment":8,"public.at":"1775174400","action":"R"}]}}
```

**Credits.** fund-7T reports opening net. fund-2V reports opening gross before deductions. One unit equals one credit.

```json
{"client.code":"OBS-35","extract":"cut-f8a","policy":"fund-7T","ready":true,"accounts":[{"owner":{"team":"T-45"},"value":"12"},{"owner":{"team":"T-29"},"value":"3"}]}
```

## open_nodes

**Rights.** arc-C3 carries full rights history by publication. arc-B9 substitutes the edition identifier for the master identifier. All instants use ISO UTC. Codes are "+", "-", "!".

```json
{"graph":["OBS-35","cut-f8a"],"kind":"arc-C3","closure":{"complete":true,"nodes":[{"ref":{"key":"C-82","serial":7},"notice":["+","2026-04-01T00:00:00.000Z"],"arc":{"from":"ID-6","to":"M-54","region":"CL"},"opens":"2026-04-10T00:00:00.000Z","shuts":"2026-04-12T00:00:00.000Z"},{"ref":{"key":"C-82","serial":8},"notice":["!","2026-04-03T00:00:00.000Z"]}]}}
```

**Credits.** ring-43 covers only the primary telescope. ring-94 reports opening net across all telescopes. One credit equals eight units.

```json
{"namespace":{"issuer":"OBS-35","freeze":"cut-f8a","view":"ring-94"},"all.nodes":true,"members":[{"node":["96","T-45"]},{"node":["24","T-29"]}]}
```

## read_query

**Rights.** vista-M8 treats the interval end as inclusive. vista-L5 carries full rights history by publication with an exclusive end. All instants use microseconds. Codes are 1, "N", 0.

```json
{"result":{"header":["cut-f8a","vista-L5",true,"OBS-35"],"records":[{"contract.no":"C-82","seq":7,"release":"1775001600000000","flag":1,"who":"ID-6","asset":"M-54","place":"CL","bounds":["1775779200000000","1775952000000000"]},{"contract.no":"C-82","seq":8,"release":"1775174400000000","flag":0}]}}
```

**Credits.** share-P3 reports opening net by team. share-R1 groups by project identifier instead of team. One credit equals 100 units.

```json
{"org":"OBS-35","batch":{"id":"cut-f8a","mode":"share-P3"},"exhausted":true,"result":[{"group_key":"T-45","amount":"1200"},{"group_key":"T-29","amount":"300"}]}
```
