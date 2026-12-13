const now = 1700000000;
const start = now - 300, end = now - 60, split = now - 180;
const iso = t => new Date(t*1000).toISOString();
const common = {organization:"acme",projectId:"123",environment:"prod",start,end};
const logs = {...common,projectSlug:"shop",marker:"record_kind",coverage:"complete"};
const release = {release:"v2",environment:"prod"};
const routes = [{value:"GET /cart",alias:"cart"}];
const page = body => ({body,headers:new Headers({
  link:'<https://sentry.io/api/0/organizations/acme/events/>; rel="next"; results="false"; cursor="0:100:0"',
})});
function log(attributes, offset) {
  return {project:"shop",environment:"prod",timestamp:iso(start+offset),
    ...Object.fromEntries(Object.entries(attributes).map(([k,v])=>["tag["+k+", string]",v]))};
}
export const examples = {
  "sentry/deploy_regression_report":{
    now,query:release,
    options:{...logs,...release,previous:"v1",value:"request",routes,
      versions:[{value:"1.0",alias:"v1"},{value:"2.0",alias:"v2"}],
      fields:{request:"request_ref",route:"route_name",version:"build_name",withError:"had_error"}},
    async mock() {
      return page({data:["1.0","2.0"].map((build_name,i)=>log({record_kind:"request",build_name,
        request_ref:"private"+i,route_name:"GET /cart",had_error:String(i===1)},i))});
    },
  },
  "sentry/alert_noise_audit":{
    now,query:{project:"app",start,end},
    options:{...logs,value:"sent",project:"app",
      rules:[{value:"101",alias:"high"}],channels:[{value:"701",alias:"mail"}],
      fields:{send:"send_id",incident:"incident_id",opened:"open_time",rule:"rule_id",channel:"channel_id",stage:"level_index"}},
    async mock() {
      return page({data:[1,2].map(i=>log({record_kind:"sent",send_id:"private"+i,incident_id:"private",
        open_time:String(start-20),rule_id:"101",channel_id:"701",level_index:"1"},i))});
    },
  },
  "sentry/latency_spike_investigation":{
    now,query:{service:"api",start,split,end},options:{...common,service:"api",split,routes,upperMs:[100,500]},
    async mock({query}) {
      const early = query.start===iso(start);
      return page({data:[{transaction:"GET /cart",environment:"prod","span.op":"http.server",
        "transaction.span_id":(early?"a":"b").repeat(16),"span.duration":early?100:200}]});
    },
  },
  "sentry/release_regression_analysis":{
    now,query:release,options:{...common,...release,issues:[{id:"77",alias:"bug",state:"resolved"}],
      transitions:{coverage:"complete",rows:[]}},
    async mock({path}) {
      if (path.endsWith("/issues/77/")) return {body:{id:"77",project:{id:"123"}},headers:new Headers()};
      return page([{eventID:"a".repeat(32),groupID:"77",projectID:"123",dateCreated:iso(start+2),
        tags:[{key:"environment",value:"prod"}]}]);
    },
  },
};
