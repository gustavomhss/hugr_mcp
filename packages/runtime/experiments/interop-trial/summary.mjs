import {readFileSync} from 'node:fs'
const read=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)))
const sizes=read('receipts/sizes.json')
function stats(rows) {
  return {pass:rows.filter(r=>r.ok).length,total:rows.length,reads:rows.reduce((n,r)=>n+r.reads,0)}
}
for(const arm of ['direct','via']) {
  const rows=read('receipts/'+arm+'.json')
  console.log(arm,{...stats(rows),...sizes[arm]})
  for (const key of ['task','deployment','kind']) {
    for (const id of new Set(rows.map(r=>r[key]))) console.log(key,id,stats(rows.filter(r=>r[key]===id)))
  }
  for(const row of rows.filter(r=>!r.ok)) console.log(row)
}
