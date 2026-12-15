import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {readFileSync,writeFileSync} from 'node:fs'
import {root,seed} from '../real-trial/backend.mjs'
import {build,hash} from './suite.mjs'
const edition=process.argv[3]
const {raw,entries,trials}=build(edition)
execFileSync(process.execPath,[fileURLToPath(new URL('../swap-trial/stage.mjs',import.meta.url)),root,'build'])
seed(entries)
const save=(f,data)=>writeFileSync(join(root,f),JSON.stringify(data),{flag:'wx'})
const sources=JSON.parse(readFileSync(join(root,'index.json')))
save('operator.json',{manifestSha256:hash(raw),sources})
save('fixed.json',trials.map(({input,snapshot,items,left})=>({input,snapshot,items,left})))
console.log(edition,hash(raw),trials.length,'cases',entries.length,'sources')
