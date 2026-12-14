import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decide } from "./revenue-decisions.mjs";
const fixtures=JSON.parse(readFileSync(new URL("../../../docs/smart-queries/01-revenue/casos.json",import.meta.url),"utf8"));
function match(actual,expected,path="expected"){
 if(typeof expected==="number"&&typeof actual==="number")return Math.abs(actual-expected)<=1e-8?[]:[{path,actual,expected}];
 if(expected===null||typeof expected!=="object")return actual===expected?[]:[{path,actual,expected}];
 if(Array.isArray(expected)){if(!Array.isArray(actual))return[{path,actual,expected}];if(path.endsWith(".rows")&&expected.every(x=>x&&typeof x==="object"&&x.dispute))return expected.flatMap(x=>match(actual.find(a=>a.dispute===x.dispute),x,path+"."+x.dispute));if(actual.length!==expected.length)return[{path,actual,expected}];return expected.flatMap((x,k)=>match(actual[k],x,path+"["+k+"]"))}
 if(!actual||typeof actual!=="object")return[{path,actual,expected}];return Object.keys(expected).flatMap(k=>match(actual[k],expected[k],path+"."+k));
}
for(const x of fixtures.cases)test(x.candidate+" "+x.scenario,()=>assert.deepEqual(match(decide(x.candidate,x.input),x.expected),[]));
