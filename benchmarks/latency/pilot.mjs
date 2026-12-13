// Private, opt-in Sentry check from a source checkout. Never called by the benchmark.
import { pathToFileURL } from "node:url";
import { loadBytes } from "../../packages/runtime/providers/files.mjs";
import { collectBatch } from "../../packages/runtime/providers/session.mjs";
import { CollectionFailure } from "../../packages/runtime/providers/transport.mjs";

const failures = new Set(["invalid_config","access_denied","not_configured","not_found","rate_limited",
  "timeout","read_limit","upstream_failed","invalid_response","invalid_observation","response_too_large"]);

export async function pilot(scope, mock) {
  const startTime = performance.now();
  const mode = mock ? "simulated" : "live";
  let requests = 0;
  const report = fields => ({mode,requests,elapsedMs:Math.round(performance.now()-startTime),...fields});
  try {
    if (Object.keys(scope).sort().join() !== "end,environment,organization,projectId,region,start")
      return report({status:"invalid_config"});
    const {region,...window} = scope;
    const now = Math.floor((mock ? mock.clock() : Date.now())/1000);
    if (!Number.isSafeInteger(window.end) || !Number.isSafeInteger(window.start)
        || window.end > now || window.end-window.start > 3600 || window.end-window.start < 2)
      return report({status:"invalid_config"});
    const selection = {version:1,bindScope:true,sources:[{
      id:"sentry/latency_spike_investigation",connection:{region},
      options:{...window,service:"pilot",split:"midpoint",routes:"observed",upperMs:"observed"},
    }]};
    const {registry} = await collectBatch(selection,{
      env:{SENTRY_AUTH_TOKEN:mock ? "simulated" : process.env.SENTRY_AUTH_TOKEN},
      ...(mock && {clock:mock.clock}),
      fetchImpl(url,options) {
        requests++;
        return (mock ? mock.fetch : fetch)(url,options);
      },
    });
    const result = await registry.get("sentry_latency_mix").invoke({},AbortSignal.timeout(10000));
    if (result.isError) return report({status:"analysis_failed"});
    const a = result.structuredContent.findings.answer;
    const total = field => a.routes.reduce((acc,row)=>acc+(row[field] ?? 0),0);
    return report({status:a.state,baselineSamples:total("baselineSamples"),recentSamples:total("recentSamples"),
      pairedRoutes:a.routes.filter(r=>r.baselineSamples && r.recentSamples).length,
      scenarios:a.routeScenarios?.length ?? 0});
  } catch (e) {
    return report({status:e instanceof CollectionFailure && failures.has(e.code) ? e.code : "failed"});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 4 || process.argv[2] !== "--live")
    throw Error("Supply --live and a private scope file for one authorized Sentry project");
  let result;
  try {
    const contents = await loadBytes(process.argv[3],4096,true);
    result = await pilot(JSON.parse(new TextDecoder("utf8",{fatal:true}).decode(contents)));
  } catch { result = {status:"invalid_file",requests:0}; }
  console.log(JSON.stringify(result));
  if (result.status !== "compared") process.exitCode = 1;
}
