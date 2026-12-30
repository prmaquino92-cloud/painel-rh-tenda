import { randomBytes } from 'crypto';
import { normTelefone, normEmail, entrevistaPrincipal, camposPreenchidos } from './reagendamentoRegras';
import { reagendarEvento, criarEventoComMeet } from './google';

export * from './reagendamentoRegras';

// Regras compartilhadas do link de remarcação (/p/reagendar/[token]) e da deduplicação da
// candidatura pública. Objetivo: uma pessoa = uma ficha de candidato no painel. Quem precisa
// mudar o horário remarca a entrevista que já existe, em vez de preencher um cadastro novo.

// Garante que a entrevista tem um token de remarcação (gera e grava um, se não tiver).
export async function garantirTokenReagendamento(db, entrevista) {
  if (entrevista.reagendamento_token) return entrevista.reagendamento_token;
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    // token longo: agora o link também vale para entrevistas ainda agendadas, então não pode ser adivinhável
    const token = `rmc-${randomBytes(9).toString('hex')}`;
    const { data: existente } = await db.from('entrevistas').select('id').eq('reagendamento_token', token).maybeSingle();
    if (existente) continue;
    const { error } = await db.from('entrevistas').update({ reagendamento_token: token }).eq('id', entrevista.id);
    if (!error) {
      entrevista.reagendamento_token = token;
      return token;
    }
  }
  return null;
}

export function baseUrlDaRequisicao(req) {
  return `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers.host}`;
}

// Procura uma ficha de candidato que já tenha o mesmo telefone ou e-mail. Quando há mais de
// uma (duplicados antigos), devolve a mais recente. A tabela é pequena (centenas de linhas),
// então a comparação normalizada é feita aqui e não no banco.
export async function encontrarCandidatoExistente(db, { telefone, email }) {
  const tel = normTelefone(telefone);
  const mail = normEmail(email);
  if (!tel && !mail) return null;
  const { data, error } = await db
    .from('candidatos')
    .select('id,nome,telefone,email,status,vaga_id,lead_id,origem,criado_em, entrevistas(*)')
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return (
    (data || []).find((c) => (tel && normTelefone(c.telefone) === tel) || (mail && normEmail(c.email) === mail)) || null
  );
}

// Move (ou recria) o evento do Google Agenda depois que a entrevista mudou de horário.
// Melhor esforço: se o Google falhar, a remarcação já está salva no painel mesmo assim.
export async function sincronizarEventoGoogle(db, { entrevista, iso, hora, nome, email, vagaTitulo, descricao }) {
  let meetLink = entrevista.meet_link || null;
  try {
    // Entrevista cancelada: o evento antigo já foi removido do Google, então criamos um novo com Meet.
    const eventoAindaExiste = Boolean(entrevista.google_event_id) && entrevista.status !== 'cancelada';
    if (eventoAindaExiste) {
      await reagendarEvento({ eventId: entrevista.google_event_id, iso, hora, duracaoMin: 30 });
      await db.from('entrevistas').update({ meet_erro: null }).eq('id', entrevista.id);
    } else {
      const evento = await criarEventoComMeet({
        titulo: `Entrevista Tenda Vendas${vagaTitulo ? ' — ' + vagaTitulo : ''} · ${nome}`,
        descricao,
        iso,
        hora,
        duracaoMin: 30,
        attendeeEmail: email || null,
        attendeeNome: nome,
      });
      if (evento) {
        meetLink = evento.meetLink;
        await db
          .from('entrevistas')
          .update({ google_event_id: evento.eventId, meet_link: evento.meetLink, meet_erro: null })
          .eq('id', entrevista.id);
      } else {
        await db.from('entrevistas').update({ meet_erro: 'Google Agenda não conectado' }).eq('id', entrevista.id);
      }
    }
  } catch (e) {
    console.error('Erro ao atualizar evento no Google Agenda na remarcação:', e.message);
    await db
      .from('entrevistas')
      .update({ meet_erro: e.message?.slice(0, 300) || 'Falha ao atualizar evento no Google Agenda' })
      .eq('id', entrevista.id);
  }
  return meetLink;
}

// Registra um evento na linha do tempo do candidato (melhor esforço — nunca bloqueia o fluxo).
export async function registrarEventoCandidato(db, { candidatoId, tipo, statusAnterior, statusNovo, observacao }) {
  try {
    await db.from('candidato_eventos').insert({
      candidato_id: candidatoId,
      tipo,
      status_anterior: statusAnterior || null,
      status_novo: statusNovo || null,
      observacao: observacao || null,
    });
  } catch {
    // tabela/colunas podem variar; não impede a candidatura
  }
}

// Status de candidato que ainda estão "antes da 1ª entrevista" (ou fora do processo) — quando a
// pessoa se candidata de novo, a ficha volta para "entrevista agendada". Quem já passou da 1ª
// entrevista (aprovado, aguardando 2ª etc.) ou foi contratado mantém o status que tinha.
const STATUS_QUE_VOLTAM_PARA_AGENDADA = ['inscrito', 'entrevista_agendada', 'declinado'];

// A pessoa já tem ficha (mesmo telefone ou e-mail) e preencheu a candidatura de novo: em vez de
// criar um candidato duplicado, atualiza a ficha existente e remarca a 1ª entrevista dela
// (ou cria uma nova entrevista na mesma ficha, se a anterior já tinha sido realizada).
export async function candidaturaNaFichaExistente(db, { existente, dados, vagaId, vagaTitulo, iso, hora, lead }) {
  const statusAntes = existente.status;
  const novoStatus = !statusAntes || STATUS_QUE_VOLTAM_PARA_AGENDADA.includes(statusAntes) ? 'entrevista_agendada' : statusAntes;

  const updCandidato = { ...camposPreenchidos(dados), status: novoStatus };
  if (vagaId) updCandidato.vaga_id = vagaId;
  if (lead && !existente.lead_id) updCandidato.lead_id = lead.id;
  const { error: errCand } = await db.from('candidatos').update(updCandidato).eq('id', existente.id);
  if (errCand) throw errCand;

  const anterior = entrevistaPrincipal(existente);
  let entrevista;
  let descricaoEvento;
  if (anterior && ['agendada', 'nao_compareceu', 'cancelada'].includes(anterior.status)) {
    const upd = { data: iso, hora, status: 'agendada' };
    if (vagaId) upd.vaga_id = vagaId;
    const { error } = await db.from('entrevistas').update(upd).eq('id', anterior.id);
    if (error) throw error;
    entrevista = anterior;
    descricaoEvento = 'Entrevista remarcada: o candidato preencheu a candidatura de novo com o mesmo telefone/e-mail.';
  } else {
    const { data, error } = await db
      .from('entrevistas')
      .insert({ candidato_id: existente.id, vaga_id: vagaId || existente.vaga_id || null, data: iso, hora, status: 'agendada' })
      .select()
      .single();
    if (error) throw error;
    entrevista = data;
    descricaoEvento = 'Nova entrevista na mesma ficha: o candidato se candidatou de novo com o mesmo telefone/e-mail.';
  }

  await registrarEventoCandidato(db, {
    candidatoId: existente.id,
    tipo: 'entrevista',
    statusAnterior: statusAntes !== novoStatus ? statusAntes : null,
    statusNovo: statusAntes !== novoStatus ? novoStatus : null,
    observacao: anterior && entrevista.id === anterior.id
      ? `Candidatura repetida (mesmo telefone/e-mail) — entrevista remarcada de ${anterior.data} ${String(anterior.hora || '').slice(0, 5)} para ${iso} ${hora}, sem criar cadastro novo.`
      : `Candidatura repetida (mesmo telefone/e-mail) — nova entrevista em ${iso} ${hora} na mesma ficha, sem criar cadastro novo.`,
  });

  const meetLink = await sincronizarEventoGoogle(db, {
    entrevista,
    iso,
    hora,
    nome: dados.nome || existente.nome,
    email: dados.email || existente.email,
    vagaTitulo,
    descricao: descricaoEvento,
  });
  const token = await garantirTokenReagendamento(db, entrevista);
  return { candidatoId: existente.id, entrevista, meetLink, token };
}

// Lead com o mesmo telefone ou e-mail de quem preencheu a candidatura sem vir pelo link do
// próprio lead (ex.: link geral ou link da vaga mandado no WhatsApp). Sem isso o lead ficava em
// Novo/Em tratamento mesmo já sendo candidato, e o funil de leads não contava a conversão.
// A tabela de leads é grande, então o banco filtra pelos últimos 4 dígitos do telefone (contínuos mesmo em números formatados) / e-mail
// e a comparação normalizada final é feita aqui. Prefere um lead ainda não convertido.
export async function encontrarLeadPorContato(db, { telefone, email }) {
  const tel = normTelefone(telefone);
  const mail = normEmail(email);
  if (!tel && !mail) return null;
  const filtros = [];
  if (tel) filtros.push(`telefone.ilike.%${tel.slice(-4)}%`);
  if (mail && /^[^\s,()]+$/.test(mail)) filtros.push(`email.ilike.${mail}`);
  if (filtros.length === 0) return null;
  const { data, error } = await db.from('leads').select('*').or(filtros.join(',')).order('criado_em', { ascending: false }).limit(500);
  if (error) return null;
  const batem = (data || []).filter((l) => (tel && normTelefone(l.telefone) === tel) || (mail && normEmail(l.email) === mail));
  return batem.find((l) => l.status !== 'convertido') || batem[0] || null;
}

// Marca o lead como convertido (se ainda não estiver) e registra o evento no histórico dele.
export async function marcarLeadConvertido(db, lead, observacao) {
  if (!lead || lead.status === 'convertido') return;
  await db.from('leads').update({ status: 'convertido' }).eq('id', lead.id);
  await db.from('lead_eventos').insert({
    lead_id: lead.id,
    tipo: 'candidatura_recebida',
    status_anterior: lead.status,
    status_novo: 'convertido',
    observacao,
  });
}
