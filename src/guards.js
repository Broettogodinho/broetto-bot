// Proteções de grupo (antilink, antifake, mute, captcha...) e eventos de entrada/saída/apagar/editar
import { getContentType, normalizeMessageContent } from 'baileys'
import { data, group, membro, botCfg, save } from './db.js'
import { electedBot } from './sessions.js'
import { tag, num, norm, sameUser, findParticipant, phoneOf, pick } from './lib/utils.js'
import { PALAVROES } from './lib/content.js'
import { temGiria } from './lib/aprender.js'
import config from '../config.js'

export const TIPOS_ANTI = {
  audio: ['audioMessage'], imagem: ['imageMessage'], video: ['videoMessage'], doc: ['documentMessage', 'documentWithCaptionMessage'],
  figurinha: ['stickerMessage'], contato: ['contactMessage', 'contactsArrayMessage'], localizacao: ['locationMessage', 'liveLocationMessage'],
  enquete: ['pollCreationMessage', 'pollCreationMessageV2', 'pollCreationMessageV3'], trava: [], gif: [], botao: ['buttonsMessage', 'listMessage', 'templateMessage', 'interactiveMessage'],
}

// xingamentos que contam para /loveadm e /lovebot
const OFENSAS = ['burro', 'burra', 'idiota', 'imbecil', 'otario', 'otaria', 'babaca', 'escroto', 'escrota', 'lixo', 'inutil', 'nojento', 'nojenta',
  'corno', 'corna', 'chato', 'chata', 'feio', 'feia', 'merda', 'bosta', 'cuzao', 'arrombado', 'arrombada', 'fdp', 'vsf', 'vtnc', 'tnc',
  'desgracado', 'desgracada', 'vagabundo', 'vagabunda', 'palhaco', 'ridiculo', 'ridicula', 'trouxa', 'lerdo', 'lerda', 'mongol',
  'filho da puta', 'vai se foder', 'vai se fuder', 'vai tomar no cu', 'toma no cu', 'cala a boca', 'pau no cu', 'puta', 'porra', 'caralho']
export function temOfensa(texto) {
  const t = ` ${norm(texto).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ')} `
  return OFENSAS.some((o) => t.includes(` ${o} `) || (!o.includes(' ') && t.includes(` ${o}s `)))
}

// Ofensa de verdade (chamar alguém de algo), sem contar palavrão solto ("porra", "caralho", "merda"...)
const SO_PALAVRAO = new Set(['merda', 'bosta', 'porra', 'caralho', 'puta'])
const OFENSAS_REAIS = OFENSAS.filter((o) => !SO_PALAVRAO.has(o))
export function temOfensaReal(texto, g) {
  const t = ` ${norm(texto).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ')} `
  return OFENSAS_REAIS.some((o) => t.includes(` ${o} `) || (!o.includes(' ') && t.includes(` ${o}s `))) || temGiria(t, g)
}
// chamaram o bot pelo nome? ("bot", "broetto", "robô"...)
export const RE_NOME_BOT = /(^|[^a-z])(bot|botzinho|broetto|broettobot|robo|robozinho|robot)([^a-z]|$)/
export const chamouBot = (texto) => RE_NOME_BOT.test(norm(texto || ''))

// /antibot: memória das últimas mensagens de comando (para detectar quem responde comandos dos outros na hora)
const ultimosComandos = new Map() // id da msg -> { t, autor }
const suspeitas = new Map() // jid|autor -> nº de vezes

const RE_LINK = /((https?:\/\/|www\.)[^\s]+|chat\.whatsapp\.com\/[^\s]+|\b[a-z0-9-]{2,}\.(com|net|org|br|io|me|ly|gg|tv|xyz|app|site|link|info|online)(\/[^\s]*)?)/gi

// avisa (no máximo 1x por hora por grupo) que uma proteção está ligada mas o bot não é admin
const avisoAdmin = new Map()
export function precisoAdmin(ctx, acao) {
  const k = ctx.jid + acao
  if (Date.now() - (avisoAdmin.get(k) || 0) < 3600e3) return
  avisoAdmin.set(k, Date.now())
  return ctx.send(`⚠️ Tem proteção ligada aqui, mas não consigo *${acao}* porque *não sou admin*.\nUm admin me promove? (ou desligue a proteção em /grupoinfo)`).catch(() => {})
}

/** devolve true se a mensagem foi barrada */
export async function guard(ctx) {
  const { g, bot, m, jid, sender, senderAlt, type, body, isBotAdmin } = ctx
  const apagar = () => (isBotAdmin ? bot.sock.sendMessage(jid, { delete: m.key }).catch(() => {}) : precisoAdmin(ctx, 'apagar mensagens'))
  const remover = () => (isBotAdmin ? bot.sock.groupParticipantsUpdate(jid, [sender], 'remove').catch(() => {}) : precisoAdmin(ctx, 'remover pessoas'))

  // captcha pendente
  const capKey = [...bot.captcha.keys()].find((k) => k.startsWith(jid + '|') && [sender, senderAlt].some((s) => sameUser(k.split('|')[1], s)))
  if (capKey) {
    const cap = bot.captcha.get(capKey)
    if (body.trim().toUpperCase() === cap.code) {
      clearTimeout(cap.timer)
      bot.captcha.delete(capKey)
      await ctx.send(`✅ ${tag(sender)} verificado! Seja bem-vindo(a) 🎉`, [sender])
    } else await apagar()
    return true
  }

  if (g.mutados.some((x) => sameUser(x, sender))) { await apagar(); return true }

  // anti-bot: remove outros bots do grupo
  if (g.antibot) {
    if (/^[/!.#]\w/.test(body)) {
      ultimosComandos.set(m.key.id, { t: Date.now(), autor: sender })
      if (ultimosComandos.size > 500) ultimosComandos.delete(ultimosComandos.keys().next().value)
    }
    const TIPOS_BOT = ['buttonsMessage', 'listMessage', 'templateMessage', 'interactiveMessage', 'buttonsResponseMessage']
    let motivo = null
    if (TIPOS_BOT.includes(type)) motivo = 'mandou mensagem com botões/lista (coisa de bot)'
    else if (/^BAE5[0-9A-F]{12}$/.test(m.key.id || '')) motivo = 'usa biblioteca de bot'
    else if (ctx.quoted) {
      const cmd = ultimosComandos.get(ctx.quoted.key.id)
      if (cmd && !sameUser(cmd.autor, sender) && Date.now() - cmd.t < 3000) {
        const k = jid + '|' + sender
        const n = (suspeitas.get(k) || 0) + 1
        suspeitas.set(k, n)
        if (n >= 2) { motivo = 'responde comandos dos outros na hora (coisa de bot)'; suspeitas.delete(k) }
      }
    }
    if (motivo) {
      await apagar()
      await ctx.send(`🤖🚫 *Anti-bot:* ${tag(sender)} parece ser outro bot (${motivo}). Removendo.`, [sender])
      await remover()
      return true
    }
  }

  // com /rage ligado, falar com o bot (marcar, responder ou chamar de bot/broetto/robô) é zoeira liberada:
  // pode xingar o bot à vontade, sem advertência e sem apagar (vale pro /lovebot, /advbot e anti-palavrão)
  const falaComBot = ctx.mentions.some((x) => bot.ids().some((i) => sameUser(i, x))) || !!ctx.quoted?.key?.fromMe || chamouBot(body)
  const zoeiraComBot = !!g.rage && !!body && falaComBot

  // amor aos admins e ao bot: xingou → apaga + advertência
  if ((g.loveadm || g.lovebot) && body && temOfensa(body)) {
    const alvos = [...ctx.mentions, ctx.quoted?.sender].filter(Boolean)
    const ehBot = (x) => bot.ids().some((i) => sameUser(i, x))
    const t = ` ${norm(body)} `
    const xingouBot = g.lovebot && !g.rage && (alvos.some(ehBot) || !!ctx.quoted?.key?.fromMe || / (bot|robo|broetto) /.test(t))
    const xingouAdm = g.loveadm && !xingouBot && !(g.rage && falaComBot && !alvos.some((x) => !ehBot(x))) && (alvos.some((x) => !ehBot(x) && findParticipant(ctx.meta, [x])?.admin) || / (adm|adms|admin|admins|administrador|administradores) /.test(t))
    if (xingouBot || xingouAdm) {
      await apagar()
      await advertir(ctx, sender, xingouBot ? '🤖 xingou o bot. Aqui a gente ama o bot! 💖' : '🛡️ xingou um admin. Aqui a gente ama os ADMs! 💖')
      return true
    }
  }

  // ofendeu o bot (marcou, respondeu ou chamou de bot/broetto/robô) → advertência
  // Vale sempre, menos com /rage ligado (lá xingar o bot faz parte da zoeira). Palavrão solto não conta.
  // só com /lovebot ligado (pega também as gírias de xingamento que o grupo ensinou)
  if (g.lovebot && !g.rage && body && !body.startsWith('/')) {
    if (falaComBot && temOfensaReal(body, g)) {
      await advertir(ctx, sender, '🤖 ofendeu o bot')
      return true
    }
  }

  // anti-link
  if (g.antilink !== 'off' && body) {
    const links = body.match(RE_LINK) || []
    const ruins = links.filter((l) => {
      const grupoWa = /chat\.whatsapp\.com/i.test(l)
      if (g.antilink === 'on') return grupoWa
      return grupoWa || !g.permlink.some((p) => l.toLowerCase().includes(p.toLowerCase()))
    })
    if (ruins.length) {
      await apagar()
      if (g.antilink === 'ban') { await ctx.send(`🔗 ${tag(sender)} mandou link e foi removido.`, [sender]); await remover() }
      else await ctx.send(`🔗 ${tag(sender)}, links não são permitidos aqui.`, [sender])
      return true
    }
  }

  // tipos de mensagem bloqueados
  for (const [nome, tipos] of Object.entries(TIPOS_ANTI)) {
    if (!g.anti[nome]) continue
    const bate =
      tipos.includes(type) ||
      (nome === 'gif' && type === 'videoMessage' && ctx.content.gifPlayback) ||
      (nome === 'trava' && (body.length > 4000 || (body.match(/[̀-ͯ​-‏‪-‮⁠-⁯]/g) || []).length > 300))
    if (bate) {
      await apagar()
      if (nome === 'trava') { await ctx.send(`🧨 Trava detectada de ${tag(sender)}. Removendo.`, [sender]); await remover() }
      return true
    }
  }

  // palavrões (xingar o bot no modo rage não conta)
  if (g.antipalavra && body && !zoeiraComBot) {
    const t = ` ${norm(body).replace(/[^a-z0-9\s-]/g, ' ')} `
    const lista = [...PALAVROES, ...g.palavras].map(norm)
    if (lista.some((p) => t.includes(` ${p} `))) {
      await apagar()
      await ctx.send(`🤐 ${tag(sender)}, olha a boca!`, [sender])
      return true
    }
  } else if (g.palavras.length && body && !zoeiraComBot) {
    const t = ` ${norm(body).replace(/[^a-z0-9\s-]/g, ' ')} `
    if (g.palavras.map(norm).some((p) => t.includes(` ${p} `))) { await apagar(); return true }
  }

  // flood
  if (g.antiflood) {
    const k = jid + '|' + sender
    const arr = (bot.flood.get(k) || []).filter((t) => Date.now() - t < 8000)
    arr.push(Date.now())
    bot.flood.set(k, arr)
    if (arr.length > 6) {
      bot.flood.set(k, [])
      await advertir(ctx, sender, 'flood')
      return true
    }
  }
  return false
}

export async function advertir(ctx, alvo, motivo = '') {
  const { g, bot, jid } = ctx
  const mb = membro(g, alvo)
  mb.adv++
  save()
  if (mb.adv >= g.maxadv) {
    mb.adv = 0
    save()
    await ctx.send(`⛔ ${tag(alvo)} chegou a ${g.maxadv} advertências e foi removido do grupo.${motivo ? `\nÚltimo motivo: ${motivo}` : ''}\n(As advertências dele foram zeradas.)`, [alvo])
    if (ctx.isBotAdmin) await bot.sock.groupParticipantsUpdate(jid, [alvo], 'remove').catch(() => {})
    else await precisoAdmin(ctx, 'remover pessoas')
  } else {
    const faltam = g.maxadv - mb.adv
    await ctx.send(
      `⚠️ ${tag(alvo)} recebeu uma advertência (${mb.adv}/${g.maxadv})${motivo ? `\nMotivo: ${motivo}` : ''}\n\n` +
        `📌 *Como funciona:* com ${g.maxadv} advertências a pessoa é *removida do grupo* automaticamente.${g.zerarAdvDiario !== false ? ' Elas zeram todo dia à meia-noite.' : ''}\n` +
        `${faltam === 1 ? '🚨 *Mais uma e você sai!*' : `Faltam ${faltam} pra remoção.`}\n` +
        `Só um admin tira advertência (/rmadv ou /zeraradv). Veja as suas com /advs`,
      [alvo],
    )
  }
}

// ---------------- entrou / saiu ----------------
export async function onParticipants(bot, ev) {
  const jid = ev.id
  const eleito = await electedBot(jid, bot).catch(() => bot)
  if (eleito !== bot) return
  const g = group(jid)
  let meta = null
  try { meta = await bot.getMeta(jid) } catch {}
  const botAdmin = !!findParticipant(meta, bot.ids())?.admin
  const sock = bot.sock
  const fakeCtx = { jid, send: (text) => sock.sendMessage(jid, { text }) }
  const remove = (id) => (botAdmin ? sock.groupParticipantsUpdate(jid, [id], 'remove').catch(() => {}) : precisoAdmin(fakeCtx, 'remover pessoas'))

  for (const p of ev.participants) {
    const id = typeof p === 'string' ? p : p.id || p.phoneNumber
    const tel = phoneOf(p) || phoneOf(findParticipant(meta, [id]))
    const ehBot = bot.ids().some((i) => sameUser(i, id))

    if (ev.action === 'add') {
      if (ehBot) {
        g.ativado = false
        save()
        await sock.sendMessage(jid, { text: `🤖 Oi, pessoal! Eu sou o *${config.nomeBot}*.\n\n🔒 Ainda estou *desativado* aqui. Pra me ligar, um admin manda:\n*/ativarbot @${bot.numero}* (marcando o bot)` })
        continue
      }
      if (!g.bot || !g.ativado) continue
      if (g.listanegra.some((x) => sameUser(x, id) || (tel && num(x) === tel))) {
        await sock.sendMessage(jid, { text: `🚫 ${tag(id)} está na lista negra.`, mentions: [id] })
        await remove(id)
        continue
      }
      if (g.antifake && tel && !g.permddi.some((d) => tel.startsWith(d))) {
        await sock.sendMessage(jid, { text: `🌍 ${tag(id)} removido: número de fora (+${tel.slice(0, 3)}...).`, mentions: [id] })
        await remove(id)
        continue
      }
      if (g.captcha) {
        const code = Array.from({ length: 4 }, () => pick('ABCDEFGHJKLMNPQRSTUVWXYZ'.split(''))).join('')
        const key = jid + '|' + id
        const timer = setTimeout(async () => {
          if (!bot.captcha.has(key)) return
          bot.captcha.delete(key)
          await sock.sendMessage(jid, { text: `⌛ ${tag(id)} não fez o captcha e foi removido.`, mentions: [id] }).catch(() => {})
          await remove(id)
        }, 3 * 60e3)
        bot.captcha.set(key, { code, timer })
        await sock.sendMessage(jid, { text: `🔐 ${tag(id)}, digite o código *${code}* em até 3 minutos pra provar que não é robô.`, mentions: [id] })
      }
      if (g.bemvindo.on) {
        const texto = (g.bemvindo.texto || '👋 Bem-vindo(a), {membro}, ao *{grupo}*!\nLeia as regras com /regras')
          .replaceAll('{membro}', tag(id)).replaceAll('{grupo}', meta?.subject || 'grupo').replaceAll('{desc}', meta?.desc || '')
        await sock.sendMessage(jid, { text: texto, mentions: [id] })
      }
    }

    if (ehBot && ev.action === 'promote') {
      await sock.sendMessage(jid, { text: '🛡️ Valeu pelo admin! Agora a moderação está liberada. Veja */menu admin*' })
      continue
    }
    if (ehBot && ev.action === 'demote') {
      const ligadas = [g.antilink !== 'off' && 'anti-link', g.antifake && 'anti-fake', g.captcha && 'captcha', g.mutados.length && 'mute', g.antipalavra && 'anti-palavrão', g.antiflood && 'anti-flood', Object.values(g.anti).some(Boolean) && '/anti'].filter(Boolean)
      await sock.sendMessage(jid, { text: `😢 Perdi o admin.${ligadas.length ? `\nEssas proteções vão parar de funcionar: ${ligadas.join(', ')}.` : ''}\nComandos normais continuam funcionando.` })
      continue
    }
    if (ev.action === 'remove' && g.saida.on && !ehBot && g.bot && g.ativado) {
      const texto = (g.saida.texto || '👋 {membro} saiu do grupo. Vai tarde!').replaceAll('{membro}', tag(id)).replaceAll('{grupo}', meta?.subject || 'grupo')
      await sock.sendMessage(jid, { text: texto, mentions: [id] })
    }
  }
}

// ---------------- anti-apagar / anti-editar ----------------
const textoDe = (message) => {
  const msg = normalizeMessageContent(message) || {}
  const t = getContentType(msg)
  return msg.conversation || msg[t]?.text || msg[t]?.caption || `[${(t || 'mensagem').replace('Message', '')}]`
}

export async function onDeleteOrEdit(bot, m, pm) {
  if (!pm || m.key.fromMe) return
  const REVOKE = 0, EDIT = 14
  if (pm.type !== REVOKE && pm.type !== EDIT) return
  const jid = m.key.remoteJid
  const isGroup = jid.endsWith('@g.us')
  let destino = null
  if (isGroup) {
    const g = data.groups[jid]
    if (!g?.bot || !g.ativado) return
    if ((await electedBot(jid, bot).catch(() => bot)) !== bot) return
    if (pm.type === REVOKE && g.antiapagar) destino = jid
    if (pm.type === EDIT && g.antieditar) destino = jid
  } else {
    const cfg = botCfg(bot.numero)
    if ((pm.type === REVOKE && cfg.antiapagar) || (pm.type === EDIT && cfg.antieditar)) destino = bot.meId()
  }
  if (!destino) return
  const quem = isGroup ? m.key.participant : jid
  const onde = isGroup ? '' : ` (conversa com ${m.pushName || num(jid)})`
  const orig = bot.cache.get(pm.key?.id)

  if (pm.type === REVOKE) {
    if (!orig) return
    await bot.sock.sendMessage(destino, { text: `🗑️ ${tag(quem)} apagou uma mensagem${onde}:`, mentions: [quem] })
    await bot.sock.sendMessage(destino, { forward: orig }).catch(() => bot.sock.sendMessage(destino, { text: textoDe(orig.message) }))
  } else {
    const antes = orig ? textoDe(orig.message) : '(não guardei a original)'
    const depois = textoDe(pm.editedMessage)
    await bot.sock.sendMessage(destino, { text: `✏️ ${tag(quem)} editou uma mensagem${onde}\n\n*Antes:* ${antes}\n*Depois:* ${depois}`, mentions: [quem] })
    if (orig) orig.message = pm.editedMessage
  }
}
