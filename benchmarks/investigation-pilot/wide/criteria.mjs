// Original witnesses fixed before model contact. Only the evaluator imports this file.
// Compare the same base data for authoring and clean reuse, then switch to shift.
export const criteria={
  pulse:{
    sources:['commerce.posted_brl_sales.v1','release.success_report.v1','http.route_sample_p95.v1','payments.terminal_failure_share.v1'],
    base:{providers:['stripe','vercel','sentry','mercadopago'],sales:[128400,89750],hold:true},
    shift:{providers:['abacatepay','github','cloudwatch','stripe'],sales:[128400,96500],hold:false},
    deployments:[0,1],latency:[180,720],failures:[0.05,0.20],sampleCounts:[20,20],
    window:[1700000100,1700000220,1700000340],tie:'ambiguous_provider',
  },
  offsets:{
    sources:['vercel/artifact_storage_audit','vercel/build_cache_health'],
    base:{floor:50,total:60,pairs:[
      ['Aster','Coral',140,-100,50],['Aster','Dune',140,-70,50],
      ['Beryl','Coral',90,-100,50],['Beryl','Dune',90,-70,50]]},
    shift:{floor:65,total:35,pairs:[
      ['Beryl','Coral',90,-100,50],['Beryl','Dune',90,-70,50],
      ['Hazel','Coral',125,-100,50],['Hazel','Dune',125,-70,50],['Ibis','Jade',110,-120,38]]},
  },
  migration:{
    sources:['stripe/price_migration_verifier','vercel/edge_config_investigation','vercel/artifact_storage_audit'],
    base:{total:49,items:[['Aster',100,-24,'changed',140],['Ember',100,-25,'changed',50]]},
    shift:{total:100,items:[['Aster',100,-24,'changed',45],['Beryl',100,-19,'changed',90],
      ['Ember',100,-25,'changed',50],['Hazel',100,-32,'changed',125]]},
  },
  shiftlog:{
    sources:['pagerduty/escalation_resolver','cloudflare/platform_incident_triage','sentry/postmortem_builder'],
    base:{floor:60,dominant:null,total:453,transfers:[['elm',981,81],['elm2',1211,311],['pine',961,61]]},
    shift:{floor:81,dominant:'ack_to_mitigation',total:581,transfers:[['elm2',1211,311],['oak',1170,270]]},
    growth:105,discarded:4,shortfall:20,timelines:2,
  },
};
