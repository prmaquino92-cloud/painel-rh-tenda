import { supabaseAdmin } from '../../../../lib/supabase';
import { carregarUsuario, usuarioPodeAgirNaVaga } from '../../../../lib/sessaoUsuario';
import { vagaEscolhidaValida } from '../../../../lib/vagaEscolhida';
import { gerarToken } from '../../../../lib/domain';
import { avancarPara2aEntrevista, completarParecer, voltarEtapa } from '../../../../lib/etapaCandidato';
import { criarEventoPresencial } from '../../../../lib/google';

export default async function handler(req, res) {
  const usuario = await carregarUsuario(req);
  if (!usuario) {
    res.status(401).end();
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).end();
    return;
  }
  const { id } = req.query;
  const { parecer, decisao, gerente_id, unidade_id, data, hora } = req.body || {};

  if (decisao !== 'segunda_entrevista' && decisao !== 'declinar' && decisao !== 'aprovado_direto' && decisao !== 'aguardando_agenda') {
    res.writeHead(302, { Location: '/app/candidatos?erro=1' });
    res.end();
    return;
  }

  const sb = supabaseAdmin();
  const { data: candidato, error: errC } = await sb.from('candidatos').select('*').eq('id', id).maybeSingle();
  if (errC || !candidato) {
    res.writeHead(302, { Location: '/app/candidatos?erro=1' });
    res.end();
    return;
  }
  if (!(await usuarioPodeAgirNaVaga(usuario, candidato.vaga_id))) {
    res.writeHead(302, { Location: '/app/candidatos?erro=1' });
    res.end();
    return;
  }

  if (decisao === 'declinar') {
    const { error } = await sb
      .from('candidatos')
      .update({ parecer: parecer || null, status: 'declinado', atualizado_em: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      res.status(500).send(error.message);
      return;
    }
    res.writeHead(302, { Location: '/app/candidatos' });
    res.end();
    return;
  }

  // decisao === 'aguardando_agenda' — já avaliou a 1ª entrevista e quer marcar a 2ª, mas ainda
  // não sabe com qual gerente/unidade/data (precisa confirmar agenda antes). Salva o parecer e
  // deixa o candidato visível numa etapa própria, sem travar esperando a 2ª entrevista ter os
  // campos obrigatórios preenchidos — quando a agenda estiver definida, volta em "Registrar
  // avaliação"/"Marcar 2ª entrevista agora" e escolhe "Marcar 2ª entrevista presencial" normal.
  if (decisao === 'aguardando_agenda') {
    const { error } = await sb
      .from('candidatos')
      .update({ parecer: parecer || null, status: 'aguardando_agenda_2a', atualizado_em: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      res.status(500).send(error.message);
      return;
    }
    res.writeHead(302, { Location: '/app/candidatos' });
    res.end();
    return;
  }

  // decisao === 'aprovado_direto' — as duas entrevistas já aconteceram fora do painel (ex.:
  // entrevistado e aprovado num evento, na hora, por você e pelo gerente) e não faz sentido
  // reabrir o fluxo normal (agendar 2ª entrevista, esperar link de feedback etc.). Registra a
  // 2ª entrevista já como realizada e aprovada, e o candidato já sai liberado pra contratação.
  if (decisao === 'aprovado_direto') {
    if (!gerente_id || !unidade_id || !data || !hora) {
      res.writeHead(302, { Location: '/app/candidatos?erro=1' });
      res.end();
      return;
    }
    // Vaga para a qual o candidato está sendo encaminhado/contratado — passa a ser a vaga dele, pra
    // os Relatórios contarem na equipe certa.
    const vagaId = await vagaEscolhidaValida(sb, usuario, candidato, req.body?.vaga_id);
    if (!vagaId) {
      res.writeHead(302, { Location: '/app/candidatos?erro=1' });
      res.end();
      return;
    }
    const agora = new Date().toISOString();
    const { avancou, error: errUpdAprovado } = await avancarPara2aEntrevista(sb, id, {
      parecer: parecer || null,
      status: 'aprovado',
      atualizado_em: agora,
      vaga_id: vagaId,
    });
    if (errUpdAprovado) {
      res.status(500).send(errUpdAprovado.message);
      return;
    }
    if (!avancou) {
      await completarParecer(sb, id, parecer);
      // a 2ª entrevista já está registrada (ex.: envio repetido do mesmo formulário)
      res.writeHead(302, { Location: '/app/candidatos' });
      res.end();
      return;
    }
    const { error: errEntAprovado } = await sb.from('entrevistas').insert({
      candidato_id: id,
      vaga_id: vagaId,
      data,
      hora,
      status: 'realizada',
      tipo: 'presencial',
      rodada: 2,
      gerente_id,
      unidade_id,
      feedback_decisao: 'aprovado',
      feedback_texto: 'Entrevista e aprovação presenciais (fora do painel) — registrado retroativamente pelo RH.',
      feedback_em: agora,
    });
    if (errEntAprovado) {
      await voltarEtapa(sb, candidato);
      res.status(500).send(errEntAprovado.message);
      return;
    }
    res.writeHead(302, { Location: '/app/candidatos' });
    res.end();
    return;
  }

  // decisao === 'segunda_entrevista'
  if (!gerente_id || !unidade_id || !data || !hora) {
    res.writeHead(302, { Location: '/app/candidatos?erro=1' });
    res.end();
    return;
  }
  // Vaga para a qual o candidato está sendo encaminhado/contratado — passa a ser a vaga dele, pra
  // os Relatórios contarem na equipe certa.
  const vagaId = await vagaEscolhidaValida(sb, usuario, candidato, req.body?.vaga_id);
  if (!vagaId) {
    res.writeHead(302, { Location: '/app/candidatos?erro=1' });
    res.end();
    return;
  }

  // 2ª entrevista é com o gerente e o candidato, não com você — qualquer dia/horário vale, sem
  // conferir sua Google Agenda (nem entre si): sua agenda não interfere nesse agendamento, e
  // esses agendamentos não interferem na sua agenda nem uns nos outros.

  const [{ data: gerente }, { data: unidade }] = await Promise.all([
    sb.from('pessoas').select('id,nome,email').eq('id', gerente_id).maybeSingle(),
    sb.from('unidades').select('id,nome,cidade,estado,endereco').eq('id', unidade_id).maybeSingle(),
  ]);

  const { avancou, error: errUpd } = await avancarPara2aEntrevista(sb, id, {
    parecer: parecer || null,
    status: 'segunda_entrevista_agendada',
    atualizado_em: new Date().toISOString(),
    vaga_id: vagaId,
  });
  if (errUpd) {
    res.status(500).send(errUpd.message);
    return;
  }
  if (!avancou) {
    await completarParecer(sb, id, parecer);
    // a 2ª entrevista já está registrada (ex.: envio repetido do mesmo formulário)
    res.writeHead(302, { Location: '/app/candidatos' });
    res.end();
    return;
  }

  // gera um token único para a página pública onde o gerente vai deixar o feedback
  let feedbackToken = null;
  for (let tentativa = 0; tentativa < 5 && !feedbackToken; tentativa++) {
    const candidato_token = gerarToken('fb');
    const { data: existente } = await sb.from('entrevistas').select('id').eq('feedback_token', candidato_token).maybeSingle();
    if (!existente) feedbackToken = candidato_token;
  }

  const { data: entrevista, error: errEnt } = await sb
    .from('entrevistas')
    .insert({
      candidato_id: id,
      vaga_id: vagaId,
      data,
      hora,
      status: 'agendada',
      tipo: 'presencial',
      rodada: 2,
      gerente_id,
      unidade_id,
      feedback_token: feedbackToken,
    })
    .select()
    .single();
  if (errEnt) {
    await voltarEtapa(sb, candidato);
    res.status(500).send(errEnt.message);
    return;
  }

  // convida candidato e gerente por e-mail via Google Agenda — melhor esforço: se falhar
  // ou o Google não estiver conectado, a 2ª entrevista já está agendada mesmo assim.
  try {
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const baseUrl = `${proto}://${req.headers.host}`;
    const local = unidade ? [unidade.nome, unidade.endereco, unidade.cidade && unidade.estado ? `${unidade.cidade}/${unidade.estado}` : null].filter(Boolean).join(' — ') : undefined;
    const descricaoPartes = [
      `2ª entrevista (presencial) — ${candidato.nome} para a vaga na unidade ${unidade?.nome || ''}.`,
    ];
    if (feedbackToken) {
      descricaoPartes.push(`Gerente: por favor registre seu parecer após a conversa em ${baseUrl}/p/feedback/${feedbackToken}`);
    }
    const evento = await criarEventoPresencial({
      titulo: `Entrevista presencial Tenda Vendas — ${candidato.nome}`,
      descricao: descricaoPartes.join('\n'),
      local,
      iso: data,
      hora,
      duracaoMin: 30,
      attendees: [
        { email: candidato.email, nome: candidato.nome },
        { email: gerente?.email, nome: gerente?.nome },
      ],
    });
    if (evento) {
      await sb.from('entrevistas').update({ google_event_id: evento.eventId, meet_erro: null }).eq('id', entrevista.id);
    } else {
      await sb.from('entrevistas').update({ meet_erro: 'Google Agenda não conectado' }).eq('id', entrevista.id);
    }
  } catch (e) {
    console.error('Erro ao criar convite da 2ª entrevista no Google Agenda:', e.message);
    await sb
      .from('entrevistas')
      .update({ meet_erro: e.message?.slice(0, 300) || 'Falha ao criar convite no Google Agenda' })
      .eq('id', entrevista.id);
  }

  res.writeHead(302, { Location: '/app/candidatos' });
  res.end();
}
