// Literal witnesses. This module and the checker are outside the driver import graph.
export const expected={
  claims:{
    sources:['stripe/price_migration_verifier','stripe/transaction_dispute_evidence_chain','stripe/balance_fund_flow_reconciliation'],
    base:{floor:25,distinctExcess:100,items:{Maple:[90,63,2],Tulip:[70,37,3]}},
    shift:{floor:40,distinctExcess:157,items:{Maple:[90,63,2],Poppy:[50,50,1],Flax:[80,44,1]}},
    divergence:1699999800,
  },
  conflicts:{
    sources:['pagerduty/related_incident_audit','sentry/incident_triage'],
    base:{floor:900,distinctRules:2,pairs:[['B1','Z7',2101],['B1','X5',1001],['Q2','V1',1555]]},
    shift:{floor:1600,distinctRules:3,pairs:[['B1','Z7',2101],['E6','Y2',1701],['F4','R3',2200]]},
  },
  pressure:{
    sources:['commerce.posted_brl_sales.v1','release.success_report.v1','http.route_sample_p95.v1','payments.terminal_failure_share.v1'],
    base:{providers:['stripe','vercel','sentry','mercadopago'],sales:[123400,95980],afterMean:47.99,activate:true},
    shift:{providers:['abacatepay','github','cloudwatch','stripe'],sales:[123400,96020],afterMean:48.01,activate:false},
    deployments:[0,1],latency:[180,720],share:[0.05,0.20],denominators:[20,20],beforeMean:61.70,
    window:[1700000100,1700000220,1700000340],tie:'http.route_sample_p95.v1',
  },
  drill:{
    sources:['pagerduty/workflow_finder','vercel/build_cache_health','vercel/edge_config_investigation'],
    exploratory:{prepare:11,pack:26,send:44,render:25},
    base:{pack:26,send:44},shift:{pack:26,certify:60},median:31,
  },
};
