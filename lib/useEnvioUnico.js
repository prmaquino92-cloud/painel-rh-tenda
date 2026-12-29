import { useEffect, useRef, useState } from 'react';

// Trava um <form method="POST"> comum depois do primeiro envio: cliques repetidos enquanto a
// página ainda não mudou não disparam outro POST (era o que criava 2ª entrevista repetida).
export function useEnvioUnico() {
  const enviado = useRef(false);
  const [enviando, setEnviando] = useState(false);

  // Se a pessoa voltar com o botão "voltar", o navegador pode restaurar a página congelada
  // como estava, com o botão travado — destrava nesse caso.
  useEffect(() => {
    const destravar = (e) => {
      if (!e.persisted) return;
      enviado.current = false;
      setEnviando(false);
    };
    window.addEventListener('pageshow', destravar);
    return () => window.removeEventListener('pageshow', destravar);
  }, []);

  const onSubmit = (e) => {
    if (enviado.current) {
      e.preventDefault();
      return;
    }
    enviado.current = true;
    setEnviando(true);
  };

  return { enviando, onSubmit };
}
