import { describe,it,expect,vi } from "vitest";
import { collectCostSnapshot,createRdsCostReader,MAX_RESERVATION_PAGES,type CostReader } from "./collection.js";
import { DescribeDBInstancesCommand,DescribeReservedDBInstancesCommand,RDSClient } from "@aws-sdk/client-rds";
const scope={region:"us-east-1",instanceIds:["db-b","db-a"],includeReservations:false};
const sig=()=>new AbortController().signal;
const row=(id:string)=>({DBInstanceIdentifier:id,DBInstanceClass:"db.m5.large",StorageType:"gp2",AllocatedStorage:50});
const reader=()=>({region:vi.fn(async()=>"us-east-1"),instance:vi.fn(async(id:string,_signal:AbortSignal):Promise<unknown>=>({DBInstances:[row(id)]})),reservations:vi.fn(async(_marker:string|undefined,_signal:AbortSignal):Promise<unknown>=>({ReservedDBInstances:[]}))});
const reserved=(id:string)=>({ReservedDBInstanceId:id,DBInstanceClass:"db.m5.large",State:"active",DBInstanceCount:1});
describe("scoped RDS cost collection",()=>{
  it("reads only explicitly selected IDs and disables reservation context by default",async()=>{
    const r=reader(),s=sig();const out=await collectCostSnapshot(scope,r,s);
    expect(r.instance.mock.calls).toEqual([["db-a",s],["db-b",s]]);
    expect(r.reservations).not.toHaveBeenCalled();
    expect(out.snapshot.instances.state).toBe("complete");
    expect(out.snapshot.reservations.state).toBe("unavailable");
    expect(out.gaps).toEqual([{source:"reservations",code:"not_configured",reason:"Operator did not enable reservation context."}]);
  });
  it("rejects an invalid or duplicate scope before any provider call",async()=>{
    const r=reader();
    await expect(collectCostSnapshot({...scope,instanceIds:["db-a","db-a"]},r,sig())).rejects.toThrow();
    await expect(collectCostSnapshot({...scope,instanceIds:["*"]},r,sig())).rejects.toThrow();
    expect(r.instance).not.toHaveBeenCalled();expect(r.reservations).not.toHaveBeenCalled();
  });
  it("rejects a client configured for a different region before reading resources",async()=>{
    const r=reader();r.region.mockResolvedValueOnce("eu-west-1");
    await expect(collectCostSnapshot(scope,r,sig())).rejects.toThrow("configured_region_mismatch");
    expect(r.instance).not.toHaveBeenCalled();expect(r.reservations).not.toHaveBeenCalled();
  });
  it("distinguishes a missing selected instance from unavailable upstream",async()=>{
    const r=reader();
    r.instance.mockResolvedValueOnce({DBInstances:[]}).mockRejectedValueOnce(new Error("403 private fixture value"));
    const out=await collectCostSnapshot(scope,r,sig());
    expect(out.snapshot.instances).toEqual({state:"unavailable",records:[]});
    expect(out.gaps.filter(g=>g.source==="instances").map(g=>g.code)).toEqual(["not_found","access_denied"]);
    expect(JSON.stringify(out)).not.toContain("private fixture value");
  });
  it("preserves successful observations when another selected instance fails",async()=>{
    const r=reader();r.instance.mockRejectedValueOnce(new Error("429"));
    const out=await collectCostSnapshot(scope,r,sig());
    expect(out.snapshot.instances).toMatchObject({state:"partial",records:[{id:"db-b"}]});
    expect(out.gaps).toContainEqual(expect.objectContaining({code:"throttled",instanceId:"db-a"}));
  });
  it("rejects out-of-scope or paginated selected-instance results",async()=>{
    const r=reader();r.instance.mockResolvedValueOnce({DBInstances:[row("not-selected")]}).mockResolvedValueOnce({DBInstances:[row("db-b")],Marker:"next"});
    const out=await collectCostSnapshot(scope,r,sig());
    expect(out.snapshot.instances.records).toEqual([]);
    expect(out.gaps.filter(g=>g.source==="instances").every(g=>g.code==="partial_data")).toBe(true);
  });
  it("retains incomplete configuration with null fields",async()=>{
    const r=reader();r.instance.mockResolvedValueOnce({DBInstances:[{DBInstanceIdentifier:"db-a",StorageType:"gp2"}]});
    const out=await collectCostSnapshot(scope,r,sig());
    expect(out.snapshot.instances).toMatchObject({state:"partial",records:[{id:"db-a",storageType:"gp2",instanceClass:null,allocatedGiB:null},{id:"db-b"}]});
  });
  it("does not treat a missing response list as an empty successful response",async()=>{
    const r=reader();r.instance.mockResolvedValueOnce({});
    const out=await collectCostSnapshot(scope,r,sig());
    expect(out.gaps).toContainEqual(expect.objectContaining({code:"partial_data",instanceId:"db-a"}));
  });
  it("paginates optional reservation context and records exact call counts",async()=>{
    const r=reader(),s=sig();
    r.reservations.mockResolvedValueOnce({ReservedDBInstances:[reserved("r1")],Marker:"two"}).mockResolvedValueOnce({ReservedDBInstances:[reserved("r2")]});
    const out=await collectCostSnapshot({...scope,includeReservations:true},r,s);
    expect(r.reservations.mock.calls).toEqual([[undefined,s],["two",s]]);
    expect(out.snapshot.reservations).toMatchObject({state:"complete",records:[{id:"r1"},{id:"r2"}]});
    expect(out.instanceCalls).toBe(2);expect(out.reservationCalls).toBe(2);
  });
  it("preserves partial evidence after a failed later reservation page",async()=>{
    const r=reader();
    r.reservations.mockResolvedValueOnce({ReservedDBInstances:[reserved("r1")],Marker:"two"}).mockRejectedValueOnce(new Error("timeout"));
    const out=await collectCostSnapshot({...scope,includeReservations:true},r,sig());
    expect(out.snapshot.reservations).toMatchObject({state:"partial",records:[{id:"r1"}]});
    expect(out.gaps).toContainEqual(expect.objectContaining({source:"reservations",code:"timeout"}));
  });
  it("stops on repeated cursors and duplicate records",async()=>{
    for(const second of [{ReservedDBInstances:[reserved("r2")],Marker:"next"},{ReservedDBInstances:[reserved("r1")]}]){
      const r=reader();r.reservations.mockResolvedValueOnce({ReservedDBInstances:[reserved("r1")],Marker:"next"}).mockResolvedValueOnce(second);
      const out=await collectCostSnapshot({...scope,includeReservations:true},r,sig());
      expect(out.reservationCalls).toBe(2);expect(out.snapshot.reservations.state).toBe("partial");
    }
  });
  it("enforces page and record bounds",async()=>{
    const r=reader();let n=0;r.reservations.mockImplementation(async()=>({ReservedDBInstances:[reserved("r"+n)],Marker:"page"+(++n)}));
    const out=await collectCostSnapshot({...scope,includeReservations:true},r,sig());
    expect(out.reservationCalls).toBe(MAX_RESERVATION_PAGES);expect(out.snapshot.reservations.state).toBe("partial");
    const q=reader();q.reservations.mockResolvedValueOnce({ReservedDBInstances:Array.from({length:100},(_,i)=>reserved("r"+i)),Marker:"more"});
    const b=await collectCostSnapshot({...scope,includeReservations:true},q,sig());
    expect(b.reservationCalls).toBe(1);expect(b.snapshot.reservations.state).toBe("partial");
  });
  it("does not coerce an unsupported reservation state into inactive",async()=>{
    const r=reader();r.reservations.mockResolvedValueOnce({ReservedDBInstances:[{...reserved("r1"),State:"unexpected"}]});
    const out=await collectCostSnapshot({...scope,includeReservations:true},r,sig());
    expect(out.snapshot.reservations).toEqual({state:"unavailable",records:[]});
  });
  it("stops scheduling calls on cancellation",async()=>{
    const controller=new AbortController(),r=reader();
    r.instance.mockImplementationOnce(async(id)=>{controller.abort();return {DBInstances:[row(id)]};});
    await expect(collectCostSnapshot({...scope,includeReservations:true},r,controller.signal)).rejects.toThrow("cancelled");
    expect(r.instance).toHaveBeenCalledTimes(1);expect(r.reservations).not.toHaveBeenCalled();
  });
  it("SDK adapter uses only the two read operations and forwards cancellation",async()=>{
    const client=new RDSClient({region:"us-east-1",credentials:{accessKeyId:"fixture",secretAccessKey:"fixture"},maxAttempts:1});
    const send=vi.spyOn(client,"send").mockImplementation((async()=>({})) as never);
    try{
      const r:CostReader=createRdsCostReader(client),s=sig();
      await r.instance("db-a",s);await r.reservations("next",s);
      expect(send.mock.calls[0]?.[0]).toBeInstanceOf(DescribeDBInstancesCommand);
      expect(send.mock.calls[0]?.[0].input).toEqual({DBInstanceIdentifier:"db-a"});
      expect(send.mock.calls[1]?.[0]).toBeInstanceOf(DescribeReservedDBInstancesCommand);
      expect(send.mock.calls[1]?.[0].input).toEqual({MaxRecords:100,Marker:"next"});
      expect(send.mock.calls[0]?.[1]).toMatchObject({abortSignal:s});
    }finally{send.mockRestore();client.destroy();}
  });
});
