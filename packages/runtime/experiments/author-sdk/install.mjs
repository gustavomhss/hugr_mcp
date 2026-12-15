import {control} from './control.mjs'
import {execFileSync} from 'node:child_process'
import {copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const repo = fileURLToPath(new URL('.', import.meta.url))
const root = resolve(process.argv[2])
const npm = (cwd, ...args) => execFileSync('npm', [...args, '--ignore-scripts', '--no-fund', '--no-audit'], {cwd, stdio:'inherit'})
const sdk = join(root,'sdk')
execFileSync(process.execPath, [join(repo,'pack.mjs'),sdk], {stdio:'inherit'})
const adapter = join(root,'control')
control(adapter)
for (const arm of ['direct','hugr','helper']) {
  const location = join(root,arm)
  mkdirSync(location)
  // Install locked production dependencies into a fresh root. No links back
  // to the workspace. Install the packed submission and local preview offline.
  for (const f of ['package.json','package-lock.json']) copyFileSync(join(repo,'consumer',f),join(location,f))
  npm(location, 'ci','--omit=dev')
  const dir = join(root,arm+'-source')
  mkdirSync(dir)
  const {dependencies} = JSON.parse(readFileSync(join(location,'package.json')))
  const extra = []
  if (arm==='hugr') {
    delete dependencies['@modelcontextprotocol/sdk']
    dependencies['@hugr/author-preview']='0.0.0-trial'
    extra.push(join(sdk,'hugr-author-preview-0.0.0-trial.tgz'))
  }
  writeFileSync(join(dir,'package.json'),JSON.stringify({name:'sample-servers',version:'1.0.0',private:true,type:'module',dependencies}))
  const files = ['small.mjs','fleet.mjs']
  if (arm==='helper') files.push('pages.mjs')
  const source = arm==='helper' ? adapter : join(repo,'submissions',arm)
  for (const file of files) copyFileSync(join(source,file),join(dir,file))
  npm(dir, 'pack','--silent')
  npm(location,'install','--offline','--no-save',join(dir,'sample-servers-1.0.0.tgz'),...extra)
  npm(location,'ls','--omit=dev','@modelcontextprotocol/sdk','zod','sample-servers','--depth=1')
}
