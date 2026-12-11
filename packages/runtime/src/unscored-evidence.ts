// Separate error contract for valid offline observations that cannot be scored.
// This does not relax or manufacture a successful hugr/1 decision.
import { z } from "zod";
import { DEFAULT_QUALIFIED_PAYLOAD_BYTES,MAX_QUALIFIED_PAYLOAD_BYTES,type QualificationFailure } from "@hugr-datadog/shared/protocol";

export const UNSCORED_PROTOCOL="hugr/unscored/1" as const;
export function unscoredEvidenceSchema<F extends z.ZodType>(findings:F){
  return z.object({
    protocol:z.literal(UNSCORED_PROTOCOL),
    tool:z.string().regex(/^[a-zA-Z0-9_.-]{1,128}$/),
    error:z.literal("insufficient_evidence"),
    findings,
  }).strict();
}
const fail=(reason:QualificationFailure)=>({ok:false as const,reason});
const canonical=(value:z.output<ReturnType<typeof z.json>>):string=>{
  if(value===null||typeof value!=="object")return JSON.stringify(value);
  if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
  return "{"+Object.keys(value).sort().map(key=>JSON.stringify(key)+":"+canonical(value[key]!)).join(",")+"}";
};

/** Validate only explicit, tool-specific findings. Reject non-JSON values and
 * schema stripping/coercion instead of quietly losing evidence. The byte cap
 * applies to this canonical payload; MCP text and structured copies add wire
 * overhead, just as they do for successful hugr/1 results.
 */
export function prepareUnscoredEvidence<F extends z.ZodType>(
  expectedTool:string,raw:unknown,findings:F,maxBytes=DEFAULT_QUALIFIED_PAYLOAD_BYTES,
){
  if(!/^[a-zA-Z0-9_.-]{1,128}$/.test(expectedTool)
    ||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>MAX_QUALIFIED_PAYLOAD_BYTES){
    return fail("invalid_configuration");
  }
  try{
    if(!z.json().safeParse(raw).success)return fail("non_json_result");
  }catch{return fail("non_json_result");}
  let parsed;
  try{parsed=unscoredEvidenceSchema(findings).safeParse(raw);}
  catch{return fail("invalid_envelope");}
  if(!parsed.success)return fail("invalid_envelope");
  if(parsed.data.tool!==expectedTool)return fail("wrong_tool");
  try{
    const original=z.json().parse(raw),checked=z.json().parse(parsed.data);
    if(canonical(original)!==canonical(checked))return fail("invalid_envelope");
    const json=JSON.stringify(checked),utf8Bytes=new TextEncoder().encode(json).byteLength;
    if(utf8Bytes>maxBytes)return fail("payload_too_large");
    return {ok:true as const,evidence:parsed.data,json,utf8Bytes};
  }catch{return fail("non_json_result");}
}
