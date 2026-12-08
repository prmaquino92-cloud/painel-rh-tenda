import Link from 'next/link';
import Layout from '../../components/Layout';
import { requireUsuario, getVagaIdsDoGerente } from '../../lib/sessaoUsuario';
import { getEntrevistasAgendadas, getCandidatosComEntrevista, getLeads, getVagas, getPessoas, getLeadsChamadosDoMes } from '../../lib/data';
import { fmtData, agoraSaoPaulo, ORIGEM_LABEL, ORIGEM_ORDEM, PAPEL_LABEL } from '../../lib/domain';
import {
  MES_LABEL,
  fimDoMes,
  mesAnterior,
  mesSeguinte,
  calcularFunilAgrupado,
  calcularFunilLeads,
  calcularTurnover,
  contratadosEDesligadosDoMes,
  pct,
  fmtPct,
  montarTabelaSemanal,
} from '../../lib/relatorios';
import TabelaSemanal from '../../components/TabelaSemanal';
import ContratadosPorEquipe from '../../components/ContratadosPorEquipe';
import { contratadosPorEquipe } from '../../lib/contratadosPorEquipe';
import { criarExtratorDeEquipe } from '../../lib/equipeDoCandidato';

function Tile({ label, value, sub }) {
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className="value num">{value}</div>
      {sub ? <div className="sub">{sub}</div> : null}
    </div>
  );
}

// Funil visual (captação → contratação) de um único estágio por linha, barra proporcional ao
// maior valor. Uma cor só (sequencial) porque é uma única série avançando por etapas — não
// precisa de paleta categórica pra distinguir "séries" que não existem aqui.
function FunilCaptacao({ linha }) {
  const estagios = [
    { label: 'Leads captados', valor: linha.leadsCaptados },
    { label: 'Candidaturas recebidas', valor: linha.candidaturas },
    { label: 'Entrevistados', valor: linha.entrevistados },
    { label: 'Aprovados p/ 2ª etapa', valor: linha.aprovadosSegundaEtapa },
    { label: 'Contratados', valor: linha.contratados },
  ];
  const max = Math.max(1, ...estagios.map((e) => e.valor));
  return (
    <div className="card card-pad" style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12.6, color: 'var(--ink-soft)', marginBottom: 14 }}>
        Volume de cada etapa do funil de recrutamento, com a taxa sobre a etapa anterior.
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {estagios.map((e, i) => {
          const largura = e.valor ? Math.max(3, Math.round((e.valor / max) * 100)) : 0;
          const anterior = i > 0 ? estagios[i - 1].valor : null;
          const taxa = anterior ? pct(e.valor, anterior) : null;
          return (
            <div key={e.label}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.6, marginBottom: 5 }}>
                <span style={{ fontWeight: 600 }}>{e.label}</span>
                <span className="num" style={{ color: 'var(--ink-soft)' }}>
                  {e.valor}
                  {taxa !== null ? ` · ${fmtPct(taxa)} da etapa anterior` : ''}
                </span>
              </div>
              <div style={{ background: 'var(--surface-2)', borderRadius: 999, height: 10, overflow: 'hidden' }}>
                <div style={{ width: `${largura}%`, height: '100%', borderRadius: 999, background: 'var(--primary)' }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Funil de leads (situação de hoje): Total → Abordados → Responderam → Convertidos, com a
// conversão de cada etapa sobre a anterior e as leituras em texto calculadas com esses números.
function FunilLeads({ funil }) {
  const max = Math.max(1, ...funil.etapas.map((e) => e.valor));
  return (
    <div className="grid" style={{ gridTemplateColumns: '1.3fr 1fr', gap: 16, alignItems: 'start', marginBottom: 16 }}>
      <div className="card card-pad">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {funil.etapas.map((e, i) => {
            const largura = e.valor ? Math.max(3, Math.round((e.valor / max) * 100)) : 0;
            return (
              <div key={e.label}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12.6, marginBottom: 5 }}>
                  <span>
                    <span style={{ fontWeight: 600 }}>
                      {i + 1}. {e.label}
                    </span>
                    {e.descricao ? <span style={{ color: 'var(--ink-soft)' }}> ({e.descricao})</span> : null}
                  </span>
                  <span className="num" style={{ color: 'var(--ink-soft)', whiteSpace: 'nowrap' }}>
                    {e.valor.toLocaleString('pt-BR')}
                    {e.taxa !== null ? ` · ${fmtPct(e.taxa)} ${e.base}` : ''}
                  </span>
                </div>
                <div style={{ background: 'var(--surface-2)', borderRadius: 999, height: 10, overflow: 'hidden' }}>
                  <div style={{ width: `${largura}%`, height: '100%', borderRadius: 999, background: 'var(--primary)' }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="card card-pad">
        <div style={{ fontSize: 12.6, fontWeight: 600, marginBottom: 10 }}>Leitura</div>
        {funil.leituras.length === 0 ? (
          <div style={{ fontSize: 12.6, color: 'var(--ink-soft)' }}>Nenhum lead nesse recorte.</div>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.8, lineHeight: 1.45 }}>
            {funil.leituras.map((l) => (
              <li key={l.titulo}>
                <strong>{l.titulo}</strong> {l.texto}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// Tabela comparativa do funil agrupado por uma dimensão (origem, vaga ou equipe) — reaproveitada
// pelas três seções abaixo, só muda a coluna da esquerda (resolverLabel decide o texto) e,
// opcionalmente, qual linha destacar (chaveAtual, só usado na tabela de origem hoje).
function TabelaAgrupada({ colunaChave, linhas, total, resolverLabel, chaveAtual, labelVazio }) {
  return (
    <div className="card">
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{colunaChave}</th>
              <th>Leads captados</th>
              <th>Candidaturas</th>
              <th>Taxa de conversão</th>
              <th>Entrevistados</th>
              <th>Aprovados 2ª etapa</th>
              <th>Contratados</th>
              <th>Taxa de contratação</th>
              <th>Descartados</th>
            </tr>
          </thead>
          <tbody>
            {linhas.length === 0 ? (
              <tr>
                <td colSpan={9} className="empty">
                  {labelVazio}
                </td>
              </tr>
            ) : (
              linhas.map((l) => (
                <tr key={String(l.chave)} style={chaveAtual !== undefined && chaveAtual === l.chave ? { background: 'var(--primary-tint)' } : undefined}>
                  <td className="row-title">{resolverLabel(l.chave)}</td>
                  <td className="num">{l.leadsCaptados}</td>
                  <td className="num">{l.candidaturas}</td>
                  <td className="num">{fmtPct(l.taxaConversao)}</td>
                  <td className="num">{l.entrevistados}</td>
                  <td className="num">{l.aprovadosSegundaEtapa}</td>
                  <td className="num">{l.contratados}</td>
                  <td className="num">{fmtPct(l.taxaContratacao)}</td>
                  <td className="num">{l.descartados}</td>
                </tr>
              ))
            )}
          </tbody>
          {linhas.length > 0 ? (
            <tfoot>
              <tr>
                <td className="row-title">Total</td>
                <td className="num">{total.leadsCaptados}</td>
                <td className="num">{total.candidaturas}</td>
                <td className="num">{fmtPct(total.taxaConversao)}</td>
                <td className="num">{total.entrevistados}</td>
                <td className="num">{total.aprovadosSegundaEtapa}</td>
                <td className="num">{total.contratados}</td>
                <td className="num">{fmtPct(total.taxaContratacao)}</td>
                <td className="num">{total.descartados}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}

// Turnover da equipe no mês — desligamentos (contados pela data do desligamento, mesmo que a
// pessoa tenha sido reativada depois), a equipe de referência e a taxa sobre ela, com a quebra
// por motivo e a lista individual pra auditoria.
function Turnover({ turnover }) {
  return (
    <>
      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        <Tile label="Desligamentos no mês" value={turnover.totalDesligamentos} />
        <Tile label="Equipe de referência" value={turnover.headcountReferencia} sub={`${turnover.ativosAtuais} ativos hoje`} />
        <Tile label="Taxa de turnover" value={fmtPct(turnover.taxaTurnover)} />
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1fr 1.6fr', gap: 16, alignItems: 'start', marginBottom: 16 }}>
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Motivo</th>
                  <th>Desligamentos</th>
                </tr>
              </thead>
              <tbody>
                {turnover.porMotivo.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="empty">
                      Nenhum desligamento nesse mês.
                    </td>
                  </tr>
                ) : (
                  turnover.porMotivo.map((m) => (
                    <tr key={m.motivo}>
                      <td className="row-title">{m.motivo}</td>
                      <td className="num">{m.total}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Pessoa</th>
                  <th>Papel</th>
                  <th>Desligado em</th>
                  <th>Motivo</th>
                </tr>
              </thead>
              <tbody>
                {turnover.desligamentos.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="empty">
                      Nenhum desligamento nesse mês.
                    </td>
                  </tr>
                ) : (
                  turnover.desligamentos.map((p) => (
                    <tr key={p.id}>
                      <td className="row-title">{p.nome}</td>
                      <td>{PAPEL_LABEL[p.papel] || '—'}</td>
                      <td className="row-sub">{fmtData(p.desligado_em)}</td>
                      <td className="row-sub">{p.motivo_desligamento || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}

// Contratados e desligados do mês, com o gestor da equipe de cada pessoa e as datas de
// contratação e de desligamento. Só o admin vê (dados de toda a operação).
function ContratadosDesligados({ resultado }) {
  const linhas = resultado.linhas;
  return (
    <>
      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        <Tile label="Contratados no mês" value={resultado.totalContratados} />
        <Tile label="Desligados no mês" value={resultado.totalDesligados} />
        <Tile label="Pessoas listadas" value={linhas.length} />
      </div>
      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Pessoa</th>
                <th>Papel</th>
                <th>Gestor da equipe</th>
                <th>Contratado em</th>
                <th>Desligado em</th>
                <th>Motivo</th>
              </tr>
            </thead>
            <tbody>
              {linhas.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty">
                    Nenhuma contratação ou desligamento nesse mês.
                  </td>
                </tr>
              ) : (
                linhas.map((l) => (
                  <tr key={l.id}>
                    <td className="row-title">{l.nome}</td>
                    <td>{PAPEL_LABEL[l.papel] || '—'}</td>
                    <td>{l.gestorNome || '—'}</td>
                    <td className="row-sub">{fmtData(l.dataContratacao)}</td>
                    <td className="row-sub">{fmtData(l.dataDesligamento)}</td>
                    <td className="row-sub">{l.motivo || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

const LEGENDA_PERIODO =
  'leads e candidaturas contados por quando entraram no painel; entrevistados e aprovados, pela data da entrevista; contratados e descartados, por quando o status mudou.';

export default function Relatorios({
  mes,
  origemAtual,
  funilPorOrigem,
  funilTotal,
  funilFiltrado,
  funilLeads,
  funilPorVaga,
  funilTotalVaga,
  vagasPorId,
  funilPorEquipe,
  funilTotalEquipe,
  pessoasPorId,
  turnover,
  contratadosDesligados,
  contratadosEquipes,
  geradoEm,
  tabelaSemanas,
  usuario,
}) {
  const mesLabel = `${MES_LABEL[Number(mes.mesIso.slice(5, 7)) - 1]} de ${mes.mesIso.slice(0, 4)}`;
  const souAdmin = usuario.tipo === 'admin';

  return (
    <Layout active="relatorios" crumb="Recrutamento" title="Relatórios" usuario={usuario}>
      <div className="print-header">
        <h1 style={{ margin: 0, fontSize: 20 }}>Tenda Vendas — Relatório de Recrutamento</h1>
        <p style={{ margin: '4px 0 0', fontSize: 12, color: '#555' }}>
          {origemAtual ? `Origem: ${ORIGEM_LABEL[origemAtual]} · ` : ''}
          Gerado em {geradoEm}
        </p>
      </div>

      <p style={{ fontSize: 12.8, color: 'var(--ink-soft)', maxWidth: 620, marginBottom: 14 }}>
        Produção de recrutamento: entrevistas por semana e no mês, o que avançou no funil e o desempenho por origem, vaga e equipe.
        Navegue entre os meses com os botões ao lado da tabela semanal.
      </p>

      <form method="GET" className="toolbar no-print" style={{ marginBottom: 18 }}>
        <input type="hidden" name="mes" value={mes.mesIso} />
        <label style={{ fontSize: 12.6, color: 'var(--ink-soft)', fontWeight: 600 }}>Filtrar por origem:</label>
        <select name="origem" defaultValue={origemAtual || 'todas'} onChange={(e) => e.target.form.requestSubmit()}>
          <option value="todas">Todas as origens</option>
          {ORIGEM_ORDEM.map((o) => (
            <option key={o} value={o}>
              {ORIGEM_LABEL[o]}
            </option>
          ))}
        </select>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <a
            className="btn btn-outline btn-sm"
            href={`/api/relatorios/exportar?mes=${mes.mesIso}${origemAtual ? `&origem=${origemAtual}` : ''}`}
          >
            Baixar planilha (.xlsx)
          </a>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => window.print()}>
            Baixar/Imprimir PDF
          </button>
        </span>
      </form>

      <div className="section-head" style={{ alignItems: 'center', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2>Semana a semana</h2>
          <p>
            {mesLabel} — cada coluna é uma semana (segunda a domingo); a última coluna é o mês inteiro
            {origemAtual ? ` — ${ORIGEM_LABEL[origemAtual]}` : ''}
          </p>
        </div>
        <div className="no-print" style={{ display: 'flex', gap: 6 }}>
          <Link href={`/app/relatorios?mes=${mes.mesAnteriorIso}${origemAtual ? `&origem=${origemAtual}` : ''}`} className="btn btn-outline btn-sm">
            ← Anterior
          </Link>
          <Link href={`/app/relatorios${origemAtual ? `?origem=${origemAtual}` : ''}`} className="btn btn-ghost btn-sm">
            Atual
          </Link>
          <Link href={`/app/relatorios?mes=${mes.mesSeguinteIso}${origemAtual ? `&origem=${origemAtual}` : ''}`} className="btn btn-outline btn-sm">
            Seguinte →
          </Link>
        </div>
      </div>
      <TabelaSemanal colunas={tabelaSemanas} />

      <div className="section-head">
        <div>
          <h2>Funil de captação</h2>
          <p>
            {mesLabel}
            {origemAtual ? ` — ${ORIGEM_LABEL[origemAtual]}` : ' — todas as origens'}
          </p>
        </div>
      </div>
      <FunilCaptacao linha={funilFiltrado} />

      <div className="section-head">
        <div>
          <h2>Funil de leads</h2>
          <p>
            Situação de hoje, com todos os leads da base (não depende do mês escolhido)
            {origemAtual ? ` — ${ORIGEM_LABEL[origemAtual]}` : ' — todas as origens'}. Cada taxa é sobre a etapa anterior.
          </p>
        </div>
      </div>
      <FunilLeads funil={funilLeads} />

      <div className="section-head">
        <div>
          <h2>Desempenho por origem de captação</h2>
          <p>
            {mesLabel} — {LEGENDA_PERIODO}
          </p>
        </div>
      </div>
      <TabelaAgrupada
        colunaChave="Origem"
        linhas={funilPorOrigem}
        total={funilTotal}
        resolverLabel={(chave) => ORIGEM_LABEL[chave] || chave}
        chaveAtual={origemAtual}
        labelVazio="Nenhum movimento em nenhuma origem nesse mês."
      />

      <div className="section-head">
        <div>
          <h2>Desempenho por vaga</h2>
          <p>
            {mesLabel} — {LEGENDA_PERIODO}
          </p>
        </div>
      </div>
      <TabelaAgrupada
        colunaChave="Vaga"
        linhas={funilPorVaga}
        total={funilTotalVaga}
        resolverLabel={(chave) => (chave === null ? 'Sem vaga definida' : vagasPorId[chave]?.titulo || 'Vaga removida')}
        labelVazio="Nenhum movimento em nenhuma vaga nesse mês."
      />

      <div className="section-head">
        <div>
          <h2>Desempenho por equipe</h2>
          <p>
            {mesLabel} — agrupado pelo gestor para quem o candidato foi contratado ou encaminhado na 2ª entrevista; se ainda não foi, pelo gerente da vaga. {LEGENDA_PERIODO}
          </p>
        </div>
      </div>
      <TabelaAgrupada
        colunaChave="Equipe (gerente responsável)"
        linhas={funilPorEquipe}
        total={funilTotalEquipe}
        resolverLabel={(chave) => (chave === null ? 'Ainda sem gestor/vaga' : pessoasPorId[chave]?.nome || 'Gerente removido')}
        labelVazio="Nenhum movimento em nenhuma equipe nesse mês."
      />

      {souAdmin ? (
        <>
          <div className="section-head">
            <div>
              <h2>Turnover da equipe</h2>
              <p>
                {mesLabel} — desligamentos contados pela data do desligamento. "Equipe de referência" é quem está ativo hoje somado a quem foi
                desligado nesse mês, como aproximação de quantos estariam ativos sem esses desligamentos.
              </p>
            </div>
          </div>
          <Turnover turnover={turnover} />

          <div className="section-head">
            <div>
              <h2>Contratados e desligados do mês</h2>
              <p>
                {mesLabel} — quem foi contratado e quem foi desligado, com o gestor da equipe a que a pessoa pertencia e as datas de cada
                evento.
              </p>
            </div>
          </div>
          <ContratadosDesligados resultado={contratadosDesligados} />

          <div className="section-head">
            <div>
              <h2>Contratados por equipe</h2>
              <p>
                Todos os contratados desde o início (não muda com o mês), agrupados pelo superior direto de cada pessoa na Hierarquia. A
                situação ativo/desligado é a da Hierarquia hoje.
              </p>
            </div>
          </div>
          <ContratadosPorEquipe resultado={contratadosEquipes} />
        </>
      ) : null}
    </Layout>
  );
}

export async function getServerSideProps(context) {
  const { usuario, redirect } = await requireUsuario(context);
  if (!usuario) return { redirect };

  let [entrevistas, candidatos, leads, vagas, pessoas] = await Promise.all([
    getEntrevistasAgendadas(),
    getCandidatosComEntrevista(),
    getLeads(),
    getVagas(),
    getPessoas(),
  ]);

  // Gerente só vê a produção da própria equipe (vagas em que é responsável) — entrevistas,
  // candidatos e leads de fora disso nem entram nas métricas abaixo.
  let vagaIdsDoGerente = null;
  if (usuario.tipo === 'gerente') {
    vagaIdsDoGerente = await getVagaIdsDoGerente(usuario.pessoaId);
    entrevistas = entrevistas.filter((e) => e.vaga_id && vagaIdsDoGerente.includes(e.vaga_id));
    candidatos = candidatos.filter((c) => c.vaga_id && vagaIdsDoGerente.includes(c.vaga_id));
    leads = leads.filter((l) => l.vaga_id && vagaIdsDoGerente.includes(l.vaga_id));
    vagas = vagas.filter((v) => vagaIdsDoGerente.includes(v.id));
  }

  const hoje = agoraSaoPaulo();
  const hojeIso = hoje.toISOString().slice(0, 10);

  const origemAtual = typeof context.query.origem === 'string' && ORIGEM_ORDEM.includes(context.query.origem) ? context.query.origem : null;

  // mês: ?mes=YYYY-MM
  const mesIso = typeof context.query.mes === 'string' && /^\d{4}-\d{2}$/.test(context.query.mes) ? context.query.mes : hojeIso.slice(0, 7);
  const mesInicio = `${mesIso}-01`;
  const mesFim = fimDoMes(mesIso);

  // Dia a dia do mês — mesmo recorte da tela: origem escolhida e, pro gerente, só as vagas dele
  // (leads e entrevistas já vêm filtrados acima).
  const eventosChamados = await getLeadsChamadosDoMes(mesIso);
  const leadIdsDoRecorte = new Set(leads.filter((l) => !origemAtual || l.origem === origemAtual).map((l) => l.id));
  const tabelaSemanas = montarTabelaSemanal({
    mes: mesIso,
    entrevistas: entrevistas.filter((e) => !origemAtual || e.candidatos?.origem === origemAtual),
    candidatos: candidatos.filter((c) => !origemAtual || c.origem === origemAtual),
    eventosChamados: eventosChamados.filter((ev) => leadIdsDoRecorte.has(ev.lead_id)),
    hojeIso,
  });

  // Por origem — chaves fixas (ORIGEM_ORDEM), toda lead/candidato sempre tem uma.
  const funilOrigem = calcularFunilAgrupado({
    leads,
    candidatos,
    inicio: mesInicio,
    fim: mesFim,
    chaves: ORIGEM_ORDEM,
    extrairChave: (item) => item.origem || null,
  });
  const funilFiltrado = origemAtual ? funilOrigem.porCodigo.get(origemAtual) : funilOrigem.total;

  // Funil de leads — situação atual da base (todos os meses), no mesmo recorte de origem/equipe.
  const funilLeads = calcularFunilLeads(leads.filter((l) => !origemAtual || l.origem === origemAtual));

  // Por vaga — inclui `null` pra pegar quem ainda não tem vaga definida (ex.: candidatura geral),
  // senão esses registros somem da tabela sem aparecer nem na soma dela.
  const vagasOrdenadas = [...vagas].sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
  const vagaIdsConhecidos = new Set(vagas.map((v) => v.id));
  const funilVaga = calcularFunilAgrupado({
    leads,
    candidatos,
    inicio: mesInicio,
    fim: mesFim,
    chaves: [...vagasOrdenadas.map((v) => v.id), null],
    // Normaliza pra null também quando o vaga_id aponta pra uma vaga que não existe mais —
    // sem isso, esse registro ficaria de fora de toda a tabela (e o total dela não bateria
    // com o total geral) em vez de cair em "Sem vaga definida".
    extrairChave: (item) => (item.vaga_id && vagaIdsConhecidos.has(item.vaga_id) ? item.vaga_id : null),
  });
  const vagasPorId = Object.fromEntries(vagas.map((v) => [v.id, v]));

  // Por equipe — o candidato conta na equipe para a qual foi contratado ou encaminhado na 2ª
  // entrevista; antes disso, e para leads, vale o gerente comercial responsável pela vaga.
  // Quem não tem nada disso (ex.: candidatura geral ainda sem vaga) cai em "Sem equipe definida". Pra um gerente, essa tabela só
  // mostra a própria linha — ele já só tem dados das vagas dele mesmo, mas sem restringir as
  // chaves a tabela ficaria listando todos os colegas (com zero em tudo) sem necessidade.
  const gerentesOrdenados =
    usuario.tipo === 'gerente'
      ? pessoas.filter((p) => p.id === usuario.pessoaId)
      : pessoas.filter((p) => p.papel === 'gerente_comercial').sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const funilEquipe = calcularFunilAgrupado({
    leads,
    candidatos,
    inicio: mesInicio,
    fim: mesFim,
    chaves: [...gerentesOrdenados.map((p) => p.id), null],
    // Candidato conta na equipe para a qual foi contratado ou encaminhado (ver equipeDoCandidato.js).
    extrairChave: criarExtratorDeEquipe({ vagas, pessoas, gestoresValidos: new Set(gerentesOrdenados.map((p) => p.id)) }),
  });
  const pessoasPorId = Object.fromEntries(gerentesOrdenados.map((p) => [p.id, p]));

  // Turnover é da operação inteira (desligamentos de qualquer equipe) — não tem um recorte por
  // vaga, então não existe um "turnover só da minha equipe" certo de calcular. Em vez de montar
  // um recorte artificial, essa seção some inteira pro gerente (ver JSX) — e, pra não vazar os
  // nomes/motivos de desligamentos de outras equipes pela própria página (os props vão pro
  // HTML/JSON da página mesmo quando a seção não é desenhada), nem calcula pra ele.
  const turnover = usuario.tipo === 'admin' ? calcularTurnover({ pessoas, inicio: mesInicio, fim: mesFim }) : null;

  // Contratados e desligados do mês — mesmo motivo do turnover: dados da operação inteira, só admin.
  const contratadosDesligados =
    usuario.tipo === 'admin' ? contratadosEDesligadosDoMes({ pessoas, candidatos, inicio: mesInicio, fim: mesFim }) : null;

  // Contratados por equipe (todos, sem recorte de mês) — também só admin, pelo mesmo motivo.
  const contratadosEquipes = usuario.tipo === 'admin' ? contratadosPorEquipe({ pessoas, candidatos }) : null;

  const geradoEm = `${String(hoje.getUTCDate()).padStart(2, '0')}/${String(hoje.getUTCMonth() + 1).padStart(2, '0')}/${hoje.getUTCFullYear()} às ${String(hoje.getUTCHours()).padStart(2, '0')}:${String(hoje.getUTCMinutes()).padStart(2, '0')}`;

  return {
    props: {
      mes: {
        mesIso,
        mesAnteriorIso: mesAnterior(mesIso),
        mesSeguinteIso: mesSeguinte(mesIso),
      },
      origemAtual,
      funilPorOrigem: funilOrigem.porChave,
      funilTotal: funilOrigem.total,
      funilFiltrado,
      funilLeads,
      funilPorVaga: funilVaga.porChave,
      funilTotalVaga: funilVaga.total,
      vagasPorId,
      funilPorEquipe: funilEquipe.porChave,
      funilTotalEquipe: funilEquipe.total,
      pessoasPorId,
      turnover,
      contratadosDesligados,
      contratadosEquipes,
      geradoEm,
      tabelaSemanas,
      usuario,
    },
  };
}
