// Cálculos dos Relatórios — centralizados aqui pra a página (pages/app/relatorios.js) e a
// exportação em planilha (pages/api/relatorios/exportar.js) usarem exatamente a mesma conta,
// sem duplicar regra de negócio em dois lugares que podem desalinhar com o tempo.

export const MES_LABEL = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function addDias(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Segunda-feira da semana que contém `anchorIso` (semana começa na segunda, termina no domingo)
export function inicioSemana(anchorIso) {
  const d = new Date(`${anchorIso}T00:00:00Z`);
  const wd = d.getUTCDay(); // 0=domingo..6=sábado
  const diff = wd === 0 ? -6 : 1 - wd;
  return addDias(anchorIso, diff);
}

export function fimDoMes(mesIso) {
  const [y, m] = mesIso.split('-').map(Number);
  const ultimoDia = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${mesIso}-${String(ultimoDia).padStart(2, '0')}`;
}
export function mesAnterior(mesIso) {
  const [y, m] = mesIso.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
export function mesSeguinte(mesIso) {
  const [y, m] = mesIso.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Instante UTC correspondente à meia-noite de São Paulo (UTC-3) naquele dia — usado pra
// comparar com colunas timestamptz (ex.: atualizado_em) sem depender do fuso do servidor.
export function inicioDoDiaSp(iso) {
  return new Date(`${iso}T00:00:00-03:00`).getTime();
}

// Percentual arredondado em 1 casa decimal — null quando não dá pra calcular (sem denominador),
// pra quem for exibir decidir como representar isso ("—") em vez de um NaN%/Infinity% silencioso.
export function pct(n, d) {
  if (!d) return null;
  return Math.round((n / d) * 1000) / 10;
}
export function fmtPct(p) {
  return p === null || p === undefined ? '—' : `${String(p).replace('.', ',')}%`;
}

// Métricas de agenda de entrevistas (volume, realização, avanço de etapa) pro período — igual
// ao que já existia nos blocos de Semana/Mês, com a opção de restringir a um canal de captação
// específico (origem do candidato dono da entrevista).
export function calcularMetricas({ entrevistas, candidatos, inicio, fim, hojeIso, origem }) {
  const inicioInstant = inicioDoDiaSp(inicio);
  const fimInstant = inicioDoDiaSp(addDias(fim, 1)); // exclusivo

  const dentroDoPeriodo = (isoDatetime) => {
    if (!isoDatetime) return false;
    const t = new Date(isoDatetime).getTime();
    return t >= inicioInstant && t < fimInstant;
  };
  const bateOrigem = (o) => !origem || o === origem;

  const entrevistasPeriodo = entrevistas.filter((e) => e.data >= inicio && e.data <= fim && bateOrigem(e.candidatos?.origem));
  const rodada1 = entrevistasPeriodo.filter((e) => (e.rodada || 1) === 1).length;
  const rodada2 = entrevistasPeriodo.filter((e) => e.rodada === 2).length;
  const realizadas = entrevistasPeriodo.filter((e) => e.status === 'realizada').length;
  const naoRealizadas = entrevistasPeriodo.filter((e) => e.status === 'cancelada' || e.status === 'nao_compareceu').length;
  const semAtualizar = entrevistasPeriodo.filter((e) => e.status === 'agendada' && e.data < hojeIso).length;
  const resolvidas = realizadas + naoRealizadas;

  const aprovadosSegundaEtapa = entrevistas.filter(
    (e) => e.rodada === 2 && dentroDoPeriodo(e.criado_em) && bateOrigem(e.candidatos?.origem)
  ).length;
  const descartados = candidatos.filter((c) => c.status === 'declinado' && dentroDoPeriodo(c.atualizado_em) && bateOrigem(c.origem)).length;
  const contratacoes = candidatos.filter((c) => c.status === 'contratado' && dentroDoPeriodo(c.atualizado_em) && bateOrigem(c.origem)).length;

  return {
    total: entrevistasPeriodo.length,
    rodada1,
    rodada2,
    realizadas,
    naoRealizadas,
    semAtualizar,
    aprovadosSegundaEtapa,
    descartados,
    contratacoes,
    // Taxa de comparecimento: das entrevistas já resolvidas (realizada/cancelada/não compareceu)
    // no período, quantas de fato aconteceram. Não entra no denominador quem ainda está
    // "agendada" esperando a data chegar — isso enviesaria a taxa pra baixo sem motivo.
    taxaRealizacao: pct(realizadas, resolvidas),
    taxaAprovacaoSegundaEtapa: pct(aprovadosSegundaEtapa, realizadas),
    taxaContratacao: pct(contratacoes, realizadas),
  };
}

// Funil de captação → contratação agrupado por uma dimensão qualquer (origem, vaga, equipe...),
// pro período informado. Diferente das métricas de agenda acima (que olham a DATA da
// entrevista), aqui "leads captados" e "candidaturas" olham quando o registro foi CRIADO — é o
// que corresponde a "quantos entraram nesse grupo nesse mês".
//
// `chaves` é a lista fixa de valores do agrupamento (ex.: ORIGEM_ORDEM, os ids das vagas, os ids
// dos gerentes) — sempre inclua `null` nela quando parte dos leads/candidatos pode ficar sem
// grupo (ex.: lead sem vaga definida), senão esses registros somem da tabela sem aparecer nem no
// total dela. `extrairChave(item)` recebe um lead OU um candidato (mesmo formato nas duas
// listas) e devolve a que valor de `chaves` ele pertence.
//
// Devolve: `porChave` (uma linha por valor de `chaves` com algum volume no período — pra
// tabela comparativa), `total` (soma geral, ignorando agrupamento) e `porCodigo` (TODAS as
// chaves, inclusive zeradas — pra quando a tela está filtrada numa chave específica e ela não
// teve movimento nesse período; nesse caso cai num zero daquela chave, nunca no total geral).
export function calcularFunilAgrupado({ leads, candidatos, inicio, fim, chaves, extrairChave }) {
  const inicioInstant = inicioDoDiaSp(inicio);
  const fimInstant = inicioDoDiaSp(addDias(fim, 1));
  const dentroDoPeriodo = (isoDatetime) => {
    if (!isoDatetime) return false;
    const t = new Date(isoDatetime).getTime();
    return t >= inicioInstant && t < fimInstant;
  };
  const dataNoPeriodo = (iso) => !!iso && iso >= inicio && iso <= fim;

  function linhaPara(chave, ehTotal) {
    const bate = (item) => ehTotal || extrairChave(item) === chave;
    const leadsCaptados = leads.filter((l) => bate(l) && dentroDoPeriodo(l.criado_em)).length;
    const candidatosGrupo = candidatos.filter((c) => bate(c));
    const candidaturas = candidatosGrupo.filter((c) => dentroDoPeriodo(c.criado_em)).length;
    const entrevistados = candidatosGrupo.filter((c) => c.entrevista?.status === 'realizada' && dataNoPeriodo(c.entrevista.data)).length;
    const aprovadosSegundaEtapa = candidatosGrupo.filter(
      (c) => c.entrevistaRodada2 && dataNoPeriodo(c.entrevistaRodada2.data)
    ).length;
    const contratados = candidatosGrupo.filter((c) => c.status === 'contratado' && dentroDoPeriodo(c.atualizado_em)).length;
    const descartados = candidatosGrupo.filter((c) => c.status === 'declinado' && dentroDoPeriodo(c.atualizado_em)).length;
    return {
      chave,
      leadsCaptados,
      candidaturas,
      entrevistados,
      aprovadosSegundaEtapa,
      contratados,
      descartados,
      taxaConversao: pct(candidaturas, leadsCaptados),
      taxaContratacao: pct(contratados, candidaturas),
    };
  }

  const todasAsLinhas = chaves.map((k) => linhaPara(k, false));
  const porChave = todasAsLinhas.filter(
    (l) => l.leadsCaptados || l.candidaturas || l.entrevistados || l.aprovadosSegundaEtapa || l.contratados || l.descartados
  );
  const total = linhaPara(null, true);
  const porCodigo = new Map(todasAsLinhas.map((l) => [l.chave, l]));
  return { porChave, total, porCodigo };
}

// Turnover da equipe no período. Usa `pessoas.desligado_em` (data do desligamento, que fica
// registrada mesmo que a pessoa seja reativada depois — ver pessoas/[id]/reativar.js) pra contar
// o EVENTO de desligamento naquele mês, independente do status atual da pessoa hoje.
//
// Não existe um histórico de headcount dia-a-dia (só o status atual de cada pessoa), então a
// "equipe de referência" usada no denominador é uma aproximação: quem está ativo hoje, somado a
// quem foi desligado dentro do período — ou seja, quem estaria ativo caso nenhum desligamento
// do período tivesse acontecido. Contratação e desligamento da mesma pessoa dentro do mesmo
// período não é separado disso; é a mesma limitação não-coortizada já observada nos demais
// percentuais dessa tela.
export function calcularTurnover({ pessoas, inicio, fim }) {
  const noPeriodo = (iso) => !!iso && iso >= inicio && iso <= fim;

  const desligamentos = pessoas
    .filter((p) => noPeriodo(p.desligado_em))
    .sort((a, b) => (a.desligado_em < b.desligado_em ? 1 : -1));

  const porMotivo = new Map();
  desligamentos.forEach((p) => {
    const motivo = p.motivo_desligamento || 'Não informado';
    porMotivo.set(motivo, (porMotivo.get(motivo) || 0) + 1);
  });
  const motivosOrdenados = [...porMotivo.entries()].sort((a, b) => b[1] - a[1]).map(([motivo, total]) => ({ motivo, total }));

  const ativosAtuais = pessoas.filter((p) => p.status === 'ativo').length;
  const headcountReferencia = ativosAtuais + desligamentos.length;

  return {
    desligamentos,
    totalDesligamentos: desligamentos.length,
    porMotivo: motivosOrdenados,
    ativosAtuais,
    headcountReferencia,
    taxaTurnover: pct(desligamentos.length, headcountReferencia),
  };
}

// Contratados e desligados do mês, uma linha por pessoa, com o gestor da equipe a que ela pertence.
// Contratação: candidato com status "contratado" cuja data de contratação (atualizado_em, carimbado
// só na primeira contratação) caiu no período. Desligamento: pessoas.desligado_em no período.
// A mesma pessoa aparece uma vez, com as duas datas quando ambas ocorreram no mês.
export function contratadosEDesligadosDoMes({ pessoas, candidatos, inicio, fim }) {
  const inicioInstant = inicioDoDiaSp(inicio);
  const fimInstant = inicioDoDiaSp(addDias(fim, 1));
  const dentroDoPeriodo = (isoDatetime) => {
    if (!isoDatetime) return false;
    const t = new Date(isoDatetime).getTime();
    return t >= inicioInstant && t < fimInstant;
  };
  const noPeriodo = (iso) => !!iso && iso >= inicio && iso <= fim;
  // Data civil de São Paulo (UTC-3) a partir de um timestamptz.
  const dataSp = (isoDatetime) => new Date(new Date(isoDatetime).getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);

  const pessoasPorId = Object.fromEntries(pessoas.map((p) => [p.id, p]));
  const linhas = new Map();
  const linhaDe = (p) => {
    if (!linhas.has(p.id)) {
      const gestor = p.superior_id ? pessoasPorId[p.superior_id] : null;
      linhas.set(p.id, {
        id: p.id,
        nome: p.nome,
        papel: p.papel,
        gestorNome: gestor?.nome || null,
        dataContratacao: null,
        dataDesligamento: null,
        motivo: null,
      });
    }
    return linhas.get(p.id);
  };

  candidatos
    .filter((c) => c.status === 'contratado' && c.pessoa_id && pessoasPorId[c.pessoa_id] && dentroDoPeriodo(c.atualizado_em))
    .forEach((c) => {
      linhaDe(pessoasPorId[c.pessoa_id]).dataContratacao = dataSp(c.atualizado_em);
    });

  pessoas
    .filter((p) => noPeriodo(p.desligado_em))
    .forEach((p) => {
      const linha = linhaDe(p);
      linha.dataDesligamento = p.desligado_em;
      linha.motivo = p.motivo_desligamento || null;
    });

  const lista = [...linhas.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return {
    linhas: lista,
    totalContratados: lista.filter((l) => l.dataContratacao).length,
    totalDesligados: lista.filter((l) => l.dataDesligamento).length,
  };
}

// Regra única de "lead chamado", usada na Agenda, nos Relatórios e na tela de Leads:
// o lead passou para "Em tratamento" naquele dia (primeiro contato, ou retomada de um declinado).
// Revisões de status (Em tratamento -> Sem contato / Declinado / Convertido) não contam, e cada
// lead conta uma vez por dia. O dia é o de São Paulo (UTC-3).
export function ehEventoDeLeadChamado(ev) {
  return ev.tipo === 'status' && ev.status_novo === 'em_tratamento';
}

// { 'YYYY-MM-DD' -> Set(lead_id) }. Aceita eventos já filtrados (getLeadsChamadosDoMes, que não
// traz tipo/status_novo) ou a lista completa de eventos (filtra pela regra acima).
export function leadsChamadosPorDia(eventos) {
  const porDia = new Map();
  for (const ev of eventos) {
    if (ev.tipo !== undefined && !ehEventoDeLeadChamado(ev)) continue;
    // criado_em vem em UTC; o dia que conta é o de São Paulo (UTC-3)
    const dia = new Date(new Date(ev.criado_em).getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
    if (!porDia.has(dia)) porDia.set(dia, new Set());
    porDia.get(dia).add(ev.lead_id);
  }
  return porDia;
}

// Linhas do "dia a dia" do mês: uma por dia, com leads chamados e as entrevistas marcadas no dia.
// eventosChamados: [{ lead_id, criado_em }] já filtrados pelo recorte da tela (origem, vaga, gerente).
// Agendadas = todas as entrevistas marcadas no dia, qualquer que seja o desfecho; realizadas,
// canceladas e não compareceu são o que aconteceu com essas entrevistas.
export function montarLinhasMes({ mes, entrevistas, eventosChamados = [] }) {
  const [ano, mesNum] = mes.split('-').map(Number);
  const totalDias = new Date(Date.UTC(ano, mesNum, 0)).getUTCDate();
  const chamadosPorDia = leadsChamadosPorDia(eventosChamados);
  return Array.from({ length: totalDias }, (_, i) => {
    const iso = `${mes}-${String(i + 1).padStart(2, '0')}`;
    const doDia = entrevistas.filter((e) => e.data === iso);
    return {
      iso,
      weekday: new Date(Date.UTC(ano, mesNum - 1, i + 1)).getUTCDay(),
      chamados: chamadosPorDia.get(iso)?.size || 0,
      agendadas: doDia.length,
      realizadas: doDia.filter((e) => e.status === 'realizada').length,
      canceladas: doDia.filter((e) => e.status === 'cancelada').length,
      naoCompareceu: doDia.filter((e) => e.status === 'nao_compareceu').length,
    };
  });
}

// Dia de São Paulo (UTC-3) de um timestamp — pra agrupar eventos pelo dia que aconteceram aqui.
const diaSp = (isoDatetime) => new Date(new Date(isoDatetime).getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

// Semanas (segunda a domingo) do mês, cortadas nas bordas: a 1ª começa no dia 1 e a última termina
// no último dia do mês, pra que as semanas somem exatamente o total do mês.
export function semanasDoMes(mesIso) {
  const ultimo = fimDoMes(mesIso);
  const semanas = [];
  let cursor = `${mesIso}-01`;
  while (cursor <= ultimo) {
    const fimSemana = addDias(inicioSemana(cursor), 6);
    const fim = fimSemana < ultimo ? fimSemana : ultimo;
    semanas.push({ inicio: cursor, fim });
    cursor = addDias(fim, 1);
  }
  return semanas;
}

// Uma coluna por semana do mês e, no fim, uma coluna com o mês inteiro. Leads contatados = leads
// distintos que entraram em "Em tratamento" no período (um lead contatado em duas semanas conta
// nas duas, mas no mês inteiro só conta uma vez).
export function montarTabelaSemanal({ mes, entrevistas, candidatos, eventosChamados = [], hojeIso }) {
  const periodos = [...semanasDoMes(mes).map((p) => ({ ...p, mesTodo: false })), { inicio: `${mes}-01`, fim: fimDoMes(mes), mesTodo: true }];
  return periodos.map((p) => {
    const doPeriodo = entrevistas.filter((e) => e.data >= p.inicio && e.data <= p.fim);
    const metricas = calcularMetricas({ entrevistas, candidatos, inicio: p.inicio, fim: p.fim, hojeIso });
    return {
      inicio: p.inicio,
      fim: p.fim,
      mesTodo: p.mesTodo,
      chamados: new Set(eventosChamados.filter((ev) => diaSp(ev.criado_em) >= p.inicio && diaSp(ev.criado_em) <= p.fim).map((ev) => ev.lead_id)).size,
      agendadas: doPeriodo.length,
      realizadas: doPeriodo.filter((e) => e.status === 'realizada').length,
      canceladas: doPeriodo.filter((e) => e.status === 'cancelada').length,
      naoCompareceu: doPeriodo.filter((e) => e.status === 'nao_compareceu').length,
      descartados: metricas.descartados,
      contratados: metricas.contratacoes,
    };
  });
}

// Funil de leads (situação atual, não por mês): quantos leads existem na base, quantos já foram
// abordados (qualquer status diferente de "novo"), quantos responderam (em tratamento, declinado
// ou convertido; "sem contato" foi chamado mas não respondeu) e quantos viraram candidatos.
// Junto vêm as leituras em texto, montadas com os números do momento.
function fmtInt(n) {
  return Number(n || 0).toLocaleString('pt-BR');
}

export function calcularFunilLeads(leads) {
  const porStatus = { novo: 0, em_tratamento: 0, sem_contato: 0, declinado: 0, convertido: 0 };
  for (const l of leads) {
    const s = l.status || 'novo';
    if (porStatus[s] === undefined) porStatus[s] = 0;
    porStatus[s] += 1;
  }
  const total = leads.length;
  const naoAbordados = porStatus.novo || 0;
  const abordados = total - naoAbordados;
  const responderam = (porStatus.em_tratamento || 0) + (porStatus.declinado || 0) + (porStatus.convertido || 0);
  const convertidos = porStatus.convertido || 0;
  const semContato = porStatus.sem_contato || 0;
  const declinados = porStatus.declinado || 0;
  const emTratamento = porStatus.em_tratamento || 0;
  const decididos = convertidos + declinados;

  const etapas = [
    { label: 'Total no funil', descricao: 'todos os leads da base', valor: total, taxa: null, base: null },
    { label: 'Abordados', descricao: 'todos menos os novos', valor: abordados, taxa: pct(abordados, total), base: 'do total' },
    {
      label: 'Responderam',
      descricao: 'em tratamento, declinados e convertidos',
      valor: responderam,
      taxa: pct(responderam, abordados),
      base: 'dos abordados',
    },
    { label: 'Convertidos em candidatos', descricao: '', valor: convertidos, taxa: pct(convertidos, responderam), base: 'dos que responderam' },
  ];

  const leituras = [];
  if (total === 0) {
    return { etapas, leituras, porStatus, total };
  }

  const pctNaoAbordados = pct(naoAbordados, total);
  leituras.push({
    titulo: pctNaoAbordados !== null && pctNaoAbordados >= 50 ? 'O gargalo é a abordagem.' : 'Abordagem.',
    texto: `${fmtPct(Math.round(pctNaoAbordados))} da base, ${fmtInt(naoAbordados)} ${naoAbordados === 1 ? 'lead' : 'leads'}, ainda não foi chamada.`,
  });

  const taxaResposta = pct(responderam, abordados);
  if (abordados > 0) {
    const deCada10 = Math.round((responderam / abordados) * 10);
    let titulo = 'Resposta.';
    if (taxaResposta >= 50) titulo = 'A resposta é boa.';
    else if (taxaResposta < 30) titulo = 'A resposta é baixa.';
    leituras.push({
      titulo,
      texto: `De cada 10 chamados, cerca de ${deCada10} ${deCada10 === 1 ? 'responde' : 'respondem'}. Os outros ${fmtInt(semContato)} estão em Sem contato.`,
    });
  }

  if (decididos > 0) {
    const taxaDecididos = pct(convertidos, decididos);
    leituras.push({
      titulo: taxaDecididos < 15 ? 'A conversão final é o ponto fraco.' : 'Conversão final.',
      texto:
        `Dos ${fmtInt(decididos)} que já tiveram decisão, ${fmtInt(convertidos)} ${convertidos === 1 ? 'virou candidato' : 'viraram candidatos'} ` +
        `(${fmtPct(taxaDecididos)}) e ${fmtInt(declinados)} ${declinados === 1 ? 'recusou' : 'recusaram'}.` +
        (emTratamento > 0 ? ` Os ${fmtInt(emTratamento)} em tratamento ainda podem subir esse número.` : ''),
    });
  }

  leituras.push({
    titulo: 'Ponta a ponta.',
    texto:
      `A taxa é de ${fmtPct(pct(convertidos, total))}` +
      (abordados > 0 ? `, mas considerando só quem já foi abordado ela sobe para ${fmtPct(pct(convertidos, abordados))}.` : '.'),
  });

  return { etapas, leituras, porStatus, total };
}
