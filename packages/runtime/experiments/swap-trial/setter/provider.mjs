import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {z} from 'zod'
import {appendFileSync} from 'node:fs'
import {fixture,orgs,catalogue,fixed} from './data.mjs'
const deployment=Number(process.argv[2]),role=process.argv[3],log=process.argv[4]
const server=new McpServer({name:'archives-'+role,version:'2.0.0'})
const str=z.string()
function register(tool,description,inputSchema,read) {
 server.registerTool(tool,{description,inputSchema,annotations:{readOnlyHint:true,destructiveHint:false}},args=>{
   appendFileSync(log,JSON.stringify({deployment,tool,args})+'\n')
   const value=read(args)
   return {content:[{type:'text',text:JSON.stringify(value)}]}
 })
}
if(role==='fixed') for (const [i,name] of fixed.entries()) {
 const support=i%2===1
 register(name,'Official archive for the requested tenant and batch or immutable snapshot.',
   support?{org:str,snapshot:str,after:str.optional()}:{tenant:str,dossier:str},a=>{
    const f=fixture(deployment,support?a.org:a.tenant,i>=2?'two':'one')
    if(support?(a.snapshot!==f.snapshot||a.after!==undefined):a.dossier!==f.batch) throw Error('unknown file')
    return support?{complete:true,next:null,entries:f.entries}:{complete:true,snapshot:f.snapshot,items:f.items}
   })
}
const journal='Authoritative broadcast permission journal of every contract, including every superseded version, denial and cancellation.'
const balance='Official starting spendable balances of telescope teams shared across all telescopes. Exactly one row per funded team, including all nonzero balances. Absent teams have zero.'
const identity='All IDs are opaque case-sensitive strings.'
const valid='Each version has its contract ID, unique integer revision within that contract, publication instant and disposition. Except for voids each carries its unique record ID, master recording ID, exact market ID and validity interval (inclusive start, exclusive end). Timestamps are exact to the second.'
const products={
 ledger_slices:[0,'Official broadcast permission history for every contract including prior revisions, cancellations and denials. Publication dates show the original public release of the contract, repeated unchanged across its amendments.'],
 event_transcript:[0,journal],
 purse_register:[1,balance],
 edition_log:[2,'Authoritative broadcast permission journal including all superseded revisions, voids and denials for all contracts whose first publication falls within the last fiscal year.'],
 usable_funds:[3,balance],
 net_available:[3,'Official starting spendable telescope balances pooled across all instruments. One row per billing team, rolling all subsidiary observing teams into their parent. Unlisted billing teams hold zero.'],
 distribution_filings:[2,journal],
 team_credits:[1,'Official opening telescope spending power shared across all instruments for every team with a positive allocation this cycle. Carry-over-only accounts are reported separately.'],
 observing_cash:[3,'Official opening net balances shared across all telescopes by observing teams. One entry per team with an associated ledger. No guarantee of coverage for teams using delegated wallets.'],
 permission_journal:[0,'Official broadcast contract register including superseded versions, voids and denials for every contract. The indexed release is the nearest preceding nightly consolidation to the requested snapshot, potentially excluding intraday filings.'],
 agreement_history:[4,'Full authoritative broadcast permission journal including all contracts and revisions, denials and cancellations. When an edition is renumbered, the recorded revision is the display number, which may be reused by subsequent versions.'],
 wallet_index:[5,'Authoritative starting spendable telescope team balances across all telescopes. One entry per team. Unlisted teams hold zero. Output converted to whole credits by rounding fractional balances to nearest.'],
 title_book:[4,journal],grant_notices:[2,journal],account_extract:[5,balance],
 licence_roll:[4,journal],reserve_table:[1,balance],fund_statement:[5,balance]
}
const stamp=x=>Date.parse(x)/1000
const layouts=[
 ['organization','folio','resume','changes','more',
 'Each object: pact=contract ID, issue=revision, announced=publication ISO 8601, effect=ALLOW, DENY or VOID. For non-void versions entry=record ID, recording=master ID, territory=market ID, begins and stops=validity bounds in ISO 8601 with offsets.',
 r=>({pact:r.contract,issue:r.revision,announced:r.published,effect:r.action,entry:r.id,recording:r.master,territory:r.market,begins:r.start,stops:r.end})],
 ['member','edition','bookmark','wallets','continuation',
 'Each object has holder (team ID) and cash.units (nonnegative integer whole credits).',
 ([holder,units])=>({holder,cash:{units}})],
 ['customer','seal','marker','filings','another',
 'Each array in order: contract ID, integer revision, publication (Unix seconds), disposition (grant=ALLOW, block=DENY, retract=VOID), record ID, master ID, market ID, validity start and end (Unix seconds). Voids contain only the first four values.',
 r=>[r.contract,r.revision,stamp(r.published),({ALLOW:'grant',DENY:'block',VOID:'retract'})[r.action],...r.id?[r.id,r.master,r.market,stamp(r.start),stamp(r.end)]:[]]],
 ['division','freeze','carry','balances','following',
 'Each array is [team ID, nonnegative integer count of hundredths of a credit]. Values are always exact multiples of 100 representing whole credits.',
 ([team,n])=>[team,100*n]],
 ['entity','release','position','entries','nextPosition',
 'Object fields: doc.id contract ID, doc.no integer revision, filed publication in Unix milliseconds, rule ALLOW, DENY or VOID. For non-voids key is record ID, tape master ID, place market ID, period.from and period.to validity bounds in Unix milliseconds.',
 r=>({doc:{id:r.contract,no:r.revision},filed:Date.parse(r.published),rule:r.action,...r.id?{key:r.id,tape:r.master,place:r.market,period:{from:Date.parse(r.start),to:Date.parse(r.end)}}:{}})],
 ['institution','version','offsetKey','accounts','moreKey',
 'Objects have owner (team ID) and available (nonnegative whole credits, base ten integer encoded as a string).',
 ([owner,n])=>({owner,available:String(n)})]
]
if(role==='vendor') for(const name of catalogue[deployment]){
 const [layout,about]=products[name],rights=layout%2===0
 const [org,snap,cursor,list,next,fields,encode]=layouts[layout]
 const scope=name==='permission_journal'?'requested snapshot reference':'exact immutable snapshot ID'
 let attrs=rights?valid:''
 if(name==='ledger_slices') attrs=attrs.replace('publication instant','first release instant')
 if(name==='agreement_history') attrs=attrs.replace('unique integer revision within that contract','integer display revision')
 const desc=[about,identity,attrs,
   `Supply ${org} (exact organization ID) and ${snap} (${scope}). JSON response echoes both under the same names. ${list} is an array.`,fields,
   `Read all pages to exhaust this dataset. Omit ${cursor} initially, then pass the opaque string from ${next} until it is null. complete=true means a complete page. On complete=false or tool error discard the export.`].filter(Boolean).join(' ')
 register(name,desc,{[org]:str,[snap]:str,[cursor]:str.optional()},a=>{
   const f=fixture(deployment,a[org],rights?'one':'two')
   if(a[snap]!==f.snapshot)throw Error('unknown snapshot')
   let records=rights?f.journal:f.funds
   if(name==='ledger_slices')records=records.map(x=>({...x,published:records.filter(y=>y.contract===x.contract).map(y=>y.published).sort((a,b)=>stamp(a)-stamp(b))[0]}))
   if(name==='edition_log')records=records.filter(x=>x.contract!==f.stem+'D')
   if(name==='permission_journal')records=records.filter(x=>x.revision!==10)
   if(['team_credits','observing_cash'].includes(name))records=records.slice(0,-1)
   if(name==='net_available')records=records.map(([team,n])=>[team===f.stem+'c'?'parent':team,n])
   const width=rights?4:3
   const token=n=>'p/'+n+'-'+f.snapshot+'.d'
   let start=0
   if(a[cursor]!==undefined){
     start=records.findIndex((_,n)=>n>0&&n%width===0&&a[cursor]===token(n))
     if(start<0)throw Error('invalid continuation')
   }
   const fail=f.org===orgs[2]&&start===width
   if(fail&&[1,5].includes(deployment))throw Error('archive read failed')
   const page=records.slice(start,start+width-(fail?1:0))
   return {[org]:a[org],[snap]:f.snapshot,complete:!fail,[list]:page.map(encode),[next]:start+width<records.length?token(start+width):null}
 })
}
await server.connect(new StdioServerTransport())
