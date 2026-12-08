import { usuarioPodeAgirNaVaga } from './sessaoUsuario';

// Vaga escolhida junto com o gestor ao marcar a 2ª entrevista ou ao confirmar a contratação.
// Devolve o id da vaga quando ela existe e o usuário pode agir nela, senão null. Sem vaga_id no
// formulário (tela antiga em cache), mantém a vaga que o candidato já tinha.
export async function vagaEscolhidaValida(sb, usuario, candidato, vagaIdForm) {
  const vagaId = vagaIdForm || candidato.vaga_id || null;
  if (!vagaId) return null;
  if (vagaId === candidato.vaga_id) return vagaId;
  const { data: vaga } = await sb.from('vagas').select('id').eq('id', vagaId).maybeSingle();
  if (!vaga) return null;
  if (!(await usuarioPodeAgirNaVaga(usuario, vagaId))) return null;
  return vagaId;
}
