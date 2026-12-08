import { useState } from 'react';
import Link from 'next/link';
import Layout from '../../../components/Layout';
import { requireUsuario, getVagaIdsDoGerente } from '../../../lib/sessaoUsuario';
import { getCandidato, getVaga, getVagas, getPessoas, getUnidades } from '../../../lib/data';
import { supabaseAdmin } from '../../../lib/supabase';
import { STATUS_CANDIDATO, FEEDBACK_DECISAO, ORIGEM_LABEL, initials, fmtData } from '../../../lib/domain';
import LinkReagendar from '../../../components/LinkReagendar';
import { podeReagendarPeloLink } from '../../../lib/reagendamentoRegras';
import { garantirTokenReagendamento, baseUrlDaRequisicao, linkReagendamento } from '../../../lib/reagendamento';
import { AvaliarForm, DefinirEquipeForm, VagaForm, ReagendarRodada2Form } from '../../../components/CandidatoForms';

const LABEL_TIPO_CANDIDATO = {
  cadastro: 'Cadastro',
  status: 'Mudança de etapa',
  status_atual: 'Situação registrada',
  entrevista: 'Entrevista',
  unificacao: 'Cadastro unificado',
};

function TimelineCandidato({ eventos }) {
  if (!eventos || eventos.length === 0) {
    return <div style={{ fontSize: 12.5, color: 'var(--ink-soft)' }}>Sem eventos registrados ainda.</div>;
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {eventos.map((e) => (
        <div key={e.id} style={{ fontSize: 12.5, display: 'flex', gap: 10 }}>
          <span style={{ color: 'var(--ink-faint)', minWidth: 132, flexShrink: 0 }}>
            {new Date(e.criado_em).toLocaleString('pt-BR')}
          </span>
          <span>
            <b>{LABEL_TIPO_CANDIDATO[e.tipo] || e.tipo}</b>
            {e.status_anterior && e.status_novo
              ? ` · ${STATUS_CANDIDATO[e.status_anterior]?.label || e.status_anterior} → ${STATUS_CANDIDATO[e.status_novo]?.label || e.status_novo}`
              : e.status_novo
                ? ` · ${STATUS_CANDIDATO[e.status_novo]?.label || e.status_novo}`
                : ''}
            {e.observacao ? ` — ${e.observacao}` : ''}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function FichaCandidato({ candidato, vaga, vagas, gerentes, gerentesComerciais, unidades, pessoaCorretor, superior, erro, usuario, eventos, linkReagendar }) {
  const [avaliando, setAvaliando] = useState(false);
  const [definindoEquipe, setDefinindoEquipe] = useState(false);
  const [definindoVaga, setDefinindoVaga] = useState(false);
  const [reagendandoRodada2, setReagendandoRodada2] = useState(false);

  if (!candidato) {
    return (
      <Layout active="candidatos" crumb="Recrutamento" title="Candidato não encontrado" usuario={usuario}>
        <div className="card">
          <div className="card-pad">
            <p>Esse candidato não existe (ou foi removido). </p>
            <Link href="/app/candidatos" className="btn btn-outline btn-sm">
              Voltar para Candidatos
            </Link>
          </div>
        </div>
      </Layout>
    );
  }

  const st = STATUS_CANDIDATO[candidato.status];
  const jaAvaliado = Boolean(candidato.parecer);
  // Entrevista cancelada ou marcada como "não compareceu" não é uma entrevista que aconteceu —
  // não faz sentido oferecer "Registrar avaliação" como se tivesse. Esses casos saem da tela
  // como se estivessem aguardando avaliação, até você reagendar ou descartar o candidato lá na
  // Agenda.
  const entrevistaCancelada = candidato.entrevista?.status === 'cancelada';
  const entrevistaFaltou = candidato.entrevista?.status === 'nao_compareceu';
  const podeAvaliar = Boolean(candidato.entrevista) && !jaAvaliado && !entrevistaCancelada && !entrevistaFaltou;
  const rodada2 = candidato.entrevistaRodada2;
  // 2ª entrevista já aconteceu mas o gerente nunca respondeu pela plataforma — libera o
  // Aprovar/Reprovar direto pro RH decidir, sem depender do feedback dele. Exige status ainda
  // em "segunda_entrevista_agendada": o /resolver não mexe em entrevistas.feedback_em, então
  // sem esse check os botões continuavam aparecendo pra sempre mesmo depois de você já ter
  // aprovado/reprovado o candidato por aqui.
  const gerenteNaoAvaliou =
    rodada2?.status === 'realizada' && !rodada2?.feedback_em && candidato.status === 'segunda_entrevista_agendada';
  const decididoSemGerente =
    rodada2?.status === 'realizada' &&
    !rodada2?.feedback_em &&
    (candidato.status === 'aprovado' || candidato.status === 'declinado' || candidato.status === 'contratado');

  return (
    <Layout active="candidatos" crumb="Recrutamento" title={candidato.nome} usuario={usuario}>
      <Link href="/app/candidatos" style={{ fontSize: 12.8, color: 'var(--ink-faint)' }}>
        ← Voltar para Candidatos
      </Link>

      {erro ? (
        <div className="note" style={{ marginTop: 12 }}>
          Não foi possível salvar. Confira os campos obrigatórios e tente de novo.
        </div>
      ) : null}

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-pad">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
            <div className="mini-avatar" style={{ width: 40, height: 40, fontSize: 15 }}>
              {initials(candidato.nome)}
            </div>
            <div>
              <div className="row-title" style={{ fontSize: 16 }}>
                {candidato.nome}
              </div>
              <span className={`pill ${st.cls}`}>
                <span className="pill-dot" />
                {st.label}
              </span>
            </div>
          </div>
          <div className="field-row" style={{ marginTop: 14, fontSize: 13 }}>
            <div>
              <div className="row-sub">Vaga</div>
              <div>{vaga?.titulo || <span style={{ color: 'var(--ink-faint)' }}>Ainda não definida</span>}</div>
              {!definindoVaga ? (
                <button
                  className="btn btn-ghost btn-sm"
                  type="button"
                  style={{ padding: '2px 0', height: 'auto', fontSize: 11.5, marginTop: 2 }}
                  onClick={() => setDefinindoVaga(true)}
                >
                  {vaga ? 'Alterar vaga' : 'Definir vaga'}
                </button>
              ) : null}
            </div>
            <div>
              <div className="row-sub">Recebido em</div>
              <div>{fmtData(candidato.criado_em?.slice(0, 10))}</div>
            </div>
            <div>
              <div className="row-sub">Origem</div>
              <div>{ORIGEM_LABEL[candidato.origem] || ORIGEM_LABEL.outro}</div>
            </div>
          </div>
          {definindoVaga ? (
            <div style={{ marginTop: 10, background: 'var(--surface-2, #f7f7fa)', borderRadius: 10 }}>
              <VagaForm candidato={candidato} vagas={vagas} onCancel={() => setDefinindoVaga(false)} />
            </div>
          ) : null}
          <div className="field-row" style={{ marginTop: 10, fontSize: 13 }}>
            <div>
              <div className="row-sub">Contato</div>
              <div>{candidato.telefone || '—'}</div>
              <div>{candidato.email || '—'}</div>
            </div>
            <div>
              <div className="row-sub">Localidade</div>
              <div>
                {candidato.cidade || '—'}
                {candidato.estado ? `/${candidato.estado}` : ''}
              </div>
              <div>{candidato.idade ? `${candidato.idade} anos` : ''}</div>
            </div>
          </div>
          {candidato.linkedin || candidato.instagram || candidato.facebook ? (
            <div style={{ marginTop: 10, fontSize: 13, display: 'flex', gap: 14 }}>
              {candidato.linkedin ? (
                <a href={candidato.linkedin} target="_blank" rel="noreferrer">
                  LinkedIn
                </a>
              ) : null}
              {candidato.instagram ? (
                <a href={candidato.instagram} target="_blank" rel="noreferrer">
                  Instagram
                </a>
              ) : null}
              {candidato.facebook ? (
                <a href={candidato.facebook} target="_blank" rel="noreferrer">
                  Facebook
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="section-head">
        <h2>1ª entrevista (Meet, com você)</h2>
      </div>
      <div className="card">
        <div className="card-pad">
          {candidato.entrevista ? (
            <p style={{ fontSize: 13, margin: 0 }}>
              {fmtData(candidato.entrevista.data)} · {candidato.entrevista.hora?.slice(0, 5)}
            </p>
          ) : null}
          {candidato.entrevista && linkReagendar ? (
            <div style={{ marginTop: 10 }}>
              <LinkReagendar link={linkReagendar} />
              <div className="row-sub" style={{ marginTop: 4, fontSize: 11.5 }}>
                Mande este link quando o candidato pedir para trocar o horário — ele remarca na mesma ficha, sem novo cadastro.
              </div>
            </div>
          ) : null}
          {candidato.entrevista ? null : (
            <p className="row-sub" style={{ margin: 0 }}>
              Ainda não agendada.
            </p>
          )}
          {jaAvaliado ? (
            <div style={{ marginTop: 12 }}>
              <div className="row-sub" style={{ marginBottom: 4 }}>
                Seu parecer
              </div>
              <p style={{ fontSize: 13.5, whiteSpace: 'pre-wrap', margin: 0 }}>{candidato.parecer}</p>
            </div>
          ) : null}
          {podeAvaliar && !avaliando ? (
            <button className="btn btn-outline btn-sm" type="button" style={{ marginTop: 12 }} onClick={() => setAvaliando(true)}>
              Registrar avaliação
            </button>
          ) : candidato.status === 'aguardando_agenda_2a' && !avaliando ? (
            <button className="btn btn-outline btn-sm" type="button" style={{ marginTop: 12 }} onClick={() => setAvaliando(true)}>
              Marcar 2ª entrevista agora
            </button>
          ) : !jaAvaliado && (entrevistaCancelada || entrevistaFaltou) ? (
            <div style={{ marginTop: 12 }}>
              <p className="row-sub" style={{ margin: 0, color: 'var(--danger)' }}>
                {entrevistaCancelada ? 'Entrevista cancelada' : 'Não compareceu'} — aguardando avaliação.
              </p>
              <p className="row-sub" style={{ marginTop: 2 }}>
                Reagende ou descarte o candidato na{' '}
                <Link href="/app/agenda" style={{ textDecoration: 'underline' }}>
                  Agenda
                </Link>
                .
              </p>
            </div>
          ) : null}
          {avaliando ? (
            <div style={{ marginTop: 12, background: 'var(--surface-2, #f7f7fa)', borderRadius: 10 }}>
              <AvaliarForm
                candidato={candidato}
                gerentes={gerentes}
                vagas={vagas}
                unidades={unidades}
                unidadeSugeridaId={vaga?.unidade_id}
                onCancel={() => setAvaliando(false)}
              />
            </div>
          ) : null}
        </div>
      </div>

      {rodada2 || candidato.status === 'declinado' || candidato.status === 'aguardando_agenda_2a' ? (
        <>
          <div className="section-head">
            <h2>2ª entrevista (presencial, com o gerente)</h2>
          </div>
          <div className="card">
            <div className="card-pad">
              {rodada2 ? (
                <>
                  <p style={{ fontSize: 13, margin: 0 }}>
                    {fmtData(rodada2.data)} · {rodada2.hora?.slice(0, 5)} — {pessoaNome(gerentes, rodada2.gerente_id)} (
                    {unidadeNome(unidades, rodada2.unidade_id)})
                  </p>
                  <div style={{ marginTop: 12 }}>
                    <div className="row-sub" style={{ marginBottom: 4 }}>
                      Feedback do gerente
                    </div>
                    {rodada2.feedback_em ? (
                      <>
                        <span className={`pill ${FEEDBACK_DECISAO[rodada2.feedback_decisao]?.cls || 'pill-muted'}`}>
                          <span className="pill-dot" />
                          {FEEDBACK_DECISAO[rodada2.feedback_decisao]?.label || 'Feedback recebido'}
                        </span>
                        {rodada2.feedback_texto ? (
                          <p style={{ fontSize: 13.5, whiteSpace: 'pre-wrap', marginTop: 8, marginBottom: 0 }}>{rodada2.feedback_texto}</p>
                        ) : null}
                        <p className="row-sub" style={{ marginTop: 6, marginBottom: 0 }}>
                          Recebido em {fmtData(rodada2.feedback_em.slice(0, 10))} · {rodada2.feedback_em.slice(11, 16)}
                        </p>
                      </>
                    ) : gerenteNaoAvaliou ? (
                      <p className="row-sub" style={{ margin: 0, color: 'var(--danger)' }}>
                        Gerente não avaliou — decida você mesmo abaixo.
                      </p>
                    ) : decididoSemGerente ? (
                      <p className="row-sub" style={{ margin: 0 }}>
                        Decidido por você (RH) — gerente não respondeu pela plataforma.
                      </p>
                    ) : (
                      <p className="row-sub" style={{ margin: 0 }}>
                        Aguardando feedback do gerente.
                      </p>
                    )}
                    {candidato.status === 'aguardando_rh' || candidato.status === 'aguardando_candidato' || gerenteNaoAvaliou ? (
                      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <form method="POST" action={`/api/candidatos/${candidato.id}/resolver`}>
                          <input type="hidden" name="decisao" value="aprovado" />
                          <button className="btn btn-outline btn-sm" type="submit">
                            Aprovar
                          </button>
                        </form>
                        <form method="POST" action={`/api/candidatos/${candidato.id}/resolver`}>
                          <input type="hidden" name="decisao" value="declinado" />
                          <button className="btn btn-ghost btn-sm" type="submit" style={{ color: 'var(--danger)' }}>
                            Reprovar
                          </button>
                        </form>
                      </div>
                    ) : null}
                  </div>
                </>
              ) : candidato.status === 'aguardando_agenda_2a' ? (
                <p className="row-sub" style={{ margin: 0 }}>
                  Você já avaliou a 1ª entrevista — falta só definir o gerente e a data da 2ª. Use o botão "Marcar 2ª entrevista agora"
                  acima, em "1ª entrevista", quando tiver a agenda.
                </p>
              ) : (
                <p className="row-sub" style={{ margin: 0 }}>
                  Candidato descartado após a 1ª entrevista.
                </p>
              )}
              {candidato.status === 'declinado' && !reagendandoRodada2 ? (
                <button
                  className="btn btn-outline btn-sm"
                  type="button"
                  style={{ marginTop: 12 }}
                  onClick={() => setReagendandoRodada2(true)}
                >
                  Candidato retornou — marcar nova 2ª entrevista
                </button>
              ) : null}
              {reagendandoRodada2 ? (
                <div style={{ marginTop: 12, background: 'var(--surface-2, #f7f7fa)', borderRadius: 10 }}>
                  <ReagendarRodada2Form
                    candidato={candidato}
                    gerentes={gerentes}
                    vagas={vagas}
                    unidades={unidades}
                    unidadeSugeridaId={vaga?.unidade_id}
                    onCancel={() => setReagendandoRodada2(false)}
                  />
                </div>
              ) : null}
            </div>
          </div>
        </>
      ) : null}

      <div className="section-head">
        <h2>Contratação</h2>
      </div>
      <div className="card">
        <div className="card-pad">
          {candidato.status !== 'aprovado' ? (
            <p className="row-sub" style={{ margin: 0 }}>
              {candidato.status === 'segunda_entrevista_agendada' && gerenteNaoAvaliou
                ? 'Gerente não avaliou — decida você mesmo acima.'
                : candidato.status === 'segunda_entrevista_agendada'
                ? 'Aguardando a 2ª entrevista e o feedback do gerente.'
                : candidato.status === 'declinado'
                ? 'Candidato descartado — não avança para contratação.'
                : candidato.status === 'aguardando_agenda_2a'
                ? 'Aguardando você definir o gerente e a data da 2ª entrevista.'
                : candidato.status === 'aguardando_rh'
                ? 'Aguardando sua decisão (RH) — veja o feedback do gerente acima.'
                : candidato.status === 'aguardando_candidato'
                ? 'Aguardando decisão do candidato — veja o feedback do gerente acima.'
                : 'Aguardando avaliação da 1ª entrevista.'}
            </p>
          ) : pessoaCorretor ? (
            <>
              <p style={{ fontSize: 13, margin: 0 }}>
                Contratado na equipe de <b>{superior?.nome || '—'}</b>
                {pessoaCorretor.unidade_id ? ` (${unidadeNome(unidades, pessoaCorretor.unidade_id)})` : ''}.
              </p>
              {!definindoEquipe ? (
                <button className="btn btn-ghost btn-sm" type="button" style={{ marginTop: 10 }} onClick={() => setDefinindoEquipe(true)}>
                  Alterar equipe
                </button>
              ) : null}
            </>
          ) : !definindoEquipe ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-outline btn-sm" type="button" onClick={() => setDefinindoEquipe(true)}>
                Confirmar contratação
              </button>
              <form
                method="POST"
                action={`/api/candidatos/${candidato.id}/resolver`}
                onSubmit={(ev) => {
                  if (!window.confirm('Reprovar esse candidato? Ele estava aprovado, mas a contratação ainda não foi confirmada.')) {
                    ev.preventDefault();
                  }
                }}
              >
                <input type="hidden" name="decisao" value="declinado" />
                <button className="btn btn-ghost btn-sm" type="submit" style={{ color: 'var(--danger)' }}>
                  Reprovar
                </button>
              </form>
            </div>
          ) : null}
          {definindoEquipe ? (
            <div style={{ marginTop: 12, background: 'var(--surface-2, #f7f7fa)', borderRadius: 10 }}>
              <DefinirEquipeForm
                candidato={candidato}
                gerentes={gerentesComerciais}
                vagas={vagas}
                gerenteSugeridoId={pessoaCorretor?.superior_id || candidato.entrevistaRodada2?.gerente_id || vaga?.gerente_id}
                unidades={unidades}
                unidadeSugeridaId={pessoaCorretor?.unidade_id || vaga?.unidade_id}
                onCancel={() => setDefinindoEquipe(false)}
              />
            </div>
          ) : null}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-pad">
          <div className="row-title" style={{ fontSize: 14, marginBottom: 10 }}>
            Histórico do candidato
          </div>
          <TimelineCandidato eventos={eventos} />
        </div>
      </div>
    </Layout>
  );
}

function pessoaNome(pessoas, id) {
  return pessoas.find((p) => p.id === id)?.nome || '—';
}
function unidadeNome(unidades, id) {
  return unidades.find((u) => u.id === id)?.nome || '—';
}

export async function getServerSideProps(context) {
  const { usuario, redirect } = await requireUsuario(context);
  if (!usuario) return { redirect };
  const { id } = context.params;
  const [candidato, pessoas, unidades, vagas] = await Promise.all([getCandidato(id), getPessoas(), getUnidades(), getVagas()]);
  if (!candidato) {
    return { props: { candidato: null, erro: context.query.erro === '1', usuario } };
  }
  // Acesso direto pela URL a um candidato de outra equipe é bloqueado aqui, não só escondido da
  // lista — sem isso, um gerente adivinhando/copiando o id de um candidato que não é dele
  // conseguiria ver a ficha completa mesmo sem aparecer em /app/candidatos.
  if (usuario.tipo === 'gerente') {
    const vagaIds = await getVagaIdsDoGerente(usuario.pessoaId);
    if (!candidato.vaga_id || !vagaIds.includes(candidato.vaga_id)) {
      return { redirect: { destination: '/app/candidatos', permanent: false } };
    }
  }
  const { data: eventos } = await supabaseAdmin()
    .from('candidato_eventos')
    .select('*')
    .eq('candidato_id', id)
    .order('criado_em', { ascending: false });
  const vaga = candidato.vaga_id ? await getVaga(candidato.vaga_id) : null;
  // link de remarcação da 1ª entrevista (gera o token na primeira vez que a ficha é aberta)
  let linkReagendar = null;
  if (podeReagendarPeloLink(candidato.entrevista, candidato.status)) {
    const token = await garantirTokenReagendamento(supabaseAdmin(), candidato.entrevista);
    linkReagendar = linkReagendamento(baseUrlDaRequisicao(context.req), token);
  }
  // Mesmo critério de candidatos.js: quem conduz a entrevista pode ser gerente comercial ou
  // coordenador; a equipe de destino do contratado (DefinirEquipeForm) continua só gerentes
  // comerciais.
  const gerentes = pessoas.filter((p) => p.papel === 'gerente_comercial' || p.papel === 'coordenador');
  const gerentesComerciais = pessoas.filter((p) => p.papel === 'gerente_comercial');
  const pessoaCorretor = candidato.pessoa_id ? pessoas.find((p) => p.id === candidato.pessoa_id) || null : null;
  const superior = pessoaCorretor?.superior_id ? pessoas.find((p) => p.id === pessoaCorretor.superior_id) || null : null;
  return {
    props: {
      candidato,
      vaga: vaga || null,
      vagas,
      gerentes,
      gerentesComerciais,
      unidades,
      pessoaCorretor,
      superior,
      erro: context.query.erro === '1',
      usuario,
      eventos: eventos || [],
      linkReagendar,
    },
  };
}
