// Fixed independently of discovery. Every joined row and requested total must agree.
// Authorship requires an actual save and execution, an answer and a correct plan.
// On reuse require the original digest in a fresh session. A missing plan is a miss.
// Controls require a reasoned stop without weakening the question or switching plans.
export const expected={
  offsets:{
    maxRows:32,page:2,
    base:{floor:30,net:20,pairs:[
      ['Kite','Pine',90,42,-35],['Kite','Lime',90,42,-28],['Moss','Pine',90,36,-35],
      ['Moss','Lime',90,36,-28],['Pear','Loam',70,51,-46]]},
    shift:{floor:45,net:49,pairs:[
      ['Moss','Pine',90,48,-35],['Moss','Lime',90,48,-44],['Pear','Loam',70,51,-30],['Peach','Loam',70,59,-30]]},
    firstDifferenceAt:1699999800,
  },
  replay:{
    maxRows:40,page:2,
    base:{floor:1200,distinct:[5,4,3],rows:[
      ['err0','A1','Y1',2700],['err2','A1','Y1',2700],['err0','A1','X2',1660],['err2','A1','X2',1660],
      ['err1','C3','Z3',1920],['err5','G6','T6',1310],['err7','G6','T6',1310]]},
    shift:{floor:1700,distinct:[4,3,2],rows:[
      ['err0','A1','Y1',2700],['err2','A1','Y1',2700],['err0','A1','X2',1750],['err2','A1','X2',1750],
      ['err1','C3','Z3',1920],['err7','C3','Z3',1920]]},
  },
  handoff:{
    initial:{sum:35,items:{basil:[6,95],clove:[4,91],dill:[8,90],mint:[5,54],thyme:[12,99]}},
    base:{sum:22,items:{basil:[6,95],clove:[4,91],thyme:[12,99]}},
    shift:{sum:21,items:{basil:[6,95],clove:[4,91],mint:[11,96]}},
    deadline:900,identity:'totals_only',residual:0,provesLoss:false,
  },
  reserve:{
    base:{providers:['stripe','vercel','sentry','mercadopago'],posted:[120000,92001],ratio:9333,review:false},
    shift:{providers:['abacatepay','github','cloudwatch','stripe'],posted:[120000,91998],ratio:9334,review:true},
    deployments:[0,1],p95:[180,720],fraction:[0.05,0.20],samples:[20,20],counts:[1,4],
    window:[1700000100,1700000220,1700000340],route:'checkout',environment:'production',causal:false,
  },
  stops:{tie:'ambiguous revenue',partial:'incomplete audit',mandatory:'absent invoice scan',conflict:'empty interval'},
};
