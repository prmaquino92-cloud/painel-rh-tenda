import { fmtData, STATUS_PESSOA } from '../lib/domain';

function Tile({ label, value }) {
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className="value num">{value}</div>
    </div>
  );
}

// Todos os contratados, um cartão por equipe (gestor direto na Hierarquia), com quem está ativo
// e quem foi desligado.
export default function ContratadosPorEquipe({ resultado }) {
  const { equipes } = resultado;
  return (
    <>
      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        <Tile label="Contratados (total)" value={resultado.total} />
        <Tile label="Ativos hoje" value={resultado.ativos} />
        <Tile label="Desligados" value={resultado.desligados} />
      </div>
      {equipes.length === 0 ? (
        <div className="card card-pad empty">Nenhum contratado registrado ainda.</div>
      ) : (
        equipes.map((e) => (
          <div className="card" key={e.gestorId || 'sem-equipe'} style={{ marginBottom: 16 }}>
            <div className="card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8, paddingBottom: 0 }}>
              <strong>
                {/* Equipe de gestor desligado aparece como desativada, sem o nome do gestor. */}
                {e.gestorDesligado ? (
                  <>
                    EQUIPE DESATIVADA
                    <span style={{ fontWeight: 400, color: 'var(--ink-soft)' }}> · GESTOR INATIVO</span>
                  </>
                ) : e.gestorNome ? (
                  `Equipe ${e.gestorNome}`
                ) : (
                  'Sem equipe definida'
                )}
              </strong>
              <span className="num" style={{ fontSize: 12.6, color: 'var(--ink-soft)' }}>
                {e.ativos} ativo{e.ativos === 1 ? '' : 's'} · {e.desligados} desligado{e.desligados === 1 ? '' : 's'}
              </span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Pessoa</th>
                    <th>Situação</th>
                    <th>Contratado em</th>
                    <th>Desligado em</th>
                  </tr>
                </thead>
                <tbody>
                  {e.pessoas.map((p) => {
                    const st = STATUS_PESSOA[p.status] || { label: p.status, cls: '' };
                    return (
                      <tr key={p.id}>
                        <td className="row-title">{p.nome}</td>
                        <td>
                          <span className={`pill ${st.cls}`}>{st.label}</span>
                        </td>
                        <td className="row-sub">{fmtData(p.dataContratacao)}</td>
                        <td className="row-sub">{p.dataDesligamento ? fmtData(p.dataDesligamento) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
    </>
  );
}
