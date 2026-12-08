// ⚙️ Configurações do bot — edite à vontade
export default {
  nomeBot: 'BROETTO-BOT',
  emoji: '🤖',
  site: '', // ex.: 'meubot.com' (aparece no menu se preencher)

  // Número do bot principal (só dígitos, com DDI). Também dá para passar na linha de comando:
  //   node src/index.js 5511999999999
  numeroPrincipal: process.env.BOT_NUMERO || '',

  // Donos: podem usar tudo, em qualquer grupo
  donos: (process.env.BOT_DONOS || '').split(',').filter(Boolean), // ex.: ['5511999999999']

  prefixos: ['/', '!', '.'],
  timezone: 'America/Sao_Paulo',

  // Figurinhas
  pacotePadrao: 'BROETTO-BOT',
  autorPadrao: '@broettobot',

  // Números reserva do próprio BROETTO-BOT (opcional). Cada um pede seu código no primeiro start.
  // Se vários estiverem no mesmo grupo, só um responde (/botprincipal escolhe qual).
  numerosExtras: (process.env.BOT_EXTRAS || '').split(',').filter(Boolean),

  // /criarbot — "quer um bot só seu?" (venda da solução)
  contato: {
    whatsapp: '', // vazio = usa o próprio número do bot (o pedido chega no WhatsApp do bot)
    instagram: '@broettobot',
    email: '',
    texto: 'Bot personalizado com o nome, a foto e os comandos do seu grupo, da sua loja ou da sua comunidade.',
  },

  // /premium e /apoiar
  pix: { chave: 'sua-chave-pix-aqui', nome: 'Seu Nome', valorPremium: 10 },

  // /emojimix usa a API do Tenor (Google). Crie uma chave grátis no Google Cloud
  // (Tenor API) e cole aqui. Sem chave, o comando avisa que está desligado.
  tenorKey: process.env.TENOR_KEY || '',

  // GIFs das interações (/beijar, /abracar...). Opcional: links .mp4 ou .gif por interação.
  // ex.: gifs: { beijar: ['https://.../beijo1.mp4'] }
  gifs: {},

  // /agenda: onde costuma passar cada campeonato (direitos mudam — confira e edite à vontade)
  canais: {
    brasileirao: 'Globo, SporTV, Premiere, Record e CazéTV',
    copadobrasil: 'Globo, SporTV e Premiere',
    libertadores: 'Globo, ESPN e Paramount+',
    sulamericana: '',
    serieb: '',
    champions: '',
    premier: '',
    laliga: '',
    italiano: '',
    bundesliga: '',
    frances: '',
    paulistao: '',
    carioca: '',
  },

  // Limites
  maxVideoSeg: 30,
  maxDownloadMB: 60,
}
