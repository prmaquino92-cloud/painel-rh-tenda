import { supabaseAdmin } from '../../../../lib/supabase';
import { carregarUsuario, usuarioPodeAgirNaVaga } from '../../../../lib/sessaoUsuario';
import { reagendarEvento } from '../../../../lib/google';
import { criarConviteDaEntrevista } from '../../../../lib/conviteEntrevista';

// Reagenda uma entrevista para nova data/horário: atualiza data/hora no painel e, se ela tinha
// evento no Google Agenda, move o mesmo evento (mantém o link de Meet e os convidados) em vez
// de criar um novo. Se a entrevista nunca teve evento (ex.: foi marcada com o Google
// desconectado), cria um novo agora — melhor esforço em ambos os casos: se o Google não
// estiver conectado, a entrevista é reagendada no painel do mesmo jeito.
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
  const { data, hora } = req.body || {};

  if (!data || !hora) {
    res.writeHead(302, { Location: '/app/agenda?erro=1' });
    res.end();
    return;
  }

  const sb = supabaseAdmin();
  const { data: entrevista } = await sb
    .from('entrevistas')
    .select('google_event_id, vaga_id')
    .eq('id', id)
    .maybeSingle();
  if (!entrevista || !(await usuarioPodeAgirNaVaga(usuario, entrevista.vaga_id))) {
    res.writeHead(302, { Location: '/app/agenda?erro=1' });
    res.end();
    return;
  }

  // reagendar sempre volta a entrevista pro status "agendada" (cobre o caso de reagendar uma
  // que estava com "não compareceu" ou "cancelada"). O link de remarcação do candidato continua
  // o mesmo — ele vale enquanto a entrevista estiver agendada no futuro, então o candidato pode
  // usá-lo de novo se precisar trocar o horário.
  const { error } = await sb
    .from('entrevistas')
    .update({ data, hora, status: 'agendada' })
    .eq('id', id);
  if (error) {
    res.status(500).send(error.message);
    return;
  }

  if (entrevista?.google_event_id) {
    try {
      await reagendarEvento({ eventId: entrevista.google_event_id, iso: data, hora, duracaoMin: 30 });
      await sb.from('entrevistas').update({ meet_erro: null }).eq('id', id);
    } catch (e) {
      console.error('Erro ao reagendar evento no Google Agenda:', e.message);
      await sb
        .from('entrevistas')
        .update({ meet_erro: e.message?.slice(0, 300) || 'Falha ao reagendar evento no Google Agenda' })
        .eq('id', id);
    }
  } else {
    // essa entrevista nunca teve convite (foi marcada com o Google desconectado, ou a criação
    // falhou na hora — ver meet_erro): agora que está sendo reagendada, tenta criar de novo —
    // evento com Meet na 1ª entrevista, convite presencial pro candidato e gerente na 2ª.
    const proto = req.headers['x-forwarded-proto'] || 'https';
    await criarConviteDaEntrevista(id, { data, hora, baseUrl: `${proto}://${req.headers.host}` });
  }

  res.writeHead(302, { Location: '/app/agenda' });
  res.end();
}
