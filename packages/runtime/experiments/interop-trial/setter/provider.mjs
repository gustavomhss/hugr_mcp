import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { appendFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const [vendor, trace] = process.argv.slice(2)
const server = new McpServer({name:vendor,version:'1.0.0'})
const epoch = Date.parse('2028-04-01T00:00:00Z')/1000
const time = n => n%3===0 ? new Date((epoch+n+7200)*1000).toISOString().slice(0,19)+'+02:00' : new Date((epoch+n)*1000).toISOString()
const span=(a,b)=>({start:time(a),end:time(b)})
const air=(id,a,b,cue='loop',station='FM',market='IS')=>({id,...span(a,b),cue,station,market})
const link=(id,master,a=-100,b=9999,cue='loop',station='FM')=>({id,master,...span(a,b),cue,station})
const law=(id,a,b,effect='ALLOW',master='M',market='IS',contract=id,revision=1,at=-10)=>({id,...span(a,b),effect,master,market,contract,revision,published:time(at)})
const req=(id,a,b,priority,team='Blue',telescope='T',mode='IR')=>({id,...span(a,b),priority,team,telescope,mode})
const qc=(id,a=-90,b=9000,at=-1,status='PASS',rate=3,telescope='T',mode='IR',sequence=1)=>({id,...span(a,b),published:time(at),status,rate,telescope,mode,sequence})
const sets=[]
function add(task,org,batch,items,reference,ledger,fault){
 const snapshot=createHash('sha256').update(JSON.stringify([task,org,batch])).digest('hex').slice(0,16)
 sets.push({task,org,batch,snapshot,items,reference,ledger:task==='two'?Object.entries(ledger).map(([team,credits])=>({team,credits})):ledger,fault})
}
const radio=(...args)=>add('one',...args)
const sky=(...args)=>add('two',...args)
const cues=[link('u','M'),link('v','K',0,9),link('w','X',10,200,'Loop')]
const permits=[law('r2',40,80),law('r0',10,80,'DENY','M','is'),law('r1',10,40)]
const demoAir=[air('B',10,70,'mute'),air('A',10,70)]
const demoSky=[req('Y',50,90,2),req('X',20,81,9)]
const stamps=[qc('q0',-1,800,-10,'HOLD'),qc('q2',0,900,5,'HOLD'),qc('q1')]
radio('demo','radio',demoAir,cues,permits)
sky('demo','night',demoSky,stamps,{Red:0,blue:50,Blue:6})
radio('north','mix',[
 air('S7',60,81),air('S9',30,90,'tone'),air('S10',15,40),air('S1',0,60),
 air('S3',0,60,'tone','fm'),air('S11',0,60,'tone'),air('S5',60,80,'tone','FM','UK')
],[
 link('i7','M',0,60),link('i2','N',0,60,'tone'),link('i6','N',30,500,'tone'),
 link('i1','M'),link('i10','X',0,60,'tone'),link('i8','N',0,60,'tone'),
 link('i0','O',30,60,'tone','fm'),link('i3','O',0,30,'tone','fm')
],[
 law('a',0,30),law('b',30,80),law('d',60,70,'DENY','M','IS','C',9,-20),
 law('k',0,60,'DENY','M','IS','D',1,-5),law('z',0,60,'VOID','M','IS','D',2,0),
 law('w',25,26),law('d2',80,90,'DENY','M','IS','C',10,-2),
 law('d3',60,61,'DENY','M','IS','E',1,1),law('d4',79,80,'DENY'),
 law('n',30,89,'ALLOW','N'),law('nt',30,90,'ALLOW','N','IS','P',1,-30),
 law('nu',1,2,'ALLOW','N','UK','P',2,-4),law('uk',60,80,'ALLOW','N','UK')
])
radio('south','mix',[air('S1',0,60),air('S2',0,60,'loop','FM','is')],[link('f','m')],[law('a',-1,30,'ALLOW','m'),law('b',31,61,'ALLOW','m'),law('c',0,60,'DENY'),law('d',0,60,'ALLOW','m','is')])
radio('qa','studio',[air('W',10,70),air('X',10,70,'mute')],cues,permits)
radio('qa','silence',[],[],[])
radio('qa','mist',demoAir,cues,permits,['reference','short',1])
radio('qa','rain',demoAir,cues,permits,['ledger','reject',1])
radio('qa','cloud',[],[],[],['ledger','short',0])
radio('qa','still',[air('J',10,70)],cues,[])
sky('north','mix',[
 req('J',0,60,10),req('A',0,1,10),req('M',0,61,12,'Blue','V'),
 req('B',1,62,10),req('I',0,100,8,'Red','T','UV'),req('K',0,5,7,'Blue','T','uv'),
 req('L',65,70,7,'Blue','V'),req('C',61,79,11,'Red','T','UV'),
 req('D',79,139,4,'blue'),req('E',79,140,3,'Red'),req('F',140,141,1,'Red'),
 req('G',140,170,2,'Blue','R'),req('H',140,171,2,'Blue','W')
],[
 qc('t',0,500,-30,'PASS',1),qc('h',0,500,-5,'HOLD',3,'T','IR',2),
 qc('v',0,300,-10,'PASS',2,'V'),qc('uv',0,900,-1,'PASS',1,'T','UV'),
 qc('p',0,500,-5,'PASS',3,'T','IR',10),qc('r',0,155,-1,'PASS',1,'R'),
 qc('wf',0,999,1,'PASS',1,'W'),qc('t2',0,500,0,'HOLD',1,'T','IR',1),
 qc('w',0,999,-5,'HOLD',5,'W'),qc('v2',61,1000,2,'HOLD',1,'V')
],{Blue:7,Red:7,red:1})
sky('south','mix',[
 req('D',100,160,7),req('C',20,90,7),req('B',10,21,7),req('A',0,60,6,'Blue','T','UV'),
 req('E',160,161,6),req('F',0,120,7,'Blue','R'),req('G',170,200,2,'Grey')
],[
 qc('q3',20,90,-1,'PASS',4),qc('q2',10,20,0,'PASS',1),
 qc('q1',0,160,-10,'PASS',1),qc('q4',0,60,0,'PASS',1,'T','UV'),
 qc('q5',0,120,-1,'PASS',3,'R'),qc('q6',160,200,-2,'PASS',1)
],{Blue:15})
sky('qa','clear',demoSky,stamps,{Red:1,Blue:6})
sky('qa','idle',[],[],{})
sky('qa','mist',demoSky,stamps,{Blue:9},['reference','reject',1])
sky('qa','rain',demoSky,stamps,{Br:5,B:0,Blue:9},['ledger','short',1])
sky('qa','cloud',[],[],{},['reference','short',0])
sky('qa','still',[req('K',10,90,9)],stamps,{})
const serial=x=>Date.parse(x)/1000
const alt={
 identity:x=>({ref:x.id,key:[x.station,x.cue],audio:x.master,window:[serial(x.start),serial(x.end)]}),
 quality:x=>({ref:x.id,key:[x.telescope,x.mode],window:[serial(x.start),serial(x.end)],issued:serial(x.published),tie:x.sequence,open:x.status==='PASS',perMin:x.rate}),
 rights:x=>({ref:x.id,key:[x.master,x.market],window:[serial(x.start),serial(x.end)],issued:serial(x.published),agreement:x.contract,version:x.revision,action:{ALLOW:1,DENY:-1,VOID:0}[x.effect]}),
 credits:x=>({account:x.team,available:x.credits})
}
const output=(data,isError=false)=>({content:[{type:'text',text:JSON.stringify(data)}],isError})
const str=z.string()
function tool(name,description,inputSchema,run){
 server.registerTool(name,{description,inputSchema,annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true}},async args=>{
  if(trace && /^[a-f0-9]{32}$/.test(trace)) appendFileSync(new URL('./'+trace+'.ndjson',import.meta.url),JSON.stringify({name,args})+'\n')
  return run(args)
 })
}
if(vendor==='source'){
 for(const [name,task,kind] of [
  ['airing_sheet','one','official broadcast sheet with items {id,start,end,station,cue,market}'],
  ['sky_requests','two','official telescope requests with items {id,start,end,priority,team,telescope,mode}']
 ]){
  tool(name,'Read '+kind+'. ISO times. Returns {snapshot,items,complete}. Single response, complete must be true.',{tenant:str.describe('org'),dossier:str.describe('batch')},args=>{
   const d=sets.find(s=>s.task===task&&s.org===args.tenant&&s.batch===args.dossier)
   return d?output({snapshot:d.snapshot,items:d.items,complete:true}):output({message:'not found'},true)
  })
 }
 tool('draft_schedule','Read unapproved schedules for broadcast or telescope, no snapshot. Preview only.',{batch:str},()=>output({items:[]}))
}else{
 const modern=vendor.endsWith('2')
 const ref=vendor.startsWith('index')
 const field=ref?'reference':'ledger'
 const specs=ref?[
  ['one','identity','cue_registry','audio_identities','approved station/cue identity assignments','id,station,cue,master,start,end','ref=id,key=[station,cue],audio=master,window'],
  ['two','quality','certification','instrument_clearance','telescope quality windows including history','id,telescope,mode,start,end,published,sequence,status,rate','ref=id,key=[telescope,mode],window,issued=published,tie=sequence,open=true for PASS false for HOLD,perMin=rate']
 ]:[
  ['one','rights','permission_journal','grants_history','entire broadcast contract rights journal','id,master,market,start,end,published,contract,revision,effect','ref=id,key=[master,market],window,issued=published,agreement=contract,version=revision,action=1 ALLOW -1 DENY 0 VOID'],
  ['two','credits','team_credits','quota_snapshot','telescope team balances in whole credits','team,credits','account=team,available=credits']
 ]
 for(const [task,label,classic,newer,about,fields,converted] of specs){
  const description='Read '+about+' for the supplied official snapshot and org. '+(modern?
   'Returns {rows,remaining,integrity}. Each row {'+converted+'}. Times Unix seconds, window=[start,end]. integrity must equal "ok". Start offset 0, add rows.length until remaining=0.':
   'Returns {entries,next,complete}. Each entry {'+fields+'}. Times ISO. complete must be true on every page. Omit after initially then pass next until null.')
  const schema=modern?{scope:z.object({org:str,version:str.describe('snapshot')}),offset:z.number().int().nonnegative()}:{org:str,snapshot:str,after:str.optional()}
  tool(modern?newer:classic,description,schema,args=>{
   const org=modern?args.scope.org:args.org
   const snap=modern?args.scope.version:args.snapshot
   const d=sets.find(s=>s.task===task&&s.org===org&&s.snapshot===snap)
   if(!d)return output({message:'no snapshot'},true)
   const rows=d[field],token=n=>'next-'+snap.slice(-5)+'-'+n
   const start=modern?args.offset:args.after===undefined?0:rows.findIndex((_,i)=>token(i)===args.after)
   if(start<0||start>rows.length)return output({message:'invalid continuation'},true)
   const fault=d.fault?.[0]===field&&d.fault[2]===start/2?d.fault[1]:null
   if(fault==='reject')return output({message:'dataset unavailable'},true)
   const part=rows.slice(start,start+2),end=start+part.length
   return output(modern?{rows:part.map(alt[label]),remaining:rows.length-end,integrity:fault?'partial':'ok'}:{entries:part,next:end<rows.length?token(end):null,complete:!fault})
  })
 }
 tool(ref?'live_index':'projected_balances',ref?'Current cue and telescope status without snapshot or history. Not approved for historical queries.':'Estimated future royalty and telescope budget projections only. Not approved records.',{org:str},()=>output({rows:[]}))
}
await server.connect(new StdioServerTransport())
