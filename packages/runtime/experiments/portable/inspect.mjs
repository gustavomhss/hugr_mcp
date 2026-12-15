import {readFileSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {compile,requirements,sha} from './contract.mjs'

if(process.argv.length!==3)throw Error('Pass a local semantic manifest JSON file')
const text=readFileSync(process.argv[2],'utf8')
const profiles=[...compile(text).values()].map(({id,tool,role,claims})=>({
  id,tool,role,claimsMatch:same(claims,requirements[role])
}))
console.log(JSON.stringify({sha256:sha(text),profiles},null,2))
