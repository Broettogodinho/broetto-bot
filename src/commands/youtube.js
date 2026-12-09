// Avisos de vídeo novo no YouTube (RSS público do canal, sem chave de API)
// Para adicionar outro canal: coloque aqui e crie o comando no fim do arquivo.
import { data, save } from '../db.js'
import { sessions } from '../sessions.js'
import { fetchBuffer, norm } from '../lib/utils.js'

export const CANAIS_YT = {
  tnt: { nome: 'TNT Sports Brasil', id: 'UCs-6sCz2LJm1PrWQN4ErsPw', emoji: '🏆' },
  desola: { nome: 'De Sola', id: 'UCzRvM45jcCvVFsxhbvSHp-Q', emoji: '😂' },
}

const desfaz = (s = '') => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim()

export function parseFeed(xml) {
  const itens = []
  for (const [, e] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]
    if (!id) continue
    const titulo = desfaz(e.match(/<title>([\s\S]*?)<\/title>/)?.[1])
    const pub = Date.parse(e.match(/<published>([^<]+)<\/published>/)?.[1] || '') || 0
    const link = e.match(/<link[^>]+href="([^"]+)"/)?.[1] || `https://youtu.be/${id}`
    itens.push({ id, titulo, pub, short: link.includes('/shorts/') })
  }
  return itens.sort((a, b) => b.pub - a.pub)
}

export async function videos(canal) {
  const xml = (await fetchBuffer(`https://www.youtube.com/feeds/videos.xml?channel_id=${CANAIS_YT[canal].id}`)).toString('utf8')
  return parseFeed(xml)
}

const link = (v) => (v.short ? `https://youtube.com/shorts/${v.id}` : `https://youtu.be/${v.id}`)
const textoVideo = (canal, v) => {
  const c = CANAIS_YT[canal]
  return `📺 *Vídeo novo no ${c.nome}!* ${c.emoji}\n\n🎬 ${v.titulo}\n🔗 ${link(v)}`
}

// Guarda os vídeos já vistos para não avisar de novo
function memoria(canal) {
  data.ytVistos ??= {}
  return (data.ytVistos[canal] ??= { ids: [], ultimoPub: 0, iniciado: false })
}

function registrar(canal, lista) {
  const m = memoria(canal)
  m.ids = [...new Set([...lista.map((v) => v.id), ...m.ids])].slice(0, 60)
  m.ultimoPub = Math.max(m.ultimoPub, ...lista.map((v) => v.pub), 0)
  m.iniciado = true
  save()
}

// Chamado pelo agendador a cada ~5 min. Um download por canal, serve todos os grupos.
let rodando = false
const ultimoErro = {}
export async function checarYouTube() {
  if (rodando) return
  rodando = true
  try {
    for (const canal of Object.keys(CANAIS_YT)) {
      const grupos = Object.entries(data.groups || {}).filter(([, g]) => g.avisosYT?.[canal] && g.bot && g.ativado !== false)
      if (!grupos.length) continue
      let lista
      try { lista = await videos(canal) } catch (e) { if (Date.now() - (ultimoErro[canal] || 0) > 3600e3) { ultimoErro[canal] = Date.now(); console.error('youtube', canal, e.message, '(próximo aviso em 1h)') } continue }
      if (!lista.length) continue
      const m = memoria(canal)
      if (!m.iniciado) { registrar(canal, lista); continue } // 1ª vez: só anota, não avisa vídeos antigos
      // novo = id nunca visto e publicado depois do último (ou nas últimas 6h, caso o relógio do feed varie)
      const novos = lista.filter((v) => !m.ids.includes(v.id) && (v.pub > m.ultimoPub || Date.now() - v.pub < 6 * 3600e3))
      registrar(canal, lista)
      for (const v of novos.slice(0, 3).reverse()) {
        for (const [jid, g] of grupos) {
          const bot = sessions.get(g.ultimoBot)
          if (!bot?.ready) continue
          await bot.sock.sendMessage(jid, { text: textoVideo(canal, v) }).catch((e) => console.error('aviso yt', jid, e.message))
          await new Promise((r) => setTimeout(r, 1500))
        }
      }
    }
  } finally { rodando = false }
}

function cmdAviso(canal, name, aliases) {
  const c = CANAIS_YT[canal]
  return {
    name, aliases, cat: 'utilidades', grupo: true, admin: true,
    uso: `${name} on|off|ultimo`,
    desc: `avisa no grupo quando sair vídeo novo no canal ${c.nome}`,
    run: async (ctx) => {
      const v = norm(ctx.args[0])
      ctx.g.avisosYT ??= {}
      const ligado = !!ctx.g.avisosYT[canal]
      if (['ultimo', 'ult', 'ver'].includes(v)) {
        try {
          const [ult] = await videos(canal)
          return ctx.reply(ult ? textoVideo(canal, ult).replace('Vídeo novo', 'Último vídeo') : 'Não achei vídeos agora.')
        } catch { return ctx.reply('⚠️ O YouTube não respondeu agora. Tenta de novo daqui a pouco.') }
      }
      if (!['on', 'off'].includes(v)) {
        return ctx.reply(`📺 *Aviso ${c.nome}*: ${ligado ? '✅ ligado' : '❌ desligado'}\n\n/${name} on — avisar vídeo novo\n/${name} off — parar de avisar\n/${name} ultimo — mostra o último vídeo`)
      }
      ctx.g.avisosYT[canal] = v === 'on'
      save()
      if (v === 'off') return ctx.reply(`🔕 Avisos do *${c.nome}* desligados.`)
      // anota o que já existe para o 1º aviso ser de um vídeo realmente novo
      if (!memoria(canal).iniciado) videos(canal).then((l) => registrar(canal, l)).catch(() => {})
      return ctx.reply(`🔔 Pronto! Toda vez que sair vídeo novo no canal *${c.nome}* eu aviso aqui. ${c.emoji}\n(confiro a cada 5 minutos)`)
    },
  }
}

export default [
  cmdAviso('tnt', 'avisotnt', ['tntsports', 'avisostnt']),
  cmdAviso('desola', 'avisodesola', ['desola', 'avisosdesola']),
]
