// Keep the public diagnostic separate from exception messages and Zod issues.
// Only compiler call sites contribute paths (grammar keys and numeric indexes)
// and suggestions (static text or local catalog entries). Never render raw input.
const issues = new WeakMap();

const groups = new WeakMap();

export function compilerIssue(error,{all=false}={}) {
  return (all&&groups.get(error)) || issues.get(error);
}

// Only accept errors produced by the compiler. Keep the first diagnostic
// stable for callers that expect a single error and for archived replays.
export function groupIssues(error,inspect) {
  const first=issues.get(error);
  if(!first)return error;
  const found=new Map([[first.path,first]]);
  let truncated=false;
  function record(failure) {
    const issue=issues.get(failure);
    if(!issue)throw failure;
    if(found.has(issue.path))return;
    if(found.size===8){truncated=true;return;}
    found.set(issue.path,issue);
  }
  try{inspect(record);}catch{
    // Ancillary diagnosis must never replace the original failure.
  }
  if(found.size>1)groups.set(error,Object.freeze({...first,issues:Object.freeze([...found.values()]),
    ...truncated?{truncated:true}:{}}));
  return error;
}

export function invalid(code,path,expected,hint) {
  const error = new TypeError(code);
  issues.set(error,Object.freeze({error:code,path,expected,hint}));
  return error;
}

// Validation exceptions keep their original class. Never forward the actual
// Zod issue, including its message, unknown keys or user-defined record paths.
export function compositionError(error,issue=error.issues[0]) {
  const parts=issue.path[0]==='intent'?issue.path.slice(1):issue.path;
  const [root,index,key,n,field]=parts;
  const fail=(path,expected,hint)=>{
    issues.set(error,Object.freeze({error:'invalid_composition',path,expected,hint}));
    return error;
  };
  if (root==='from') {
    if (!Number.isInteger(index)) return fail('from','array of 1 to 38 sources','List each source with its own as and source properties.');
    const base='from['+index+']';
    if (key==='as') return fail(base+'.as','a short alias','Start with a lowercase letter. Use up to 32 letters, digits or underscores.');
    if (key==='source') return fail(base+'.source','a catalog ID','Copy the source ID from the catalog.');
    if (key==='args') return fail(base+'.args','an argument mapping','Use published argument names and scalar values, lists or {input: name}.');
    if (key==='on') return Number.isInteger(n)?
      fail(base+'.on['+n+']','a local field path','Use a path without the alias prefix.') :
      fail(base+'.on','array of 1 to 8 local field paths','List the keys in matching order on each source.');
    if (key==='where' || key==='require') {
      const path=base+'.'+key;
      if (!Number.isInteger(n)) return fail(path,'array of 1 to 8 predicates','Wrap each field, op and value in one list item.');
      const rule=path+'['+n+']';
      if (field==='op') return fail(rule+'.op','eq, gt or lt','Use eq for strings and booleans. Only numbers support gt or lt.');
      if (field==='field') return fail(rule+'.field','a local field path','Use a path from this source without the alias prefix.');
      if (field==='value') return fail(rule+'.value',key==='where'?'a scalar or {input: name}':'a scalar','Use a number, boolean or short string of the field type.');
      return fail(rule,'only field, op and value','Specify one predicate per list item.');
    }
    return fail(base,'as, source and optional args, on, where, require','Use only source properties inside from.');
  }
  if (root==='join') {
    if (index==='maxRows') return fail('join.maxRows','integer from 1 to 1000000','Bound the number of rows produced by the join.');
    if (index==='mode') return fail('join.mode','many_to_many','Omit join for the default matching behavior.');
    return fail('join','a mapping with mode and maxRows','Use mode: many_to_many with a bounded maxRows or omit join.');
  }
  if (root==='inputs') return fail('inputs','a mapping of typed inputs','Declare numeric min and max, string enum or boolean type. Reference with {input: name}.');
  if (root==='select') return fail('select','a mapping of column names to alias.field strings','Give each column a short name starting with a lowercase letter.');
  if (root==='output') return fail('output','pageSize 1 to 100, optional coverage, maxRows and fields',
    'Use complete or verified coverage. Map output field names to string, number or boolean.');
  if (root==='limit') return fail('limit','integer from 1 to 100','Set the page size, e.g. limit: 25.');
  if (root==='digest' || root==='contracts' || root==='version') return fail(root,'an unmodified saved query','Recompile the original declaration.');
  return fail('$','operation, from, select, limit and optional inputs, join','Use operation: compose and remove unsupported properties.');
}
