// Equipe (gestor) de um candidato nos Relatórios, na ordem do que é mais certo:
// 1. contratado: o gestor da equipe para a qual foi contratado (pessoas.superior_id);
// 2. encaminhado para a 2ª entrevista: o gestor dessa entrevista (entrevistas.gerente_id);
// 3. senão, o gerente responsável pela vaga do candidato (vagas.gerente_id).
// Lead não tem nada disso e fica só com o gerente da vaga.
// Só vale um gestor que esteja em `gestoresValidos` (as linhas da tabela); outro cai no próximo critério.
export function criarExtratorDeEquipe({ vagas, pessoas, gestoresValidos }) {
  const vagaParaGerenteId = Object.fromEntries(vagas.map((v) => [v.id, v.gerente_id || null]));
  const superiorDaPessoa = Object.fromEntries(pessoas.map((p) => [p.id, p.superior_id || null]));
  const ok = (id) => (id && gestoresValidos.has(id) ? id : null);
  return (item) => {
    const doContratado = item.status === 'contratado' && item.pessoa_id ? ok(superiorDaPessoa[item.pessoa_id]) : null;
    if (doContratado) return doContratado;
    const daSegunda = ok(item.entrevistaRodada2?.gerente_id);
    if (daSegunda) return daSegunda;
    return item.vaga_id ? ok(vagaParaGerenteId[item.vaga_id]) : null;
  };
}
