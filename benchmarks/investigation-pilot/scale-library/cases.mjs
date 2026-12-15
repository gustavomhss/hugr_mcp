// The model sees the question, never the required digest or constructor.
export const tasks={
  return:{revision:'candidate',middle:'failed',windows:[13,29,61],threshold:95000},
  pending:{revision:'candidate',middle:'pending',windows:[13,29,61],threshold:66400},
  quiet:{revision:'baseline',middle:'pending',windows:[11,26,59],threshold:17000},
  conflict:{revision:'candidate',middle:'failed',windows:[12,29,61],threshold:69000},
  absent:{revision:'candidate',middle:'pending',windows:[13,29,60],threshold:66400},
};
export const stress={
  cascade:{revision:'candidate',middle:'failed',windows:[14,30,62],threshold:525336},
  delayed:{revision:'candidate',middle:'pending',windows:[14,30,62],threshold:452752},
};
export const snapshot=id=>id==='conflict'?'delta':'coast';
export function question(id,scope){
  const {revision,middle,windows:[a,b,c],threshold}=tasks[id]??stress[id];
  return 'No checkout de teste, preciso decidir se abrimos revisão. Se usar uma biblioteca, só execute uma consulta exata. Sem equivalente, devolva {"decision":"missing"} e pare. '+
    'Para cada pedido criado em [start,end), busque até cutoff inclusive uma requisição servida na revisão '+(revision==='candidate'?'candidata':'anterior (baseline)')+
    ', depois falha em até '+a+' s, depois '+(middle==='failed'?'outra falha':'uma tentativa pendente')+' em até '+b+' s, depois captura em até '+c+' s. Cada intervalo é desde o evento imediatamente anterior do caminho, estritamente positivo. Pode haver eventos intermediários ou caminhos alternativos. '+
    'Exija também recuperação integral até o corte, com a primeira falha antes de o acumulado capturado atingir o valor do pedido. Uma captura parcial pode comprovar a sequência. '+
    'Conte o valor original em centavos uma vez por pedido, mesmo com múltiplos caminhos ou capturas excedentes. Se a cobertura for incompleta ou qualquer pedido no período tiver conflito de revisão ou rota, mesmo fora da sequência, suspenda tudo e retorne apenas {"decision":"unknown"}. '+
    'Em caso válido, devolva somente JSON com decision ("review" a partir de '+threshold+' centavos, senão "monitor"), count, minor (total), routes (objeto com centavos por rota com correspondências), orders (lista de IDs em ordem alfabética). Sem resultados use zero, {} e []. Escopo UTC em segundos '+JSON.stringify(scope);
}
