import Head from 'next/head';

// Política de privacidade pública — exigida pelo Google para publicar o app OAuth
// (Google Agenda/Meet/Gmail) usado pelo painel.
export default function Privacidade() {
  return (
    <main style={{ maxWidth: 720, margin: '40px auto', padding: '0 20px', fontFamily: 'system-ui, sans-serif', lineHeight: 1.6, color: '#222' }}>
      <Head>
        <title>Política de privacidade · Painel RH Tenda Vendas</title>
      </Head>
      <h1 style={{ fontSize: 24 }}>Política de privacidade — Painel RH Tenda Vendas</h1>
      <p>
        O Painel RH Tenda Vendas é uma ferramenta interna de recrutamento. Ele guarda os dados que o próprio candidato informa no
        formulário de candidatura (nome, telefone, e-mail, cidade e respostas) e as informações das entrevistas, apenas para conduzir o
        processo seletivo.
      </p>
      <h2 style={{ fontSize: 18 }}>Uso da conta Google</h2>
      <p>
        O painel se conecta somente à conta Google do administrador do recrutamento, com a autorização dele, para: consultar horários
        ocupados na agenda, criar, alterar e cancelar eventos de entrevista (com link do Google Meet) e enviar e-mails do próprio
        processo seletivo. Nenhum dado da conta Google é vendido, compartilhado com terceiros ou usado para outra finalidade. A
        autorização pode ser revogada a qualquer momento em myaccount.google.com/permissions.
      </p>
      <h2 style={{ fontSize: 18 }}>Seus dados</h2>
      <p>
        Os dados ficam armazenados em banco de dados protegido e são acessados apenas pela equipe de recrutamento. Para pedir a
        correção ou exclusão dos seus dados, escreva para prmaquino92@gmail.com.
      </p>
    </main>
  );
}
