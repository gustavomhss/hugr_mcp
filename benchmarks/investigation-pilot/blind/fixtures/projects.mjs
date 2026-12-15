import { page } from '../../../../packages/runtime/providers/sentry.mock.mjs';

export function projects(variant) {
  // Current compute, current storage, budget, unresolved issues.
  // Prior charges are 1000 per category. Orders differ between sources.
  const rows=[
    ['indigo',800,2200,2480,8],
    ['copper',900,1601,2445,6],
    ['lilac',700,1800,2100,9],
    ['jade',600,2000,2600,8],
    ['saffron',2100,700,2300,6],
    ['pearl',705,2200,2800,5],
    ['olive',1000,2000,2130,10],
  ];
  if (variant==='shift') {
    rows[0][2]=1600;
    rows[1][4]=5;
    rows[2][2]=1900;
    rows[5][4]=7;
  }
  return projectSnapshot(rows,variant);
}

export function projectSnapshot(rows,variant) {
  const organization='sample', currency=variant==='currency'?'GBP':'USD';
  const period={start:1700000000,end:1700086400,currency,coverage:'complete'};
  const before={...period,start:period.start-86400,end:period.start,rows:[]};
  const after={...period,rows:[]};
  const budgets={...period,coverage:variant==='budget'?'partial':'complete',rows:[]};
  const manifest=[],projects=[],counts=new Map();
  rows.forEach(([project,compute,storage,budget,n],i)=>{
    const ref=String.fromCharCode(97+i).repeat(20);
    const projectId=String(i+401);
    projects.push({project,ref});
    manifest.unshift({project,projectId:variant==='gap'&&i===5?null:projectId});
    counts.set(projectId,variant==='quiet'?0:n);
    budgets.rows.push({ref,minor:budget});
    for (const [category,minor] of Object.entries({compute,storage})) {
      before.rows.push({ref,category,id:'a'+i+category,minor:1000});
      after.rows.unshift({ref,category,id:'b'+i+category,minor});
    }
  });
  const host={version:1,bindScope:true,sources:[
    {id:'supabase/fleet_cost_audit',options:{organization,account:'team',projects,before,after,budgets}},
    {id:'sentry/pre_deploy_baseline_snapshot',connection:{region:'global'},
      options:{organization,release:'v7',environment:'prod',limit:5,manifest}},
  ]};
  const deps={clock:()=>(period.end+30)*1000,
    env:{SENTRY_AUTH_TOKEN:'synthetic',SUPABASE_ACCESS_TOKEN:'synthetic'},
    async fetchImpl(url,{method}) {
      if (method!=='GET') throw Error('unexpected_method');
      if (url.hostname==='api.supabase.com') {
        const match=projects.find(p=>url.pathname==='/v1/projects/'+p.ref);
        if (match) return Response.json({ref:match.ref,organization_slug:organization});
      }
      const id=url.searchParams.get('project');
      if (url.hostname==='sentry.io' && url.pathname==='/api/0/organizations/sample/issues/' && counts.has(id)) {
        const issues=Array.from({length:counts.get(id)},(_,i)=>({id:id+String(i),project:{id},status:'unresolved'}));
        const {body,headers}=page(issues,url.pathname);
        return Response.json(body,{headers});
      }
      throw Error('unexpected_read');
    }};
  return {host,deps,reads:14,args:{growthFloor:variant==='raise'?501:500}};
}
