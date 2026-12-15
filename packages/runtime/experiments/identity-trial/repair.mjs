// Post-study author annotations only. Never used to produce a scored run.
import assert from 'node:assert/strict'
import {transform} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const emit=async source=>(await transform(source,{loader:'ts',format:'esm',target:'node22'})).code
for(const [file,roles] of [['h1/feeds.ts',['pools','splits']],['h2/extra.ts',['results','permits']]]){
  const path=join(process.argv[2],file)
  const original=readFileSync(path,'utf8')
  let n=0
  const typed=original.replaceAll('(raw: unknown) =>',()=>
    '(raw: unknown): z.input<typeof contract.sources.'+roles[n++]+'.row> =>')
  assert.equal(n,2)
  assert.equal(await emit(typed),await emit(original))
  writeFileSync(path,typed)
}
