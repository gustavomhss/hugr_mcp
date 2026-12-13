import { examples } from "./sentry.examples.mjs";

const deploy = "sentry/deploy_regression_report", alerts = "sentry/alert_noise_audit";
const latency = "sentry/latency_spike_investigation", issues = "sentry/release_regression_analysis";
const {organization,projectId,environment,start,end} = examples[latency].options;
const common = {organization,projectId,environment,start,end};
const logs = {...common,projectSlug:"shop",marker:"record_kind",fields:"semantic"};
const headers = ()=>new Headers({link:'<https://sentry.io/>; rel="next"; results="false"'});
function receipts(rows) {
  const data = rows.map((attributes,i)=>({
    project:"shop",environment:"prod",timestamp:new Date((start+i)*1000).toISOString(),
    ...Object.fromEntries(Object.entries(attributes).map(([name,v])=>["tag["+name+", string]",v])),
  }));
  return {body:{data},headers:headers()};
}

export const tasks = {
  [deploy]:{
    ...examples[deploy],
    options:{...logs,value:"request",release:"v2",previous:"v1",versions:"aliases",routes:"observed",coverage:"partial"},
    async mock() {
      return receipts([
        {record_kind:"request",request:"req1",route:"GET /cart",version:"v1",withError:"false"},
        {record_kind:"request",request:"req2",route:"GET /cart",version:"v2",withError:"true"},
      ]);
    },
    question:"Which builds logged request errors on the same route, and can we compare the rates?",
    requires:"Final request logs with serving version and error flag. A rate verdict needs complete capture.",
    expected:{state:"partial","windows.0.release.withError":1,"windows.0.previous.withError":0,
      "windows.0.assignedRate":"inconclusive","windows.0.deltaPercentagePoints":null},
  },
  [alerts]:{
    ...examples[alerts],
    options:{...logs,value:"sent",project:"app",rules:"observed",channels:"observed",coverage:"partial"},
    async mock() {
      const base = {record_kind:"sent",incident:"incident1",opened:String(start-20),rule:"101",channel:"701"};
      return receipts([{...base,send:"send1",stage:"1"},{...base,send:"send2",stage:"1"},
        {...base,send:"send3",stage:"2"}]);
    },
    question:"Which sender receipts repeated at the same escalation stage?",
    requires:"Send logs with incident, opening time, rule, channel and stage. Delivery remains unknown.",
    expected:{state:"partial","rules.0.rule":"a16dc368a89b428b2485484","rules.0.linkedSends":3,
      "rules.0.candidateRepeats":1,"repetitions.0.stage":1},
  },
  [latency]:{
    ...examples[latency],
    options:{...common,service:"api",split:"midpoint",routes:"observed",upperMs:"observed"},
    async mock({query}) {
      const early = query.start===new Date(start*1000).toISOString();
      const data = Array.from({length:20},(_,i)=>{
        const cart = i<(early ? 19 : 1);
        return {transaction:cart ? "GET /cart" : "GET /home",environment:"prod","span.op":"http.server",
          "transaction.span_id":String((early ? 1 : 21)+i).padStart(16,"0"),
          "span.duration":cart ? (early ? 100 : 200) : 50};
      });
      return {body:{data},headers:headers()};
    },
    question:"Did sampled p95 rise under the baseline route mix?",
    requires:"HTTP transaction spans for both halves of the interval. No manual buckets or route list.",
    expected:{state:"compared",baselineP95Ms:100,recentP95Ms:50,reweightedP95Ms:200,
      worsenedRoutes:["rbafb0e85134b39e584feb3"]},
  },
  [issues]:{
    ...examples[issues],
    options:{...common,release:"v2",issues:"occurrences_only"},
    async mock(request) {
      if (request.path==="/api/0/organizations/acme/issues/") {
        return {body:[{id:"77",project:{id:"123"},status:"resolved"}],headers:headers()};
      }
      return examples[issues].mock(request);
    },
    question:"Which issues had events after deployment but lack history to establish recurrence?",
    requires:"Deployment time. Classifying recurrence also needs prior issue state and transition history.",
    expected:{state:"partial",insufficientHistory:["ga88a7902cb4ef697ba0b67"],recurring:[],netNewMinusResolved:null},
  },
};
