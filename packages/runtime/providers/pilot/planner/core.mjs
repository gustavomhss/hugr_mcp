// Pure pilot compiler; no provider I/O or user-code evaluation.
import { correlationSpec, correlationContract } from "../correlation.mjs";

import { invalid } from "./diagnostics.mjs";
import { entities, relation, collectionsFor, queryStreams } from "../catalog/relations.mjs";

export const outputLimits=Object.freeze({fields:16,limit:100});

export function makePlanner({contracts,preflight,digest}) {
  const questions=new Set(["investigate_deployment_regression","investigate_payment_failure","investigate_revenue_drop","investigate_latency_spike","investigate_incident_blast_radius","investigate_cost_anomaly"]);
  const collections=entities.flatMap(by=>collectionsFor(by));
  const rowFields=["ref","amountMinor","currency"];
  const types=["number","string","boolean"];
  const own=(o,k)=>Object.hasOwn(o,k);
  const plain=o=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
  const need=(ok,code="invalid_request",detail)=>{
    if(!ok)throw detail ? invalid(code,...detail) : new TypeError(code);
  };
  const clone=v=>JSON.parse(JSON.stringify(v));
  const token=v=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,99}$/.test(v)&&!["constructor","prototype","__proto__"].includes(v);
  const source=v=>token(v)&&/^[a-z][a-z0-9_-]*\/[a-z][a-z0-9_]*$/.test(v);
  const path=v=>typeof v==="string"&&v.length<=96&&/^[A-Za-z][A-Za-z0-9_]*(?:\[\])?(?:\.[A-Za-z][A-Za-z0-9_]*){0,4}$/.test(v)&&v.split(".").every(k=>!["constructor","prototype","__proto__"].includes(k.replace("[]","")));
  const scalar=v=>typeof v==="boolean"||(typeof v==="number"&&Number.isFinite(v)&&Math.abs(v)<=Number.MAX_SAFE_INTEGER)||(typeof v==="string"&&v.length<=160);
  const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
  function exact(o,required,optional=[],detail){
    need(plain(o)&&required.every(k=>own(o,k))&&Object.keys(o).every(k=>required.includes(k)||optional.includes(k)),undefined,detail);
  }
  function list(v,max,check,min=0,detail){
    need(Array.isArray(v)&&v.length>=min&&v.length<=max,undefined,detail);
    for(const x of v)need(check(x),undefined,detail);
  }
  function unique(v,max,check,min=0,detail){
    list(v,max,check,min,detail);
    need(new Set(v).size===v.length,undefined,detail);
  }
  function validateIntent(i){
    const correlate=i?.operation==="correlate";
    const required=["question","use","operation"];
    const optional=correlate?["by","sequence","outcome","groupBy","output"]:["checks","output"];
    const missing=plain(i)&&required.find(k=>!own(i,k));
    exact(i,required,optional,missing?[missing,"a required property","Supply "+missing+" from the query schema."]:
      ["$","only "+[...required,...optional].join(", "),"Use the query schema and remove extra properties."]);
    if(correlate)correlationSpec(i);
    need(questions.has(i.question),undefined,["question","a catalog question ID","Copy a supported question from the catalog."]);
    unique(i.use,6,token,1,["use","a list of distinct card IDs","List each required card once."]);
    need(["check","compare_exposure","correlate"].includes(i.operation),undefined,
      ["operation","a supported operation","Choose the operation from the query schema."]);
    if(i.operation==="check"){
      list(i.checks,24,()=>true,1);
      for(const c of i.checks){exact(c,["card","field","op","value"]);need(i.use.includes(c.card)&&path(c.field)&&["eq","gt","lt","count_gt"].includes(c.op)&&scalar(c.value));}
      need(new Set(i.checks.map(c=>JSON.stringify([c.card,c.field,c.op,c.value]))).size===i.checks.length);
    }else need(!own(i,"checks"));
    if(own(i,"output")){
      const o=i.output;
      need(plain(o)&&["summary","rows"].includes(o.view),undefined,["output.view","summary or rows","Use view: rows to select fields."]);
      if(o.view==="summary")exact(o,["view"],[],["output","only view: summary","Remove fields and limit for a summary."]);
      else{
        const key=["fields","limit"].find(k=>!own(o,k));
        exact(o,["view","fields","limit"],[],[key?"output."+key:"output","view, fields and limit","Include only these three properties for rows."]);
        unique(o.fields,outputLimits.fields,path,1,["output.fields","1 to "+outputLimits.fields+" distinct field paths","List each published field once."]);
        need(Number.isSafeInteger(o.limit)&&o.limit>=1&&o.limit<=outputLimits.limit,"invalid_page_limit",
          ["output.limit","integer from 1 to "+outputLimits.limit,"Set a page size, e.g. limit: 25."]);
      }
    }
  }
  function validateHost(cards,selected,available){
    unique(selected,38,source);unique(available,collections.length,x=>collections.includes(x));list(cards,38,()=>true);
    const map=new Map();
    for(const c of cards){
      exact(c,["id","source","measure","grain","unit","clock","keys","fields","modes","requires"]);
      need(token(c.id)&&source(c.source)&&token(c.measure)&&!map.has(c.id));
      for(const k of ["grain","unit","clock"])need(typeof c[k]==="string"&&c[k].trim().length>0&&c[k].length<=160);
      unique(c.keys,32,path);need(plain(c.fields)&&Object.keys(c.fields).length<=128);
      for(const [f,t] of Object.entries(c.fields))need(path(f)&&types.includes(t));
      unique(c.modes,2,x=>["diagnostic","linked"].includes(x),1);unique(c.requires,16,token);
      map.set(c.id,c);
    }
    return map;
  }
  const variants=s=>s?.anyOf??s?.oneOf??(s?[s]:[]);
  function schemasAt(root,field){
    let current=variants(root);
    for(const part of field.split(".")){
      const array=part.endsWith("[]"),key=array?part.slice(0,-2):part;
      current=current.flatMap(s=>s.properties&&own(s.properties,key)?variants(s.properties[key]):[]);
      if(array)current=current.flatMap(s=>s.type==="array"?variants(s.items):[]);
    }
    return current.filter(s=>s.type!=="null");
  }
  const kind=s=>s.type==="integer"?"number":s.type;
  function fieldType(contract,field){
    const ts=[...new Set(schemasAt(contract.answer,field).map(kind))];
    return ts.length===1&&types.includes(ts[0])?ts[0]:null;
  }
  function accepts(contract,c){
    const t=fieldType(contract,c.field);
    if(!t||t!==typeof c.value)return false;
    if(c.op==="gt"||c.op==="lt")return t==="number";
    return c.op==="eq"&&schemasAt(contract.answer,c.field).some(s=>kind(s)===t&&(!s.enum||s.enum.includes(c.value))&&(!own(s,"const")||s.const===c.value));
  }
  const blocked=(status,needs)=>({status,route:null,request:null,needs:[...new Set(needs)].sort().slice(0,80)});
  const ready=(route,request)=>({status:"ready",route,request,needs:[]});
  function compile(raw){
    exact(raw,["intent","cards","selected","available"]);
    const {intent,cards,selected,available}=raw;
    validateIntent(intent);const map=validateHost(cards,selected,available);
    const absent=[],bad=[],chosen=[];
    for(const id of intent.use){
      const card=map.get(id);
      if(!card){absent.push("missing_card:"+id);continue;}
      if(!selected.includes(card.source))absent.push("source_not_selected:"+card.source);
      const contract=contracts().get(card.source);
      if(!contract)bad.push("unpublished_source:"+card.source);
      else if(Object.entries(card.fields).some(([f,t])=>fieldType(contract,f)!==t))bad.push("card_schema_mismatch:"+id);
      chosen.push({card,contract});
    }
    if(new Set(chosen.map(x=>x.card.source)).size!==chosen.length)bad.push("duplicate_source");
    const rows=intent.output?.view==="rows";
    const correlate=intent.operation==="correlate";
    const projection=correlate?correlationContract(intent.by).fields:rowFields;
    if(rows&&intent.output.fields.some(f=>!projection.includes(f)))bad.push("unsupported_row_projection");
    if(intent.operation==="compare_exposure"||correlate){
      const by=correlate?intent.by:'order';
      const streams=queryStreams(intent);
      const {capabilities,questions,hostEvents}=relation(by,streams);
      if(!(correlate?questions.includes(intent.question):intent.question==='investigate_deployment_regression'))bad.push("unsupported_linked_question");
      if(intent.use.length!==capabilities.length)bad.push(capabilities.length===2?"linked_requires_exactly_two_cards":"linked_capability_count_mismatch");
      for(const {source,measure,requires} of capabilities){
        const found=chosen.find(({card})=>card.source===source&&card.measure===measure);
        if(!found)absent.push("missing_measure:"+measure);
        else if(hostEvents ? !found.card.modes.includes("diagnostic") :
          !found.card.modes.includes("linked")||found.card.requires.length!==requires.length||!requires.every(x=>found.card.requires.includes(x)))bad.push("incompatible_linked_capability:"+found.card.id);
      }
      for(const {card} of chosen)if(!capabilities.some(c=>c.source===card.source&&c.measure===card.measure))bad.push("incompatible_linked_measure:"+card.id);
      for(const x of collectionsFor(by,streams))if(!available.includes(x))absent.push("missing_collection:"+x);
      if(!absent.length&&!bad.length)return ready("linked",{question:intent.question,operation:intent.operation,use:[...intent.use],...(correlate?{match:correlationSpec(intent)}:{})});
    }else{
      if(rows)bad.push("rows_unsupported_for_diagnostic_or_composition");
      const steps=[];
      for(const {card,contract} of chosen){
        if(!card.modes.includes("diagnostic"))bad.push("diagnostic_mode_unavailable:"+card.id);
        const checks=intent.checks.filter(c=>c.card===card.id);
        if(!checks.length||checks.length>4)bad.push("invalid_check_count:"+card.id);
        const rowPaths=new Set();
        for(const c of checks){
          if(!own(card.fields,c.field))bad.push("unknown_field:"+card.id+":"+c.field);
          else if(!contract||!accepts(contract,c))bad.push("incompatible_predicate:"+card.id+":"+c.field);
          if(c.field.includes("[]")){
            const prefix=c.field.split("[]")[0];
            if(rowPaths.has(prefix))bad.push("ambiguous_rows:"+card.id);
            rowPaths.add(prefix);
          }
        }
        steps.push({id:card.source,checks:checks.map(({field,op,value})=>({field,op,value}))});
      }
      if(!absent.length&&!bad.length){
        if(steps.length===1)return ready("diagnostic",steps[0]);
        const request={plan:{version:2,match:"all",steps}};
        try{preflight(request);}catch{return blocked("unsupported",["composition_preflight_failed"]);}
        return ready("composition",request);
      }
    }
    return blocked(bad.length?"unsupported":"missing",[...bad,...absent]);
  }
  function fingerprint(card,contract,intent){
    const extra=intent.operation==="correlate"?{correlation:correlationContract(intent.by,queryStreams(intent))}:{};
    return digest({...extra,card:{...card,keys:[...card.keys].sort(),modes:[...card.modes].sort(),requires:[...card.requires].sort()},contract});
  }
  function portable(intent,map){
    for(const c of intent.checks??[])if(typeof c.value==="string"){
      const ss=schemasAt(contracts().get(map.get(c.card).source).answer,c.field);
      need(ss.some(s=>s.enum?.includes(c.value)||s.const===c.value),"nonportable_string_value");
    }
    return {...clone(intent),output:clone(intent.output??{view:"summary"})};
  }
  function saveIntent(raw){
    need(compile(raw).status==="ready","intent_not_ready");
    const map=validateHost(raw.cards,raw.selected,raw.available);
    const intent=portable(raw.intent,map);
    const capabilities=intent.use.map(id=>{const card=map.get(id);return{id,source:card.source,semantics:fingerprint(card,contracts().get(card.source),intent)};});
    const body={version:1,intent,capabilities};
    return {...body,digest:digest(body)};
  }
  function reuseIntent(raw){
    exact(raw,["saved","cards","selected","available"]);
    const {saved,cards,selected,available}=raw;
    exact(saved,["version","intent","capabilities","digest"]);need(saved.version===1&&hex(saved.digest));validateIntent(saved.intent);
    list(saved.capabilities,6,()=>true,1);need(saved.capabilities.length===saved.intent.use.length);
    for(const [i,pin] of saved.capabilities.entries()){
      exact(pin,["id","source","semantics"]);need(pin.id===saved.intent.use[i]&&source(pin.source)&&hex(pin.semantics));
    }
    const body={version:saved.version,intent:saved.intent,capabilities:saved.capabilities};
    need(digest(body)===saved.digest,"saved_digest_mismatch");
    const map=validateHost(cards,selected,available),stale=[];
    for(const pin of saved.capabilities){
      const card=map.get(pin.id),contract=card&&contracts().get(card.source);
      if(card&&(!contract||card.source!==pin.source||fingerprint(card,contract,saved.intent)!==pin.semantics))stale.push("changed_capability:"+pin.id);
    }
    const result=compile({intent:saved.intent,cards,selected,available});
    if(stale.length)return blocked("unsupported",[...stale,...result.needs]);
    if(result.status==="ready")portable(saved.intent,map);
    return result;
  }
  return {compile,saveIntent,reuseIntent};
}
