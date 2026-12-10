// Tarefas por horário: lembretes, mensagens agendadas, abrir/fechar grupo, aniversários
import { data, save } from './db.js'
import { sessions } from './sessions.js'
import { agora, tag } from './lib/utils.js'
import { textoAgenda } from './commands/futebol.js'
import { checarYouTube } from './commands/youtube.js'
import { checarAlertas } from './commands/alertas.js'

export function startScheduler() {
  setInterval(() => tick().catch((e) => console.error('agendador:', e.message)), 20e3)
  // vídeos novos no YouTube (TNT Sports / De Sola): a cada 5 min
  setTimeout(() => checarYouTube().catch(() => {}), 60e3)
  setInterval(() => checarYouTube().catch((e) => console.error('youtube:', e.message)), 5 * 60e3)
  // alertas de jogos ao vivo (/alerta): confere a cada 1 min
  setInterval(() => checarAlertas().catch((e) => console.error('alertas:', e.message)), 60e3)
}

async function tick() {
  const a = agora()
  const now = Date.now()

  for (const r of [...data.reminders]) {
    if (r.quando > now) continue
    const bot = sessions.get(r.bot)
    if (!bot?.ready) { if (now - r.quando > 86400e3) data.reminders = data.reminders.filter((x) => x !== r); continue }
    data.reminders = data.reminders.filter((x) => x !== r)
    save()
    const grupo = r.chat.endsWith('@g.us')
    await bot.sock.sendMessage(r.chat, { text: `⏰ *Lembrete*${grupo ? ' ' + tag(r.user) : ''}\n${r.texto || '(sem texto)'}`, mentions: [r.user] }).catch(() => {})
  }

  for (const [jid, g] of Object.entries(data.groups)) {
    const bot = sessions.get(g.ultimoBot)
    if (!bot?.ready || g.ativado === false) continue
    g._feito ??= {}
    const uma = (k, fn) => {
      const chave = a.chaveDia + ' ' + a.hm
      if (g._feito[k] === chave) return
      g._feito[k] = chave
      save()
      fn().catch((e) => console.error('agendado', k, e.message))
    }
    // horário do bot: liga e desliga sozinho todo dia (/horariobot)
    if (g.ligarbot === a.hm && !g.bot) uma('ligarbot', async () => {
      g.bot = true; save()
      await bot.sock.sendMessage(jid, { text: `🤖☀️ *Bot ligado!* Bora que eu tô on.${g.desligarbot ? `\nFico até as ${g.desligarbot}.` : ''}\n/menu pra ver tudo` })
    })
    if (g.desligarbot === a.hm && g.bot) uma('desligarbot', async () => {
      g.bot = false; save()
      await bot.sock.sendMessage(jid, { text: `😴 *Bot desligado.*${g.ligarbot ? ` Volto às ${g.ligarbot}.` : ''}\nAté lá não respondo comandos. Admin pode me ligar antes com /bot on.` })
    })
    // meia-noite: zera as advertências de todo mundo (desliga com /advdiaria off)
    // e desmuta todo mundo (desliga com /mutediario off)
    if (a.hm === '00:00') uma('meianoite', async () => {
      const com = g.zerarAdvDiario !== false ? Object.values(g.membros || {}).filter((m) => m.adv > 0) : []
      for (const m of com) m.adv = 0
      const mutados = g.desmutarDiario !== false ? g.mutados.length : 0
      if (mutados) g.mutados = []
      if (!com.length && !mutados) return
      save()
      const partes = [com.length && `zerei as advertências de ${com.length} pessoa(s)`, mutados && `desmutei ${mutados} pessoa(s)`].filter(Boolean)
      if (g.bot) await bot.sock.sendMessage(jid, { text: `🕛 *Meia-noite!* ${partes.join(' e ').replace(/^./, (c) => c.toUpperCase())}. Dia novo, ficha limpa 😇` })
    })
    if (!g.bot) continue
    if (g.abrirgp === a.hm) uma('abrir', async () => { await bot.sock.groupSettingUpdate(jid, 'not_announcement'); await bot.sock.sendMessage(jid, { text: '🔓 Grupo aberto! Bom dia 🌞' }) })
    if (g.fechargp === a.hm) uma('fechar', async () => { await bot.sock.groupSettingUpdate(jid, 'announcement'); await bot.sock.sendMessage(jid, { text: '🔒 Grupo fechado. Até amanhã 🌙' }) })
    if (g.agendaDiaria === a.hm) uma('agendaFut', async () => {
      const txt = await textoAgenda(0)
      await bot.sock.sendMessage(jid, { text: txt || '📅 Hoje não tem jogo das principais ligas. Dia de descanso 😴⚽' })
    })
    for (const ag of g.agendas || []) if (ag.hora === a.hm) uma('ag:' + ag.id, () => bot.sock.sendMessage(jid, { text: ag.texto }))
    if (a.hm === '09:00') {
      const hoje = Object.entries(g.nivers || {}).filter(([, d]) => d === a.data).map(([u]) => u)
      if (hoje.length) uma('niver', () => bot.sock.sendMessage(jid, { text: `🎂 *Feliz aniversário* ${hoje.map(tag).join(' ')}! 🎉🥳`, mentions: hoje }))
    }
  }
}
