// Mensagem de WhatsApp para confirmar a presença do candidato numa entrevista agendada.
// Usada pelo ícone do WhatsApp na Agenda de entrevistas. Sem dependências, pra poder ser
// testada direto no Node.
//
// - Videoconferência: manda o link do Google Meet.
// - Presencial: manda o endereço da unidade e o PRIMEIRO nome do gerente que vai entrevistar.
// - Em ambos, se houver, mantém o link pessoal de remarcação.

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

export function primeiroNome(nome) {
  return (nome || '').trim().split(/\s+/)[0] || '';
}

// "2026-12-03" + "15:30:00" -> "quarta-feira, 03/12, às 15h30"
export function descreverDataHora(data, hora) {
  let texto = '';
  if (data && /^\d{4}-\d{2}-\d{2}/.test(data)) {
    const [y, m, d] = data.slice(0, 10).split('-').map(Number);
    const dia = DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    texto = `${dia}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  }
  if (hora && /^\d{1,2}:\d{2}/.test(hora)) {
    const [h, min] = hora.split(':');
    const horaFmt = `${Number(h)}h${min === '00' ? '' : min}`;
    texto = texto ? `${texto}, às ${horaFmt}` : `às ${horaFmt}`;
  }
  return texto;
}

export function enderecoUnidade(unidade) {
  if (!unidade) return '';
  const cidade = unidade.cidade ? `${unidade.cidade}${unidade.estado ? `/${unidade.estado}` : ''}` : '';
  return [unidade.endereco || unidade.nome, cidade].filter(Boolean).join(', ');
}

export function telefoneWhatsapp(telefone) {
  const digitos = (telefone || '').replace(/\D/g, '');
  if (!digitos) return null;
  return digitos.startsWith('55') ? digitos : `55${digitos}`;
}

export function mensagemConfirmacao({ nomeCandidato, data, hora, presencial, meetLink, unidade, nomeGerente, linkReagendar }) {
  const nome = primeiroNome(nomeCandidato);
  const quando = descreverDataHora(data, hora);
  const linhas = [];

  linhas.push(`Olá${nome ? `, ${nome}` : ''}, tudo bem? Aqui é da Tenda Vendas!`);

  if (presencial) {
    linhas.push(`Passando para confirmar a sua entrevista presencial${quando ? ` na ${quando}` : ''}.`);
    const endereco = enderecoUnidade(unidade);
    const gerente = primeiroNome(nomeGerente);
    const detalhes = [];
    if (endereco) detalhes.push(`📍 Endereço: ${endereco}`);
    if (gerente) detalhes.push(`👤 Sua entrevista será com ${gerente}.`);
    if (detalhes.length) linhas.push(detalhes.join('\n'));
  } else {
    linhas.push(`Passando para confirmar a sua entrevista por videoconferência (Google Meet)${quando ? ` na ${quando}` : ''}.`);
    linhas.push(
      meetLink
        ? `É só entrar por este link no horário:\n${meetLink}`
        : 'O link da chamada eu te envio por aqui antes do horário.'
    );
  }

  linhas.push('Você confirma a sua presença? É só me responder por aqui.');

  if (linkReagendar) {
    linhas.push(`Se precisar trocar o horário, você pode remarcar por este link, sem preencher o cadastro de novo:\n${linkReagendar}`);
  }

  return linhas.join('\n\n');
}

export function linkWhatsappConfirmacao(telefone, dados) {
  const numero = telefoneWhatsapp(telefone);
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensagemConfirmacao(dados))}`;
}
