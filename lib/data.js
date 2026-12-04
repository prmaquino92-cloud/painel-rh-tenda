import { supabaseAdmin } from './supabase';
import { entrevistaPrincipal } from './reagendamentoRegras';

export async function getUnidades() {
  const { data, error } = await supabaseAdmin().from('unidades').select('*').order('nome');
  if (error) throw error;
  return data || [];
}

export async function getPessoas() {
  const { data, error } = await supabaseAdmin().from('pessoas').select('*').order('criado_em');
  if (error) throw error;
  return data || [];
}

export async function getVagas() {
  const { data, error } = await supabaseAdmin().from('vagas').select('*').order('criado_em', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function getVaga(id) {
  const { data, error } = await supabaseAdmin().from('vagas').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function getPessoa(id) {
  if (!id) return null;
  const { data, error } = await supabaseAdmin().from('pessoas').select('id,nome,email').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function getUnidade(id) {
  if (!id) return null;
  const { data, error } = await supabaseAdmin().from('unidades').select('id,nome,cidade,estado,endereco').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function getCandidato(id) {
  const { data, error } = await supabaseAdmin()
    .from('candidatos')
    .select('*, entrevistas(*)')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const lista = data.entrevistas || [];
  return {
    ...data,
    entrevista: entrevistaPrincipal({ entrevistas: lista }),
    entrevistaRodada2: lista.find((e) => e.rodada === 2) || null,
  };
}

export async function getEntrevistaByFeedbackToken(token) {
  const { data, error } = await supabaseAdmin()
    .from('entrevistas')
    .select('*, candidatos(id,nome), vagas(id,titulo)')
    .eq('feedback_token', token)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getEntrevistaByReagendamentoToken(token) {
  const { data, error } = await supabaseAdmin()
    .from('entrevistas')
    .select('*, candidatos(id,nome,email,telefone,status), vagas(id,titulo,status)')
    .eq('reagendamento_token', token)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getCandidatosComEntrevista() {
  const { data, error } = await supabaseAdmin()
    .from('candidatos')
    .select(
      '*, entrevistas(id,data,hora,status,tipo,rodada,gerente_id,unidade_id,meet_link,feedback_texto,feedback_decisao,feedback_em,feedback_token)'
    ) // já vem com "origem" (candidatos.*), usado pra métricas de conversão por canal de captação
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return (data || []).map((c) => {
    const lista = c.entrevistas || [];
    return {
      ...c,
      entrevista: entrevistaPrincipal({ entrevistas: lista }),
      entrevistaRodada2: lista.find((e) => e.rodada === 2) || null,
    };
  });
}

export async function getBloqueios() {
  const { data, error } = await supabaseAdmin().from('bloqueios').select('*').order('criado_em', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function getLinks() {
  const { data, error } = await supabaseAdmin().from('links_convite').select('*').order('criado_em', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function getLinkByToken(token) {
  const { data, error } = await supabaseAdmin().from('links_convite').select('*').eq('token', token).maybeSingle();
  if (error) throw error;
  return data;
}

export async function getLeads() {
  // O Supabase/PostgREST limita cada select a 1000 linhas por padrão. Sem paginação aqui,
  // qualquer volume acima de 1000 leads fica invisível (e os cards de total/origem mentem).
  // Busca em páginas de 1000 até não vir mais nada.
  //
  // Importante: ordena por criado_em E por id. Uma importação em lote grava centenas/milhares
  // de linhas com o EXATO mesmo criado_em (o Postgres calcula "agora" uma vez por operação,
  // não por linha) — sem um desempate estável, a ordenação de linhas empatadas não é
  // garantida entre chamadas, e cada página pode repetir ou pular linhas. Isso já causou
  // contagens erradas em telas que dependem de paginar leads inteiros (ex.: limpeza de
  // duplicados/incompletos).
  const PAGE_SIZE = 1000;
  let todos = [];
  let pagina = 0;
  while (true) {
    const inicio = pagina * PAGE_SIZE;
    const fim = inicio + PAGE_SIZE - 1;
    const { data, error } = await supabaseAdmin()
      .from('leads')
      .select('*')
      .order('criado_em', { ascending: false })
      .order('id', { ascending: true })
      .range(inicio, fim);
    if (error) throw error;
    todos = todos.concat(data || []);
    if (!data || data.length < PAGE_SIZE) break;
    pagina += 1;
  }
  return todos;
}

// Vagas adicionais de cada lead (tabela lead_vagas) — paginado pelo mesmo motivo de getLeads().
export async function getLeadVagas() {
  const PAGE_SIZE = 1000;
  let todos = [];
  let pagina = 0;
  while (true) {
    const inicio = pagina * PAGE_SIZE;
    const fim = inicio + PAGE_SIZE - 1;
    const { data, error } = await supabaseAdmin()
      .from('lead_vagas')
      .select('lead_id,vaga_id,origem,criado_em')
      .order('criado_em', { ascending: true })
      .order('id', { ascending: true })
      .range(inicio, fim);
    if (error) throw error;
    todos = todos.concat(data || []);
    if (!data || data.length < PAGE_SIZE) break;
    pagina += 1;
  }
  return todos;
}

export async function getLead(id) {
  const { data, error } = await supabaseAdmin().from('leads').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function getLeadByToken(token) {
  const { data, error } = await supabaseAdmin().from('leads').select('*').eq('token', token).maybeSingle();
  if (error) throw error;
  return data;
}

export async function getLeadEventos(leadId) {
  const { data, error } = await supabaseAdmin().from('lead_eventos').select('*').eq('lead_id', leadId).order('criado_em', { ascending: false });
  if (error) throw error;
  return data || [];
}

// Últimos N dias de eventos de todos os leads — usado para o funil e o "contatos por dia"
export async function getLeadEventosRecentes(dias = 30) {
  // O Supabase/PostgREST devolve no máximo 1000 linhas por select. Sem paginação, com mais de
  // 1000 eventos no período os cards e o gráfico de contatos por dia perdem os mais antigos.
  // Busca em páginas de 1000 até não vir mais nada (mesmo padrão de getLeads).
  const desde = new Date();
  desde.setDate(desde.getDate() - dias);
  const PAGE_SIZE = 1000;
  let todos = [];
  let pagina = 0;
  while (true) {
    const inicio = pagina * PAGE_SIZE;
    const fim = inicio + PAGE_SIZE - 1;
    const { data, error } = await supabaseAdmin()
      .from('lead_eventos')
      .select('*')
      .gte('criado_em', desde.toISOString())
      .order('criado_em', { ascending: false })
      .order('id', { ascending: true })
      .range(inicio, fim);
    if (error) throw error;
    todos = todos.concat(data || []);
    if (!data || data.length < PAGE_SIZE) break;
    pagina++;
  }
  return todos;
}

// Leads "chamados" de um mês (YYYY-MM): eventos de status que levaram o lead a "Em tratamento"
// (= já foi contatado e segue em conversa). Janela em horário de São Paulo (UTC-3), paginada
// pelo mesmo motivo do getLeadEventosRecentes.
export async function getLeadsChamadosDoMes(mes) {
  const [ano, mesNum] = mes.split('-').map(Number);
  const inicio = new Date(Date.UTC(ano, mesNum - 1, 1, 3)).toISOString();
  const fim = new Date(Date.UTC(ano, mesNum, 1, 3)).toISOString();
  const PAGE_SIZE = 1000;
  let todos = [];
  let pagina = 0;
  while (true) {
    const inicioPag = pagina * PAGE_SIZE;
    const fimPag = inicioPag + PAGE_SIZE - 1;
    const { data, error } = await supabaseAdmin()
      .from('lead_eventos')
      .select('lead_id,criado_em')
      .eq('tipo', 'status')
      .eq('status_novo', 'em_tratamento')
      .gte('criado_em', inicio)
      .lt('criado_em', fim)
      .order('criado_em', { ascending: false })
      .order('id', { ascending: true })
      .range(inicioPag, fimPag);
    if (error) throw error;
    todos = todos.concat(data || []);
    if (!data || data.length < PAGE_SIZE) break;
    pagina++;
  }
  return todos;
}

export async function getEntrevistasAgendadas() {
  const { data, error } = await supabaseAdmin()
    .from('entrevistas')
    // origem incluída no candidato (além dos campos já usados na Agenda) pra dar pra filtrar
    // os Relatórios por canal de captação sem precisar de outra consulta.
    .select('*, candidatos(id,nome,email,telefone,origem,status,vaga_id,vagas(id,titulo)), vagas(id,titulo)')
    .order('data', { ascending: true })
    .order('hora', { ascending: true });
  if (error) throw error;
  return data || [];
}
