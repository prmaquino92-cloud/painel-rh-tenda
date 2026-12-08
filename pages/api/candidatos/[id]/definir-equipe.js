import { supabaseAdmin } from '../../../../lib/supabase';
import { carregarUsuario, usuarioPodeAgirNaVaga } from '../../../../lib/sessaoUsuario';
import { vagaEscolhidaValida } from '../../../../lib/vagaEscolhida';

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
  const { gerente_id, unidade_id } = req.body || {};
  if (!gerente_id) {
    res.writeHead(302, { Location: '/app/candidatos?erro=1' });
    res.end();
    return;
  }

  const sb = supabaseAdmin();
  const { data: candidato, error: errC } = await sb.from('candidatos').select('*').eq('id', id).maybeSingle();
  if (errC) {
    res.status(500).send(errC.message);
    return;
  }
  if (!candidato) {
    res.writeHead(302, { Location: '/app/candidatos?erro=1' });
    res.end();
    return;
  }
  if (!(await usuarioPodeAgirNaVaga(usuario, candidato.vaga_id))) {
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

  let pessoaId = candidato.pessoa_id;
  if (pessoaId) {
    // já existe uma pessoa vinculada a este candidato — só atualiza o gestor/unidade dela
    const { error: errUp } = await sb
      .from('pessoas')
      .update({ superior_id: gerente_id, unidade_id: unidade_id || null })
      .eq('id', pessoaId);
    if (errUp) {
      res.status(500).send(errUp.message);
      return;
    }
  } else {
    const { data: pessoa, error: errP } = await sb
      .from('pessoas')
      .insert({
        nome: candidato.nome,
        email: candidato.email || null,
        telefone: candidato.telefone || null,
        papel: 'corretor',
        superior_id: gerente_id,
        unidade_id: unidade_id || null,
        status: 'ativo',
      })
      .select()
      .single();
    if (errP) {
      res.status(500).send(errP.message);
      return;
    }
    pessoaId = pessoa.id;
  }

  // só carimba atualizado_em na primeira contratação — reabrir esse formulário depois só pra
  // trocar a equipe do corretor não deve mexer na data de contratação pro relatório de produção
  const payload = { pessoa_id: pessoaId, status: 'contratado', vaga_id: vagaId };
  if (candidato.status !== 'contratado') {
    payload.atualizado_em = new Date().toISOString();
  }

  const { error: errUpd } = await sb.from('candidatos').update(payload).eq('id', id);
  if (errUpd) {
    res.status(500).send(errUpd.message);
    return;
  }

  res.writeHead(302, { Location: '/app/candidatos' });
  res.end();
}
