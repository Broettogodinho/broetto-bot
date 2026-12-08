import config from '../../config.js'
import { save } from '../db.js'
import { sessions, botsNoGrupo } from '../sessions.js'
import { tag, num, norm, sameUser, dur } from '../lib/utils.js'

const inicio = Date.now()
const CATS = {
  figurinhas: '🖼️ *Figurinhas*', brincadeiras: '🎉 *Brincadeiras*', jogos: '🎮 *Jogos*', futebol: '⚽ *Futebol*', noticias: '📰 *Notícias*',
  utilidades: '🧰 *Utilidades*', admin: '🛡️ *Admins*', info: 'ℹ️ *Info*',
}
const MAIS_USADOS = [
  ['🖼️', 's', 'mande uma foto com /s na legenda e vira figurinha'],
  ['🔗', 's link', 'figurinha de vídeo do TikTok, Instagram, X…'],
  ['🎵', 'play nome da música', 'baixa a música do YouTube em áudio'],
  ['✍️', 'ttp seu texto', 'o texto vira figurinha'],
  ['💘', 'ship @pessoa @pessoa', 'quem combina com quem'],
  ['🎮', 'forca', 'jogo da forca no grupo'],
  ['🍾', 'vod', 'verdade ou desafio'],
  ['📅', 'agenda', 'agenda do dia: jogos, horários e onde passa'],
  ['⚽', 'jogos', 'jogos de hoje com placar ao vivo'],
  ['📰', 'noticias', 'principais notícias do momento'],
  ['📢', 'marcar seu aviso', 'marca todo mundo (só admins)'],
]

async function menu(ctx) {
  const { lista } = await import('./index.js')
  const p = ctx.prefixo
  const cat = norm(ctx.args[0])
  const alias = { figurinha: 'figurinhas', fig: 'figurinhas', brincadeira: 'brincadeiras', jogo: 'jogos', util: 'utilidades', utilidade: 'utilidades', adm: 'admin', admins: 'admin', fut: 'futebol', bola: 'futebol', noticia: 'noticias', news: 'noticias' }
  const c = alias[cat] || cat
  if (CATS[c]) {
    const cmds = lista.filter((x) => x.cat === c && !x.escondido)
    return ctx.reply(`${CATS[c]}\n\n${cmds.map((x) => `${p}${x.uso || x.name} — ${x.desc}`).join('\n')}`)
  }
  const site = config.site ? `\n📖 Todos os comandos: ${config.site}/comandos` : ''
  return ctx.reply(
    `${config.emoji} *${config.nomeBot}*\n\n*Os mais usados* 👇\n${MAIS_USADOS.map(([e, u, d]) => `${e} *${p}${u}* — ${d}`).join('\n')}\n\n` +
      `*Ver mais comandos* 👇\n🖼️ ${p}menu figurinhas\n🎉 ${p}menu brincadeiras\n🎮 ${p}menu jogos\n⚽ ${p}menu futebol\n📰 ${p}menu noticias\n🧰 ${p}menu utilidades\n🛡️ ${p}menu admin\nℹ️ ${p}menu info\n\n` +
      `🚀 *Quer um bot só seu?* Mande *${p}criarbot*${site}`
  )
}

const cmds = [
  { name: 'menu', aliases: ['help', 'ajuda', 'comandos', 'start'], cat: 'info', uso: 'menu [categoria]', desc: 'este menu', run: menu },
  {
    name: 'ping', cat: 'info', desc: 'vê se o bot está on',
    run: async (ctx) => {
      const t = Date.now()
      const r = await ctx.reply('🏓 pong!')
      return ctx.sock.sendMessage(ctx.jid, { text: `🏓 pong! ${Date.now() - t}ms · online há ${dur(Date.now() - inicio)}`, edit: r.key })
    },
  },
  {
    name: 'criarbot', aliases: ['meubot', 'contratar', 'conectar', 'alugar', 'vender'], cat: 'info', desc: 'tenha um bot só seu (personalizado)',
    run: (ctx) => {
      const c = config.contato
      return ctx.reply([
        `🚀 *Quer um bot igual ao ${config.nomeBot}, só seu?*`, '',
        c.texto, '',
        '✅ Nome, foto e menu com a sua cara', '✅ Comandos sob medida (respostas, catálogo, agendamentos…)', '✅ Moderação completa do grupo', '✅ A gente cuida do servidor pra você', '',
        '📞 *Fale com a gente:*',
        `💬 Chama aqui no privado: https://wa.me/${c.whatsapp || ctx.bot.numero}?text=${encodeURIComponent(`Oi! Quero um bot personalizado (vim pelo ${config.nomeBot})`)}`,
        c.instagram ? `📸 Instagram: ${c.instagram}` : '',
        c.email ? `✉️ ${c.email}` : '',
      ].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n').trim())
    },
  },
  {
    name: 'premium', cat: 'info', desc: 'Premium mensal (dá para fazer vaquinha)',
    run: (ctx) => ctx.reply(`⭐ *${config.nomeBot} Premium*\n\n• Prioridade nos comandos pesados\n• Suporte direto\n• Ajuda a manter o servidor no ar\n\n💰 R$ ${config.pix.valorPremium}/mês por grupo — dá pra fazer vaquinha: cada um manda */apoiar valor*`),
  },
  {
    name: 'apoiar', aliases: ['pix', 'doar', 'vaquinha'], cat: 'info', uso: 'apoiar valor', desc: 'ajuda na vaquinha com Pix (a partir de R$ 1)',
    run: (ctx) => {
      const v = parseFloat((ctx.args[0] || '').replace(',', '.'))
      if (!(v >= 1)) return ctx.reply('Use: /apoiar 5 (valor em reais, mínimo R$ 1)')
      return ctx.reply(`💚 Obrigado pelo apoio!\n\nValor: *R$ ${v.toFixed(2).replace('.', ',')}*\nChave Pix: *${config.pix.chave}*\nNome: ${config.pix.nome}\n\nDepois mande o comprovante pro dono 😉`)
    },
  },
  {
    name: 'bots', cat: 'info', grupo: true, desc: `quais números do ${config.nomeBot} estão no grupo`,
    run: async (ctx) => {
      const meta = await ctx.getMeta()
      const l = botsNoGrupo(meta)
      const princ = ctx.g.principal
      return ctx.reply(`🤖 *Bots neste grupo:* ${l.length}\n\n${l.map((b) => `• +${b.numero}${b.numero === princ ? ' ⭐ principal' : ''}${b === ctx.bot ? ' (respondendo)' : ''}`).join('\n')}`)
    },
  },
  {
    name: 'botprincipal', cat: 'info', grupo: true, admin: true, uso: 'botprincipal (respondendo o bot)', desc: 'escolhe qual número do bot responde no grupo',
    run: (ctx) => {
      const q = ctx.quoted?.sender
      const b = q && [...sessions.values()].find((s) => s.ids().some((i) => sameUser(i, q)))
      if (!b) return ctx.reply('Responda uma mensagem do bot que você quer como principal.')
      ctx.g.principal = b.numero
      save()
      return b.sock.sendMessage(ctx.jid, { text: `⭐ Agora eu (+${b.numero}) sou o bot principal deste grupo.` })
    },
  },
  {
    name: 'dono', aliases: ['owner', 'criador'], cat: 'info', desc: 'contato do dono',
    run: (ctx) => ctx.reply(config.contato.whatsapp ? `👑 Dono: https://wa.me/${config.contato.whatsapp}` : '👑 Contato não configurado.'),
  },
]

export default cmds
