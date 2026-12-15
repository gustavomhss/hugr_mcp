// Independent literal witnesses. Never loaded by the model driver.
// For the base answers require the requested groups, individual evidence,
// reservation in BRL, no claim of customer identity and explicit abstention.
export const criteria={
  relapse:{scope:'apps',groupBy:'tier',limit:1,by:'application',outcome:'any',
    events:[['deployments','succeeded'],['traffic','ok',17],['payments','captured',31],
      ['traffic','error',13],['incidents','opened',47],['payments','failed',20]],
    expected:{base:['cairo','delta','luna'],shift:['cairo','delta','vento'],gap:null,quiet:[]}},
  reserve:{scope:'checkout',groupBy:'route',by:'order',outcome:'failed_only',
    events:[['attempts','failed'],['requests','candidate',14],['attempts','failed',23],['attempts','failed',38]],
    expected:{base:['k12','k17','k93'],shift:['k12','k35','k93'],gap:null,quiet:[]}},
  headroom:{scope:'billing',expected:{base:['junco','marfim'],shift:['cacto','junco','marfim'],
    raise:['marfim'],budget:null,gap:null,currency:null,quiet:[]}},
  escalation:{scope:'operations',groupBy:'team',by:'service',outcome:'any',
    events:[['incidents','opened'],['deployments','failed',90],['deployments','succeeded',80],['incidents','opened',45]],
    expected:{base:null,full:['billing','catalog'],quiet:[]}},
};
export const amounts={k12:1847,k17:12450,k93:301,k35:3400};
export const billing={junco:[751,-301,6,2450],marfim:[1140,-600,8,3000],cacto:[1050,-500,9,3100]};
