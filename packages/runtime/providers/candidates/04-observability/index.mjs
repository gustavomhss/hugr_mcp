// Experimental only: no stable registry side effects.
import {metrics} from "./metrics.mjs";
import {ai,costPerWork} from "./ai.mjs";
export const collectors=Object.freeze(Object.fromEntries(Object.entries({...metrics,...ai,ai_cost_per_work:costPerWork}).map(([k,v])=>["04-observability/"+k,Object.freeze(v)])));
export {makeCandidateIO} from "./host-io.mjs";
