import { supabaseAdmin } from '../../../lib/supabase';
import { isSlotBloqueado } from '../../../lib/domain';
import { getBusyIntervals } from '../../../lib/google';
import {
  podeReagendarPeloLink,
  sincronizarEventoGoogle,
  registrarEventoCandidato,
  camposPreenchidos,
} from '../../../lib/reagendamento';

// Reagenda, pelo link de remarcação do candidato, a 1ª entrevista — ainda agendada (troca de
// horário antes da data), "não compareceu" ou cancelada — sempre reaproveitando a mesma ficha de
// candidato (nunca cria um candidato novo). O token continua válido depois do uso, para o
// candidato poder remarcar de novo pelo mesmo link se precisar.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method not allowed' });
    return;
  }
  const b = req.body || {};
  const { token, nome, email, telefone, iso, hora } = b;

  if (!token || !nome || !iso || !hora) {
    res.status(400).json({ error: 'Dados incompletos.' });
    return;
  }

  const db = supabaseAdmin();
  const { data: entrevista, error: errEnt } = await db
    .from('entrevistas')
    .select('*, vagas(titulo), candidatos(status)')
    .eq('reagendamento_token', token)
    .maybeSingle();

  if (errEnt || !podeReagendarPeloLink(entrevista)) {
    res.status(410).json({ error: 'Esse link de remarcação não é mais válido.' });
    return;
  }

  // revalida disponibilidade no servidor (mesma lógica da candidatura pública), ignorando
  // a própria entrevista que está sendo remarcada
  const [{ data: bloqueios }, { data: jaOcupado }] = await Promise.all([
    db.from('bloqueios').select('*'),
    db.from('entrevistas').select('id').eq('data', iso).eq('hora', hora).neq('id', entrevista.id).maybeSingle(),
  ]);

  if (jaOcupado || isSlotBloqueado(bloqueios || [], iso, hora)) {
    res.status(409).json({ error: 'Esse horário acabou de ficar indisponível. Escolha outro.' });
    return;
  }

  try {
    const slotStart = new Date(`${iso}T${hora}:00-03:00`);
    const slotEnd = new Date(slotStart.getTime() + 30 * 60000);
    const busy = await getBusyIntervals(slotStart.toISOString(), slotEnd.toISOString());
    const conflita = (busy || []).some((bloco) => {
      const bs = new Date(bloco.start).getTime();
      const be = new Date(bloco.end).getTime();
      return slotStart.getTime() < be && slotEnd.getTime() > bs;
    });
    if (conflita) {
      res.status(409).json({ error: 'Esse horário acabou de ficar indisponível. Escolha outro.' });
      return;
    }
  } catch {
    // se a checagem no Google falhar, segue com a validação local (não bloqueia o candidato)
  }

  // atualiza os dados de contato na MESMA ficha do candidato — nunca cria um candidato novo,
  // nem apaga um contato que já estava lá — e volta a entrevista para "agendada" com o novo horário
  await db
    .from('candidatos')
    .update(camposPreenchidos({ nome, email, telefone }))
    .eq('id', entrevista.candidato_id);

  const { error: errUpd } = await db
    .from('entrevistas')
    .update({ data: iso, hora, status: 'agendada' })
    .eq('id', entrevista.id);
  if (errUpd) {
    res.status(500).json({ error: errUpd.message });
    return;
  }

  await registrarEventoCandidato(db, {
    candidatoId: entrevista.candidato_id,
    tipo: 'entrevista',
    observacao: `Remarcada pelo próprio candidato (link de remarcação): de ${entrevista.data} ${String(entrevista.hora || '').slice(0, 5)} para ${iso} ${hora}.`,
  });

  const meetLink = await sincronizarEventoGoogle(db, {
    entrevista,
    iso,
    hora,
    nome,
    email,
    vagaTitulo: entrevista.vagas?.titulo,
    descricao: 'Entrevista remarcada pelo próprio candidato pelo link de remarcação.',
  });

  res.status(200).json({ ok: true, meetLink });
}
