// Evaluator-only, literal expected outcomes. Never export with participant prompts.
const expected=(decision,status,metrics,exceptions=null)=>({decision,status,metrics,exceptions});
const ids=(n,a,b)=>Array.from({length:b},(_,i)=>i).concat(Array.from({length:a},(_,i)=>n+i)).map(i=>`o${String(i).padStart(5,'0')}`);
const checkout=(failedOnly,recovered,candidateFailed,baselineFailed,excessOrders)=>({failedOnly,recovered,unresolved:0,atRiskMinor:failedOnly*10000,candidateFailed,baselineFailed,excessOrders});
export const oracle={
 '01':expected('review_candidate','observed',checkout(30,70,27,3,24),ids(1000,27,3)),
 '02':expected('review_issuer','observed',checkout(30,70,15,15,0),ids(1000,15,15)),
 '03':expected('withhold_revision','partial',checkout(30,70,null,null,null),ids(1000,27,3)),
 '04':expected('withhold_revision','partial',checkout(30,70,0,30,null),ids(1000,27,3)),
 '05':expected('follow_up_orders','observed',{failedOnly:10,recovered:90,unresolved:0,atRiskMinor:100000},ids(100,7,3)),
 '06':expected('withhold_total','partial',{failedOnly:null,atRiskMinor:null}),
 '07':expected('review_demand','observed',{beforeMinor:800000,afterMinor:560000,beforeStarts:100,afterStarts:70,beforeCaptured:80,afterCaptured:56}),
 '08':expected('review_conversion','observed',{beforeMinor:800000,afterMinor:560000,beforeStarts:100,afterStarts:100,beforeCaptured:80,afterCaptured:56}),
 '09':expected('mix_shift','observed',{beforeP95:100,afterP95:900,adjustedP95:100}),
 '10':expected('review_slowdown','observed',{beforeP95:100,afterP95:200,adjustedP95:200}),
 '11':expected('review_current_impact','observed',{customers:1,services:1,durationSeconds:90}),
 '12':expected('withhold_recovery','partial',{customers:null,services:null,durationSeconds:null}),
 '13':expected('growth_explains','observed',{beforeMinor:10000,afterMinor:13000,beforePerOrder:100,afterPerOrder:100}),
 '14':expected('review_unit_cost','observed',{beforeMinor:10000,afterMinor:13000,beforePerOrder:100,afterPerOrder:130}),
};
