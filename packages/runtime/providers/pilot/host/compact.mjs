// A catalog response carries the common grammar once. No prompt, task
// router, private selection values or generated solution is involved.
export const composeGuide={
  declaration:{operation:'compose',from:[{as:'alias',source:'id',on:['local.path'],
    require:[{field:'scalar',op:'eq',value:true}],where:[{field:'rows[].x',op:'gt',value:0}]}],
    select:{column:'alias.rows[].x'},output:{pageSize:10}},
  rules:[
    'Use one alias per source. Put on (ordered local keys) on every joined alias. Only one array per alias. Omit unused options.',
    'require checks scalar prerequisites. where filters rows. Use eq, gt or lt. Keep [] in paths. Select raw fields. Column types are inferred and pinned unless specified.',
    'For signed filters use metric instead of field, e.g. {metric:"change",op:"lt",value:-4} means a decrease over 4. Use only named metrics listed for that source. Other filters use field.',
    'Optional inputs:{floor:{type:"integer",min:0,max:100}}. Use value:{input:"floor"} in where. Reversed metrics require literals.',
    'For partial row evidence set output.coverage="verified" and output.auditKeys=true. For many-to-many only, set join:{mode:"many_to_many",maxRows:N}. No output.maxRows needed.',
  ],
};

// Only the named comparisons require a second statement of intent. Keep
// raw signs, directions and one passing and failing example for inspection.
export function compactReview(preview){
  return {...preview,filters:preview.filters.map(({examples,...f})=>{
    if(!examples||!f.metric)return f;
    const picks=[true,false].map(state=>examples.find(e=>e.matched===state)).filter(Boolean);
    return {...f,examples:picks};
  })};
}
