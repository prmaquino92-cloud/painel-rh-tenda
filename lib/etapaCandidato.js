// Etapas em que a 2ª entrevista do candidato já foi registrada.
const ETAPAS_COM_2A_REGISTRADA = '(segunda_entrevista_agendada,aprovado,contratado)';

// Muda o candidato de etapa só se a 2ª entrevista dele ainda não foi registrada. A condição vai
// dentro do próprio UPDATE, então de vários envios simultâneos do mesmo formulário o banco deixa
// passar só um. Retorna { avancou: false } pra quem chegou depois — que não deve criar nada.
export async function avancarPara2aEntrevista(sb, candidatoId, campos) {
  const { data, error } = await sb
    .from('candidatos')
    .update(campos)
    .eq('id', candidatoId)
    .not('status', 'in', ETAPAS_COM_2A_REGISTRADA)
    .select('id');
  return { avancou: !error && data.length > 0, error };
}

// Desfaz o avanço quando a entrevista não pôde ser gravada — sem isso o candidato ficaria na
// etapa nova sem entrevista, e uma nova tentativa seria ignorada como envio repetido.
export async function voltarEtapa(sb, candidato) {
  const { error } = await sb
    .from('candidatos')
    .update({ parecer: candidato.parecer, status: candidato.status, vaga_id: candidato.vaga_id, atualizado_em: new Date().toISOString() })
    .eq('id', candidato.id);
  if (error) console.error('Erro ao voltar a etapa do candidato:', error.message);
}

// Quem marcou a 2ª entrevista sem escrever parecer ainda vê "Registrar avaliação" — se voltar
// lá pra escrever, guarda o texto (sem criar outra entrevista e sem trocar um parecer existente).
export async function completarParecer(sb, candidatoId, parecer) {
  if (!parecer) return;
  const { error } = await sb.from('candidatos').update({ parecer }).eq('id', candidatoId).is('parecer', null);
  if (error) console.error('Erro ao completar o parecer do candidato:', error.message);
}
