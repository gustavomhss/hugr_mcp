import { diagnosticContracts, diagnosticFields } from '../../composition/contracts.mjs';
import { buildCatalog } from './core.mjs';
import { definitions } from './definitions.mjs';

let catalog;
function localCatalog() {
  if (!catalog) catalog = buildCatalog(diagnosticContracts().keys(), diagnosticFields(definitions.map(d => d.source)));
  return catalog;
}
export function discover(request) { return localCatalog().discover(request); }
export function outputInfo(id) { return localCatalog().outputInfo(id); }
export function selectedCards(selected) { return localCatalog().selectedCards(selected); }
