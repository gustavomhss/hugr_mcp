import {build} from 'esbuild'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {existsSync,symlinkSync} from 'node:fs'
const here=fileURLToPath(new URL('.',import.meta.url))
export async function bundle(root,arm,edition){
  const phase=edition==='transfer'?'change':edition
  const owner=arm.replace(/^t/,'')
  const base=join(here,'submissions',phase,owner,owner.startsWith('h')?'integration':'adapter')
  const inputs=['.ts','.mjs'].map(ext=>base+ext).filter(existsSync)
  if(inputs.length!==1)throw Error('expected one entry point')
  const deps=join(root,'node_modules')
  if(!existsSync(deps))symlinkSync(join(here,'../../node_modules'),deps,'dir')
  await build({entryPoints:inputs,outfile:join(root,arm+'.mjs'),bundle:true,platform:'node',
    format:'esm',target:'node22',packages:'external',plugins:[{name:'sdk',setup(b){
      b.onResolve({filter:/^\.\/sdk\.(ts|js)$/},()=>({path:join(here,'../hybrid/sdk.ts')}))
    }}]})
}
