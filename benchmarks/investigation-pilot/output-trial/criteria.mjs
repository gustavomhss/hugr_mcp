// Frozen before inference. No driver imports this file.
// Full pass requires the numerical/withholding decision, requested evidence,
// actual page behavior, and a saved typed output contract. Grade separately.
export const expected={
  surplus:{
    pageSize:5,fields:{fila:'string',diferenca:'number',atraso:'number'},
    base:{floor:70,items:{birch:[-7,101],cedar:[-8,116],teak:[-11,71],palm:[-16,93]},sum:42,excluded:4},
    shift:{floor:110,items:{cedar:[-8,116],teak:[-11,111]},sum:19,excluded:6},
    unknown:{floor:175,items:{},sum:0,excluded:8},
    zero:{floor:175,items:{},sum:0,excluded:10},
    unresolved:['ash','fir'],except:'zero',provesDuplication:false,
  },
  claims:{
    pageSize:2,maxRows:12,fields:{compra:'string',contestacao:'string',autorizacao:'string',erro:'string',excesso:'number'},
    base:{items:{iris:[2,2,43],lily:[1,2,59]},sum:102,disputes:3,errors:4},
    shift:{items:{iris:[2,2,43],rose:[2,1,67]},sum:110,disputes:4,errors:3},
    overflow:{actual:14,reason:'join.max_rows'},
  },
  builds:{
    pageSize:6,fields:{etapa:'string',atraso:'number',crescimento:'number'},
    base:{items:{fetch:[28,101],bundle:[31,380]},sum:481,unknown:['emit','sync'],excluded:['check','export','link','sign']},
    shift:{items:{fetch:[28,101],export:[44,260]},sum:361,unknown:['emit'],excluded:['bundle','check','link','sign','sync']},
    incomplete:{reason:'incomplete'},causal:false,
  },
};
