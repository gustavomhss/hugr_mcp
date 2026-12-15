// Offline reproduction kit, including the original app and unedited model outputs.
import {execFileSync} from 'node:child_process'
import {mkdirSync,copyFileSync,writeFileSync,readFileSync,readdirSync,existsSync} from 'node:fs'
import {resolve,join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
const base=fileURLToPath(new URL('.',import.meta.url))
const dest=resolve(process.argv[2])
const files=(dir,rel,names)=>{
  mkdirSync(join(dest,rel),{recursive:true})
  for(const f of names) copyFileSync(join(base,dir,f),join(dest,rel,f))
}
files('../swap','gateway',['propose.md','review.md','semantic.md','protocol.md'])
files('setter','setter',['suite.mjs','data.mjs'])
files('receipts','receipts',['request.json','proposals.json','review-request.json','review.json','decisions.json','outcomes.json','silent.json','silent-setup-error.json'])
files('../interop-trial/submissions/via','app',['solution.mjs'])
files('.','',['grade.mjs','summary.mjs','offline.mjs','README.md'])
files('../../../..','',['LICENSE'])
execFileSync(process.execPath,[join(base,'../interop/build.mjs'),join(dest,'app')])
const info=await build({absWorkingDir:base,entryPoints:{'gateway/bind':'../swap/bind.mjs',
  'gateway/facade':'../swap/facade.mjs','setter/provider':'setter/provider.mjs'},
  platform:'node',target:'node22',format:'esm',bundle:true,outdir:dest,outExtension:{'.js':'.mjs'},metafile:true,
  banner:{js:'import {createRequire as __req} from "node:module";const require=__req(import.meta.url);'}})
const notices=new Map()
for(const file of Object.keys(info.metafile.inputs)){
  let d=dirname(resolve(base,file))
  while(d.includes('node_modules/')){
    const f=readdirSync(d).find(v=>/^licen[cs]e([.-].*)?$/i.test(v))
    if(f&&existsSync(join(d,'package.json'))){
      const pkg=JSON.parse(readFileSync(join(d,'package.json')))
      notices.set(pkg.name+' '+pkg.version,readFileSync(join(d,f),'utf8'))
      break
    }
    d=dirname(d)
  }
}
writeFileSync(join(dest,'NOTICES.txt'),[...notices].map(([k,v])=>k+'\n'+v).join('\n\n'))
