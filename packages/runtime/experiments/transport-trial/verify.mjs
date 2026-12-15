import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
export function verify(){
  for(const [path,pin] of Object.entries(JSON.parse(readFileSync('freeze.json'))))
    assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),pin,path)
}
