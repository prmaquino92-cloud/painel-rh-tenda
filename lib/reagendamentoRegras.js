import { agoraSaoPaulo } from './domain';

// Regras puras (sem acesso a banco/Google) do link de remarcação — podem ser importadas tanto
// no servidor quanto nos componentes das páginas.

// Telefone sem DDI, sem máscara e sem o nono dígito — assim "(51) 99625-9222",
// "+55 51 99625-9222" e "5196259222" viram a mesma chave.
export function normTelefone(s) {
  let d = (s || '').toString().replace(/\D/g, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  if (d.length === 11 && d[2] === '9') d = d.slice(0, 2) + d.slice(3);
  return d.length >= 10 ? d : '';
}

export function normEmail(s) {
  const e = (s || '').toString().trim().toLowerCase();
  return e.includes('@') ? e : '';
}

// A entrevista ainda não passou? (data/hora em São Paulo)
export function entrevistaNoFuturo(e) {
  if (!e?.data) return false;
  const agoraSp = agoraSaoPaulo().toISOString().slice(0, 16); // "AAAA-MM-DDTHH:MM" no fuso de SP
  const quando = `${e.data}T${(e.hora || '00:00').slice(0, 5)}`;
  return quando > agoraSp;
}

// Quem pode usar o link de remarcação da 1ª entrevista:
// - entrevista ainda agendada e no futuro (o candidato quer trocar o horário antes);
// - quem não compareceu;
// - quem teve a entrevista cancelada sem ter sido descartado/contratado.
// A 2ª entrevista (presencial, com o gerente) não entra: é marcada pela equipe.
export function podeReagendarPeloLink(e, statusCandidato) {
  if (!e) return false;
  if ((e.rodada || 1) !== 1) return false;
  const st = statusCandidato ?? e.candidatos?.status;
  if (st === 'declinado' || st === 'contratado') return false;
  if (e.status === 'nao_compareceu' || e.status === 'cancelada') return true;
  return e.status === 'agendada' && entrevistaNoFuturo(e);
}

export function linkReagendamento(baseUrl, token) {
  return token ? `${baseUrl}/p/reagendar/${token}` : null;
}

// Entre as entrevistas de 1ª rodada do candidato, a mais recente.
export function entrevistaPrincipal(candidato) {
  const lista = (candidato?.entrevistas || []).filter((e) => (e.rodada || 1) === 1);
  lista.sort((a, b) => `${b.data}T${b.hora}`.localeCompare(`${a.data}T${a.hora}`));
  return lista[0] || null;
}

// Campos de contato que o candidato preencheu agora e que vale gravar na ficha existente
// (só sobrescreve com valor não vazio — nunca apaga um dado que já estava lá).
export function camposPreenchidos(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') out[k] = v;
  }
  return out;
}
