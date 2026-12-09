import { describe,it,expect,vi } from "vitest";
import { RDSClient,type RDSClientConfig } from "@aws-sdk/client-rds";
import { createRdsCostSession } from "./local.js";
const env=()=>({HUGR_RDS_REGION:"us-east-1",HUGR_RDS_INSTANCE_IDS:"db-a, db-b",HUGR_RDS_ACCESS_KEY_ID:"fixture-key",HUGR_RDS_SECRET_ACCESS_KEY:"fixture-secret",HUGR_RDS_SESSION_TOKEN:"fixture-session"});
describe("operator-owned RDS configuration",()=>{
  it("is disabled when no RDS configuration is supplied, even with ambient AWS variables",()=>{
    const factory=vi.fn((_c:RDSClientConfig)=>{throw Error("unexpected client");});
    expect(createRdsCostSession({AWS_REGION:"us-east-1",AWS_ACCESS_KEY_ID:"ambient"},factory)).toBeNull();
    expect(factory).not.toHaveBeenCalled();
  });
  it("rejects incomplete configuration without falling back to ambient credentials",()=>{
    const factory=vi.fn((_c:RDSClientConfig)=>{throw Error("unexpected client");});
    expect(()=>createRdsCostSession({...env(),HUGR_RDS_SECRET_ACCESS_KEY:undefined,AWS_SECRET_ACCESS_KEY:"ambient"},factory)).toThrow("invalid_rds_local_configuration");
    expect(factory).not.toHaveBeenCalled();
  });
  it("rejects malformed selections and non-boolean reservation opt-ins without disclosing input",()=>{
    const factory=vi.fn((_c:RDSClientConfig)=>{throw Error("unexpected client");});
    for(const patch of [{HUGR_RDS_INSTANCE_IDS:"db-a,db-a"},{HUGR_RDS_INSTANCE_IDS:"*"},
      {HUGR_RDS_INCLUDE_RESERVATIONS:"yes"},{HUGR_RDS_ACCESS_KEY_ID:"private fixture value"}]){
      expect(()=>createRdsCostSession({...env(),...patch},factory)).toThrow(/^invalid_rds_local_configuration$/);
    }
    expect(factory).not.toHaveBeenCalled();
  });
  it("does not accept arbitrary endpoint configuration or unsupported partitions",()=>{
    const factory=vi.fn((_c:RDSClientConfig)=>{throw Error("unexpected client");});
    for(const region of ["localhost","evil.example","cn-north-1","us-iso-east-1","us-gov-west-1"]){
      expect(()=>createRdsCostSession({...env(),HUGR_RDS_REGION:region},factory)).toThrow("invalid_rds_local_configuration");
    }
    expect(factory).not.toHaveBeenCalled();
  });
  it("uses the explicitly selected standard regional endpoint despite ambient endpoint settings",()=>{
    const factory=vi.fn((_c:RDSClientConfig)=>new RDSClient({region:"sa-east-1",credentials:{accessKeyId:"fixture",secretAccessKey:"fixture"}}));
    const s=createRdsCostSession({...env(),HUGR_RDS_REGION:"sa-east-1",AWS_ENDPOINT_URL:"https://example.invalid",AWS_ENDPOINT_URL_RDS:"https://example.invalid"},factory);
    try{expect(factory.mock.calls[0]?.[0]).toMatchObject({endpoint:"https://rds.sa-east-1.amazonaws.com",region:"sa-east-1"});}
    finally{s?.close();}
  });
  it("binds the selected region, explicit credentials and scope to one client; closes once",async()=>{
    const cfg=env();
    const client=new RDSClient({region:"us-east-1",credentials:{accessKeyId:"fixture",secretAccessKey:"fixture"}});
    const calls:string[]=[];
    const send=vi.spyOn(client,"send").mockImplementation((async(command:{input:{DBInstanceIdentifier?:string}})=>{
      const id=command.input.DBInstanceIdentifier;
      if(!id)throw Error("unexpected reservation read");
      calls.push(id);return {DBInstances:[{DBInstanceIdentifier:id,DBInstanceClass:"db.m5.large",StorageType:"gp2",AllocatedStorage:20}]};
    }) as never);
    const destroy=vi.spyOn(client,"destroy");
    const factory=vi.fn((_c:RDSClientConfig)=>client);
    const session=createRdsCostSession(cfg,factory);
    if(!session)throw Error("not configured");
    try{
      expect(factory.mock.calls[0]?.[0]).toMatchObject({region:"us-east-1",maxAttempts:1,endpoint:"https://rds.us-east-1.amazonaws.com",useFipsEndpoint:false,useDualstackEndpoint:false,credentials:{accessKeyId:"fixture-key",secretAccessKey:"fixture-secret",sessionToken:"fixture-session"}});
      cfg.HUGR_RDS_INSTANCE_IDS="db-other";
      const result=await session.readReport(new AbortController().signal);
      expect(result.kind).toBe("validated");
      expect(calls).toEqual(["db-a","db-b"]);
      expect(JSON.stringify(result)).not.toContain("fixture-secret");
      expect(send).toHaveBeenCalledTimes(2);
    }finally{session.close();session.close();}
    expect(destroy).toHaveBeenCalledTimes(1);
    await expect(session.readReport(new AbortController().signal)).rejects.toThrow("rds_session_closed");
  });
});
