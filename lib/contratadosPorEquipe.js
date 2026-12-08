// Contratados por equipe, desde o início (sem recorte de mês): todo candidato com status
// "contratado" ligado a uma pessoa da Hierarquia, agrupado pelo gestor da equipe dessa pessoa
// (pessoas.superior_id) — o mesmo critério de "Contratados e desligados do mês". Ativo ou
// desligado vem de pessoas.status, com a data de pessoas.desligado_em.
export function contratadosPorEquipe({ pessoas, candidatos }) {
  const pessoasPorId = Object.fromEntries(pessoas.map((p) => [p.id, p]));
  // Data civil de São Paulo (UTC-3) a partir de um timestamptz.
  const dataSp = (iso) => (iso ? new Date(new Date(iso).getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10) : null);

  // Uma linha por pessoa, mesmo que ela tenha mais de uma candidatura marcada como contratada
  // (fica a data de contratação mais antiga).
  const porPessoa = new Map();
  candidatos
    .filter((c) => c.status === 'contratado' && c.pessoa_id && pessoasPorId[c.pessoa_id])
    .forEach((c) => {
      const data = dataSp(c.atualizado_em);
      const atual = porPessoa.get(c.pessoa_id);
      if (!atual || (data && (!atual.dataContratacao || data < atual.dataContratacao))) {
        const p = pessoasPorId[c.pessoa_id];
        porPessoa.set(c.pessoa_id, {
          id: p.id,
          nome: (p.nome || '').trim(),
          status: p.status,
          dataContratacao: data,
          dataDesligamento: p.status === 'desligado' ? p.desligado_em || null : null,
          gestorId: p.superior_id && pessoasPorId[p.superior_id] ? p.superior_id : null,
        });
      }
    });

  const equipes = new Map();
  for (const linha of porPessoa.values()) {
    const chave = linha.gestorId;
    if (!equipes.has(chave)) {
      const gestor = chave ? pessoasPorId[chave] : null;
      equipes.set(chave, {
        gestorId: chave,
        gestorNome: gestor ? gestor.nome.trim() : null,
        gestorDesligado: gestor?.status === 'desligado',
        pessoas: [],
      });
    }
    equipes.get(chave).pessoas.push(linha);
  }

  const ordemStatus = { ativo: 0, convite_pendente: 1, desligado: 2 };
  const lista = [...equipes.values()].map((e) => {
    e.pessoas.sort((a, b) => (ordemStatus[a.status] ?? 9) - (ordemStatus[b.status] ?? 9) || a.nome.localeCompare(b.nome, 'pt-BR'));
    const ativos = e.pessoas.filter((p) => p.status !== 'desligado').length;
    return { ...e, total: e.pessoas.length, ativos, desligados: e.pessoas.length - ativos };
  });
  // Equipes com mais gente ativa primeiro; "sem equipe" por último.
  lista.sort((a, b) => {
    if (!a.gestorId !== !b.gestorId) return a.gestorId ? -1 : 1;
    return b.ativos - a.ativos || b.total - a.total || (a.gestorNome || '').localeCompare(b.gestorNome || '', 'pt-BR');
  });

  const total = lista.reduce((s, e) => s + e.total, 0);
  const ativos = lista.reduce((s, e) => s + e.ativos, 0);
  return { equipes: lista, total, ativos, desligados: total - ativos };
}
