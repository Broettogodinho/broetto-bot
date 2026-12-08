// Conexão de cada número (sessão) com o WhatsApp
import makeWASocket, { useMultiFileAuthState, DisconnectReason, Browsers, jidNormalizedUser } from 'baileys'
import pino from 'pino'
import path from 'path'
import { data, save } from './db.js'
import { sessions } from './sessions.js'
import { handleMessage } from './handler.js'
import { onParticipants } from './guards.js'
import { rm } from './lib/utils.js'

export const logger = pino({ level: process.env.LOG_LEVEL || 'silent' })

/**
 * Liga um número como bot. Na primeira vez gera um código de pareamento de 8 letras.
 * onCode(codigo, erro) é chamado quando o código sai.
 */
export async function startSession(numero, { onCode, principal = false } = {}) {
  numero = String(numero).replace(/\D/g, '')
  const dir = path.resolve('sessoes', numero)
  const { state, saveCreds } = await useMultiFileAuthState(dir)

  const sock = makeWASocket({
    auth: state,
    logger,
    browser: Browsers.macOS('Chrome'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    generateHighQualityLinkPreview: false,
  })

  const antigo = sessions.get(numero)
  const bot = antigo || { numero, principal, cache: new Map(), sent: new Set(), metas: new Map(), captcha: new Map(), flood: new Map() }
  bot.sock = sock
  bot.ready = false
  bot.principal = principal || bot.principal
  bot.ids = () => [sock.user?.id, sock.user?.lid].filter(Boolean).map(jidNormalizedUser)
  bot.meId = () => jidNormalizedUser(sock.user?.id)
  bot.getMeta = async (jid) => {
    const c = bot.metas.get(jid)
    if (c && Date.now() - c.t < 60e3) return c.v
    const v = await sock.groupMetadata(jid)
    bot.metas.set(jid, { v, t: Date.now() })
    return v
  }
  sessions.set(numero, bot)

  // guarda o id de tudo que o bot manda (para não responder a si mesmo)
  const enviar = sock.sendMessage.bind(sock)
  sock.sendMessage = async (...args) => {
    const r = await enviar(...args)
    if (r?.key?.id) {
      bot.sent.add(r.key.id)
      if (bot.sent.size > 3000) bot.sent.delete(bot.sent.values().next().value)
    }
    return r
  }

  let pediuCodigo = false
  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && !pediuCodigo && !state.creds.me) {
      pediuCodigo = true
      try {
        const code = await sock.requestPairingCode(numero)
        onCode?.(code.match(/.{1,4}/g).join('-'))
      } catch (e) { onCode?.(null, e) }
    }
    if (connection === 'open') {
      bot.ready = true
      console.log(`✅ ${numero} conectado`)
      if (!data.sessions.includes(numero)) { data.sessions.push(numero); save() }
    }
    if (connection === 'close') {
      bot.ready = false
      const code = lastDisconnect?.error?.output?.statusCode
      if (code === DisconnectReason.loggedOut) {
        console.log(`❌ ${numero} foi desconectado do WhatsApp`)
        encerrar(numero, dir)
      } else if (!state.creds.me && !bot.principal) {
        console.log(`⌛ ${numero}: código de pareamento expirou`)
        encerrar(numero, dir)
      } else {
        setTimeout(() => startSession(numero, { onCode: bot.principal ? onCode : undefined, principal: bot.principal }), 3000)
      }
    }
  })

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of messages) handleMessage(bot, m).catch((e) => console.error(`[${numero}] erro:`, e))
  })
  sock.ev.on('group-participants.update', (ev) => {
    bot.metas.delete(ev.id)
    onParticipants(bot, ev).catch((e) => console.error(`[${numero}] participantes:`, e))
  })
  sock.ev.on('groups.update', (ups) => ups.forEach((u) => bot.metas.delete(u.id)))

  return bot
}

function encerrar(numero, dir) {
  rm(dir)
  sessions.delete(numero)
  data.sessions = data.sessions.filter((n) => n !== numero)
  save()
}

export async function stopSession(numero) {
  const bot = sessions.get(numero)
  if (!bot) return false
  await bot.sock.logout().catch(() => {})
  encerrar(numero, path.resolve('sessoes', numero))
  return true
}
