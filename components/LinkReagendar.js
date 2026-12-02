import { useState } from 'react';
import { Icon } from './icons';

// Botão que copia o link de remarcação do candidato (/p/reagendar/[token]). É esse link que deve
// ir pro candidato quando ele pede pra trocar o horário — nunca o link de candidatura de novo,
// que criaria outro cadastro.
export default function LinkReagendar({ link, compacto }) {
  const [copiado, setCopiado] = useState(false);
  if (!link) return null;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      window.prompt('Copie o link de remarcação:', link);
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  return (
    <button
      type="button"
      className="btn btn-outline btn-sm"
      onClick={copiar}
      title={link}
      style={{ marginTop: compacto ? 4 : 0, display: 'inline-flex', alignItems: 'center', gap: 4 }}
    >
      {Icon.link({ className: 'ic' })}
      {copiado ? 'Link copiado!' : 'Copiar link de remarcação'}
    </button>
  );
}
