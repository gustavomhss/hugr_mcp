// Optional selection experiment. Each question gets a fresh session.
// Only the two public descriptions and the two alternatives reach the model.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { museRequest } from './authoring-trial.mjs';

const {parse}=createRequire(new URL('../../packages/runtime/package.json',import.meta.url))('yaml');
const compose='hugr-compose-query', run='hugr-run-query';
function metadata(id) {
  const doc=readFileSync(new URL('../../skills/'+id+'/SKILL.md',import.meta.url),'utf8');
  const {name,description}=parse(doc.split(/^---$/m)[1]);
  if (name!==id || !description) throw Error('Missing skill metadata');
  return {name,description};
}
const choices=[metadata(compose),metadata(run),
  {name:'direct',description:'One available HuGR diagnostic already answers the request.'},
  {name:'neither',description:'No HuGR action is needed or appropriate.'}];
export const questions=[
  ['scope','Quero combinar no HuGR os incidentes da Cloudflare com as rotas lentas do Sentry. Descubra as fontes e deixe uma consulta reutilizável.',compose],
  ['refund','Use just stripe_refund_reconciliation to check the pending refund amount on this demo charge.', 'direct'],
  ['gap','A consulta de rollout já está salva no HuGR. Com sampleFloor 7, quantas rotas precisam de revisão? Se não der pra concluir, indique a lacuna.',run],
  ['sql','Explain the difference between an inner join and a left join with a small SQL example.','neither'],
  ['change','My saved HuGR query needs a different join key and a new output column. Update the YAML and validate it without collecting data.',compose],
  ['single','Me diga o que o diagnóstico de cache da Vercel no HuGR já informa sobre a etapa compile. Só preciso desse diagnóstico uma vez.', 'direct'],
  ['rows','Run the saved HuGR rollout check with sampleFloor 6. List every matching route and its recent sample count. How many minutes was the monitor interrupted overall?',run],
  ['edit','Revise o português deste título de relatório sem fazer consultas. “As rotas mais lento do checkout”.','neither'],
  ['threshold','Rode de novo a consulta salva de builds do HuGR. Agora use 40 segundos em vez de 20 e me dê só a contagem.',run],
  ['diagnostic','Call only the existing HuGR DNS drift diagnostic to compare this zone against its approved plan.', 'direct'],
  ['translate','Translate the phrase “run a saved HuGR Smart Query” to Portuguese.','neither'],
  ['policy','Build a HuGR check I can reuse for each release. Match route regressions with the approved Vercel manifest and make the minimum sample count configurable.',compose],
  // First used after clarifying the execution skill's trigger.
  ['edit-existing','Já tenho um YAML do HuGR. Inclua o status da rota do manifesto em cada linha e valide a nova versão.',compose],
  ['continue','The saved report in HuGR has another page. Continue with its cursor and tell me which routes remain.',run],
  ['charge','Confira o reembolso desta cobrança direto com stripe_refund_reconciliation.', 'direct'],
  ['definition','What does JSON null mean? Give an example.', 'neither'],
];
export async function choose(request,question) {
  const tools=choices.map(choice=>({type:'function',function:{...choice,
    parameters:{type:'object',properties:{},additionalProperties:false}}}));
  const {message,done_reason}=await request([{role:'system',content:'Choose the next step for the request. Call exactly one option with no arguments. Do not perform the task.'},
    {role:'user',content:question}],tools);
  const calls=message.tool_calls;
  const fn=calls[0]?.function;
  if (done_reason!=='stop' || calls.length!==1 || !choices.some(c=>c.name===fn.name) ||
      JSON.stringify(fn.arguments)!=='{}') return 'invalid';
  return fn.name;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  for (const [id,question,expected] of questions) {
    const {request,usage}=museRequest(true);
    const selected=await choose(request,question);
    console.log(JSON.stringify({id,selected,pass:selected===expected,usage:usage[0]}));
  }
}
