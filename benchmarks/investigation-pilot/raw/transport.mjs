// Each transport belongs to a single authorized merchant. Return raw JSON and Link.
const iso=t=>new Date(t*1000).toISOString();
export function api(store){
  const {host,spans,payments,sales,deployments,miss}=store;
  const {before:[start],after:[,end],sources}=host;
  const calls=[],violations=[];
  function get(path,q={}){
    const assert=(ok,key)=>{if(!ok){violations.push(key);throw Error(key);}};
    assert(calls.length<64,'budget');
    const eq=(key,value)=>assert(String(q[key])===String(value),'parameter '+key);
    const result=(body,link='')=>structuredClone({body,link});
    calls.push(path);
    if(path==='/v2/checkouts/list'){
      eq('limit',2);
      assert(host.ledger.orders.some(o=>o.ids.abacatepay===q.id),'order');
      return result({success:true,error:null,pagination:{hasMore:false},data:sales.filter(r=>r.id===q.id)});
    }
    if(path==='/api/0/organizations/shop/events/'){
      eq('environment','production');eq('project',123);eq('dataset','spans');eq('per_page',100);
      assert(Date.parse(q.start)===start*1000&&Date.parse(q.end)===end*1000&&
        q.query==='span.op:http.server is_transaction:true transaction:"POST /checkout"','sentry scope');
      assert(['environment','transaction','timestamp','transaction.span_id','span.op','span.duration'].every(k=>q.field?.includes(k)),'fields');
      const offset=q.cursor?Number(String(q.cursor).slice(1)):0;
      assert(Number.isInteger(offset)&&(!q.cursor||q.cursor==='p'+offset),'cursor');
      const data=spans.slice(offset,offset+73),next=offset+data.length;
      return result({data,meta:{dataScanned:miss==='scan'&&offset?'partial':'full',units:{'span.duration':'millisecond'},
        ingestion:{status:'healthy',completeThrough:end*1000-(miss==='late'?1:0)}}},
        '<https://unused.invalid>; rel="next"; results="'+(next<spans.length)+'"; cursor="p'+next+'"');
    }
    if(path==='/v1/charges'&&sources.failures.provider==='stripe'){
      eq('limit',100);eq('created[gte]',start);eq('created[lt]',end);
      const offset=q.starting_after?payments.findIndex(r=>r.id===q.starting_after)+1:0;
      assert(!q.starting_after||offset>0,'stripe cursor');
      const data=payments.slice(offset,offset+79);
      return result({object:'list',data,has_more:offset+data.length<payments.length});
    }
    if(path==='/v1/payments/search'&&sources.failures.provider==='mercadopago'){
      eq('range','date_created');eq('sort','date_created');eq('criteria','asc');eq('limit',50);
      assert(Date.parse(q.begin_date)===start*1000&&Date.parse(q.end_date)===end*1000-1,'payment window');
      const offset=Number(q.offset);
      assert(Number.isInteger(offset)&&offset>=0,'offset');
      return result({results:payments.slice(offset,offset+44),paging:{offset,total:payments.length}});
    }
    const sha='a'.repeat(40);
    for(const {id,at,environment} of deployments){
      if(sources.deploy.provider==='vercel'){
        if(path!=='/v13/deployments/'+id)continue;
        eq('teamId','team_test');eq('withGitRepoInfo',true);
        return result({id,ownerId:'team_test',projectId:'prj_test',target:environment,readyState:'READY',ready:at*1000,gitSource:{sha}});
      }
      const base='/repos/owner/repo/deployments/'+id;
      if(path===base)return result({id:Number(id),environment,sha});
      if(path===base+'/statuses'){
        eq('per_page',100);
        const page=Number(q.page);
        assert([1,2].includes(page),'status page');
        return result([{id:10*Number(id)+page,state:page===1?'pending':'success',created_at:iso(at),environment}],
          page===1?'<https://unused.invalid>; rel="next"':'');
      }
    }
    assert(false,'path');
  }
  async function fetchImpl(url,opts){
    if(opts.method!=='GET')throw Error('read only');
    const u=new URL(url),q=Object.fromEntries(u.searchParams);
    if(u.searchParams.has('field'))q.field=u.searchParams.getAll('field');
    const {body,link}=get(u.pathname,q);
    return Response.json(body,{headers:link?{link}:{}});
  }
  return {calls,violations,get,fetchImpl};
}
