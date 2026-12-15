// Reproduce the measured first-pass diagnostics separately from the repaired build.
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const result=spawnSync('sh',['check.sh'],{encoding:'utf8'})
const summarize=text=>text.split('\n').filter(line=>line.includes('error TS'))
  .map(line=>line.replace(/^.*\/([hd][1-4]\/)/,'$1').split(': ')[0]).sort()
const expected=summarize(readFileSync('receipts/strict-original.txt','utf8'))
assert.equal(expected.length,4)
assert.equal(result.status,2,result.stderr+result.stdout)
const observed=summarize(result.stdout)
console.log('Original author type errors',observed)
assert.deepEqual(observed,expected)
