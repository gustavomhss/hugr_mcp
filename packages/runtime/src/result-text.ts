import { summaryObservations } from "./summary-observations.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/** The JSON text remains the default for clients that consume only content.
 * Summary mode is explicitly selected by the local operator, never by an
 * agent's tool arguments. The validated structuredContent stays identical.
 */
export type ResultTextMode = "json" | "summary";
export function readResultTextMode(value:string|undefined):ResultTextMode {
  if(value===undefined||value==="json")return "json";
  if(value==="summary")return "summary";
  throw Error("invalid_result_text_mode");
}

export function compactResultText(result:CallToolResult, mode:ResultTextMode):CallToolResult {
  if(mode!=="summary"||result.isError===true||!result.structuredContent)return result;
  const envelope=result.structuredContent;
  // Only transform the single complete JSON fallback produced by the
  // validated local registry. Do not touch arbitrary or multi-part results.
  const item=result.content.length===1?result.content[0]:undefined;
  if(item?.type!=="text"||item.text!==JSON.stringify(envelope))return result;
  const decision=envelope.decision;
  if(typeof envelope.tool!=="string"||!decision||typeof decision!=="object"||Array.isArray(decision))return result;
  const d=decision as Record<string,unknown>;
  if(typeof d.headline!=="string"||typeof d.verdict!=="string"||typeof d.score!=="number"||typeof d.confidence!=="number")return result;
  // Avoid emitting an unbounded second copy of provider-controlled content.
  const headline=d.headline.length<=240?d.headline:"See validated structuredContent for the full decision.";
  const facts = summaryObservations(envelope.tool, envelope.findings);
  if (facts === null) return result;
  const text=JSON.stringify({tool:envelope.tool,verdict:d.verdict,headline,score:d.score,confidence:d.confidence,...facts,evidence:"Full validated result in structuredContent; this text is a summary."});
  if(Buffer.byteLength(text,"utf8")>=Buffer.byteLength(item.text,"utf8"))return result;
  return {...result,content:[{type:"text",text}]};
}
