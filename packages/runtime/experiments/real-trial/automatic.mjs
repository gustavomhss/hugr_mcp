import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {seed,start,root,here} from './backend.mjs'
import assert from 'node:assert/strict'
const mode=process.argv[3]
if(mode==='discover')seed()
const pool=await start(mode)
try{
  const host=join(root,'hosts.json')
  writeFileSync(host,JSON.stringify([{fixed:{},candidates:pool.servers}]))
  const child=spawn(process.execPath,[join(here,'../swap/bind.mjs'),mode,host,join(root,'auto')],{stdio:'inherit'})
  assert.equal((await once(child,'exit'))[0],0)
  assert.equal(readFileSync(join(root,mode+'.ndjson'),'utf8'),'')
}finally{pool.close()}
