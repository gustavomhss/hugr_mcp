// Operator-owned, explicit local configuration for the staged FinOps candidate.
// No implicit credential chain, endpoint input, or account enumeration.
// This factory is deliberately not called from the production CLI yet.
import { RDSClient, type RDSClientConfig } from "@aws-sdk/client-rds";
import { CostScopeSchema, createRdsCostReader, type CostScope } from "./collection.js";
import { buildRdsCostReport, type RdsCostReport } from "./report.js";

type LocalEnv = Readonly<Record<string,string|undefined>>;
const names = [
  "HUGR_RDS_REGION","HUGR_RDS_INSTANCE_IDS","HUGR_RDS_INCLUDE_RESERVATIONS",
  "HUGR_RDS_ACCESS_KEY_ID","HUGR_RDS_SECRET_ACCESS_KEY","HUGR_RDS_SESSION_TOKEN",
] as const;
export interface RdsCostSession {
  readReport(signal:AbortSignal):Promise<RdsCostReport>;
  close():void;
}
const usable=(v:string|undefined,max:number):v is string=>typeof v==="string"&&v.length>0&&v.length<=max&&v.trim()===v&&!/[\x00-\x20\x7f]/.test(v);
function configurationError():never { throw new Error("invalid_rds_local_configuration"); }

// Standard public commercial-region RDS endpoints only. Other partitions,
// FIPS/dualstack and private endpoints need their own reviewed configuration.
// AWS SDK explicit client endpoint settings take precedence over ambient URLs.
// https://docs.aws.amazon.com/sdkref/latest/guide/feature-ss-endpoints.html
function regionalEndpoint(region:string):string {
  if(!/^(?:us|eu|ap|ca|sa|af|me|il|mx)-[a-z]+-[1-9][0-9]*$/.test(region))configurationError();
  return "https://rds."+region+".amazonaws.com";
}

export function createRdsCostSession(
  env:LocalEnv, createClient:(config:RDSClientConfig)=>RDSClient=(config)=>new RDSClient(config),
):RdsCostSession|null {
  if(names.every(k=>env[k]===undefined))return null;
  const accessKeyId=env.HUGR_RDS_ACCESS_KEY_ID,secretAccessKey=env.HUGR_RDS_SECRET_ACCESS_KEY,sessionToken=env.HUGR_RDS_SESSION_TOKEN;
  const ids=env.HUGR_RDS_INSTANCE_IDS,include=env.HUGR_RDS_INCLUDE_RESERVATIONS;
  if(!usable(accessKeyId,128)||!usable(secretAccessKey,256)||(sessionToken!==undefined&&!usable(sessionToken,8192))
    ||typeof ids!=="string"||ids.length>650||(include!==undefined&&include!=="true"&&include!=="false"))configurationError();
  const parsed=CostScopeSchema.safeParse({region:env.HUGR_RDS_REGION,instanceIds:ids.split(",").map(s=>s.trim()),includeReservations:include==="true"});
  if(!parsed.success)configurationError();
  const scope:CostScope=parsed.data;
  // Session owns one explicitly configured client. No global environment
  // credential mutation and no user-supplied endpoint or SDK retry expansion.
  const client=createClient({
    region:scope.region,credentials:{accessKeyId,secretAccessKey,...(sessionToken===undefined?{}:{sessionToken})},
    maxAttempts:1,endpoint:regionalEndpoint(scope.region),useFipsEndpoint:false,useDualstackEndpoint:false,
  });
  const reader=createRdsCostReader(client);
  let closed=false;
  return {
    async readReport(signal){
      if(closed)throw new Error("rds_session_closed");
      return buildRdsCostReport(scope,reader,signal);
    },
    close(){if(!closed){closed=true;client.destroy();}},
  };
}
