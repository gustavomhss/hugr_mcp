import { parseDocument, isMap, isScalar, isSeq } from 'yaml';
import { parseUniqueJSON } from '../../candidates/01-data/json.mjs';
import { loadBytes } from '../../files.mjs';

const maxBytes = 32768;
const invalid = () => { throw new TypeError('invalid_declaration'); };

// Only the JSON data model is portable. Decode nodes directly so tags,
// aliases, merge keys, object keys and repeated keys never change the plan.
export function parseDeclaration(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > maxBytes) invalid();
  try {
    const doc = parseDocument(text, { schema:'core', strict:true, prettyErrors:false,
      version:'1.2', uniqueKeys:true, resolveKnownTags:false });
    if (doc.errors.length || doc.warnings.length || !isMap(doc.contents) ||
        doc.directives.yaml.explicit) invalid();
    function decode(node, depth) {
      if (depth > 16 || !node || node.anchor || node.tag) invalid();
      if (isSeq(node)) return node.items.map(v=>decode(v,depth+1));
      if (isMap(node)) {
        const obj = {};
        for (const {key,value} of node.items) {
          if (!isScalar(key) || key.anchor || key.tag || typeof key.value !== 'string' ||
              ['<<','constructor','__proto__','prototype'].includes(key.value) ||
              Object.hasOwn(obj,key.value)) invalid();
          obj[key.value] = decode(value,depth+1);
        }
        return obj;
      }
      if (!isScalar(node)) invalid();
      const v = node.value;
      if (typeof v === 'number' && (!Number.isFinite(v) || Math.abs(v)>Number.MAX_SAFE_INTEGER)) invalid();
      return v;
    }
    return decode(doc.contents,0);
  } catch { invalid(); }
}

const utf8 = new TextDecoder('utf-8',{fatal:true});
export async function readDeclaration(path) {
  return parseDeclaration(utf8.decode(await loadBytes(path,maxBytes)));
}
export async function readHost(path) {
  return parseUniqueJSON(utf8.decode(await loadBytes(path)));
}
export async function readInputs(path) {
  return parseUniqueJSON(utf8.decode(await loadBytes(path,maxBytes)));
}
