import { carregarUsuario } from '../../../lib/sessaoUsuario';
import { exchangeCodeForTokens, fetchUserEmail, saveTokens } from '../../../lib/google';
import { reenviarConvitesPendentes } from '../../../lib/conviteEntrevista';

export default async function handler(req, res) {
  const usuario = await carregarUsuario(req);
  if (!usuario || usuario.tipo !== 'admin') {
    res.writeHead(302, { Location: '/login' });
    res.end();
    return;
  }

  const { code, error } = req.query;
  if (error || !code) {
    res.writeHead(302, { Location: '/app/integracoes?erro=1' });
    res.end();
    return;
  }

  try {
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const redirectUri = `${proto}://${req.headers.host}/api/google/callback`;
    const tokens = await exchangeCodeForTokens(code, redirectUri);
    const email = await fetchUserEmail(tokens.access_token);

    await saveTokens({
      refresh_token: tokens.refresh_token,
      access_token: tokens.access_token,
      expires_in: tokens.expires_in,
      email,
    });

    // reconectou: manda agora os convites que falharam enquanto o Google estava desconectado
    let resumo = { enviados: 0, falhas: 0 };
    try {
      resumo = await reenviarConvitesPendentes(`${proto}://${req.headers.host}`);
    } catch (e) {
      console.error('Erro ao reenviar convites pendentes:', e.message);
    }
    res.writeHead(302, { Location: `/app/integracoes?conectado=1&reenviados=${resumo.enviados}&falhas=${resumo.falhas}` });
    res.end();
  } catch (e) {
    res.writeHead(302, { Location: '/app/integracoes?erro=1' });
    res.end();
  }
}
