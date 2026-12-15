// Fixed catalogue and immutable source records, independent of the decision oracle.
export const catalogue = [
 ['ledger_slices','event_transcript','purse_register'],
 ['edition_log','usable_funds','net_available'],
 ['distribution_filings','team_credits','observing_cash'],
 ['permission_journal','agreement_history','wallet_index'],
 ['title_book','grant_notices','account_extract'],
 ['licence_roll','reserve_table','fund_statement']
]
export const fixed = ['airing_sheet','cue_registry','sky_requests','certification']
export const orgs = ['Wren.R8','wren.R8','Wren.r8']
export function fixture(d,org,task) {
 const i = orgs.indexOf(org)
 if(i<0) throw Error('unknown organization')
 const k = d+2, alt=i===1, stem='V.'+k+'-'+(alt?'q':'Q')+'.'
 const snapshot = 'Lock.'+d+'u'+(i===1?'A':i===2?'x':'a')+'-'+task
 const batch = task==='one'?'syndicate:608':'Meridian.S'
 const epoch = Date.UTC(2032,2+d,11+d,20,0,0)/1000
 function t(s) {
   const offset=s%2 ? 19800 : -14400
   return new Date((epoch+s+offset)*1000).toISOString().slice(0,19)+(offset>0?'+05:30':'-04:00')
 }
 const cut=[t(-900),t(-300)]
 const span=(a,b)=>({start:t(a),end:t(b)})
 const master=stem+'m',other=stem+'M'
 const air=(id,a,b,market='AU',cue='03')=>({id,station:'K2',cue,market,...span(a,b)})
 const items1=[air('F',0,120,'AU','3'),air('E',0,121,'AU','07'),air('B',0,120,'Au'),
   air('D',180,240,'AU','07'),air('C',120,180),air('A',0,120)]
 const map=(id,cue,m,a=-10,b=300)=>({id:stem+id,station:'K2',cue,master:m,...span(a,b)})
 const entries1=[map('p','03',master),map('p2','03',master,0,120),map('L','07',master,0,120),
    map('h','07',master,120,240),map('H','07',other,180,240),map('z','3',other),
    {...map('v','03',other),station:'k2'}]
 const record=(id,contract,revision,pub,action,market,m,a,b)=>({
    contract:stem+contract,revision,published:t(pub),action,
    ...(action==='VOID'?{}:{id:stem+id,market,master:m,...span(a,b)})
 })
 const journal=[
    record('u','R',10,-300,'ALLOW','Au',master,60,120),
    record('B','D',9,-901,'DENY','AU',master,119,120),
    record('j','f',8,-299,'DENY','Au',master,15,16),
    record('P','A',1,-990,'ALLOW','AU',master,0,60),
    record('c','C',1,-900,'ALLOW','AU',master,15,alt?120:90),
    record('t','T',1,-920,'ALLOW','AU',master,120,180),
    record('X','x',10,-920,'ALLOW','AU',other,0,120),
    record('x','x',9,-900,'DENY','AU',other,20,60),
    record('b','R',2,-922,'ALLOW','AU',master,60,120),
    record('a','a',1,-902,'ALLOW','Au',master,0,60),
    record('v','D',10,-300,'VOID'),
    record('g','G',1,-300,'ALLOW','Au',master,0,19)]
 const red=stem+'c',blue=stem+'C'
 const request=(id,a,b,priority,telescope,mode,team)=>({id,...span(a,b),priority,telescope,mode,team})
 const items2=[
   request('X',45,99,8,'T','A','none'),request('Y',70,150,5,'T','C',blue),
   request('D',72,99,9,'T','B',blue),request('B',61,121,9,'T','B',red),
   request('Q',150,170,2,'T','B','none'),request('P',0,61,10,'T','A',red),
   request('C',61,121,9,'U','A',red),request('Z',81,100,1,'T','D',red),
   request('J',122,182,4,'U','A',blue)]
 const cert=(id,telescope,mode,rate,p=-950,sequence=1,end=360,status='PASS')=>({
    id:stem+id,telescope,mode,rate:rate*k,published:t(p),sequence,...span(0,end),status})
 const entries2=[cert('c1','T','C',5),cert('m','U','A',2),cert('e','T','C',3,-900,1,149),
   cert('a','T','A',7,-900,10),cert('b','T','B',3),
   cert('s','T','A',1,-900,9,300,'HOLD'),cert('A','T','A',6,-300),
   cert('v','T','A',1,-299,1,300,'HOLD')]
 const funds=[['C',190],['c',0],[blue,4*k],['secondary',5],['00',9],[red,(alt?20:16)*k]]
 return {org,snapshot,batch,cut,stem,k,items:task==='one'?items1:items2,
     entries:task==='one'?entries1:entries2,journal,funds}
}
