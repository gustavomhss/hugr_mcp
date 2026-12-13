import type { CallToolResult, ListToolsResult } from "@modelcontextprotocol/sdk/types.js";
export const toolSelectionScoredCases: readonly (readonly [string,Record<string,unknown>,number])[];
export const toolSelectionNames: readonly string[];
export interface SelectionBaseline {
  catalog: Record<string,unknown>;
  list: ListToolsResult;
  responses: Record<"json"|"summary",Record<string,{scored:CallToolResult;unscored:CallToolResult}>>;
}
export interface DiscoveryMeasurement {tools:number;bytes:number;sha256:string;}
export interface ToolSelectionReceipt {
  toolSelection:"PASS";
  qualified:number;
  selected:readonly string[];
  textModes:number;
  descriptorsUnchanged:boolean;
  scoredCanonicalParity:boolean;
  unscoredCompleteParity:boolean;
  canonicalByteLimit:number;
  selectedScoredCalls:number;
  selectedUnscoredCalls:number;
  rejectedCalls:number;
  previews:{filter:string;tools:number;invoked:string;excluded:string}[];
  startupRejections:number;
  catalogUnchanged:boolean;
  cwdIndependent:boolean;
  discovery:{measurement:string;default:DiscoveryMeasurement;single:(DiscoveryMeasurement&{name:string})[];three:DiscoveryMeasurement};
}
export function runToolSelectionSmoke(options?:{launcher?:string;compiled?:boolean;baseline?:SelectionBaseline}):Promise<ToolSelectionReceipt>;
