// All values, identities and windows are synthetic. No tokens or prompts.
export const start=1728000, end=start+180, dayEnd=start+86400, scope="checkout";
export const config={scope,start,end,step:60,threshold:0.3};
export const daily={scope,start,end:dayEnd,step:86400,threshold:0,closedThrough:dayEnd};
const iso=t=>new Date(t*1000).toISOString();
const times=[start,start+60,start+120];
export function matrix(values=[0.4,0.5,0.6],{loki=false,from=start}={}) {
  return {status:"success",data:{resultType:"matrix",result:[{metric:loki?{}:{service:scope},values:values.map((v,i)=>[from+i*60+(loki?60:0),String(v)])}]}};
}
const terminal=data=>({data,has_more:false,next_page:null});
const ns=t=>String(BigInt(t)*1000000000n);
const buckets=results=>terminal([{start_time:start,end_time:dayEnd,results}]);
const anthropicBuckets=results=>terminal([{starting_at:iso(start),ending_at:iso(dayEnd),results}]);
const observation={id:"obs-one",traceId:"trace-one",projectId:"project",type:"GENERATION",startTime:iso(start),model:"fixture-model",inputUsage:100,outputUsage:20,totalCost:0.001};
const generation={id:"gen-one",created_at:iso(start),model:"fixture-model",native_tokens_prompt:100,native_tokens_completion:20,native_tokens_cached:20,is_byok:true,total_cost:0.002};
export const cases={
  prometheus:{config,requests:[["GET","/api/v1/query_range",matrix()]],decision:"observed_sustained"},
  grafana:{config:{...config,datasource:"prom"},requests:[["GET","/api/datasources/uid/prom",{uid:"prom",type:"prometheus"}],["GET","/api/datasources/proxy/uid/prom/api/v1/query_range",matrix()]],decision:"observed_sustained"},
  datadog:{config:{...config,threshold:300},requests:[["GET","/api/v1/query",{status:"ok",series:[{metric:"hugr.work.latency",scope:"service:checkout",interval:60000,unit:[{name:"millisecond"},null],pointlist:times.map((t,i)=>[t*1000,400+i*100])}]}]],decision:"observed_sustained"},
  loki:{config:{...config,threshold:2},requests:[["GET","/loki/api/v1/query_range",matrix([3,4,5],{loki:true})]],decision:"observed_sustained"},
  newrelic:{config:{...config,account:1},requests:[["POST","/graphql",{data:{actor:{account:{id:1,nrql:{results:times.map(t=>({beginTimeSeconds:t,endTimeSeconds:t+60,n:5,latency:0.5}))}}}}}]],decision:"observed_sustained"},
  honeycomb:{config:{...config,threshold:300,dataset:"dataset",resultId:"result"},requests:[["GET","/1/query_results/dataset/result",{id:"result",complete:true,query:{start_time:start,end_time:end,granularity:60,calculations:[{op:"P95",column:"duration_ms"}],filters:[{column:"service.name",op:"=",value:scope}]},data:{series:times.map(t=>({time:iso(t),data:{"P95(duration_ms)":500}}))}}]],decision:"observed_sustained"},
  opentelemetry:{config,requests:[],local:{resourceMetrics:[{resource:{attributes:[{key:"service.name",value:{stringValue:scope}}]},scopeMetrics:[{metrics:[{name:"http.server.request.duration",unit:"s",histogram:{aggregationTemporality:1,dataPoints:times.map(t=>({startTimeUnixNano:ns(t),timeUnixNano:ns(t+60),count:"100",explicitBounds:[0.1,0.2,0.4],bucketCounts:["5","5","10","80"]}))}}]}]}]},decision:"observed_sustained"},
  openai:{config:daily,requests:[["GET","/v1/organization/usage/completions",buckets([{model:"fixture-model",input_tokens:100,input_cached_tokens:20,output_tokens:20,num_model_requests:2}])],["GET","/v1/organization/costs",buckets([{amount:{currency:"usd",value:2},project_id:null,line_item:null}])]],decision:"compare_usage"},
  anthropic:{config:daily,requests:[["GET","/v1/organizations/usage_report/messages",anthropicBuckets([{model:"fixture-model",uncached_input_tokens:70,cache_read_input_tokens:20,cache_creation:{ephemeral_1h_input_tokens:5,ephemeral_5m_input_tokens:5},output_tokens:20}])],["GET","/v1/organizations/cost_report",anthropicBuckets([{currency:"USD",amount:"125",description:"fixture",model:null}])]],decision:"review_coverage"},
  openrouter:{config:{...config,generationIds:["gen-one","gen-one"]},requests:[["GET","/api/v1/generation",{data:generation}]],decision:"review_duplicates"},
  langfuse:{config:{...config,project:"project"},requests:[["GET","/api/public/v2/observations",{data:[observation],meta:{cursor:"fixture-next"}}],["GET","/api/public/v2/observations",{data:[observation],meta:{cursor:null}}]],decision:"review_duplicates"}
};
