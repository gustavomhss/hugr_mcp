// Only inspect a fully evaluated zero. A scalar gate, missing evidence,
// disjoint join domains or a known empty source need no filter advice.
export function emptyFilters(sets,sources) {
  const empty=sets.filter(s=>!s.items.length);
  if(empty.length!==1||!empty[0].rejected?.length)return [];
  const target=empty[0];
  const peers=sets.filter(s=>s!==target&&s.on).map(s=>new Set(s.items.map(item=>item.key)));
  const counts=new Map();
  for(const {key,index} of target.rejected){
    if(peers.every(peer=>peer.has(key)))counts.set(index,(counts.get(index)??0)+1);
  }
  const {as,where}=target;
  const {examined}=sources.find(s=>s.as===as);
  return Array.from(counts,([index,otherwiseMatching])=>({
    code:'filter_emptied_population',as,field:where[index].field,index,examined,otherwiseMatching,
    hint:'These input rows passed the other predicates and had matching keys. Verify this condition against the question. Keep it if required.',
  }));
}

// The digest ties public hints to the saved declaration. Never return raw
// row data, key values or predicate operands, even on a dynamic run.
export function zeroIssues(saved,summary){
  if(!saved?.digest||summary?.digest!==saved.digest||summary.status!=='evaluated'||
    summary.matchedRows!==0||summary.gaps?.length)return [];
  return summary.zeroIssues??[];
}
