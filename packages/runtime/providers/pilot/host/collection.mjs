// One session allowance across provider branches, including their pagination.
// Only trusted adapters create branches. No URLs or read budgets in the YAML.
import { z } from 'zod';
import { prepareConnection, providerFor } from '../../transport.mjs';
import { digest } from '../planner/index.mjs';

export function collection({scope,minimum,branches,validateTime,assemble}, maxReads, deps) {
  const cap = Math.min(32,z.int().min(0).max(192).parse(maxReads));
  const now = () => Math.floor((deps.clock ?? Date.now)()/1000);
  validateTime(now());
  const plan = {providerSources:branches.map(b=>b.source),minProviderReads:minimum,
    maxProviderReads:cap,ready:cap>=minimum,scope:structuredClone(scope)};
  const byProvider = Object.fromEntries(plan.providerSources.map(id=>[providerFor(id),0]));
  let reads = 0;
  async function collect(signal) {
    const t = now();
    validateTime(t);
    if (!plan.ready) throw Error('read_limit');
    const controller = new AbortController();
    const active = AbortSignal.any([signal,controller.signal]);
    // Preflight all connections before the first GET.
    const start = branches.map(({source,connection,connections,read})=>{
      const bind = config=>prepareConnection(source,config,{...deps,reserveRead(){
        if (reads>=cap) throw Error('read_limit');
        reads++;
        byProvider[providerFor(source)]++;
      }});
      if (connections) {
        const opens=connections.map(bind);
        return async ()=>read(i=>opens[i](t,active));
      }
      const open=bind(connection);
      return ()=>open(t,active).then(read);
    });
    const jobs = start.map(run=>run());
    try {
      const results = await Promise.all(jobs);
      active.throwIfAborted();
      const evidence = assemble(...results);
      const counts = Object.fromEntries(Object.entries(evidence).filter(([,v])=>Array.isArray(v))
        .map(([name,rows])=>[name,rows.length]));
      return {evidence,collection:{providerReads:reads,byProvider:{...byProvider},...counts,
        evidenceSha256:digest(evidence)}};
    } catch (error) {
      controller.abort();
      await Promise.allSettled(jobs);
      throw error;
    }
  }
  return {plan,collect};
}
