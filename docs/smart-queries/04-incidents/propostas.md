# OPS — Incident & Operations Intelligence

## Decisão de maior valor: OPS-01 — já existe evidência suficiente para levar o encerramento à revisão humana?

> Não encerre ainda. Às 12h00 UTC, o PagerDuty reporta zero serviços impactados, mas só oito dos quinze minutos contínuos exigidos estão comprovados. A lacuna de 11h49 a 11h52 impede confirmar a recuperação sustentada. Se a observação continuar íntegra, reavalie às 12h07; não é uma previsão de recuperação. Separadamente, o repasse iniciado às 11h40 está cinco minutos vencido. Solicite a confirmação. Esse atraso não demonstra impacto atual.

**Entrega:** descoberta e especificação, não implementação. Branch exclusiva codex/sq-04-incidents. Base fa9ce637cb6c6302f384211a6dc7214c5e24b0a9; briefing c469cb24a773f4cc198b7785a55ce70e1ad559af; motor hugr-mcp 1.1.0. IDs editoriais, sem registro MCP. MIT, gratuito, self-hosted, sem ação externa, remediação ou encerramento automático.

## 1. Julgamento de produto

Uma pergunta merece existir quando muda a próxima ação sob incerteza. A qualidade não é a quantidade de fontes, o número de dashboards substituídos nem a economia de tokens. É evitar uma conclusão perigosa e reduzir uma reconstrução manual que um operador precisaria fazer com dados autorizados. Cinco propostas passam esse corte, todas B **condicional** à existência das evidências discriminantes especificadas abaixo. Ausência dos históricos ou vínculos necessários significa C para aquele ambiente; não preencher por inferência. Não são cinco novas ferramentas prontas.

| ID | Decisão | Julgamento | Motivo / dependência mínima |
|---|---|---|---|
| OPS-01 | Elegibilidade à revisão de encerramento | Avançar P1, B | Histórico contínuo e membership certificados, snapshot fresco, política explícita; monitor independente quando exigido. |
| OPS-02 | Comunicação antes do turno | Integrar OPS-10 | Prazo isolado já existe; ganha valor junto à fila de transferência e aos recibos. |
| OPS-03 | Reconciliar indicações de duplicidade | Integrar OPS-12 como evidência contextual | Nominação não é equivalência; transitividade pode apagar incidentes distintos. Precisa de vínculos revisados e histórico operacional. |
| OPS-04 | Cadência versus agrupamento | Avançar P5, B condicional | Logs reais de envio, versão de regra, classificação revisada de grupos e crosswalk exato. Não medir fadiga humana. |
| OPS-05 | Responsável ausente versus não confirmado | Integrar OPS-10 | Atribuição, responsabilidade, aceite e resposta são fatos distintos; requer roster e vínculo documentado, não inferência por escala. |
| OPS-06 | Deploys temporalmente candidatos | Integrar REL | Sobreposição com investigate_deployment_regression e pd_incident_deployment_candidates; não duplicar nem converter proximidade em causa. |
| OPS-07 | Fase da resposta sob conflito | Integrar OPS-13, C | sentry_incident_phase_review já expõe cronologias possíveis; uma query nova precisa mudar a ação considerando intervenções e resultados. |
| OPS-08 | Ponto de recuperação versus objetivo | Adiar ampliação, C | supabase_recovery_point já compara ponto e objetivo. Êxito de restauração, consistência e RTO requerem evidência de testes; não duplicar RPO. |
| OPS-09 | Certificado substituído no handoff | Integrar OPS-10, variante futura | Registro de substituição não confirma binding, cadeia servida ou propagação; exige vínculo e evidência independente. |
| OPS-10 | Qual compromisso o próximo plantão não pode perder? | Avançar P2, B | Cruzar transferência, comunicação e cutoff de turno; ID explícito do incidente. |
| OPS-11 | Qual dependência verificar primeiro? | Avançar P3, B | Grafo autorizado bilateral e sintomas já verificados nas origens; separar fronteira investigativa de exposição e impacto. |
| OPS-12 | Qual sintoma reincidente merece revisão preventiva? | Avançar P4, B condicional | Episódios separados por recuperação certificada, controles comparáveis e contraste de logs. Sem histórico, C. |
| OPS-13 | Qual intervenção merece revisão por melhora sustentada observada? | Adiar, C | Identidade da execução, início/fim reais, resultado independente e intervenções concorrentes. |
| OPS-14 | Quantas páginas redundantes chegaram ao operador? | Adiar, C | Envio não é entrega; necessita recibos de destino e definição validada de redundância operacional. |
| OPS-15 | O novo plantão efetivamente aceitou as obrigações críticas? | Adiar, C | ACK documental não prova compreensão ou aceite semântico; protocolo explícito de aceite e estados verificáveis. |
| OPS-16 | Recuperação aparente por perda de telemetria | Integrar OPS-01 / PERF | Gate de continuidade e cobertura; volume/denominadores independentes quando aplicável. Sem eles, desconhecido, nunca saudável. |
| OPS-17 | Quanto impacto seria evitado por cada ação preventiva? | Descartar estimativa causal; integrar OPS-12/13 | Não há contrafactual nem efeito de intervenção demonstrado; só impacto associado e hipótese a testar. |

### Prioridade — estimativa editorial, não medição

| Ordem | Impacto / custo de erro | Frequência plausível | Trabalho eliminado | Dados / preparação |
|---|---|---|---|---|
| 1 OPS-01 | Muito alto: falsa recuperação | Todo encerramento com política | Reconstruir cauda, relógios e divergências | Snapshot disponível; histórico e política são gargalos |
| 2 OPS-10 | Alto: compromisso perdido ou declarado entregue | Trocas durante incidente | Relacionar prazos, ACK, publicações e janela | Parte local; associação explícita indispensável |
| 3 OPS-11 | Alto: investigação dispersa ou atribuição indevida | Incidentes multisserviço | Revisitar grafo, checks, ciclos e fronteiras | Grafo API e logs API; mapping de serviços/log groups |
| 4 OPS-12 | Alto: priorização preventiva errada | Revisão semanal/mensal | Unir episódios, comparar controles, ordenar evidência | Histórico certificado; maior preparo, limitar coorte |
| 5 OPS-04 | Médio/alto: alterar regra pelo motivo errado | Revisão de alertas recorrentes | Conciliar envios, incidentes e política de agrupamento | Sender logs, crosswalk e revisões, preparação alta |

P1/P2 são as maiores prioridades de produto, não necessariamente as primeiras a implementar. Se os ledgers de recuperação e repasse já existem e estão qualificados, pilotar P1/P2. Se não existem, P3 (OPS-11) é a primeira opção API-first defensável, sujeita ao mapeamento explícito de serviços, log groups e assinaturas. P4/P5 têm maior exigência de preparação e devem ser recusadas se o ambiente não a satisfaz. Não transformar C em B prometendo histórico que a API não entrega. Não criar uma query por certificado, por canal, por provedor ou por filtro.

### Não duplicar o que existe

investigate_incident_blast_radius já mede união dos intervalos impactados, service-seconds, pico e simultaneidade quando história está disponível; ponto isolado não permite duração. Dependência alcançável não é serviço afetado. OPS-01 testa elegibilidade sob política; OPS-11 ordena **observações ainda necessárias**, não impacto; OPS-12 compara episódios, não repete a união de um incidente. REL possui investigate_deployment_regression; PERF possui investigate_latency_spike; REV possui investigate_revenue_drop e investigate_payment_failure; EFF possui investigate_cost_anomaly. Nenhum dos seis nomes, contratos 1.x ou resultados muda. O apêndice registra a triagem de inventário pelos nomes de operação, não uma declaração de compatibilidade de todos os providers.

## 2. Controle obrigatório, resolvido à mão

Cutoff 12h00 UTC. Snapshot: impacto **reportado** = 0 no instante da observação. Exigência: 15 x 60 = 900 s de recuperação contínua certificada para todos os membros requeridos.

- [11h40,11h49): 9 min = 540 s operacionais.
- [11h49,11h52): 3 min = 180 s desconhecidos; nem outage nem saudável.
- [11h52,12h00): 8 min = 480 s operacionais consecutivos.
- 540 + 480 = 1020 s comprovados no total, mas **não consecutivos**. O sufixo é 480 s. Faltam 900 - 480 = 420 s de prova contínua. Primeiro cutoff condicional às 12h07, se todos os gates permanecerem íntegros. Não é previsão de resolução.
- Repasse solicitado às 11h40; prazo às 11h55; idade 20 min (1200 s), vencido há 5 min (300 s) às 12h00, se a cobertura de ACK é completa. Não existe lateSeconds de ACK ainda inexistente. Igualdade com o prazo é pendente, não vencido. ACK às 11h50: 600 s, lateSeconds=0, confirmado documentalmente. Não prova entrega da comunicação, resposta ou resolução.

| Histórico | Repasse | Decisão técnica | Decisão documental |
|---|---|---|---|
| Lacuna | Sem ACK | Inconclusivo, manter aberto para verificar, 480 s | Vencido 300 s |
| Lacuna | ACK às 11h50 | Inconclusivo, manter aberto para verificar, 480 s | Confirmado |
| Contínuo 11h40–12h00 | Sem ACK | Elegível a revisão humana, 1200 s | Vencido 300 s |
| Contínuo 11h40–12h00 | ACK às 11h50 | Elegível a revisão humana, 1200 s | Confirmado |

Contraexemplo adicional: impacto comprovado até 11h52, depois operacional por 480 s. Agora é sustentado que a recuperação ficou aquém do limiar, não apenas inconclusivo por lacuna. Ambos impedem recomendar encerramento; razões e próximo passo distintos. Se um gate requerido ainda relata impacto, a decisão é manter, mesmo com histórico anterior estável.

**Reprodução no contrato atual:** pagerduty_recovery_stability, modo histórico, minimumStableMinutes=15, cutoff=12h00, historicalServiceIds e intervals explícitos, servicesComplete e historyComplete conforme cobertura. findings.answer.services[].continuousSeconds, observedOperationalSince, uncertainIntervals, decision e currentImpact permitem reproduzir a cauda e a incerteza. O modo apenas current_impacts retorna currentImpacts.count e recovery unknown; não fabricar history. pd_shift_ack_deadlines permite obter transfers[].state, requestedAt, acknowledgedAt, ageSeconds, responseSeconds e lateSeconds para o repasse. Não há vínculo automático entre esse transfer e incident, nem um contrato existente que combine os dois gates; exige mapping B. Nenhum valor acima foi coletado de uma conta real. O próprio analisador histórico atual só retorna decision=stable quando historyComplete é verdadeiro, existe impacto anterior certificado e a cauda atinge o limiar. Sem impacto anterior documentado, continuousSeconds pode ser positivo enquanto decision permanece inconclusive. Por isso a variante contínua do controle demonstra elegibilidade sob política explícita requirePriorImpact=false (normalidade sustentada, não prova de transição de recuperação). Quando requirePriorImpact=true, ausência de impacto anterior torna a decisão composta inconclusiva. A variante positiva inclui, além do zero reportado, estado not_impacted explícito de todos os membros requeridos; a lista de impactos vazia sozinha não atesta status por membro.

## 3. Contrato transversal proposto — OPS spec 1

Não alterar contrato público hugr/1 nem expor esses nomes sem futura revisão. Envelope editorial version=1, candidate, state (supported/inconclusive/invalid), reason, action, decisionAxes, scope, asOf, policy, metrics (valor, unidade, denominador e cobertura), observations, joins, missing, alternatives, limitations, evidence, collection. supported pode ser negativo; inconclusive não inventa a conclusão. Invalid encerra antes da coleta. Para fixtures, metrics em expected são asserções mínimas, não schema integral; fixture IDs são referências sintéticas, não IDs reais. 

- Host vincula tenant, contas autorizadas, ambiente, serviços, projeto/log group, incident/shift e janela UTC [start,end); sem credenciais, URLs arbitrárias ou arquivos escolhidos pelo cliente. Identidade é chave composta de provedor, conta, tipo e ID original; crosswalk versionado e explícito. Alias igual em dois snapshots não é join. Unmatched e conflitos aparecem em evidence/missing. Proibido correlacionar por nome aproximado, título ou proximidade.
- Timestamps inteiros Unix segundos normalizados sem arredondar duração; para comparação de envios usar timestamp original de maior precisão, preservar tie sem inventar ordenação. Observação de estado tem observedAt; evento tem occurredAt; recebimento tem receivedAt; coleta tem fetchedAt. Não intercambiar. asOf é cutoff lógico, não prova de captura atômica. Conservar início/fim de cada coleta e observedAt da fonte. O motor hoje informa início da coleta por fonte; leituras entre fontes não são atômicas. Não retrodatá-las; se a fonte não sustentar o cutoff e frescor exigidos, abster. Scope e policyId devem ser autorizados pelo host, nunca escolhidos arbitrariamente pelo cliente. Janelas semiabertas; cutoff de recibos inclusivo quando diagnóstico documenta. Durações = end-start em segundos, união antes de somar. Mostrar minutos arredondados só na apresentação, manter valor exato. Clock skew desconhecido ou intervalos sobrepostos contraditórios -> unknown no trecho. Sem interpolar gaps.
- Evidência mínima por afirmação: diagnosticId, operationalName, provider/account alias, modo, escopo, source record IDs e paths, janela/cutoff e observedAt, completeness, digest local ou referência auditável ao snapshot. Observação direta: conteúdo reportado; inferência: regra determinística explicitada; correlação: coincidência/alcance sem efeito; causalidade: não demonstrada. Não emitir confiança probabilística sem calibração.
- Duplicata idêntica por chave dedup; mesmo ID com conteúdo diferente vira conflito, não escolher o mais recente salvo contrato explícito de revisão. Zero somente com leitura completa, escopo correto, sem filtro desconhecido e emissão atestada quando necessário. Não confundir lista vazia, 403, 404, limite ou campo ausente. Nada de ranquear pessoas, qualidade individual ou tempo até resolver como produtividade.

### Falhas, segurança e limites comuns às cinco

| Situação | Semântica |
|---|---|
| Obrigatória ausente, expirada, incompleta, negada, timeout ou 429 | inconclusive; conservar observações válidas e explicar gate que falhou. Não afirmar negativo nem ranking global. |
| Opcional ausente | preservar decisão quando fonte primária suficiente; missing indica exatamente qual hipótese/contexto foi perdido. Nunca substituir por zero. |
| Escopo divergente / mapping inválido / cardinalidade não autorizada | rejeitar input antes de chamadas se possível; inconsistência retornada -> inconclusive e quarentena do registro. |
| Cursor não terminal / paginação truncada / amostra sem cobertura | parcial; positivos limitados como observação, não conclusão negativa; nenhum total exato. |
| Contradição | conservar as duas referências e o intervalo afetado; política de precedência só quando definida e válida. |
| Snapshot antigo | maxAge definido e versionado por operação, valor fixture 60 s não padrão universal; pedir nova coleta autorizada, nunca confundir ponto antigo com estado atual. |
| Entrada inválida | invalid, ação null; sem dados nem efeitos externos. |

Limites existentes do motor: seleção explícita até 38 fontes/processo; 32 leituras por fonte incluindo STS, 2 MiB por leitura, 15 s por request, 60 s por fonte, 180 s por batch, até 3 fontes em paralelo, leituras sequenciais por fonte, sem retry; defaults de MCP: 4 chamadas ativas, 30 s por chamada, args 16384 bytes, findings 20000 bytes; preservar schema e limites do contrato. Config regular 1 MiB. A coleta ocorre no snapshot de startup; refresh só quando explicitamente habilitado e autorizado; replay não faz fallback live. Não propor que uma chamada MCP equivalha a uma leitura remota. Sem ampliação automática de janela, credencial, provider ou fonte. Se não couber orçamento, reduzir coorte **antes** da coleta ou abster; jamais omitir registros relevantes silenciosamente. Evidências resumidas limitadas a 12 witnesses prioritários por query, ranking até 5 e counts de omitidos; se truncamento mudar resultado, abster. Não expor payloads de logs, segredos, nomes de pessoas ou dados pessoais. Nenhuma ação além da coleta autorizada; nesta rodada somente dados públicos do projeto e simulações.

## 4. OPS-01 — elegibilidade de encerramento e próxima revisão condicional

**Usuário/ação/momento:** Incident Commander no fim da mitigação, antes de reduzir mobilização. Escolhe hold, verify/refresh ou eligible_for_human_review. Nunca close. Falso verde desmobiliza durante recaída; falso vermelho prolonga esforço. Manualmente consultaria histórico e membership, último impacto, política SLO/estabilidade e monitor independente; alinharia intervalos por serviço, resolveria gaps, e calcularia novo cutoff. O diagnóstico histórico já calcula cauda por serviço; a Smart Query adiciona gate interseção **entre serviços, histórico e observação atual**, divergência independente, política e próxima decisão; não wrapper.

**Fontes e contrato.** B condicional a histórico certificado. Se só snapshot API, não há história suficiente; C para gerar esse histórico, saída inconclusiva para encerramento.

| Papel | Operação / ID | Entrada e origem | Saída observada / adaptação |
|---|---|---|---|
| Obrigatória | pagerduty_recovery_stability / pagerduty/incident_health_snapshot | GET /incidents/{id}, /incidents/{id}/business_services/impacts, incidents.read, conta/região autorizadas; host incident, incidentId, serviceId/fromIncident, cutoff, historicalServiceIds, intervals[].{serviceId,start,end,state}, servicesComplete, historyComplete; minimumStableMinutes 1..43200. Até 8 serviços, 32 intervalos, next_cursor precisa terminal. | findings.answer.currentImpacts.{observedAt,count,serviceIds,recovery} no modo ponto; no histórico findings.answer.services[].{serviceId,decision,observedOperationalSince,continuousSeconds,impactIntervals,relapseTimes,uncertainIntervals,currentImpact} e cutoff/coverage. Projetar intervalos certificados e ponto com provenance; rememberImpacts retém membros, não continuidade. Snapshot count=0 não substitui intervalo. |
| Condicional obrigatória se política exigir | cf_observed_interruption_time / cloudflare/incident_triage | LOCAL, nenhum endpoint prometido; monitor, janela absoluta, ledger de cobertura/interrupção ou buckets de duração; mapping serviço-monitor explícito. | findings.answer.{monitor,window,gaps,observedInterruptions,coveredMinutes,interruptedMinutes,windowBounds,interruptionsComplete}; precisam existir fronteiras absolutas para interseção. Agregado em minutos insuficiente. |
| Opcional documental | pd_shift_ack_deadlines / pagerduty/escalation_resolver | LOCAL, shift, start,end,deadlineMinutes, log.{shift,cutoff,coverage,events[]}; até 48 eventos, request/ack. Binding explícito. | findings.answer.transfers[].{transfer,requestedAt,acknowledgedAt,ageSeconds,responseSeconds,lateSeconds,state}. Não altera elegibilidade técnica. Ausente: compromisso do plantão desconhecido. |

Retirar snapshot perde teste do relato atual; retirar história perde gate de continuidade; retirar monitor exigido perde verificação independente. ACK não altera gate técnico: aparece somente quando ligado e útil ao IC, delegado a OPS-10 se não. Se histórico e ponto divergem, não reconciliar pelo mais conveniente: impacto atual reportado impede recomendar revisão, mas não data a recaída. Monitor positivo independente impede revisão; monitor verde não apaga lacuna do PD. Não prometer saúde de dependências ou transações fora dos gates. 

**Contrato específico 1:** requiredServices, membershipCoverage, historyCoverage, perServiceEvidence, currentPoint, optional monitorRequired/monitorEvidence, minimumStableSeconds (mapeável para minutos inteiros da tool; política subminuto requer nova projeção exata, não arredondar), maxSnapshotAgeSeconds, asOf; outputs eligibility, perGate status, limitingGate, provenSuffixSeconds, requiredSeconds, shortfallSeconds, conditionalReviewAt, currentReportedImpactCount, independentHandoff. Campos normalizados em casos.json: incidentId, openedAt, requiredServices, servicesComplete, historyComplete, history por membro, point.{kind,account,incidentId,observedAt,count,serviceIds,rows[],coverage}, policy.{minimumStableSeconds,maxSnapshotAgeSeconds,requirePriorImpact}, monitorRequired/monitor e handoff opcional. historyBasis=certified_intervals; monitor.binding liga monitor, serviço, conta e ambiente autorizados, e interruptionsComplete deve ser verdadeiro para inferir trechos operacionais. requirePriorImpact=true exige impacto certificado anterior **de cada membro PD requerido**, não de outro membro ou de um monitor. A lista histórica/membership é de business services; o incident.service técnico não é a mesma entidade. sourceStatus separa falha de leitura da cobertura do domínio. Um incidente por caso; chave serviço/monitor composta, exatamente uma série normalizada por gate requerido; um conjunto de membros certificados. Duplicatas idênticas removidas; conflito torna trecho desconhecido. Se ponto zero porém membership incompleto, ainda desconhecido. Denominador: conjunto de membros/gates requeridos, não população global. Limite 8 serviços, 32 intervalos, 1 monitor ou composição futura revisada, 1 repasse opcional; orçamento comum.

~~~text
validate scope, explicit policy, bound incident/gates, authorized membership
if mandatory read fails or history export lacks required attestation:
  inconclusive verify_required_source; preserve independently observed positive blockers
if observed account/incident/member scope mismatch: inconclusive required_source_scope_mismatch
if membership incomplete: inconclusive verify_scope
if point.count, distinct serviceIds and impacted rows disagree: inconclusive point_count_inconsistent
if required monitor lacks interruption completeness: inconclusive monitor_continuity_unproven
if point age exceeds maxSnapshotAgeSeconds: inconclusive snapshot_stale
if point observedAt != asOf: inconclusive as_of_not_aligned
if aligned complete point positively reports impact in scope: supported hold
if point coverage incomplete: inconclusive; do not infer that other members are normal
if any required member lacks explicit not_impacted: inconclusive verify_current_membership
for each required gate:
  partition [openedAt,asOf) at all boundaries; conflicting states, unknown and gaps stay unknown
  suffix = uninterrupted certified operational tail ending at asOf
  if terminal state unknown: suffix=null; if terminal state impacted: suffix=0
  retain provenance of left boundary and independently confirmed impact
joint = null if any required suffix is null, else min(all suffixes)
if policy.requirePriorImpact and any required business member lacks earlier certified impact:
  inconclusive prior_impact_unproven, list missingPriorImpact; no eligibility
else if a required historical interval ends impacted: supported hold, required_gate_impacted
else if joint != null and joint >= required: supported eligible_for_human_review
else if confirmed impact intersects required horizon: supported hold, stable_interval_too_short
else: inconclusive hold_and_verify, recovery_gap
conditionalReviewAt = asOf + max(0,required-joint) only with known joint,
  no current/terminal confirmed impact, aligned point and required membership;
  not ETA, not a guarantee, does not waive missing sources
report optional linked handoff independently; ACK never overrides technical gate
~~~

A leitura pode ser completa quanto ao ledger entregue e ainda conter gaps declarados. A cobertura global da saída histórica pode ser partial e a cauda requerida demonstrável somente quando todos os membros, as fontes obrigatórias e o horizonte necessário foram certificados; historyComplete falso por exportação incompleta não é autorização para inferir elegibilidade. Um ponto io.now posterior ao cutoff histórico, mesmo fresco, é outro instante; para decisão atual exigir alinhamento e nova observação autorizada. No modo histórico, currentImpact.status=unobserved quando um membro não aparece, inclusive se a contagem agregada de impactos reportados é zero. Não converter ausência em not_impacted. O monitor Cloudflare fornece intervalos de cobertura/interrupção; inferir trecho operacional apenas dentro de cobertura certificada com interruptionsComplete=true, subtraindo interrupções. Terminal [a,asOf) impactado não prova ponto em asOf. Contrarily, sampled normal points without certified continuous coverage do not create intervals. Eligibility isn't resolution; only human review. For tying gates show all blockers lexicographically by stable key. Hypotheses: true recovery vs intermittent recurrence or observation gap; only covered continuous history and independent required signals refute the latter. A later normal point alone never refutes. Interruption before cutoff is not proof of interruption at cutoff.

**Resposta curta:** “480/900 s comprovados, lacuna de 180 s; não recomendo encerramento. Reavalie às 12h07 sob cobertura contínua.” Evidence: PD services[].continuousSeconds/uncertainIntervals/decision, point currentImpacts.observedAt/count, required gates policy, optional CF gaps/observedInterruptions, optional transfers[].state. At least one witness per limiting gate; omitted evidence never changes decision.

**Comparação cega:** cases 01 with gap/continuous, ACK/no ACK, exact threshold, monitor contradiction, stale point, membership incomplete; manual IC reads same records and policy without generated conclusion. Measure false eligibility (critical), correct hold vs inconclusive, earliest conditional cutoff absolute error, interval arithmetic, time preparing history, source/API/MCP calls, latency and full tokens. Zero tolerance for false eligibility in designed cases; no runtime results claimed.

## 5. OPS-10 — fila de obrigações que atravessam o plantão

**Usuário/ação/momento:** IC e responsável pelo próximo turno, antes de entregar o incidente. Ações: confirmar transferência vencida, confirmar publicação/recibo, preparar próximo compromisso, revisão humana de handoff. Prioridade documental não é prioridade de severidade nem estado de serviço. Manual reconstruiria ledger de pedidos/ACK, cronograma por canal, recibos, cutoff e incidente; verificaria atrasos já concluídos vs pendentes. Composição evita que dois relatórios isolados tenham prioridades incompatíveis e que ausência de recibo vire ausência de publicação.

| Papel | Operação / ID | Entrada e origem | Saída e adaptação B |
|---|---|---|---|
| Obrigatória | pd_shift_ack_deadlines / pagerduty/escalation_resolver | LOCAL; shift,start,end,deadlineMinutes, log.{shift,cutoff,coverage,events[].{transfer,type,at}}; journal afterCutoff quando habilitado; 48 eventos, requests em [start,end), ACK <=cutoff. | findings.answer.transfers[].{transfer,requestedAt,acknowledgedAt,ageSeconds,responseSeconds,lateSeconds,state}; preservar pedidos e ACK sem par, conflito e cobertura. |
| Obrigatória | pd_incident_update_deadlines / pagerduty/status_post_ready | API GET /incidents/{id}, incidents.read, + LOCAL schedule.{incident,commitments[].{commitment,channel,due}} ou offsets; publications.{incident,cutoff,channels[].{channel,coverage},records[].{incident,commitment,channel,at}}; 40 compromissos/120 recibos. | findings.answer.{incident,service,openedAt,cutoff,updates[],uncovered,nextDue,nextDueChannels,nextVerificationDue,nextVerificationChannels,unusedRecords}; updates[].{commitment,channel,due,firstPublished,state}. Projetar eventos e prazo absoluto por compromisso; estado late não é obrigação ainda aberta. |
| Condicional se entrega exigida | cloudflare_notification_receipts / cloudflare/sre_alert_investigation | API GET /client/v4/accounts/{account_id}/alerting/v3/history, Notifications Read; escopo/trigger ledger com send IDs, receipts do destino independentes, coverage por janela; retenção/coverage history 30 dias conforme contrato. | findings.answer.traces[].{trigger,destination,stage,firstSendSeconds,firstReceiptSeconds,attempts,confirmations}; confirmedDestinations/issues. Sem crosswalk commit -> trigger/destination, C. Tentativa não é entrega. |
| Opcional contexto | pagerduty_policy_history / pagerduty/incident_context; pagerduty_oncall_load / pagerduty/oncall_program_health_audit | Incidente/serviço e times/policy históricos locais quando disponíveis; roster/schedules autorizados; não usar para presumir owner ou cumprimento. | current, summary, opening e resultados de escala; contexto perdido se ausente, não altera prazo. Retirar do caminho mínimo. |

Obrigação e transferência devem ter binding explícito incidente/turno/transfer, cardinalidade um por transfer; compromisso/chave canal por incidente e deadline única; várias publicações possíveis, primeiro recibo válido; várias tentativas não geram vários compromissos. ACK de outra chave é órfão; conflito de pedido/ACK sem ordem causal -> unknown. Não presumir responsabilidade pela escala. Remover primeiro diagnóstico perde transferência, remover segundo perde obrigação por canal; fonte de entrega só requerida por política explícita, caso contrário não coletar. 

**Contrato específico 1:** incidentId, openedAt, shiftId, transferBinding, nextShiftAt, asOf, scheduleComplete, handoff.deadlineMinutes/events/coverage/shift, communications.schedule/records/coverage per-channel/incidentId/cutoff, deliveryRequired e deliveryBindings se política. Para entrega, delivery.{account,through,triggers[],attempts[],receipts[],triggerCoverage,attemptCoverage,receiptCoverage}; preservar chaves reais autorizadas e cronologia. scheduleComplete é atestação independente de que os compromissos enumerados são os exigidos até a virada; não confundir com paginação nem com recibos completos. Outputs first, openDueCount (pendente com due <= asOf, distinguir overdue estrito), upcomingWithinShiftCount (asOf < due <= nextShiftAt), lateCompletedCount, unknownDueCount, beyondShift, evidence. Estado de ACK independente de publicação, entrega, aceite semântico, resposta, resolução. Casos sintéticos usam id como alias de commitment; o host preserva canal e incidente.

~~~text
validate incident/shift/transfer binding, deadlines and cutoff, dedup identical IDs
require mandatory sourceStatus complete; preserve standalone facts on failure, no global rank
require exact shift binding and one request plus at most one ack per transfer
if scheduleComplete != true: inconclusive schedule_coverage_incomplete
unpaired_ack, invalid_order, two distinct requests/acks: inconclusive, verify_transfer_request
classify transfer according to original tool (age>deadline overdue, equality pending)
for each scheduled commitment:
  exact incident+commitment+channel receipt, openedAt <= timestamp <= asOf
  ignore orphan/pre-opening records as proof; retain them as unmatched evidence
  if earliest valid receipt <= due: on_time even if coverage partial
  else if late receipt and coverage complete: late_completed (not open)
  else if no receipt and coverage complete: pending or overdue per cutoff
  else: unknown (late receipt with partial coverage cannot prove first publication;
        retain publicationObserved=true, never propose republication from uncertainty)
  if delivery required: resolve exact commitment+channel+incident -> policy+trigger+destination
     trigger.at <= attempt.at <= receipt.at <= through=asOf, exact attempt ID and destination
     verify trigger policy, destination membership, scope and nonconflicting identities
     only a valid positive receipt confirms delivery; attempted/triggered/unknown cannot
     missing valid receipt -> inconclusive required_delivery_unconfirmed
if mandatory binding or relevant coverage missing:
  inconclusive, list confirmed obligations separately, verify earliest uncertain gate
  never present global first as certain
else:
  rank unresolved due<=asOf then asOf<due<=nextShiftAt, by due ascending
  tie: transfer before publication then stable key
  deadlines beyond shift separate; completed late separate
  if open due: verify_transfer_first or verify_publication_first
  else if upcoming: prepare_next_commitment
  else: review_handoff
~~~

Next shift boundary inclusive for preparing due obligations; occurrence windows remain half-open; cutoff inclusive for receipts. Do not double count receipt as ACK. Denominator = distinct scheduled obligations + explicitly bound transfer, not recipients/notifications. Counts exact integers; elapsed lateness only at cutoff for open items, lateSeconds only for actual completion. Bound 1 incident, 1 shift, 48 events, 40 commitments/120 receipts, conditional destination history within existing limits, no replay or sending. A missing optional roster means cannot suggest recipient/role beyond documented binding. A entrega requerida desconhecida permanece inconclusiva mesmo com publicação registrada. Cloudflare retorna stage=received, attempted ou triggered; não inventar stage=confirmed. A cadeia válida é trigger → attempt → receipt, não apenas um rótulo recebido ou um ID de incidente parecido. Um recibo positivo válido pode provar aquela recepção mesmo sob cobertura parcial, mas não comprova prazo inicial, todas as entregas ou ACK humano. A decisão global do diagnóstico pode permanecer inconclusive por lacunas. Rival: communication actually published on time but receipt delayed; only exact earlier receipt resolves, not another message. ACK means recorded acknowledgment; not read/understood/accepted responsibility. If publication late with full records, completed, no republishing advice.

**Resposta curta:** “Primeiro confirme o repasse vencido às 11h55; depois verifique o compromisso do canal status também vencido. A próxima atualização interna vence às 12h10. Atrasos documentais não provam impacto.” Evidence: transfers[].requestedAt/state/ageSeconds; updates[].due/firstPublished/state; nextShiftAt; exact linkage; per-channel coverage. Never say send, page or close automatically. Benchmark compare ordering and open/late counts against manually reviewed same ledgers, including tie, partial channel, missing mapping and delivery required; critical errors = ACK/delivery/owner inventados, obligation erased, deadline ranked as definite despite incomplete data. Record local import/preparation, API calls, latency and tokens.

## 6. OPS-11 — fronteira de verificação compartilhada

**Usuário/momento:** SRE durante incidente com vários sintomas do mesmo tipo, antes de consultar mais logs. Ação: inspecionar próxima dependência **não verificada** com maior número de origens de sintomas verificadas, ou pedir evidência do grafo/origem. Não é lista de afetados, RCA ou exploração de rede. Exige apenas grafo de serviços internos autorizados, sem sondagem ou remediação. Manual percorreria paths, reconciliaria unilateralidade/ciclos, verificaria os checks já executados. Sem grafo perde alcance, sem evidência nas origens perde justificativa; depois de verificação negativa no nó, não insistir nele por centralidade.

| Papel | Operação / ID | Entrada e origem | Saída / projeção |
|---|---|---|---|
| Obrigatória | pd_dependency_paths / pagerduty/service_topology_snapshot | API GET /service_dependencies/technical_services/{id}, leitura autorizada de serviços; services <=12, focus 1..4, conta explícita. | findings.answer.graph[].{service,dependsOn,outsideSelection}, paths[].{service,focus,path,partialLists}, noObservedPath, oneSidedEdges. Direção dependent -> supporting; projetar arestas do grafo completo e observação bilateral, não inferir caminhos além da seleção. |
| Obrigatória para origens; checks de downstream conforme disponibilidade | cloudwatch_error_recurrence / aws-cloudwatch/log_error_investigation | API AWS CLI, STS get-caller-identity e logs:FilterLogEvents, conta/região/logGroupName, scopeAlias,service,changeAt,secondsPerWindow. Duas janelas adjacentes iguais; changeAt é âncora analítica, não deploy. O coletor lê até 40 eventos no par, com filtro JSON level=ERROR e unmask=false; paginação excedida ou ID repetido aborta. Configurar operations e codes como allowlists literais idênticas para todos os checks, nunca o default aliases (locais a cada snapshot). operation normalizada em minúsculas, code sensível a caixa. Com emissão/escopo atestados, comparar after para a janela selecionada; não classificar status de serviço. | findings.answer.{status,normalization,secondsPerWindow,beforeComplete,afterComplete,conflicts,unresolved,groups[]}; groups[].{operation,code,before,after,examples,recurrence,distinctAfterAliases}. B: projetar check same-signature/same-window com completeness e emissão atestada; ausência de grupo sem leitura completa não é no_match. |

Apoio opcional somente se já vinculado: sentry_latest_verified_event / sentry/issue_triage_and_forensics (API event:read; org/projectId/issueId/start/end/toleranceSeconds, até 20 events; findings.answer.events[].{event,listedUs,detailUs,offsetUs,reason}; ambiente exige confirmação, exemplo cruza ambientes). Perde hipótese de evento corroborante se ausente; não altera ranking. Não combinar códigos por texto semelhante. C se mapping serviço/log group/assinatura ausente ou se grafo histórico necessário. Snapshot de grafo atual não representa topologia no instante passado, só orientação para próxima consulta.

**Contrato 1:** graph(account,nodes,edges{id,from,to,bilateral},complete,observedAt,outsideSelection,collectionStartedAt,collectionFinishedAt), origins únicos, checks{account,service,state,complete,id,window,signature,before,after,emissionAttested,normalization,identityMode}, signature(operation,code), window, policy.{maxGraphAgeSeconds,minAfter}, logBindings por serviço. Checks são observações normalizadas do mesmo código literal e janela, não respostas pré-computadas aceitas pelo MCP. Mapping de cada nó e log source host-bound; check 0..1 por nó/assinatura/janela com conflitos explicitamente unknown; multiple paths dedup por origem. <=12 nós, <=4 origens, <=12 checks, um grafo; usar orçamento real e nunca consultar fora do escopo. Grafo completo somente relativo à seleção, incluindo outsideSelection vazia para ranking total. Percentual opcional distinctOrigins / total origens verificadas; não percentual de afetados; se denominador zero, null. No output first,next candidate, rank, distinctOrigins, witnessed paths, graphObservedAt, frontierCoverage e outside-selection.

~~~text
require authorized account and all graph nodes within explicit scope, else inconclusive scope mismatch
require fresh graph with bilateral observed edges and complete selected lists
record acquisition interval, never label sequential reads as atomic topology
require explicit stable code/operation bindings, exact windows and complete reads at all nominated origins
if origin window differs: inconclusive origin_window_mismatch
if origin signature or identity differs: inconclusive signature_identity_unverified
if origin source/mapping/identity unknown -> inconclusive verify_origin
O = nominated origins with after >= minAfter; complete no_match is not an observed origin
if O empty: supported no_observed_origin_symptom, review_symptom_definition
for origin in O sorted:
  BFS along dependent -> supporting, visited per origin, start at origin
  if neighbor outside authorized scope: graph incomplete; keep witness, no global rank
  if neighbor checked completely (match or no_match): traverse
  else: mark neighbor as first unchecked frontier of this path; do not traverse past it
  record at most one witness shortest path per origin+candidate; ties lex stable IDs
rank frontier candidates by number of distinct originating services desc, then stable key asc
if empty: supported no_unchecked_frontier (not healthy)
else if first frontier lacks authorized exact log mapping: inconclusive verify_log_binding
else: supported inspect_next first
~~~

Ciclo termina pelo visited; nó alcançado por duas rotas da mesma origem conta uma vez. Não confundir no_match de assinatura com saúde geral. Não imputar dependência ausente nem inferir propagação; evidência é exposição possível no grafo presente. Se check desconhecido, candidato a verificar, não evidência de falha. Rival: sintomas independentes em A e B, C apenas dependência compartilhada; checar logs autorizados de C na mesma janela, depois verificar outros mecanismos se não corresponder. Mesmo match não prova causalidade, pode refletir resposta downstream.

**Resposta:** “Verifique C primeiro: A e B, ambos com timeout verificado, alcançam C como primeira dependência ainda não examinada. D só é fronteira de A. Isso não demonstra que C falhou.” Evidence: graph edges com bilateralidade, paths witness, exact operation/code + before/afterComplete de LA/LB, scope. Contraexemplo: C já foi verificado (inclusive sem match) -> D. No grafo sintético há C→A, então B percorre B→C→A→D e D passa a ser fronteira de A e B (duas origens, não uma). Sem esse ciclo, poderia ser somente A. Essa diferença foi verificada durante a revisão adversarial. Grafo unilateral -> inconclusivo. Benchmark: manual com mesmo grafo/telemetria, avaliar first candidate e contagens, ciclos, scope e nenhuma falsa atribuição de impacto; medir preparação de mapping, leituras, chamadas, latência/tokens. Não executar recomendações.

## 7. OPS-12 — recorrência certificada e priorização de revisão preventiva

**Usuário/momento:** SRE em revisão de reincidência, após incidentes ou janela delimitada, seleciona qual assinatura investigar primeiro para orientar uma ação preventiva. Não calcular minutos evitáveis, probabilidades ou causas; não usar títulos/nominações como deduplicação. Manual precisaria reconstruir episódios por status, distinguir tickets duplicados, comparar logs antes e depois de cada onset, e contar o tempo impactado associado sem dupla soma. A diferença para blast radius é separação comprovada + contraste + ranking de hipótese; não duração de um incidente.

| Papel | Operação / ID | Entrada e origem | Saída / adaptação |
|---|---|---|---|
| Obrigatória | pagerduty_recovery_stability / pagerduty/incident_health_snapshot | API incidents.read + ledger histórico local certificado e política de recuperação, mesmos campos/limites de OPS-01. | findings.answer.services[].{impactIntervals,uncertainIntervals,continuousSeconds,relapseTimes,decision}; projetar intervalos de operacional comprovado inclusive entre episódios, membership e aliases persistentes. Não inferir recuperação entre incidentes a partir de snapshots separados. |
| Obrigatória | cloudwatch_error_recurrence / aws-cloudwatch/log_error_investigation | STS e logs:FilterLogEvents, mesma conta/região/serviço/log group, changeAt=onset certificado; secondsPerWindow igual, pares adjacentes. Até 40 ERROR events por par (JSON, não outros níveis); W <=43200 s. Fixar allowlists explícitas idênticas de codes e operations, de modo que code/op não sejam aliases posicionais diferentes entre episódios. Não aumentar a janela para exceder limite de coleta; abster ou restringir a coorte previamente. | findings.answer.groups[].{operation,code,before,after,examples}, normalization, beforeComplete,afterComplete,conflicts,unresolved. Preservar cobertura e janela por episódio; normalização operation_code_v1; contagem de erros não taxa nem usuário distinto. distinctAfterAliases null na API direta não virar zero. |
| Opcional | sentry_issue_recurrence / sentry/release_regression_analysis | API event:read, <=14d, <=16 issues, <=48 ocorrências/transições, <=32 reads; baseline/transitions explícitos, ambiente selecionado. | findings.answer.{recurring,reopened,continuing,insufficientHistory,conflictingIssues,state}; lifecycle de issue apenas contexto, não prova separação de impacto. |
| Opcional | pd_incident_pair_review_queue / pagerduty/related_incident_audit | LOCAL, até 40 nominations / 60 reviews com cutoff e IDs explícitos. | fila revisada e classificações, contexto de possíveis duplicidades; não executar merge, não assumir transitividade. |

B limitada a uma coorte preexistente com ledger certificado (até 6 episódios, 1 serviço, até 6 fontes de logs para pares, respeitar 38/32/budgets e caps de intervalos). C se não houver ledger completo e emissão/escopo comparáveis; não criar histórico por polling retrospectivo. Remover PD perde prova de episódios; remover logs perde contraste e prioridade de hipótese; opcionais apenas explicam tickets/issue lifecycle, não mudam ranking. 

**Contrato 1:** episodes com intervalos de impacto certificados; operational ledger de intervalos comprovados (inclui controles anteriores e separação); logBinding explícito; logPairs exatamente um por episódio com account, observedAt, start/changeAt/end, beforeComplete, afterComplete, normalization, emissionAttested, populationComplete, identityMode, unresolvedCount, conflictCount; observations por episódio/operation/code, before/after e referências; policy minimumSeparationSeconds=300, W=60, minAfter=3, minDelta=2, minEpisodes=2 (valores sintéticos de política, não defaults universais nem significância estatística). Coorte explicitamente selecionada e completa; cohortComplete descreve episódios, não substitui logPairs. Zero de assinatura ausente somente quando o par existe, ambos os períodos e população selecionada estão completos, emissão atestada e allowlists literais fixas. Par ausente ou sem cobertura é desconhecido. Exigir operation_code_v1 com identidade explícita; o mesmo nome de normalização não garante que aliases code1/op1 de snapshots distintos se refiram a mesma assinatura. Real: exigir extração completa de ambos os períodos, não apenas presença de exemplo. O coletor AWS filtra todos os eventos JSON level=ERROR do log group selecionado; allowlist desconhecida produz registro não resolvido no analisador, não filtro silencioso. Um código/operation não mapeado ou qualquer conflito afeta a completude da janela. A certificação dos controles vem de operational, não de booleanos isolados por agregado. O tempo operacional mínimo separa episódios; sobreposição/touching de impacto une intervalos. Nenhum hiato desconhecido vira recuperação.

~~~text
require all mandatory reads, cohortComplete, fixed explicit signature binding
normalize same-service confirmed impact intervals; union overlaps and touching
if any certified operational interval overlaps certified impact: inconclusive episode_history_conflict
if any successive episodes lack >= minimumSeparationSeconds continuous certified
  operational between them: inconclusive episode_separation_unproven
for episode (start,end):
  require immediately preceding [start-W,start) certified operational
  require [start,start+W) inside certified impact; same duration and scope
  if episode shorter than W: inconclusive impact_window_unproven; never prorate
  require exactly one logPairs record per canonical episode, explicit identities,
  exact windows, complete before and after, population and emission attested,
  unresolvedCount=0 and conflictCount=0
  collect complete log groups; absent key within certified pair and allowlist means observed zero
  dedup by event identity; for each operation/code exactly one aggregate per window
  duplicate conflicting aggregates: inconclusive signature_aggregate_conflict
  if missing/conflict/partial required pair: inconclusive for cohort ranking
  contrast = after-before
  qualify occurrence if after>=minAfter and contrast>=minDelta
for signature:
  eligible episodes = distinct qualifying episodes; require count>=minEpisodes
  associatedImpactSeconds = sum lengths of disjoint qualifying episodes
rank by associatedImpactSeconds desc, episode count desc,
  latest qualifying episode desc, stable signature asc
if none: supported no_candidate_meets_policy (within cohort)
else: supported review_prevention_candidate
~~~

Não dividir por volume de requisições inexistente. Não somar segundos associados entre assinaturas: um episódio pode conter vários sintomas. Não misturar políticas ou normalizações; tratar eventos sem par, unknowns e incompletude antes de decidir. Denominador da cobertura = episódios selecionados e completos; número de eventos não número de incidentes. Reportar counts before/after e intervalos testemunha; ranking só coorte, não histórico total. Rival: pico de volume ou logger mudou, causando contagem maior sem incidência maior; comparar denominadores/telemetria independentes (PERF), ou refazer controles equivalentes. Mesmo contraste repetido não prova mesma causa. Intervenções/contrafactuais pertencem a OPS-13.

**Resposta:** “Timeout de checkout aparece com contraste em dois episódios distintos separados por recuperação certificada, totalizando 1800 s de impacto associado. Revise esta hipótese primeiro. Busy associa-se a 720 s. Esses tempos não são evitáveis demonstrados e não podem ser somados.” Evidence: intervalos E1/E2, ledger S1, pares before/after com exemplos, política. Contraexemplo: busy qualifica E2+E3 (1320 s) contra timeout E1+E3 (720 s), invertendo ranking; baseline parcial ou separação ausente -> inconclusivo. Benchmark: comparar manual com mesmas séries, dedup e controles; acerto do ranking, falsa reincidência/falsa causa, erro nos segundos, custo de obter histórico/emissão/mapping e latência total/tokens. 

## 8. OPS-04 — revisar regra ou agrupamento, não presumir fadiga

**Usuário/momento:** responsável pela confiabilidade das notificações, em revisão operacional ou após página repetida. Escolha review_grouping_first, review_cadence, collect_more_evidence ou verify_identity/review_labels. Não sugerir suprimir alertas, alterar escala ou avaliar pessoas. Repetição pode ser intencional, incidente misto, outra revisão da regra, escalation legítima. A pergunta vai além de contar envios: cruza grupos revisados, versão e cadência com cobertura auditável. Se remover a classificação de grupos, não pode distinguir regra de agrupamento; se remover envios/cadência, perde evidência temporal.

| Papel | Operação / ID | Entrada e origem | Saída / B |
|---|---|---|---|
| Obrigatória | sentry_repeated_notifications / sentry/alert_noise_audit | API Explore GET /api/0/organizations/{org}/events/, org:read, <=14d, <=48 sends, até 8 páginas x 100 sob 32 reads; fields map custom send,incident,opened,rule,channel,stage, marker/value, project/env, coverage; cadences rule/channel/stage/minimumSeconds. | findings.answer.{state,duplicateSends,unmatchedSendIds,rules[],repetitions[]}; repetitions[].{rule,incident,channel,stage,intervalSeconds,firstSend,laterSends,cadence.{minimumSeconds,earlyCount,earlySends}}. Para denominator e versões, B projeta linhas normalizadas incluindo envios únicos e timestamps precisos; aggregate repetition não basta. |
| Obrigatória | pagerduty_group_mixing / pagerduty/alert_grouping_diagnosis | API GET /incidents e /incidents/{id}/alerts, incidents.read, conta/serviceId/since/start/end; 26 incidents, até 100 alerts/incidente, 48 alerts comparados, versions<=12, reviews<=64, lookback<=90d e 32 reads. Local versions[], reviews[].{alertId,problem}, completeness explícita. | findings.answer.{status,before,after,crossPeriod,observed}; períodos groupCount,alertCount,mixed,homogeneous,unresolved,unreviewedAlerts,conflictingReviews,ungroupedAlerts. observed-only mixing unknown; membership atual pode ter sido reagrupada. B: vínculo exato grupo-incidente-versão, labels independentes. |
| Opcional contexto | cloudflare_notification_receipts / cloudflare/sre_alert_investigation | Somente se mesma notificação/destino tem mapping exato e recibo independente. | traces[].stage,confirmations: distingue envio de entrega; não determina redundância. Ausente: nada afirmar sobre chegada ao operador. |

B somente quando a instrumentação existente fornece IDs e estágios comparáveis e o host possui crosswalk exato (PD aliases posicionais vs Sentry hashes não se juntam diretamente) e um ledger aprovado da política efetiva por intervalo/chave. O coletor Sentry 1.1.0 lê exatamente send,incident,opened,rule,channel,stage e timestamp (preserva nanos), **não lê nem devolve version de regra**. A versão por envio deve ser derivada de ledger efetivo existente antes da análise; não supor que o campo já existe na API ou no output. Sem esse dado/vínculo, C. Se há versão desconhecida, conflito ou transição não mapeada, abster. Um ledger existente e projeção B são suficientes para recorte de uma versão; não criar um novo coletor de histórico nesta rodada. Agrupamentos manuais posteriores não provam configuração histórica: exigir versão/revisão apropriada e marcar faltas. Nenhuma ligação por título ou horário. 

**Contrato 1:** sends id, incident, timestamp, rule, channel, stage, version; groups incident,state homogeneous/mixed/unresolved, reviewed, effective version; crosswalkComplete, versionsComplete, coverage, cadenceSeconds por chave, minimumHomogeneousGroups (fixture 2). ruleKey fixa uma única combinação rule/channel/stage (inteiro 0..99)/version e policyLedger de vigência independente; groupingRevision é outra dimensão e parentageAt é o instante observado do agrupamento. groupingBasis=current_observed_parentage_reviewed_for_selected_cohort: revisão do agrupamento observado na captura, não afirmação da parentage histórica no momento de cada envio. pairBasis=both_sends_inside_selected_window_and_revision: contar exclusivamente pares consecutivos com ambos os envios dentro de [start,end) e da mesma revisão. Não inferir predecessor antes de start, nem declarar conformidade global. Os casos incluem groupingCohortComplete e incidentBindings, não apenas um booleano de join. Um envio deve pertencer a uma única versão vigente, sem lacunas ou sobreposições. Não agregar versões distintas no mesmo denominador/ranking. Coorte selecionada da chave, máximo 48 envios/26 incidentes e caps anteriores; denominador incluir todos os grupos homogêneos elegíveis com envio no escopo inclusive singles, não apenas os repetidos; não usar suppressed/unobserved como zero. Join cada envio a exatamente um grupo/versão, muitos envios por grupo; unknown/conflict não virar homogeneous. incidentBindings contém identidade de ambos os provedores e contas e exige relação 1:1 entre incident alias, senderIncident e pdGroup na coorte. Se dois incidentes se vincularem ao mesmo grupo, abster; não contar duas vezes. 

~~~text
require mandatory reads, complete comparable send cohort, coverage, explicit binding and reviewed groups
require one-to-one incident binding in authorized accounts, no conflicts
require effective-dated policy ledger; resolve exactly one rule version for each relevant send
  test interval uniqueness across ALL versions for the same rule/channel/stage, before filtering
select one ruleKey, do not pool counts across other versions
dedup same send ID identical payload; conflicting IDs -> inconclusive
filter sends inside [start,end); partition by incident+rule+channel+stage+version
require reviewed groups of selected groupingRevision; do not assert past parentage
order precise timestamps, stable ID
for each consecutive pair entirely inside selected window and revision:
  early = elapsed < cadence threshold; equality is not early
  preserve send IDs and elapsed exact; one later send counted once
group positive early sends by distinct reviewed incidents
if mandatory label/version/crosswalk/coverage missing: inconclusive; show verified positives only
if mixed groups with early>0: supported review_grouping_first
else if distinct homogeneous groups with early >= policy minimum:
  supported review_cadence
else if homogeneous groups with early >0: supported collect_more_evidence
else supported review_other_hypotheses, no_early_send_in_cohort
~~~

Separar revisões de regra, estágios e canais; cadência não é SLA de resposta. Este contrato avalia uma única chave; ranking global entre chaves é fora do núcleo. Mixed tem precedência para revisão de agrupamento dentro da chave e não elimina evidências de cadência. Comparar intervalos com precisão de segundos + nanos (diferenças inteiras), não arredondar 119.999999999 s a 120 s antes do predicado. Na janela de mudança de versão, N1 em v1 não é predecessor de N2 em v2; o par N3/N4 em v2 pode sustentar apenas um grupo com early. Denom rate=homogeneousGroupsWithEarly/eligibleHomogeneousGroups só quando completo e >0, senão null. Frações apresentadas com 1 decimal, preservar numerador/denom. Não inferir delivery, ACK, necessidade ou fadiga. Rival: envios curtos legítimos de etapas distintas ou regra alterada; logs de stage/version e política vigente refutam hipótese de violação de cadência, revisão independente de mistura refuta problema homogêneo. Recibo de destino não prova redundância; OPS-14 C.

**Resposta:** “Dois grupos homogêneos revisados apresentaram envio seguinte após 60 s, abaixo dos 120 s definidos. Revise a cadência, sem suprimir páginas. Se um grupo fosse misto, priorizaria revisar agrupamento.” Evidence: N1..N4, intervalSeconds/earlySends, grupo e versão, crosswalk; delivery desconhecido. Benchmark manual com mesmos sends/reviews e política: distinguir mixed vs homogeneous, igualdade, mudança de versão, dedup, lacuna; erro crítico = propor desativar regra, inferir fadiga/entrega ou ranking confirmado com crosswalk ausente. Medir custo de instrumentação/crosswalk separado, reads, chamadas, latência e tokens.

## 9. Backlog C: o que não construir nesta fase

**OPS-13:** pd_incident_action_records (pagerduty/incident_automation_triage) lê incidente e /automation_actions/invocations, até 25, mais catálogo local de action/versão; findings.answer.actions[].records[].{invocation,state,createdAt,timingStatus,queueSeconds,executionSeconds}. Completed não implica melhora. sentry_incident_phase_review (sentry/postmortem_builder, LOCAL) mantém milestones[].records, validTimelines, dominant e ranges. Exemplo de conflito: ACK 300 s, ACK→mitigação 900–2100 s, mitigação→resolução 1200–2400 s; não existe fase dominante demonstrada. Proposta futura: comparar recuperação observada após execução e durante intervenções concorrentes, sem atribuir efeito; falta ID de execução ligado ao serviço/janela, tempos reais, observabilidade independente, controle comparável, resultados e concorrência. Se faltar, apenas cronologias admissíveis do diagnóstico atual. Causalidade exigiria desenho causal próprio.

**OPS-08:** supabase_recovery_point (supabase/pitr_restore_readiness), GET /v1/projects/{ref}/database/backups, candidateAt,distanceSeconds,merged,decision. RPO é distinto de tempo de restauração e teste de integridade. Exigir objetivos por serviço e prova de teste autorizado de restore, não ordenar restore nem prometer perda máxima real. RPO isolado já é diagnóstico útil.

**OPS-09/05:** vercel_service_certificate_review (vercel/ssl_cert_health), GET /v8/certs/{id}, binding/validity local, rows[].bound,registeredOnly,expiresAtMs,validFrom,state,alternatives. Substituição registrada não garante certificado servido em todas as bordas. Integrar como obrigação documentada somente com política, vínculo e prova. pd_team_field_backlog (pagerduty/required_field_audit) revisa presença de campo por classe/versão; sentry_backlog_assignment_review (sentry/error_backlog_overview) lê issues/events/activities (event:read, 12 issues, 100 eventos/atividades, 25 requests), findings.answer.issues[].owner/action/history/eventsSinceRemoval/removalCountBasis. Escala ou assignee não equivale ao proprietário aceito; não inferir pela ausência. 

**OPS-03:** revisões de pares não são identidade. A-B e B-C não autorizam automaticamente A=C; mantenha revisão e conflitos. Se não há membership e intervalos certificados, query de episódios não avança.

**OPS-14/15:** falta confirmação de entrega e vínculo com destinatário, ou protocolo de aceite semântico; mesmo ACK de uma pessoa não mede resposta ou resolução, nem compreensão. Não rotular “alert fatigue” ou produtividade. **OPS-16:** alinhar gate com cobertura e denominador; PERF recebe decisão sobre degradação da coleta/volume; sem prova, abstenção. **OPS-17:** nenhum cálculo de impacto evitado sem contrafactual e validação.

## 10. Plano de qualificação e comparação cega

casos.json contém 94 fixtures normalizadas independentes da implementação (OPS-01:24; OPS-10:19; OPS-11:15; OPS-12:17; OPS-04:19), 22 a mais que a revisão 2 e 55 a mais que a primeira entrega. Entradas são **evidência sintética** e política, não argumentos válidos de investigação 1.x. expected é oracle de asserções mínimas com reason e action; asserções omitidas não são zeros. Não usar exemplos do briefing como uma população comum. Epoch do controle representa 12h00 UTC de 2026-12-13. O controle foi calculado à mão, e a aritmética dos outros exemplos foi projetada a partir dos registros. JSON parse, unicidade candidate/scenario e contagens verificados durante geração. Revisão adversarial de consistência: 311 asserções de state/reason/action e métricas declaradas em 72 fixtures, primeira passagem 309/311. As duas divergências eram do mesmo caso OPS-11/fronteira_ja_verificada: razão e número de origens. Após percurso DFS separado, as duas expectativas foram corrigidas e rechecadas no caso focal; as outras 309 permanecem inalteradas. Na revisão 3, um avaliador transitório de consistência, separado das expectativas literais, recalculou todas as 94 fixtures por partição de intervalos, joins exatos, alcance por ponto fixo, contraste por pares e comparação de timestamps inteiros: 394/394 asserções coincidiram. O procedimento é auto-revisão, não avaliação independente externa; não foi incorporado ao produto. Não equivale a executar o analisador futuro ou ao teste cego por outra pessoa. Fixtures agora têm why textual, sourceStatus separado de cobertura, vínculos explícitos e referências de pares vazios. Não houve execução das queries propostas, testes de runtime, avaliação com conta live, benchmark ou CI. Qualificação offline do motor não certifica coleta real.

Antes de implementar: revisão independente de cada oracle; confirmar schemas por fonte e mapping, validar que a política está autorizada. Fixtures adicionais obrigatórias para CI futuro: offset/skew no limite; sobreposição conflitante; cursor incompleto e resposta truncada; 403/404/429/timeout; stale; origem fora de scope; ids duplicados divergentes; binding não bijetivo; ordem de entrada permutada; conjunto vazio completo versus fonte ausente; divisão por zero; budgets e saída truncada. Matriz de falhas da seção 3 vale para todas. Testes negativos verificam ausência de efeitos e preservação dos seis contratos. Separar casos de adaptação/coletores mockados da lógica; verificação da API com contrato público e mocks autorizados; live fora desta rodada.

Protocolo: preparar mesmos casos com dados e política completos ou lacunas controladas; randomizar ordem e ocultar oracle e condição (manual vs Smart Query) de avaliadores de resultado. Manual usa diagnósticos e registros autorizados separadamente; query usa exatamente as mesmas fontes e orçamento; comparar decisão/reason/evidence com oracle antes de avaliar custo. Não dar a query ledger ou crosswalk que o manual não recebe. Usar múltiplos operadores/modelos e cenários novos, medir preparação humana e integração amortizável separadamente. Cada conclusão deve ser reproduzível a partir das referências.

| Medida | Definição / critério futuro |
|---|---|
| Acerto da decisão | concordância com oracle, razões e ação; separar negativo e inconclusivo |
| Abstenção justificada | acerto em casos sem evidência obrigatória; evitar abstention em casos sustentados |
| Erro de alto impacto | falsa elegibilidade, impacto/causa atribuídos indevidamente, ACK/entrega inventados, obrigação perdida, falsa redundância; zero no conjunto adversarial é gate mínimo, não garantia de produção |
| Fidelidade de evidência | replay independente de cada métrica e witnesses; referências resolvíveis; sem dupla contagem |
| Coleta | contagem por endpoint, páginas/bytes, fontes negadas, expiradas e parciais; distinguir startup e invocation |
| Preparo | minutos humanos de histórico, mapeamento, instrumentação, revisão de grupos e política; não ocultar custo local |
| Chamadas/latência | APIs, tools e MCP separadamente; p50/p95 end-to-end incluindo coleta e preparo quando aplicável; comparar limites iguais |
| Tokens | contexto, todos os tool results, raciocínio quando disponível e resposta final; não aceitar economia sem melhoria de decisão |

Critérios editoriais: nenhuma nova query avança por economia marginal; ganho deve ser decisão mais correta, abstenção melhor justificada ou reconstrução substancialmente menos trabalhosa, sem perda de evidência. Pré-registrar thresholds de benchmark após piloto; sem números de desempenho inventados. CI Linux futuro e seleção/revisão próprias; sem merge, release ou alterações de runtime nesta fase.

## 10.1. Gate adversarial de implementação futura — revisão 2

| Achado material | Consequência no contrato |
|---|---|
| PD decision=stable exige impacto anterior e historyComplete | Distinguir política de cauda operacional de recuperação efetivamente demonstrada; requirePriorImpact, ponto alinhado e estado explícito por membro. |
| Ponto currentImpact.unobserved e tipos business/technical distintos | Não usar zero de impactos reportados como normalidade de todos; binding de membros explícito e mesma captura. |
| CloudWatch codes/operations default aliases por snapshot | Nunca juntar aliases entre coletas; allowlists literais persistentes, <=40 ERROR events por par e atestação de emissão. |
| Sentry alert collector não transporta revisão da regra | Ledger efetivo existente obrigatório; uma ruleKey por consulta; sem histórico é C. |
| Cobertura de episódio não é cobertura de logs | Um logPair completo por episódio, incluindo pares vazios; ausência não vira zero. |
| C→A altera a fronteira quando C é verificado | Revisar alcance por origem com visited; B também alcança D, sem dupla contagem. |
| Falta de uma obrigatória com bloqueador positivo | state=inconclusive para decisão composta; preservar confirmedBlocker e fato diretamente observado; jamais recomendar fechamento ou inventar ranking. |
| Recibo tardio sob cobertura parcial | Publicação observada, tempestividade indeterminada, não recomendar republicação. |

Notas de nomenclatura: os aliases normalizados das fixtures são dados sintéticos de entrada da **especificação**, não campos aceitos no contrato atual. `sourceStatus` é estado de coleta; `coverage`, `historyComplete`, `cohortComplete` e flags de política descrevem domínios diferentes. Os estados supported/inconclusive/invalid e os reason codes literais de casos.json são o contrato editorial normativo, não outcomes MCP 1.x.

Evidência de inspeção dirigida na base imutável:
- packages/pagerduty/src/tools/tl_incident_health_snapshot/decision.ts, linhas 74–162: partição, gaps, prior impact e currentImpact.unobserved.
- packages/runtime/providers/pagerduty.mjs, linhas 98–145 e 249–296: business IDs, cursor terminal, aliases locais e grouping.
- packages/runtime/providers/aws-metrics.mjs, linhas 237–306 e packages/aws-cloudwatch/src/tools/tl_log_error_investigation/decision.ts: allowlists, limite de 40, normalization e before/afterComplete.
- packages/runtime/providers/sentry.mjs, linhas 207–224 e packages/sentry/src/tools/tl_alert_noise_audit/decision.ts: campos reais sem version, precisão nanos, agrupamento de envio.
- packages/runtime/providers/tasks/pagerduty.mjs, linhas 193–207 e 259–328, 754–823: grafo, cardinalidade de request/ack e semântica de publicações.
- packages/runtime/providers/tasks/cloudflare.mjs, linhas 239–289 e packages/cloudflare/src/tools/tl_sre_alert_investigation/decision.ts: gaps/intervalos e recibos exatos.

Não converter esta revisão em implementação. O próximo gate requer fixture/oracle revisado por outra pessoa, validação de adaptação de cada fonte e CI Linux separado, sob nova autorização.


## 10.2. Handoff de engenharia congelado — revisão 3

**Decisão editorial:** concluir descoberta com cinco candidatas B condicionais. Não aumentar catálogo nem antecipar autorização de implementação. Esta seção é o gate de admissibilidade, não um contrato público novo. A equipe receptora pode selecionar somente candidatas cujos pré-requisitos já são satisfeitos; os casos B abaixo se tornam C naquele ambiente quando o dado exigido não existe.

| Candidata | Caminho mínimo e limite de integração futuro | Pré-condição de entrada (go/no-go) | Critério de aceite crítico |
|---|---|---|---|
| OPS-01 | 1 fonte PD (incidente + impacts, 2 GETs conforme collector), ledger local de intervalos, monitor local/ACK somente quando exigido/configurado | Política de limiar por serviço, membership business completo, intervalos certificados até cutoff alinhado e estados explícitos por membro; monitor com completude de interrupções | Nenhuma elegibilidade falsa sob gap, recaída, membro omitido, conta divergente, prior impact faltante ou observação desalinhada; min das caudas, não soma. |
| OPS-10 | 1 fonte local shift + 1 fonte PD híbrida (incidente, 1 GET), agenda e recibos existentes; entrega CF apenas com política e ledger independente | Agenda completa até virada, vínculos exatos de incidente/turno/transfer/chave/canal e cobertura por fonte; cadeia trigger-attempt-receipt quando entrega requerida | Nenhum aceite/entrega inventados, nenhuma obrigação apagada por recibo órfão ou anterior à abertura; ranking correto, abstenção quando agenda incompleta. |
| OPS-11 | 1 fonte PD topology (até 12 leituras de serviço), até 4 fontes AWS iniciais, 1 por origem; cada AWS inclui STS e paginação dentro de 32 reads, <=40 ERROR events por par | Grafo atual autorizado, bindings explícitos e allowlists literais estáveis, janela comum fechada e emissão atestada; ausência de mapping torna no-go | Não atravessar fronteira desconhecida, contar origens distintas em ciclos, rejeitar janela/assinatura/escopo divergentes; nenhuma afirmação causal ou de impacto de nó alcançável. |
| OPS-12 | Histórico certificado + até 6 fontes AWS pareadas; cada par limitado a 40 ERROR events, nenhum provider novo | Coorte de episódios delimitada e completa; controle operacional imediatamente anterior, separação comprovada, normalização/identidade explícitas, um par completo por episódio | Sem falsa reincidência por alias, gap ou duplicata; não somar impactos entre assinaturas nem extrapolar episódio curto. |
| OPS-04 | 1 fonte Sentry Explore + 1 fonte PD incident/alerts, <=48 sends/alerts selecionados, leituras sujeitas ao teto existente; ledgers locais de política, reviews e crosswalk | Instrumentação de sender, regra/estágio/canal, ledger efetivo não sobreposto, revisão de parentage observada e binding 1:1 autorizado | Nenhuma atribuição de fadiga/entrega ou recomendação de suprimir; separar revisões, excluir pares externos à janela e preservar precisão temporal. |

Os números são limites de configuração e estimativas de operações mínimas, não benchmarks nem reservas de capacidade. Não calcular "38 fontes disponíveis" como autorização para selecionar contas adicionais. A cada coleta, aplicar a política de menor privilégio existente, sem novos modos de escrita. Os limites de 32 reads por fonte, 60 s por fonte, 180 s por batch e 3 fontes simultâneas prevalecem sobre qualquer plano de composição. Para OPS-11, sugerir o próximo check autorizado (não executar nem expandir coleta automaticamente); para todos os casos, uma ação do relatório é recomendação para revisão humana. APIs atuais que abortam startup por fonte obrigatória indisponível devem manter o erro/ausência no adaptador; não fingir que a query foi invocada com sucesso. A projeção futura só pode usar a opção de isolamento existente quando autorizada.

**Ordem de engenharia:** etapa 0 = revisar oracles e decidir quais fontes existem de fato. Etapa 1 = congelar contratos de projeção local e escopo para as candidatas selecionadas, com fixtures do motor 1.x e testes de identidade/cobertura. Etapa 2 = comparar adaptador contra registros autorizados mockados (sem credenciais reais nesta rodada). Etapa 3 = implementar composição determinística em branch autorizada separada, validar 94 casos e novas contraprovas; não modificar semântica dos seis investigate_* existentes nem diagnósticos públicos. Etapa 4 = CI Linux, regressão, benchmark cego e revisão de produto; sem promoção automática. Se houver apenas grafo e logs disponíveis, OPS-11 pode entrar primeiro sem aguardar coleta histórica de OPS-01/10. OPS-12/04 só entram após prova de dados. **P1/P2 continuam as maiores prioridades de decisão operacional.**

**Gates verificáveis:** 
- G0 documentação: 108 IDs reconciliados, 17 hipóteses julgadas, 5 candidatas especificadas, 94 casos únicos com why e estado esperado. PASS nesta rodada.
- G1 consistência sintética: 394/394 asserções de estado/razão/ação/métricas em avaliador transitório; PASS nesta rodada apenas para o modelo de evidência normalizado. Auditoria externa dos oracles, testes de refs de evidência e propriedades ainda não concluídos.
- G2 viabilidade por ambiente: inventariar disponibilidade dos ledgers e vínculos específicos, inclusive a ausência estrutural; status NOT_RUN para todas as candidatas. Sem isso, não escolher B por hipótese.
- G3 contrato e adaptação: validação de tipos, scope, erros do coletor, frescor, paginação, duplicatas e rastreabilidade; nenhum path inventado; testes de regressão dos nomes/contratos atuais. NOT_RUN.
- G4 qualificação Linux: build/typecheck/tests/CI da implementação selecionada, todos os oracles e invariantes (permutação, união, idempotência e bounds), zero erros críticos, limites de bytes e requests respeitados. NOT_RUN.
- G5 utilidade: avaliação cega manual vs Smart Query com fontes e orçamento iguais; ao menos uma decisão comprovadamente mais correta/abstenção melhor ou reconstrução humana materialmente menor, sem regressão em erros críticos. Thresholds de custo/latência pré-registrados antes da avaliação; economia de tokens isolada não aprova. NOT_RUN.

**Casos novos da revisão 3:** 22 casos materiais, não expansão por quantidade: conta/ponto contraditório e impacto prévio por membro; agenda incompleta, recibo pré-abertura, canal divergente e entrega com/sem cadeia válida; janela/assinatura/escopo incompatíveis; conflito entre estados, episódio curto, label sem mapeamento, agregado conflitante; predecessor fora da janela, crosswalk não bijetivo, política sobreposta e revisão de agrupamento divergente. A razão e o próximo passo de cada caso estão no JSON. Nenhum novo artefato de runtime foi criado. A equipe deve manter os 94 casos congelados como base de design, registrar alterações nos oracles em revisão separada e acrescentar fixtures de implementação, sem declarar qualificação por esta checagem isolada.

## 11. Rastreabilidade da descoberta

Referência imutável: https://github.com/gustavomhss/hugr_mcp/tree/fa9ce637cb6c6302f384211a6dc7214c5e24b0a9 .
Briefing integral com anexos A/B/C: https://github.com/gustavomhss/hugr_mcp/blob/c469cb24a773f4cc198b7785a55ce70e1ad559af/docs/smart-queries/04-incidents/README.md .
Fontes consultadas: AGENTS.md, README.md, docs/architecture.md, docs/roadmap.md, docs/tool-standard.md, docs/public-contract.md, docs/investigations.md, catalog/inventory.json, catalog/rc-contract.json, packages/runtime/providers/README.md e guias pagerduty.md, cloudwatch/aws, sentry.md, cloudflare.md, supabase.md, vercel.md e contratos de API. Inspeção dirigida de providers/pagerduty.mjs e packages/pagerduty/src/tools/tl_incident_health_snapshot/decision.ts para distinguir recuperação comprovada do ponto. As operações e paths das seções de seleção referem-se a contratos e exemplos da base/briefing, não validação live. 
108 diagnósticos de sete provedores (82 com algum modo API, inclusive híbrido; 26 só locais). 70 perguntas fixas calculadas na coleta, cliente recebe {}; demais 38 podem receber argumentos parcialmente vinculados. 13 sinais já integrados às investigações mais seletores de faturamento opt-in. A não foi atribuída: nenhuma das cinco decisões está integralmente projetada no contrato atual. Todas exigem composição/projeção B; identificar ausência estrutural de dado como C, sem novo provider. O catálogo seguinte é inventário reconciliado por ID, com seleção e limites editoriais, não auditoria linha a linha das 108 implementações.

### Apêndice: triagem das 108 operações

A tabela é construída do catálogo RC e inventário canônico do commit base. “Fora do núcleo” significa que a operação não altera uma das cinco decisões avançadas sob as entradas delimitadas; pode ser relevante em outras frentes. Não reativar designs históricos.

| ID canônico | Nome operacional | Destino |
|---|---|---|
| aws-cloudwatch/alarm_triage | cloudwatch_alarm_explanation | Fora do núcleo; não necessário à decisão delimitada |
| aws-cloudwatch/log_error_investigation | cloudwatch_error_recurrence | OPS-11/12 assinatura e contraste |
| aws-ec2/instance_health_triage | ec2_check_history | Fora do núcleo; não necessário à decisão delimitada |
| aws-lambda/concurrency_capacity_planner | lambda_reservation_headroom | Fora do núcleo; não necessário à decisão delimitada |
| aws-rds/db_cost_optimizer | rds_attributed_cost_review | Fora do núcleo; não necessário à decisão delimitada |
| aws-rds/db_instance_health | rds_storage_trend | Fora do núcleo; não necessário à decisão delimitada |
| aws-security/secrets_rotation_compliance | secrets_rotation_deadlines | Fora do núcleo; não necessário à decisão delimitada |
| aws-iam/role_permission_blast_radius | iam_role_revision_review | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/account_security_investigation | cloudflare_actor_history | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/connectivity_investigation | cloudflare_fleet_transitions | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/device_posture_triage | cloudflare_device_regressions | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/dns_incident_triage | cloudflare_dns_plan_diff | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/sre_alert_investigation | cloudflare_notification_receipts | OPS-10/04 confirmação condicional |
| cloudflare/worker_dependency_diagnosis | cloudflare_worker_target_review | Fora do núcleo; não necessário à decisão delimitada |
| stripe/account_capability_inspector | stripe_requirement_deadlines | Fora do núcleo; não necessário à decisão delimitada |
| stripe/cancellation_spike_analysis | stripe_cancellation_cohorts | Fora do núcleo; não necessário à decisão delimitada |
| stripe/entitlement_rollout_verifier | stripe_entitlement_gaps | Fora do núcleo; não necessário à decisão delimitada |
| stripe/ops_charge_refund_resolver | stripe_refund_reconciliation | Fora do núcleo; não necessário à decisão delimitada |
| stripe/payment_failure_triage | stripe_order_recovery | Fora do núcleo; não necessário à decisão delimitada |
| vercel/broken_env_recovery_check | vercel_build_env_history | Fora do núcleo; não necessário à decisão delimitada |
| vercel/deployment_failure_triage | vercel_deployment_retries | Fora do núcleo; não necessário à decisão delimitada |
| vercel/canary_health_snapshot | vercel_canary_comparison | Fora do núcleo; não necessário à decisão delimitada |
| vercel/log_drain_health_check | vercel_log_receipts | Fora do núcleo; não necessário à decisão delimitada |
| vercel/sandbox_incident_inspector | vercel_command_timing | Fora do núcleo; não necessário à decisão delimitada |
| vercel/sso_lockout_diagnosis | vercel_sso_membership_history | Fora do núcleo; não necessário à decisão delimitada |
| pagerduty/incident_health_snapshot | pagerduty_recovery_stability | OPS-01/12 histórico e ponto |
| pagerduty/incident_context | pagerduty_policy_history | OPS-10 contexto |
| pagerduty/alert_grouping_diagnosis | pagerduty_group_mixing | OPS-04 classificação |
| pagerduty/oncall_program_health_audit | pagerduty_oncall_load | OPS-10 contexto, escala não aceite |
| sentry/alert_noise_audit | sentry_repeated_notifications | OPS-04 envio |
| sentry/deploy_regression_report | sentry_release_comparison | Fora do núcleo; não necessário à decisão delimitada |
| sentry/latency_spike_investigation | sentry_latency_mix | Fora do núcleo; não necessário à decisão delimitada |
| sentry/release_regression_analysis | sentry_issue_recurrence | OPS-12 contexto |
| supabase/schema_deploy_gate | supabase_migration_integrity | Fora do núcleo; não necessário à decisão delimitada |
| supabase/connection_pool_diagnostics | supabase_pool_pressure | Fora do núcleo; não necessário à decisão delimitada |
| supabase/fleet_cost_audit | supabase_project_cost_change | Fora do núcleo; não necessário à decisão delimitada |
| supabase/incident_triage | supabase_function_error_change | Fora do núcleo; não necessário à decisão delimitada |
| supabase/pitr_restore_readiness | supabase_recovery_point | OPS-08 já existe/RPO |
| aws-cloudwatch/filter_log_events | aws_cloudwatch_select_recurring_errors | Fora do núcleo; não necessário à decisão delimitada |
| aws-cloudwatch/get_metric_data | aws_cloudwatch_rollout_share | Fora do núcleo; não necessário à decisão delimitada |
| aws-cloudwatch/get_metric_statistics | aws_cloudwatch_window_latency | Fora do núcleo; não necessário à decisão delimitada |
| aws-cloudwatch/metric_anomaly_check | aws_cloudwatch_compare_reference_bands | Fora do núcleo; não necessário à decisão delimitada |
| aws-ec2/elastic_ip_inventory | aws_ec2_migration_bindings | Fora do núcleo; não necessário à decisão delimitada |
| aws-ec2/network_interface_diagnosis | aws_ec2_deployment_constraints | Fora do núcleo; não necessário à decisão delimitada |
| aws-ec2/security_group_audit | aws_ec2_review_ingress_cases | Fora do núcleo; não necessário à decisão delimitada |
| aws-iam/policy_overprivilege_scan | aws_iam_compare_action_clauses | Fora do núcleo; não necessário à decisão delimitada |
| aws-lambda/event_source_triage | aws_lambda_work_boundary_review | Fora do núcleo; não necessário à decisão delimitada |
| aws-lambda/function_health_snapshot | aws_lambda_allocation_followup | Fora do núcleo; não necessário à decisão delimitada |
| aws-lambda/function_url_exposure | aws_lambda_url_declaration_review | Fora do núcleo; não necessário à decisão delimitada |
| aws-rds/db_event_log | aws_rds_category_change | Fora do núcleo; não necessário à decisão delimitada |
| aws-security-ext/detective_finding_groups | aws_detective_reference_changes | Fora do núcleo; não necessário à decisão delimitada |
| aws-security-ext/macie_finding_summary | aws_macie_bucket_threshold_review | Fora do núcleo; não necessário à decisão delimitada |
| aws-security/guardduty_finding_details | aws_guardduty_review_changes | Fora do núcleo; não necessário à decisão delimitada |
| aws-security/vulnerability_triage | aws_inspector_ticket_handoff | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/bgp_anomaly_investigation | cf_service_notice_timeline | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/campaign_ioc_investigation | cf_campaign_issue_queue | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/dlp_violation_triage | cf_profile_requirement_review | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/emergency_network_triage | cf_route_reference_changes | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/identity_incident_triage | cf_missing_identity_references | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/incident_triage | cf_observed_interruption_time | OPS-01 gate independente |
| cloudflare/platform_incident_triage | cf_queue_balance | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/threat_triage | cf_message_review_queue | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/waf_incident_triage | cf_custom_rule_changes | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/waf_rule_investigation | cf_package_mode_changes | Fora do núcleo; não necessário à decisão delimitada |
| cloudflare/weekly_threat_landscape | cf_category_share_and_volume | Fora do núcleo; não necessário à decisão delimitada |
| pagerduty/deployment_rca | pd_incident_deployment_candidates | REL, duplicata OPS-06 |
| pagerduty/escalation_resolver | pd_shift_ack_deadlines | OPS-01/10 transferência |
| pagerduty/incident_automation_triage | pd_incident_action_records | OPS-13 C |
| pagerduty/related_incident_audit | pd_incident_pair_review_queue | OPS-12 contexto de pares |
| pagerduty/required_field_audit | pd_team_field_backlog | OPS-05 contexto de obrigação |
| pagerduty/service_topology_snapshot | pd_dependency_paths | OPS-11 grafo |
| pagerduty/status_post_ready | pd_incident_update_deadlines | OPS-10 prazo |
| pagerduty/workflow_finder | pd_rehearsal_regressions | Fora do núcleo; não necessário à decisão delimitada |
| sentry/error_backlog_overview | sentry_backlog_assignment_review | OPS-05 contexto |
| sentry/incident_triage | sentry_rule_rechecks | Fora do núcleo; não necessário à decisão delimitada |
| sentry/issue_triage_and_forensics | sentry_latest_verified_event | OPS-11 corroborante opcional |
| sentry/postmortem_builder | sentry_incident_phase_review | OPS-07/13 C |
| sentry/pre_deploy_baseline_snapshot | sentry_release_manifest_coverage | Fora do núcleo; não necessário à decisão delimitada |
| sentry/prevent_security_context | sentry_prevent_batch_scope | Fora do núcleo; não necessário à decisão delimitada |
| sentry/replay_evidence_harvest | sentry_synthetic_replay_check | Fora do núcleo; não necessário à decisão delimitada |
| stripe/authorization_pattern_analysis | stripe_card_decline_mix | Fora do núcleo; não necessário à decisão delimitada |
| stripe/balance_fund_flow_reconciliation | stripe_balance_first_difference | Fora do núcleo; não necessário à decisão delimitada |
| stripe/card_cancellation_verifier | stripe_canceled_card_holds | Fora do núcleo; não necessário à decisão delimitada |
| stripe/dispute_portfolio_review | stripe_dispute_loss_share | Fora do núcleo; não necessário à decisão delimitada |
| stripe/fraud_coverage_gap_analysis | stripe_dispute_prior_warnings | Fora do núcleo; não necessário à decisão delimitada |
| stripe/payment_3ds_diagnosis | stripe_payment_action_progress | Fora do núcleo; não necessário à decisão delimitada |
| stripe/price_migration_verifier | stripe_first_regular_price | Fora do núcleo; não necessário à decisão delimitada |
| stripe/terminal_fleet_audit | stripe_reader_assignments | Fora do núcleo; não necessário à decisão delimitada |
| stripe/transaction_dispute_evidence_chain | stripe_issuing_blocked_references | Fora do núcleo; não necessário à decisão delimitada |
| stripe/webhook_delivery_lag_vs_edge | stripe_destination_delivery_trend | Fora do núcleo; não necessário à decisão delimitada |
| supabase/edge_deploy_readiness | supabase_compare_edge_builds | Fora do núcleo; não necessário à decisão delimitada |
| supabase/jwt_rotation_scope | supabase_compare_function_jwt_policy | Fora do núcleo; não necessário à decisão delimitada |
| supabase/network_threat_view | supabase_compare_ipv4_membership | Fora do núcleo; não necessário à decisão delimitada |
| supabase/replica_scale_readiness | supabase_replica_connection_limits | Fora do núcleo; não necessário à decisão delimitada |
| supabase/session_compromise_assessment | supabase_reconcile_login_times | Fora do núcleo; não necessário à decisão delimitada |
| supabase/storage_compliance_snapshot | supabase_reconcile_storage_partitions | Fora do núcleo; não necessário à decisão delimitada |
| vercel/access_group_restructure_audit | vercel_group_assignment_plan | Fora do núcleo; não necessário à decisão delimitada |
| vercel/artifact_storage_audit | vercel_artifact_growth_by_label | Fora do núcleo; não necessário à decisão delimitada |
| vercel/build_cache_health | vercel_build_stage_regression | Fora do núcleo; não necessário à decisão delimitada |
| vercel/canary_rollback_context | vercel_canary_stable_references | Fora do núcleo; não necessário à decisão delimitada |
| vercel/check_gated_promotion | vercel_required_check_attempts | Fora do núcleo; não necessário à decisão delimitada |
| vercel/edge_config_investigation | vercel_edge_config_release_diff | Fora do núcleo; não necessário à decisão delimitada |
| vercel/feature_flag_deployment_state | vercel_release_flag_plan | Fora do núcleo; não necessário à decisão delimitada |
| vercel/firewall_bypass_audit | vercel_exception_approval_review | Fora do núcleo; não necessário à decisão delimitada |
| vercel/firewall_incident_state | vercel_control_policy_history | Fora do núcleo; não necessário à decisão delimitada |
| vercel/route_exposure_audit | vercel_route_manifest_history | Fora do núcleo; não necessário à decisão delimitada |
| vercel/ssl_cert_health | vercel_service_certificate_review | OPS-09 variante futura |
| vercel/webhook_registration_check | vercel_project_webhook_events | Fora do núcleo; não necessário à decisão delimitada |

**Conclusão:** cinco candidatas com decisões distintas, prioridade de produto OPS-01/10, primeiro piloto API-first OPS-11 se os ledgers necessários às duas primeiras não existirem; OPS-12/04 condicionadas ao custo e disponibilidade das evidências. Não promover nenhuma apenas por contagem de tools ou chamadas. Descoberta encerrada na revisão 3; o escopo desta entrega termina na especificação e nos casos, sem implementar, fazer merge ou publicar release.
