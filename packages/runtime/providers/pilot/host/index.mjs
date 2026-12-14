// Internal pilot only. The host binds one authorized snapshot. Agent requests
// never supply source selections, capability metadata or per-order records.
import { discover, selectedCards } from '../catalog/index.mjs';
import { compile, saveIntent, reuseIntent } from '../planner/index.mjs';
import { openReport } from '../evidence/index.mjs';
import { collectionsFor, evidenceEntity } from '../catalog/relations.mjs';
import { openMappedReport } from '../evidence/mapped.mjs';

export function bindPilot({ selected, evidence = {}, deferred = false, streams, entity = evidenceEntity(evidence) }) {
  if (!Array.isArray(selected) || selected.length > 38 ||
      !evidence || typeof evidence !== 'object' || Array.isArray(evidence))
    throw new TypeError('invalid_host');
  const sources = [...selected];
  const collections = collectionsFor(entity,streams);
  const snapshot = { scope: evidence.scope };
  const available = collections.filter(key => Array.isArray(evidence[key]));
  for (const key of available) snapshot[key] = evidence[key];
  const host = { selected: sources, cards: selectedCards(sources), available:deferred ? collections : available };
  const reuse = saved => reuseIntent({ saved, ...host });

  function open(saved) {
    if (deferred) throw new TypeError("collection_required");
    const result = reuse(saved);
    if (result.status !== 'ready') return result;
    // Plain checks still use the existing diagnostic/composition executors.
    if (result.route !== 'linked') throw new TypeError('linked_report_required');
    const { question, output } = saved.intent;
    if ((result.request.match?.by ?? 'order')!==entity) throw TypeError('wrong_host_kind');
    const report = entity!=='order' ? openMappedReport(snapshot,result.request.match) :
      openReport({ question, ...snapshot },result.request.match);
    const {summary,readPage,close,expiresAt} = report;
    if (output.view === 'summary') {
      close();
      return { summary };
    }
    // Bind a private copy of the validated projection. A caller can only
    // continue this report, never expand it by changing the saved object.
    const fields = [...output.fields], limit = output.limit;
    return Object.freeze({ summary, expiresAt, close,
      page: cursor => readPage(cursor === undefined ? {fields, limit} : {fields, limit, cursor}) });
  }
  return Object.freeze({
    discover: (text, limit) => discover({text, limit, selected: sources}),
    plan: intent => compile({intent, ...host}),
    save: intent => saveIntent({intent, ...host}),
    reuse, open,
  });
}
