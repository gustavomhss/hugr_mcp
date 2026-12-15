// Explicitly build a trusted local integration. Never import executable
// paths from the published JSON or a server descriptor.
import {build} from 'esbuild'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import {prepare} from './runtime.mjs'
import {sha} from '../portable/contract.mjs'
const [file,dest]=process.argv.slice(2)
if(!file||!dest)throw Error('Pass a trusted author entry point and a new directory')
const out=resolve(dest)
const sdk=fileURLToPath(new URL('./sdk.ts',import.meta.url))
const built=await build({entryPoints:[resolve(file)],bundle:true,platform:'node',format:'esm',
  target:'node22',write:false,plugins:[{name:'local-sdk',setup(b){
    b.onResolve({filter:/^\.\/sdk\.(ts|js)$/},()=>({path:sdk}))
  }}]})
mkdirSync(out,{mode:0o700})
const fileName=join(out,'integration.mjs')
writeFileSync(fileName,built.outputFiles[0].contents,{flag:'wx'})
const {integration:{manifest,transforms}}=await import(pathToFileURL(fileName))
const pins={manifestSha256:sha(manifest),moduleSha256:sha(readFileSync(fileName))}
const {profiles}=prepare(manifest,pins,transforms)
writeFileSync(join(out,'manifest.json'),manifest,{flag:'wx'})
writeFileSync(join(out,'pins.json'),JSON.stringify(pins,null,2)+'\n',{flag:'wx'})
console.log(JSON.stringify({profiles:profiles.size,transforms:Object.keys(transforms),...pins}))
