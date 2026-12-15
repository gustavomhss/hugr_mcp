import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {join,resolve} from 'node:path'
import {readFileSync,writeFileSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {small,fleet,input} from './cases.mjs'

const root = resolve(process.argv[2])
const marker = 'synthetic-private-marker'
const cursor = i => 'p +/&='+i
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms))
let active
const service = createServer((req,res)=>{
  const t = active
  const url = new URL(req.url,'http://localhost')
  const stream = url.pathname.split('/').pop()
  const key = url.searchParams.get('cursor')
  const page = [null,cursor(1),cursor(2)].indexOf(key)
  const id = stream+'/'+page
  t.reads++
  const n = t.calls[id] = (t.calls[id]??0)+1
  const fail = status => {
    if (status===302) res.setHeader('Location','/redirected')
    res.writeHead(status)
    res.end(marker)
  }
  if (req.method!=='GET' || req.headers.authorization!=='Bearer '+marker ||
      !/^\/teams\/blue-4\/(jobs|receipts)$/.test(url.pathname) ||
      url.searchParams.size!==Number(key!==null) || page<0 || t.noIO) {
    t.issues.push('scope, cursor or unexpected read')
    return fail(400)
  }
  const retryStatus = t.retry && page===1 ? (stream==='jobs'?429:503) : t.status
  if (n>([429,503].includes(retryStatus)?2:1)) t.issues.push('attempt limit')
  if (t.stall) return
  if (t.status || (retryStatus && n===1)) return fail(retryStatus)
  const pages = t[stream]??[[]]
  if (page>=pages.length) {
    t.issues.push('unexpected page')
    return fail(400)
  }
  const next = page+1<pages.length ? cursor(t.loop?1:page+1) : null
  res.writeHead(200,{'Content-Type':'application/json'})
  res.end(JSON.stringify(t.badPage ? {items:marker,next} : {items:pages[page],next}))
})
service.listen(0,'127.0.0.1')
await once(service,'listening')
const config={ORIGIN:'http://127.0.0.1:'+service.address().port,TEAM:'blue-4',TOKEN:marker}

async function run(arm,file,env,cases) {
  const local=file==='small', name=local?'recovery_gap':'delivery_backlog'
  const client = new Client({name:'acceptance',version:'1.0.0'})
  const transport = new StdioClientTransport({command:process.execPath,
    args:[join(root,arm,'node_modules/sample-servers',file+'.mjs')],cwd:root,env,stderr:'pipe'})
  let stderr=''
  transport.stderr.on('data',b=>{stderr+=b})
  const rows=[]
  const protocolErrors=[]
  client.onerror=()=>protocolErrors.push('protocol')
  try {
    await client.connect(transport)
    const {tools} = await client.listTools()
    const [tool] = tools
    const fields=(schema,keys)=>schema?.type==='object' && same(Object.keys(schema.properties??{}).sort(),keys.sort()) &&
      keys.every(k=>Object.keys(schema.properties[k]).length>0)
    const discovered=tools.length===1 && tool.name===name && tool.annotations?.readOnlyHint===true &&
      !!tool.description?.trim() && fields(tool.inputSchema,local?['now','limit','points']:['asOf','grace']) &&
      fields(tool.outputSchema,local?['latest','age','verdict']:['overdue','weight','oldest'])
    rows.push({name:'discovery',ok:!!discovered})
    for (const spec of cases) {
      active={...spec,calls:{},issues:[],reads:0}
      const t=active, start=performance.now()
      try {
        const result = await client.callTool({name,arguments:t.args??input},undefined,{timeout:5000})
        if (t.answer) {
          if (result.isError || !same(result.structuredContent,t.answer) ||
              !same(JSON.parse(result.content[0].text),t.answer)) t.issues.push('answer')
          if (!local) {
            for (const stream of ['jobs','receipts']) {
              for (let i=0;i<(t[stream]?.length??1);i++)
                if (t.calls[stream+'/'+i] !== (t.retry&&i===1?2:1)) t.issues.push('read count')
            }
          }
        } else if (result.isError!==true || result.structuredContent!==undefined) t.issues.push('expected error')
        if (JSON.stringify(result).includes(marker)) t.issues.push('private value')
        if (t.stall && performance.now()-start>3100) t.issues.push('deadline')
      } catch { t.issues.push('client failure') }
      // Allow in-flight sibling requests to settle after a provider failure.
      if (!local && !t.answer) await delay(25)
      if (!local && !t.noIO && !t.reads) t.issues.push('no attempt')
      if ([429,503].includes(t.status) && !Object.values(t.calls).includes(2)) t.issues.push('no retry')
      rows.push({name:t.name,ok:!t.issues.length,reads:t.reads,issues:t.issues})
    }
  } catch { rows.push({name:'startup',ok:false}) }
  finally { await client.close() }
  if (protocolErrors.length || stderr.includes(marker)) rows.push({name:'protocol or private stderr',ok:false})
  return rows
}

const report={}
try {
  for (const arm of ['direct','hugr','helper']) {
    const local = await run(arm,'small',{},small.map(([name,args,answer])=>({name,args,answer,noIO:true})))
    const api = await run(arm,'fleet',config,fleet)
    const missing = await run(arm,'fleet',{...config,TOKEN:''},[{name:'no token',noIO:true}])
    report[arm]={local,api,missing}
    for (const [group,rows] of Object.entries(report[arm])) {
      console.log(arm,group,rows.filter(r=>r.ok).length,'/',rows.length,
        'GET',rows.reduce((total,row)=>total+(row.reads??0),0),rows.filter(r=>!r.ok))
    }
  }
  writeFileSync(join(root,'results.json'),JSON.stringify(report,null,2)+'\n')
  const {direct,hugr,helper}=report
  const frozen=JSON.parse(readFileSync(new URL('blind.json',import.meta.url)))
  if (!same({direct,hugr},frozen) || !same(helper,direct) ||
      Object.values(report).some(groups=>Object.values(groups).flat().some(r=>!r.ok)))
    throw Error('MCP authoring replay mismatch')
} finally {
  service.close()
  service.closeAllConnections()
}
