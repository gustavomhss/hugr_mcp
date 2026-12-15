import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const read = id => JSON.parse(readFileSync(new URL(id,import.meta.url),'utf8'))
const sizes = read('sizes.json')
// The frozen setter emits successes first for both tasks. Pin the boundaries
// explicitly to keep validation and fault cases out of the decision totals.
const tasks = {
  one:{total:42, reports:9, last:'dense ledger', next:'wrong scope'},
  two:{total:40, reports:12, last:'overlaps 2', next:'highest conflict'}
}
for (const arm of ['direct','modular']) {
  const rows = read('receipts/'+arm+'.json')
  for (const [task,{total,reports,last,next}] of Object.entries(tasks)) {
    const group = rows.filter(r=>r.task===task)
    assert.equal(group.length,total)
    assert.equal(group[0].name,'tool contract')
    assert.equal(group[reports].name,last)
    assert.equal(group[reports+1].name,next)
    const score = cases => cases.filter(c=>c.ok).length+'/'+cases.length
    console.log(arm, task, {
      contract:group[0].ok, reports:score(group.slice(1,reports+1)),
      faults:score(group.slice(reports+1)), total:score(group),
      requests:group.reduce((n,r)=>n+(r.requests??0),0),
      ...sizes['submissions/'+arm+'/'+task+'.mjs']
    })
  }
}
