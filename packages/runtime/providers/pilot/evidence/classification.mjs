// Classification is per source row. A single source row may contribute to
// many matches, so these counts never stand in for a count of joined tuples.
export function classify(sets,sources) {
  const possible=new Map(),verified=new Map();
  const keyed=sets.filter(s=>s.on);
  const contextPasses=sets.every(s=>s.on||s.rows||s.items.length);
  for(const {candidates} of keyed){
    for(const counts of [possible,verified]){
      const keys=new Set();
      for(const item of candidates) if(counts===possible||!item.unknown) keys.add(item.key);
      for(const key of keys) counts.set(key,(counts.get(key)??0)+1);
    }
  }
  const audit=[];
  for(const [i,{as,rows,decisions}] of sets.entries()) {
    if(!rows) continue;
    const counts={included:0,excluded:0,indeterminate:0};
    for(const {index,key,failed,unknown,identity} of decisions) {
      let state,reason,field;
      if(failed){
        state='excluded';reason='predicate_false';field=failed;
      }else if(!contextPasses||keyed.length&&possible.get(key)!==keyed.length){
        state='excluded';reason='no_match';
      }else if(unknown){
        state='indeterminate';reason='unknown_filter';field=unknown;
      }else if(keyed.length&&verified.get(key)!==keyed.length){
        state='indeterminate';reason='uncertain_partner';
      }else{
        state='included';reason='matched';
      }
      counts[state]++;
      audit.push({as,index,state,reason,field:field??null,identity:identity??null});
    }
    sources[i].classification=counts;
  }
  return audit;
}
