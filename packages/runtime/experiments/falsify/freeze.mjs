import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
for(const [p,hash] of Object.entries(JSON.parse(readFileSync('freeze.json'))))
  assert.equal(createHash('sha256').update(readFileSync(p)).digest('hex'),hash,p)
