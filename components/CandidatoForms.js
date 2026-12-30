import { useState } from 'react';
import { PAPEL_LABEL } from '../lib/domain';
import { useEnvioUnico } from '../lib/useEnvioUnico';

// Gestor + vaga para quem o candidato está sendo encaminhado (2ª entrevista) ou contratado. A
// vaga escolhida passa a ser a vaga do candidato, e é por ela (e pelo gestor) que os Relatórios
// contam cada candidato na equipe certa. A lista de vagas mostra só as do gestor escolhido; se o
// gestor não tiver nenhuma vaga cadastrada, mostra todas as vagas ativas.
function GestorVagaFields({ gerentes, vagas, gerenteInicial, vagaInicial, labelGestor, mostrarPapel }) {
  const [gerenteId, setGerenteId] = useState(gerenteInicial || '');
  const vagaInicialValida = vagas.find((v) => v.id === vagaInicial);
  const ativasDoGestorInicial = gerenteInicial ? vagas.filter((v) => v.gerente_id === gerenteInicial && v.status !== 'encerrada') : [];
  const [vagaId, setVagaId] = useState(
    vagaInicialValida && (!gerenteInicial || vagaInicialValida.gerente_id === gerenteInicial)
      ? vagaInicial
      : ativasDoGestorInicial.length === 1
        ? ativasDoGestorInicial[0].id
        : ''
  );
  const vagasDoGestor = vagas.filter((v) => v.gerente_id === gerenteId && (v.status !== 'encerrada' || v.id === vagaId));
  const semVagaPropria = !!gerenteId && vagasDoGestor.length === 0;
  const opcoes = semVagaPropria ? vagas.filter((v) => v.status !== 'encerrada' || v.id === vagaId) : vagasDoGestor;
  const trocarGestor = (novo) => {
    setGerenteId(novo);
    const doNovo = vagas.filter((v) => v.gerente_id === novo && v.status !== 'encerrada');
    // Se o gestor tem uma vaga só, já deixa escolhida; senão limpa pra obrigar a escolher.
    setVagaId(doNovo.length === 1 ? doNovo[0].id : doNovo.some((v) => v.id === vagaId) ? vagaId : '');
  };
  return (
    <div className="field-row">
      <div className="field">
        <label>{labelGestor}</label>
        <select name="gerente_id" value={gerenteId} onChange={(e) => trocarGestor(e.target.value)} required>
          <option value="" disabled>
            Selecione
          </option>
          {gerentes.map((g) => (
            <option key={g.id} value={g.id}>
              {mostrarPapel ? `${g.nome} — ${PAPEL_LABEL[g.papel]}` : g.nome}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Vaga</label>
        <select name="vaga_id" value={vagaId} onChange={(e) => setVagaId(e.target.value)} required disabled={!gerenteId}>
          <option value="" disabled>
            {gerenteId ? 'Selecione' : 'Escolha o gestor primeiro'}
          </option>
          {opcoes.map((v) => (
            <option key={v.id} value={v.id}>
              {v.titulo}
            </option>
          ))}
        </select>
        {semVagaPropria ? <div className="hint">Esse gestor não tem vaga própria cadastrada, então aparecem todas as vagas ativas.</div> : null}
      </div>
    </div>
  );
}

// Formulário de avaliação pós-1ª entrevista. Sem <tr>/<td> — quem chama decide o wrapper
// (uma linha de tabela na lista de Candidatos, ou um card simples na ficha do candidato).
export function AvaliarForm({ candidato, gerentes, vagas = [], unidades, unidadeSugeridaId, onCancel }) {
  const [decisao, setDecisao] = useState('segunda_entrevista');
  const { enviando, onSubmit } = useEnvioUnico();
  const precisaGerenteEUnidade = decisao === 'segunda_entrevista' || decisao === 'aprovado_direto';
  // .field input{width:100%;padding:9px 11px;...} no CSS global vale pra qualquer <input> dentro
  // de um .field — inclusive esses radios, que sem isso ficam esticados e empurram o texto do
  // label pro canto. Reseta só o necessário pra virar uma bolinha de radio normal.
  const radioStyle = { width: 14, height: 14, padding: 0, border: 'none', flex: '0 0 auto' };
  return (
    <form method="POST" action={`/api/candidatos/${candidato.id}/avaliar`} onSubmit={onSubmit} style={{ padding: '14px 16px' }}>
      <div className="field">
        <label>Sua avaliação da 1ª entrevista</label>
        <textarea name="parecer" placeholder="Como foi a conversa, pontos fortes, alertas..." defaultValue={candidato.parecer || ''} />
      </div>
      <div className="field">
        <label>Próximo passo</label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, margin: '4px 0 10px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 400 }}>
            <input
              type="radio"
              name="decisao"
              value="segunda_entrevista"
              checked={decisao === 'segunda_entrevista'}
              onChange={() => setDecisao('segunda_entrevista')}
              style={radioStyle}
            />
            Marcar 2ª entrevista presencial com o gerente
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 400 }}>
            <input
              type="radio"
              name="decisao"
              value="aguardando_agenda"
              checked={decisao === 'aguardando_agenda'}
              onChange={() => setDecisao('aguardando_agenda')}
              style={radioStyle}
            />
            Aguardando definição de agenda para 2ª entrevista (ainda não sei gerente/data)
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 400 }}>
            <input
              type="radio"
              name="decisao"
              value="declinar"
              checked={decisao === 'declinar'}
              onChange={() => setDecisao('declinar')}
              style={radioStyle}
            />
            Descartar candidato
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 400 }}>
            <input
              type="radio"
              name="decisao"
              value="aprovado_direto"
              checked={decisao === 'aprovado_direto'}
              onChange={() => setDecisao('aprovado_direto')}
              style={radioStyle}
            />
            Já foi entrevistado(a) e aprovado(a) pelo gerente fora do painel (ex.: evento) — pular direto para aprovado
          </label>
        </div>
      </div>
      {precisaGerenteEUnidade ? (
        <>
          <GestorVagaFields
            gerentes={gerentes}
            vagas={vagas}
            vagaInicial={candidato.vaga_id}
            labelGestor="Gerente responsável"
            mostrarPapel
          />
          <div className="field-row">
            <div className="field">
              <label>Unidade</label>
              <select name="unidade_id" defaultValue={unidadeSugeridaId || ''} required>
                <option value="" disabled>
                  Selecione
                </option>
                {unidades.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label>{decisao === 'aprovado_direto' ? 'Data da entrevista/evento' : 'Data'}</label>
              <input type="date" name="data" required />
            </div>
            <div className="field">
              <label>{decisao === 'aprovado_direto' ? 'Horário (aproximado)' : 'Horário'}</label>
              <input type="time" name="hora" required />
            </div>
          </div>
          {decisao === 'aprovado_direto' ? (
            <div className="hint">
              Isso registra a 2ª entrevista como já realizada e aprovada (sem gerar convite no Google Agenda nem link de feedback pro
              gerente) e já libera o candidato para "Confirmar contratação".
            </div>
          ) : null}
        </>
      ) : null}
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <button className="btn btn-primary btn-sm" type="submit" disabled={enviando}>
          {enviando ? 'Salvando...' : 'Salvar avaliação'}
        </button>
        {onCancel ? (
          <button className="btn btn-ghost btn-sm" type="button" onClick={onCancel}>
            Cancelar
          </button>
        ) : null}
      </div>
    </form>
  );
}

// Formulário para atribuir (ou trocar) a vaga de um candidato — usado principalmente para quem
// entrou pelo link geral de candidatura (sem vaga_id) e precisa ser encaixado em uma vaga depois.
export function VagaForm({ candidato, vagas, onCancel }) {
  return (
    <form method="POST" action={`/api/candidatos/${candidato.id}/definir-vaga`} style={{ padding: '14px 16px' }}>
      <div className="field">
        <label>Vaga</label>
        <select name="vaga_id" defaultValue={candidato.vaga_id || ''} required>
          <option value="" disabled>
            Selecione
          </option>
          {vagas.map((v) => (
            <option key={v.id} value={v.id}>
              {v.titulo}
            </option>
          ))}
        </select>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary btn-sm" type="submit">
          Salvar vaga
        </button>
        {onCancel ? (
          <button className="btn btn-ghost btn-sm" type="button" onClick={onCancel}>
            Cancelar
          </button>
        ) : null}
      </div>
    </form>
  );
}

// Pra quando um candidato já descartado ("Reprovado/Declinado") volta a ter chance — ex.:
// reapareceu e pediu uma nova conversa. Marca uma nova 2ª entrevista presencial com o gerente
// (reabre o candidato, status volta pra "2ª entrevista agendada"); os campos já vêm preenchidos
// com o gerente/unidade da 2ª entrevista anterior, caso tenha tido uma, pra só precisar trocar a
// data/horário no caso mais comum (mesmo gerente, nova data).
export function ReagendarRodada2Form({ candidato, gerentes, vagas = [], unidades, unidadeSugeridaId, onCancel }) {
  const { enviando, onSubmit } = useEnvioUnico();
  return (
    <form method="POST" action={`/api/candidatos/${candidato.id}/reagendar-rodada2`} onSubmit={onSubmit} style={{ padding: '14px 16px' }}>
      <div className="hint" style={{ marginBottom: 10 }}>
        Marca uma nova 2ª entrevista presencial e reabre o candidato. Só existe uma 2ª entrevista por candidato no painel — a
        anterior (data/parecer do gerente) é substituída por essa nova.
      </div>
      <GestorVagaFields
        gerentes={gerentes}
        vagas={vagas}
        gerenteInicial={candidato.entrevistaRodada2?.gerente_id}
        vagaInicial={candidato.vaga_id}
        labelGestor="Gerente responsável"
        mostrarPapel
      />
      <div className="field-row">
        <div className="field">
          <label>Unidade</label>
          <select name="unidade_id" defaultValue={candidato.entrevistaRodada2?.unidade_id || unidadeSugeridaId || ''} required>
            <option value="" disabled>
              Selecione
            </option>
            {unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label>Data</label>
          <input type="date" name="data" required />
        </div>
        <div className="field">
          <label>Horário</label>
          <input type="time" name="hora" required />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
        <button className="btn btn-primary btn-sm" type="submit" disabled={enviando}>
          {enviando ? 'Salvando...' : 'Marcar nova 2ª entrevista'}
        </button>
        {onCancel ? (
          <button className="btn btn-ghost btn-sm" type="button" onClick={onCancel}>
            Cancelar
          </button>
        ) : null}
      </div>
    </form>
  );
}

// Formulário de confirmação de contratação / equipe. Mesma ideia: sem wrapper de tabela fixo.
export function DefinirEquipeForm({ candidato, gerentes, vagas = [], unidades, unidadeSugeridaId, gerenteSugeridoId, onCancel }) {
  return (
    <form method="POST" action={`/api/candidatos/${candidato.id}/definir-equipe`} style={{ padding: '14px 16px' }}>
      <GestorVagaFields
        gerentes={gerentes}
        vagas={vagas}
        gerenteInicial={gerenteSugeridoId && gerentes.some((g) => g.id === gerenteSugeridoId) ? gerenteSugeridoId : ''}
        vagaInicial={candidato.vaga_id}
        labelGestor="Contratado para a equipe de"
      />
      <div className="field-row">
        <div className="field">
          <label>Unidade</label>
          <select name="unidade_id" defaultValue={unidadeSugeridaId || ''}>
            <option value="">Toda a operação</option>
            {unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary btn-sm" type="submit">
          Salvar equipe
        </button>
        {onCancel ? (
          <button className="btn btn-ghost btn-sm" type="button" onClick={onCancel}>
            Cancelar
          </button>
        ) : null}
      </div>
    </form>
  );
}
