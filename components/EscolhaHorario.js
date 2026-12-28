import { useState } from 'react';
import { DIA_SEMANA_LABEL } from '../lib/domain';

// Escolha de dia e horário das páginas públicas (candidatura e remarcação): os dias aparecem
// como botões e os horários são só os do dia aberto, pra lista não ficar longa no celular.
export default function EscolhaHorario({ dias, slotIso, slotHora, onEscolher }) {
  const temVaga = (dia) => dia.horarios.some((h) => h.disponivel);
  const [diaIso, setDiaIso] = useState(slotIso || (dias.find(temVaga) || dias[0]).iso);
  const dia = dias.find((d) => d.iso === diaIso) || dias[0];

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>Escolha o dia</div>
      <div className="slot-grid" style={{ marginBottom: 16 }}>
        {dias.map((d) => (
          <button
            key={d.iso}
            type="button"
            aria-pressed={d.iso === dia.iso}
            className={d.iso === dia.iso ? 'slot selected' : temVaga(d) ? 'slot' : 'slot taken'}
            disabled={!temVaga(d)}
            onClick={() => setDiaIso(d.iso)}
          >
            {DIA_SEMANA_LABEL[d.weekday]}, {d.label}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>
        Horários de {DIA_SEMANA_LABEL[dia.weekday].toLowerCase()}, {dia.label}
      </div>
      <div className="slot-grid">
        {dia.horarios.map((h) => {
          const selecionado = slotIso === dia.iso && slotHora === h.hora;
          return (
            <button
              key={h.hora}
              type="button"
              aria-pressed={selecionado}
              className={!h.disponivel ? 'slot taken' : selecionado ? 'slot selected' : 'slot'}
              disabled={!h.disponivel}
              onClick={() => onEscolher(dia, h)}
            >
              {h.hora}
            </button>
          );
        })}
      </div>
    </div>
  );
}
