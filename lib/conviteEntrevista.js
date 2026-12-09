import { supabaseAdmin } from './supabase';
import { criarEventoComMeet, criarEventoPresencial } from './google';
import { agoraSaoPaulo } from './domain';

// Cria o convite no Google Agenda de uma entrevista que ainda não tem evento (google_event_id
// vazio) — 1ª entrevista ganha evento com Meet; 2ª (presencial) convida candidato e gerente,
// com o endereço da unidade e o link do parecer. Grava o resultado na própria entrevista
// (google_event_id/meet_link ou meet_erro). Retorna true se o convite foi criado.
export async function criarConviteDaEntrevista(entrevistaId, { data, hora, baseUrl }) {
  const sb = supabaseAdmin();
  const { data: entrevista } = await sb
    .from('entrevistas')
    .select('id, tipo, gerente_id, unidade_id, feedback_token, candidatos(nome,email), vagas(titulo)')
    .eq('id', entrevistaId)
    .maybeSingle();
  if (!entrevista) return false;

  try {
    let evento;
    if (entrevista.tipo === 'presencial') {
      const [{ data: gerente }, { data: unidade }] = await Promise.all([
        entrevista.gerente_id ? sb.from('pessoas').select('id,nome,email').eq('id', entrevista.gerente_id).maybeSingle() : { data: null },
        entrevista.unidade_id
          ? sb.from('unidades').select('id,nome,cidade,estado,endereco').eq('id', entrevista.unidade_id).maybeSingle()
          : { data: null },
      ]);
      const local = unidade
        ? [unidade.nome, unidade.endereco, unidade.cidade && unidade.estado ? `${unidade.cidade}/${unidade.estado}` : null].filter(Boolean).join(' — ')
        : undefined;
      const descricaoPartes = [`2ª entrevista (presencial) — ${entrevista.candidatos?.nome || ''} para a vaga na unidade ${unidade?.nome || ''}.`];
      if (entrevista.feedback_token) {
        descricaoPartes.push(`Gerente: por favor registre seu parecer após a conversa em ${baseUrl}/p/feedback/${entrevista.feedback_token}`);
      }
      evento = await criarEventoPresencial({
        titulo: `Entrevista presencial Tenda Vendas — ${entrevista.candidatos?.nome || ''}`,
        descricao: descricaoPartes.join('\n'),
        local,
        iso: data,
        hora,
        duracaoMin: 30,
        attendees: [
          { email: entrevista.candidatos?.email, nome: entrevista.candidatos?.nome },
          { email: gerente?.email, nome: gerente?.nome },
        ],
      });
      if (evento) {
        await sb.from('entrevistas').update({ google_event_id: evento.eventId, meet_erro: null }).eq('id', entrevista.id);
      }
    } else {
      evento = await criarEventoComMeet({
        titulo: `Entrevista Tenda Vendas${entrevista.vagas?.titulo ? ' — ' + entrevista.vagas.titulo : ''} · ${entrevista.candidatos?.nome || ''}`,
        descricao: 'Entrevista agendada pelo painel de RH da Tenda Vendas.',
        iso: data,
        hora,
        duracaoMin: 30,
        attendeeEmail: entrevista.candidatos?.email || null,
        attendeeNome: entrevista.candidatos?.nome || null,
      });
      if (evento) {
        await sb
          .from('entrevistas')
          .update({ google_event_id: evento.eventId, meet_link: evento.meetLink, meet_erro: null })
          .eq('id', entrevista.id);
      }
    }
    if (!evento) {
      await sb.from('entrevistas').update({ meet_erro: 'Google Agenda não conectado' }).eq('id', entrevista.id);
      return false;
    }
    return true;
  } catch (e) {
    console.error('Erro ao criar convite no Google Agenda:', e.message);
    await sb
      .from('entrevistas')
      .update({ meet_erro: e.message?.slice(0, 300) || 'Falha ao criar convite no Google Agenda' })
      .eq('id', entrevista.id);
    return false;
  }
}

// Depois de reconectar o Google: tenta de novo o convite de toda entrevista agendada de hoje em
// diante que ficou sem evento porque a criação falhou (meet_erro preenchido). Retorna quantas
// foram enviadas agora e quantas continuam com erro.
export async function reenviarConvitesPendentes(baseUrl) {
  const sb = supabaseAdmin();
  const hoje = agoraSaoPaulo().toISOString().slice(0, 10);
  const { data: pendentes } = await sb
    .from('entrevistas')
    .select('id, data, hora')
    .eq('status', 'agendada')
    .is('google_event_id', null)
    .not('meet_erro', 'is', null)
    .gte('data', hoje);
  let enviados = 0;
  let falhas = 0;
  for (const e of pendentes || []) {
    const ok = await criarConviteDaEntrevista(e.id, { data: e.data, hora: String(e.hora).slice(0, 5), baseUrl });
    if (ok) enviados++;
    else falhas++;
  }
  return { enviados, falhas };
}
