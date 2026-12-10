// Recebe cada mensagem, aplica as proteções e executa os comandos
import { getContentType, normalizeMessageContent, downloadMediaMessage, jidNormalizedUser } from 'baileys'
import config from '../config.js'
import { data, group, user, membro, save } from './db.js'
import { comandos } from './commands/index.js'
import { guard, onDeleteOrEdit, chamouBot } from './guards.js'
import { games } from './games.js'
import { electedBot } from './sessions.js'
import { pick, norm, num, tag, bare, sameUser, findParticipant, dur, isPn } from './lib/utils.js'
import { ROAST, RAGE, respostaRage, respostaCute, respostaNormal, respostaMidia, CUTE_PREFIXO } from './lib/content.js'
import { aprender, respostaAprendida, registrarFala } from './lib/aprender.js'
import { imageToWebp, videoToWebp, addExif } from './lib/media.js'
import { logger } from './bot.js'
import { donoJid, registrarRepasse } from './commands/dono.js'

const cooldown = new Map()

export async function handleMessage(bot, m) {
  if (!m.message || !m.key?.remoteJid) return
  const jid = m.key.remoteJid
  if (jid === 'status@broadcast' || jid.endsWith('@newsletter') || jid.endsWith('@broadcast')) return
  const msg = normalizeMessageContent(m.message)
  if (!msg) return
  const type = getContentType(msg)
  if (!type || type === 'senderKeyDistributionMessage' && Object.keys(msg).length === 1) return

  if (type === 'protocolMessage') return onDeleteOrEdit(bot, m, msg.protocolMessage)
  if (type !== 'reactionMessage') {
    bot.cache.set(m.key.id, m)
    if (bot.cache.size > 4000) bot.cache.delete(bot.cache.keys().next().value)
  } else return

  if (m.key.fromMe && bot.sent.has(m.key.id)) return
  const isGroup = jid.endsWith('@g.us')
  if (isGroup) {
    const eleito = await electedBot(jid, bot).catch(() => bot)
    if (eleito !== bot) return
  }

  const content = msg[type] || {}
  const body = (msg.conversation || content.text || content.caption || '').trim()
  const ci = content.contextInfo
  const sender = m.key.fromMe ? bot.meId() : jidNormalizedUser(isGroup ? m.key.participant || bot.meId() : jid)
  const senderAlt = m.key.participantAlt || m.key.remoteJidAlt || m.key.senderPn || null
  const senderPhone = isPn(sender) ? num(sender) : senderAlt && isPn(senderAlt) ? num(senderAlt) : null
  const g = isGroup ? group(jid) : null

  const quoted = ci?.quotedMessage
    ? {
        key: { remoteJid: jid, id: ci.stanzaId, participant: isGroup ? ci.participant : undefined, fromMe: bot.ids().some((i) => sameUser(i, ci.participant)) },
        message: normalizeMessageContent(ci.quotedMessage),
        sender: ci.participant || jid,
      }
    : null
  const mentions = ci?.mentionedJid || []

  let meta = null
  if (isGroup) meta = await bot.getMeta(jid).catch(() => null)
  const isDono = m.key.fromMe || (senderPhone && (config.donos.includes(senderPhone) || senderPhone === bot.numero))
  const isAdmin = isDono || !!findParticipant(meta, [sender, senderAlt])?.admin
  const isBotAdmin = !!findParticipant(meta, bot.ids())?.admin

  const ctx = {
    bot, sock: bot.sock, m, msg, type, content, jid, isGroup, g, meta, body,
    sender, senderAlt, senderPhone, quoted, mentions, isAdmin, isBotAdmin, isDono, nome: m.pushName || num(sender),
    alvo: () => mentions[0] || quoted?.sender || null,
    send: (text, mentionList = []) => bot.sock.sendMessage(jid, { text, mentions: mentionList }),
    reply: async (c, extra = {}) => {
      if (typeof c === 'string') {
        if (g?.rage && ctx.emComando && Math.random() < 0.6) c = `_${pick(RAGE).replaceAll('{nome}', (ctx.nome || 'otário').split(' ')[0])}_\n\n${c}`
        else if (g?.cute && ctx.emComando && Math.random() < 0.5) c = `_${pick(CUTE_PREFIXO)}_\n\n${c}`
        c = { text: c }
      }
      return bot.sock.sendMessage(jid, { ...c, ...extra }, { quoted: m })
    },
    react: (e) => bot.sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {}),
    media: (tipos) => {
      for (const alvo of [{ key: m.key, message: msg }, quoted].filter(Boolean)) {
        const t = getContentType(alvo.message)
        if (tipos.includes(t)) return { msg: alvo, type: t, info: alvo.message[t] }
      }
      return null
    },
    download: (md) => downloadMediaMessage(md.msg, 'buffer', {}, { logger, reuploadRequest: bot.sock.updateMediaMessage }),
    getMeta: () => bot.getMeta(jid),
  }

  // ---------- grupo ainda não ativado: só aceita /ativarbot marcando o bot ----------
  if (isGroup && !g.ativado) {
    if (!/^[/!.]\s*ativarbot\b/i.test(body)) return
    const marcouBot = mentions.some((x) => bot.ids().some((i) => sameUser(i, x)))
    if (!marcouBot) return ctx.reply('🤖 Pra me ativar, marque o bot junto: */ativarbot @bot*')
    if (!isAdmin) return ctx.reply('🛡️ Só admins do grupo podem me ativar.')
    g.ativado = true
    save()
    return ctx.reply(`✅ *${config.nomeBot} ativado neste grupo!* 🔥\nMande */menu* pra ver tudo que eu faço.${isBotAdmin ? '' : '\n🛡️ Me deixe admin pra liberar a moderação.'}`)
  }

  // ---------- estatísticas e proteções (grupos) ----------
  if (isGroup) {
    g.ultimoBot = bot.numero
    const mb = membro(g, sender)
    mb.msgs++
    mb.last = Date.now()
    if (m.pushName) mb.nome = m.pushName
    save()
    const imune = isAdmin || g.listabranca.some((x) => sameUser(x, sender) || sameUser(x, senderAlt))
    if (!imune && (await guard(ctx))) return
  }

  // ---------- comando? ----------
  const prefixo = config.prefixos.find((p) => body.startsWith(p))
  const [nomeCmd, ...args] = prefixo ? body.slice(prefixo.length).trim().split(/\s+/) : []
  const cmdNome = norm(nomeCmd || '')
  ctx.args = args
  ctx.text = prefixo ? body.slice(prefixo.length).trim().slice((nomeCmd || '').length).trim() : ''
  ctx.prefixo = prefixo || config.prefixos[0]

  // AFK
  if (cmdNome !== 'afk') {
    const u = data.users[bare(sender)]
    if (u?.afk) {
      const t = Date.now() - u.afk.desde
      u.afk = null
      save()
      ctx.send(`👋 ${tag(sender)} voltou! Ficou fora por ${dur(t)}.`, [sender])
    }
    for (const x of new Set([...mentions, quoted?.sender].filter(Boolean))) {
      const ux = data.users[bare(x)]
      if (ux?.afk) ctx.reply(`💤 ${tag(x)} está AFK há ${dur(Date.now() - ux.afk.desde)}${ux.afk.motivo ? `\n📝 ${ux.afk.motivo}` : ''}`, { mentions: [x] })
    }
  }

  if (!prefixo || !cmdNome) {
    if (!isGroup && !m.key.fromMe && !isDono) await repassarAoDono(ctx)
    if (isGroup && !g.bot) return
    const game = games.get(jid)
    if (game && body) await game.onMsg(ctx).catch((e) => console.error('jogo:', e))
    if (isGroup) await extras(ctx)
    return
  }

  const cmd = comandos.get(cmdNome)
  if (!cmd) return naoExiste(ctx, cmdNome, prefixo)

  if (isGroup) {
    if (!g.bot && !(cmd.name === 'bot' && isAdmin)) return
    if (g.soadm && !isAdmin) return
    if (g.bloqcmd.includes(cmd.name) && !isAdmin) return ctx.reply('🚫 Esse comando está desligado neste grupo.')
    if (!g.brincadeiras && cmd.name !== 'bot' && ['brincadeiras', 'jogos'].includes(cmd.cat)) return ctx.reply('🎮 Brincadeiras e jogos estão desligados neste grupo.')
    if (g.tempocmd && !isAdmin) {
      const k = jid + sender
      if (Date.now() - (cooldown.get(k) || 0) < g.tempocmd * 1000) return
      cooldown.set(k, Date.now())
    }
  }
  if (cmd.grupo && !isGroup) return ctx.reply('👥 Esse comando só funciona em grupo.')
  if (cmd.privado && isGroup) return ctx.reply('🔒 Use esse comando no meu privado.')
  if (cmd.dono && !isDono) return ctx.reply('👑 Só o dono do bot pode usar.')
  if (cmd.admin && !isAdmin) return ctx.reply('🛡️ Só admins podem usar esse comando.')
  if (cmd.botAdmin && !isBotAdmin) return ctx.reply('⚠️ Preciso ser admin do grupo pra fazer isso.')

  try {
    if (cmd.lento) ctx.react('⏳')
    ctx.emComando = true
    await cmd.run(ctx)
    if (cmd.lento) ctx.react('')
  } catch (e) {
    console.error(`[/${cmd.name}]`, e)
    ctx.react('❌')
    ctx.reply(erroAmigavel(e, cmd.name, ctx))
  }
}

/** respostas automáticas e autosticker */
const rageUltimo = new Map()
async function extras(ctx) {
  const { g, body, type } = ctx
  // O bot interage como gente:
  // - SEMPRE responde quem marca ele ou responde uma mensagem dele (de acordo com o que foi mandado)
  // - quem só fala "bot", "broetto", "robô" no meio da conversa: responde se /interagir estiver on
  // - rage/cute com %: ainda se mete numa parte das outras mensagens
  const direto = ctx.mentions.some((x) => ctx.bot.ids().some((i) => sameUser(i, x))) || !!ctx.quoted?.key?.fromMe
  const porNome = !direto && chamouBot(body) && g.interagir !== false
  const falouComigo = direto || chamouBot(body)
  // aprende o tempo todo com a conversa do grupo (frases, gírias, bordões)
  if (!games.has(ctx.jid)) try { aprender(ctx, { falouComigo }) } catch (e) { console.error('aprender:', e.message) }
  const modo = g.rage ? 'rage' : g.cute ? 'cute' : 'normal'
  if (!ctx.m.key.fromMe && !games.has(ctx.jid)) {
    const extra = (modo === 'rage' ? g.rageExtra : modo === 'cute' ? g.cuteExtra : 0) / 100 || 0
    const agora = Date.now()
    const k = ctx.jid + ctx.sender
    const espera = direto ? 2500 : porNome ? 15e3 : 2500
    if ((direto || porNome || Math.random() < extra) && agora - (rageUltimo.get(k) || 0) > espera) {
      rageUltimo.set(k, agora)
      await ctx.bot.sock.sendPresenceUpdate?.('composing', ctx.jid).catch?.(() => {})
      await new Promise((r) => setTimeout(r, 800 + Math.random() * 1500))
      // mídia sem texto (figurinha, foto, áudio...) → resposta sobre a mídia; com texto → resposta pelo texto
      const temTexto = /[a-z]{2}/i.test((body || '').replace(/@\S+/g, ''))
      let resp = !temTexto ? respostaMidia(type, modo, ctx.nome) : null
      let ref = null
      if (!resp) {
        // o que o grupo ensinou (frases, gírias, bordões) ou as respostas prontas
        const ap = respostaAprendida(g, modo, body, ctx.nome)
        resp = ap?.texto || (modo === 'normal' ? respostaNormal(body, ctx.nome) : modo === 'rage' ? respostaRage(body, ctx.nome) : respostaCute(body, ctx.nome))
        ref = ap?.ref
      }
      const enviada = await ctx.reply(resp)
      registrarFala(ctx.jid, enviada?.key?.id, ref) // reforço: se o pessoal rir, a frase ganha peso
      return
    }
  }
  if (body && Object.keys(g.respostas).length) {
    const t = norm(body)
    const gat = Object.keys(g.respostas).find((k) => t === norm(k) || (` ${t} `).includes(` ${norm(k)} `))
    if (gat) await ctx.reply(g.respostas[gat])
  }
  if (g.autosticker && ['imageMessage', 'videoMessage'].includes(type)) {
    try {
      const md = ctx.media(['imageMessage', 'videoMessage'])
      if (type === 'videoMessage' && (md.info.seconds || 0) > 15) return
      const buf = await ctx.download(md)
      const webp = type === 'imageMessage' ? await imageToWebp(buf) : await videoToWebp(buf)
      await ctx.reply({ sticker: await addExif(webp, g.pacote || config.pacotePadrao, g.autor || config.autorPadrao) })
    } catch (e) { console.error('autosticker:', e.message) }
  }
}

// ---------- comando que não existe ----------
const avisoDesconhecido = new Map()
function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}
function naoExiste(ctx, nome, prefixo) {
  // só reage a "/palavra" (evita responder "..." ou "!!!" em conversa normal)
  if (prefixo !== '/' || !/^[a-z0-9]{1,20}$/.test(nome)) return
  if (ctx.isGroup && (!ctx.g.bot || (ctx.g.soadm && !ctx.isAdmin))) return
  const k = ctx.jid + ctx.sender
  if (Date.now() - (avisoDesconhecido.get(k) || 0) < 8e3) return
  avisoDesconhecido.set(k, Date.now())
  let melhor = null, dist = 9
  for (const n of comandos.keys()) {
    const dd = distancia(nome, n)
    if (dd < dist) { dist = dd; melhor = n }
  }
  const sug = melhor && dist <= Math.max(1, Math.floor(nome.length / 3)) ? `\nVocê quis dizer *${prefixo}${comandos.get(melhor).uso || melhor}*?` : ''
  return ctx.reply(`🤔 Não conheço o comando *${prefixo}${nome}*.${sug}\n\n📋 Veja tudo em *${prefixo}menu*`)
}

// ---------- erros com mensagem que a pessoa entende ----------
function erroAmigavel(e, nome, ctx) {
  const msg = String(e?.message || e || '')
  const st = e?.output?.statusCode || e?.data
  if (/not-authorized|forbidden|403/i.test(msg) || st === 403) return `🔐 O WhatsApp não deixou eu fazer isso. Confere se eu sou *admin* do grupo${ctx.isBotAdmin ? ' (e se a pessoa não é o criador do grupo)' : ''}.`
  if (/item-not-found|404/i.test(msg)) return '🔎 Não encontrei isso no WhatsApp (mensagem ou pessoa pode ter saído/sumido).'
  if (/não está instalado/i.test(msg)) return `⚙️ O servidor está sem uma ferramenta pra esse comando (${msg}). Avise o dono do bot.`
  if (/rate-overlimit|429/i.test(msg)) return '🐢 O WhatsApp pediu pra eu ir com calma. Tenta de novo daqui a pouco.'
  if (/timed? ?out|demorou demais|aborted|ETIMEDOUT|ECONNRESET/i.test(msg)) return '⌛ Demorou demais pra responder. Tenta de novo em instantes.'
  if (/max-filesize|too large|File is larger/i.test(msg)) return '📦 Arquivo grande demais pra eu mandar.'
  if (/longo demais|nada encontrado/i.test(msg)) return `⏱️ ${msg[0].toUpperCase() + msg.slice(1)}. Tenta outro nome ou um link mais curto.`
  if (/confirm you.?re not a bot|Sign in to confirm/i.test(msg)) return '🤖 O YouTube pediu verificação e bloqueou o download agora. Tenta de novo daqui a pouco ou manda outro link.'
  if (/No valid media URL|directPath|media key/i.test(msg)) return '🖼️ Essa mídia é antiga e o WhatsApp já apagou do servidor. Manda ela de novo e responde com o comando.'
  if (/Video unavailable|live stream recording|is not available|has been removed|not available in your country|age.?restricted|inappropriate/i.test(msg)) return '🚫 Esse vídeo não está disponível (removido, bloqueado ou com restrição de idade).'
  if (/Unsupported URL|Unable to extract|Private|login required|Sign in/i.test(msg)) return '🔗 Não consegui baixar esse link (pode ser privado, removido ou o site bloqueou).'
  if (/HTTP 4\d\d|HTTP 5\d\d/.test(msg)) return '🌐 O site que eu uso pra isso não respondeu. Tenta de novo mais tarde.'
  if (/Input buffer|unsupported image|corrupt|Invalid data/i.test(msg)) return '🖼️ Não consegui ler essa mídia. Tenta mandar de novo (ou outro arquivo).'
  return `⚠️ Deu ruim no /${nome}. Tenta de novo; se continuar, avise o dono.\n_(${msg.slice(0, 120)})_`
}

/** pessoa com conversa aberta pelo /enviar respondeu no privado → repassa ao dono */
async function repassarAoDono(ctx) {
  const conv = [ctx.sender, ctx.senderAlt].filter(Boolean).map((j) => data.conversas?.[bare(j)]).find(Boolean)
  const dono = donoJid()
  if (!conv || conv.ate < Date.now() || !dono) return
  const pessoa = ctx.senderPhone ? ctx.senderPhone + '@s.whatsapp.net' : ctx.sender
  const r = await ctx.sock.sendMessage(dono, { text: `💬 *${ctx.nome}* (+${num(pessoa)}) respondeu:\n\n${ctx.body || '[mídia abaixo]'}\n\n↩️ Responda ESTA mensagem com */r sua resposta*` })
  if (r?.key?.id) registrarRepasse(r.key.id, pessoa)
  if (!ctx.body || ctx.type !== 'conversation' && ctx.type !== 'extendedTextMessage') {
    const f = await ctx.sock.sendMessage(dono, { forward: ctx.m }).catch(() => null)
    if (f?.key?.id) registrarRepasse(f.key.id, pessoa)
  }
}
