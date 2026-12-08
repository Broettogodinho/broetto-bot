// Comandos só do dono: o bot conversa com uma pessoa em nome do dono
import config from '../../config.js'
import { data, save } from '../db.js'
import { num, tag, bare, isPn } from '../lib/utils.js'

const JANELA = 24 * 3600e3 // por quanto tempo as respostas da pessoa são repassadas ao dono
const jidDeNumero = (s) => {
  const d = (s || '').replace(/\D/g, '')
  return d.length >= 10 && d.length <= 15 ? d + '@s.whatsapp.net' : null
}
export const donoJid = () => (config.donos[0] ? config.donos[0].replace(/\D/g, '') + '@s.whatsapp.net' : null)

/** guarda qual mensagem repassada corresponde a qual pessoa (para o dono responder com /r) */
export function registrarRepasse(msgId, pessoa) {
  data.repasses ??= {}
  data.repasses[msgId] = bare(pessoa)
  const ids = Object.keys(data.repasses)
  if (ids.length > 500) for (const id of ids.slice(0, ids.length - 500)) delete data.repasses[id]
  save()
}

async function enviarPara(ctx, destino, texto) {
  // encaminha mídia se o dono respondeu uma foto/áudio/vídeo/figurinha/documento
  const md = ctx.quoted ? ctx.media(['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage']) : null
  const encaminhar = md && md.msg === ctx.quoted
  if (!texto && !encaminhar) return ctx.reply('✍️ Escreva a mensagem depois do número (ou responda uma mídia).')
  if (encaminhar) await ctx.sock.sendMessage(destino, { forward: { key: ctx.quoted.key, message: ctx.quoted.message } })
  if (texto) await ctx.sock.sendMessage(destino, { text: texto })
  data.conversas ??= {}
  data.conversas[bare(destino)] = { ate: Date.now() + JANELA, bot: ctx.bot.numero }
  save()
  return ctx.reply(`✅ Enviado para ${tag(destino)}.\n💬 Se a pessoa responder nas próximas 24h, eu te repasso no privado.`, { mentions: [destino] })
}

export default [
  {
    name: 'enviar', aliases: ['msg', 'mandar', 'dm'], cat: 'info', dono: true, escondido: true,
    uso: 'enviar número|@ mensagem', desc: 'o bot manda mensagem no privado de alguém (só dono)',
    run: async (ctx) => {
      let destino = ctx.mentions[0] || jidDeNumero(ctx.args[0])
      const texto = (ctx.mentions[0] ? ctx.args.filter((a) => !a.startsWith('@')) : ctx.args.slice(1)).join(' ').trim()
      if (!destino) return ctx.reply('Use: */enviar 5511999999999 sua mensagem*\nou em grupo: */enviar @pessoa sua mensagem*\n📎 Responda uma foto/áudio com */enviar número* para encaminhar.')
      if (isPn(destino)) {
        const [r] = await ctx.sock.onWhatsApp(num(destino)).catch(() => [])
        if (r && !r.exists) return ctx.reply(`❌ O número +${num(destino)} não tem WhatsApp.`)
        if (r?.jid) destino = r.jid
      }
      return enviarPara(ctx, destino, texto)
    },
  },
  {
    name: 'r', aliases: ['resp', 'responder'], cat: 'info', dono: true, escondido: true,
    uso: 'r mensagem (respondendo o repasse)', desc: 'responde a pessoa cuja mensagem eu te repassei (só dono)',
    run: async (ctx) => {
      const pessoa = ctx.quoted && data.repasses?.[ctx.quoted.key.id]
      if (!pessoa) return ctx.reply('↩️ Responda (arraste para o lado) uma mensagem que eu te repassei e escreva */r sua resposta*.')
      return enviarPara(ctx, pessoa, ctx.text)
    },
  },
  {
    name: 'conversas', cat: 'info', dono: true, escondido: true, desc: 'conversas abertas pelo /enviar (só dono)',
    run: (ctx) => {
      const abertas = Object.entries(data.conversas || {}).filter(([, c]) => c.ate > Date.now())
      if (!abertas.length) return ctx.reply('Nenhuma conversa aberta. Use */enviar número mensagem*.')
      return ctx.reply(`💬 *Conversas abertas*\n\n${abertas.map(([p, c]) => `• +${num(p)} — repasso até ${new Date(c.ate).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}`).join('\n')}\n\nEncerrar: */encerrar número*`)
    },
  },
  {
    name: 'encerrar', cat: 'info', dono: true, escondido: true, uso: 'encerrar número', desc: 'para de repassar as respostas de alguém (só dono)',
    run: (ctx) => {
      const alvo = ctx.mentions[0] || jidDeNumero(ctx.args[0])
      if (!alvo || !data.conversas?.[bare(alvo)]) return ctx.reply('Use: */encerrar 5511999999999* (veja em /conversas)')
      delete data.conversas[bare(alvo)]
      save()
      return ctx.reply(`🔕 Parei de repassar as mensagens de +${num(alvo)}.`)
    },
  },
]
