import { describe, expect, it } from "vitest";
import { z } from "zod";
import { prepareQualifiedEnvelope, QUALIFIED_PROTOCOL } from "../../src/protocol/index.js";

const findings = z.strictObject({ samples: z.array(z.number()), note: z.string() });
const good = () => ({
  protocol: QUALIFIED_PROTOCOL, tool: "sample_health", generated_at: "2026-01-01T12:00:00.000Z",
  scope: { resource: "fixture", window: "fixed" },
  decision: { verdict:"nominal",headline:"Two samples in range",score:100,score_semantics:"Percent of samples in range",confidence:0.8,counts:{samples:2},rationale:["Two valid observations."] },
  onset: { detected:false,first_breach_at:null,last_breach_at:null,ongoing:false,duration_minutes:null,signal:null,source:null,method:"fixture threshold" },
  join: { keys:[],sources:[{source:"fixture",status:"ok",records:2,latency_ms:0}],edges:[],correlations:[] },
  memory: { key:"fixture",store:"disabled",previous_run_at:null,runs_seen:0,trend:"unknown",deltas:{},baseline:null,new_items:[],resolved_items:[],persisted:false },
  impact: { summary:"No observed impact",affected_count:0,affected_resources:[],blast_radius:{},estimated_cost_usd:null,cost_model:null },
  next_actions:[],degraded:[],skill:{skill:"sample",version:"1",path:"SKILL.md",rules:[],interpret:["Read samples."]},
  findings:{samples:[1,2],note:"normal"}
});
const check = (raw: unknown, max?: number) => prepareQualifiedEnvelope("sample_health",raw,findings,max);
describe("qualified publication boundary", () => {
  it("returns a lossless structured and serialized result", () => {
    const input=good();const r=check(input);expect(r.ok).toBe(true);
    if(!r.ok)throw Error(r.reason);
    expect(JSON.parse(r.json)).toEqual(input);
    expect(r.envelope).toEqual(input);
    expect(r.utf8Bytes).toBe(new TextEncoder().encode(r.json).byteLength);
  });
  it("does not convert text or old structured results into a verdict", () => {
    expect(check({content:"looks healthy"})).toEqual({ok:false,reason:"invalid_envelope"});
    expect(check({content:"legacy",structured:{decision:"maybe"}})).toEqual({ok:false,reason:"invalid_envelope"});
  });
  it("rejects a wrong tool identity", () => expect(check({...good(),tool:"other"})).toEqual({ok:false,reason:"wrong_tool"}));
  it("requires the tool-specific findings schema", () => expect(check({...good(),findings:{samples:["bad"],note:"x"}})).toEqual({ok:false,reason:"invalid_envelope"}));
  it("rejects unknown fields rather than silently losing evidence", () => {
    expect(check({...good(),unknownEvidence:"important"})).toEqual({ok:false,reason:"invalid_envelope"});
    const input=good();expect(check({...input,decision:{...input.decision,extraEvidence:"important"}})).toEqual({ok:false,reason:"invalid_envelope"});
  });
  it("rejects non-JSON values without echoing input", () => {
    expect(check({...good(),findings:{samples:[Infinity],note:"private value"}})).toEqual({ok:false,reason:"non_json_result"});
    expect(check({...good(),findings:{samples:[1],note:undefined}})).toEqual({ok:false,reason:"non_json_result"});
  });
  it("requires explicit score semantics and rationale", () => {
    const a=good();a.decision.score_semantics=" ";expect(check(a)).toEqual({ok:false,reason:"invalid_semantics"});
    const b=good();b.decision.rationale=[];expect(check(b)).toEqual({ok:false,reason:"invalid_semantics"});
  });
  it("rejects out-of-range confidence and scores", () => {
    const a=good();a.decision.confidence=1.1;expect(check(a)).toEqual({ok:false,reason:"invalid_envelope"});
    const b=good();b.decision.score=-1;expect(check(b)).toEqual({ok:false,reason:"invalid_envelope"});
  });
  it("rejects contradictory or impossible onset information", () => {
    const a=good();a.onset.ongoing=true;expect(check(a)).toEqual({ok:false,reason:"invalid_semantics"});
    expect(check({...good(),generated_at:"2026-02-30T00:00:00Z"})).toEqual({ok:false,reason:"invalid_semantics"});
    const b=good();b.onset.detected=true;expect(check(b)).toEqual({ok:false,reason:"invalid_semantics"});
  });
  it("requires nonnegative counts and source latency", () => {
    const a=good();a.join.sources[0]!.records=-1;expect(check(a)).toEqual({ok:false,reason:"invalid_semantics"});
    const b=good();b.join.sources[0]!.latency_ms=-1;expect(check(b)).toEqual({ok:false,reason:"invalid_semantics"});
  });
  it("requires an explicit cost model for monetary estimates", () => {
    const a=good();expect(check({...a,impact:{...a.impact,estimated_cost_usd:10}})).toEqual({ok:false,reason:"invalid_semantics"});
  });
  it("rejects invalid degradation penalties", () => {
    expect(check({...good(),degraded:[{source:"fixture",code:"partial_data",reason:"limited",impact:"scope",confidence_penalty:2}]})).toEqual({ok:false,reason:"invalid_semantics"});
  });
  it("does not strip evidence to meet the UTF-8 byte limit", () => {
    const input=good();input.findings.note="é".repeat(1000);
    const r=check(input);expect(r.ok).toBe(true);if(!r.ok)throw Error(r.reason);
    expect(r.utf8Bytes).toBeGreaterThan(r.json.length);
    expect(check(input,r.utf8Bytes-1)).toEqual({ok:false,reason:"payload_too_large"});
    expect(check(input,r.utf8Bytes).ok).toBe(true);
    expect(input.findings.note).toBe("é".repeat(1000));
  });
  it("rejects invalid configuration", () => {
    expect(check(good(),0)).toEqual({ok:false,reason:"invalid_configuration"});
    expect(check(good(),65537)).toEqual({ok:false,reason:"invalid_configuration"});
  });
});
