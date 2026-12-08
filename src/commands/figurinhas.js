import fs from 'fs'
import path from 'path'
import { prepareWAMessageMedia, generateWAMessageFromContent, getContentType } from 'baileys'
import config from '../../config.js'
import { norm, num, fetchJson, fetchBuffer, bare } from '../lib/utils.js'
import * as M from '../lib/media.js'

const pacoteDe = (ctx) => [ctx.g?.pacote || config.pacotePadrao, ctx.g?.autor || config.autorPadrao]
const enviarFig = async (ctx, webp, pack) => ctx.reply({ sticker: await M.addExif(webp, ...(pack || pacoteDe(ctx))) })

/**
 * Figurinha com som (recurso novo do WhatsApp): o stickerMessage leva um audioMessage embutido.
 * Se algo falhar, manda a figurinha normal.
 */
async function enviarFigComSom(ctx, webp, audioOpus) {
  if (!audioOpus) return enviarFig(ctx, webp)
  try {
    const up = { upload: ctx.sock.waUploadToServer }
    const st = await prepareWAMessageMedia({ sticker: await M.addExif(webp, ...pacoteDe(ctx)) }, up)
    const au = await prepareWAMessageMedia({ audio: audioOpus, mimetype: 'audio/ogg; codecs=opus', ptt: false, seconds: 8 }, up)
    st.stickerMessage.audioMessage = au.audioMessage
    st.stickerMessage.isAnimated = await M.isAnimated(webp).catch(() => false)
    const msg = generateWAMessageFromContent(ctx.jid, { stickerMessage: st.stickerMessage }, { quoted: ctx.m, userJid: ctx.sock.user.id })
    await ctx.sock.relayMessage(ctx.jid, msg.message, { messageId: msg.key.id })
    ctx.bot.sent.add(msg.key.id)
  } catch (e) {
    console.error('figurinha com som falhou, mandando sem som:', e.message)
    return enviarFig(ctx, webp)
  }
}
const IMG_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif']

function pedirTexto(ctx) {
  const t = ctx.text || ctx.quoted?.message?.conversation || ctx.quoted?.message?.extendedTextMessage?.text
  if (!t) { ctx.reply(`Use: ${ctx.prefixo}${ctx.cmdName || 'ttp'} seu texto`); return null }
  return t.slice(0, 200)
}

const PACOTES = path.resolve('data', 'pacotes')
const pastaPacote = (jid) => path.join(PACOTES, num(jid))

const cmds = [
  {
    name: 's', aliases: ['sticker', 'f', 'fig', 'figurinha', 'stiker'], cat: 'figurinhas', lento: true,
    uso: 's [link] [recortada|esticada] [mudo]', desc: 'foto, vídeo, GIF ou link vira figurinha; vídeo com som vira figurinha com som (ou responda um áudio com a foto para pôr som)',
    run: async (ctx) => {
      const args = ctx.args.map(norm)
      const modo = args.find((a) => ['recortada', 'esticada'].includes(a))
      const mudo = args.includes('mudo')
      const link = ctx.args.find((a) => /^https?:\/\//i.test(a))
      if (link) {
        const { buf, ext } = await M.baixarLink(link)
        if (IMG_EXT.includes(ext) && ext !== 'gif') return enviarFig(ctx, await M.imageToWebp(buf, modo))
        const [webp, som] = await Promise.all([M.videoToWebp(buf, modo, ext), mudo ? null : M.audioCurto(buf, ext)])
        return enviarFigComSom(ctx, webp, som)
      }

      // foto/vídeo na própria mensagem respondendo a um áudio → figurinha com aquele som
      const tipoAtual = getContentType(ctx.msg)
      const citadoEhAudio = ctx.quoted && getContentType(ctx.quoted.message) === 'audioMessage'
      if (citadoEhAudio && ['imageMessage', 'videoMessage'].includes(tipoAtual)) {
        const proprio = { msg: { key: ctx.m.key, message: ctx.msg }, type: tipoAtual, info: ctx.msg[tipoAtual] }
        const [visual, audio] = await Promise.all([ctx.download(proprio), ctx.download({ msg: ctx.quoted })])
        const webp = tipoAtual === 'imageMessage' ? await M.imageToWebp(visual, modo) : await M.videoToWebp(visual, modo)
        return enviarFigComSom(ctx, webp, await M.audioCurto(audio, 'ogg'))
      }

      const md = ctx.media(['imageMessage', 'videoMessage', 'stickerMessage'])
      if (!md) return ctx.reply(`🖼️ Mande uma foto/vídeo com *${ctx.prefixo}s* na legenda, ou responda uma mídia com *${ctx.prefixo}s*\n🔊 Para pôr som: mande a foto com */s* respondendo um áudio`)
      if (md.type === 'videoMessage' && (md.info.seconds || 0) > config.maxVideoSeg) return ctx.reply(`🎬 Vídeo muito longo (máx. ${config.maxVideoSeg}s).`)
      const buf = await ctx.download(md)
      if (md.type === 'imageMessage') return enviarFig(ctx, await M.imageToWebp(buf, modo))
      if (md.type === 'videoMessage') {
        const gif = md.info.gifPlayback
        const [webp, som] = await Promise.all([M.videoToWebp(buf, modo), mudo || gif ? null : M.audioCurto(buf)])
        return enviarFigComSom(ctx, webp, som)
      }
      return enviarFig(ctx, buf)
    },
  },
  {
    name: 'toimg', aliases: ['img', 'foto'], cat: 'figurinhas', lento: true, desc: 'figurinha vira imagem',
    run: async (ctx) => {
      const md = ctx.media(['stickerMessage'])
      if (!md) return ctx.reply('Responda uma figurinha com /toimg')
      const buf = await ctx.download(md)
      if (await M.isAnimated(buf)) return ctx.reply({ video: await M.stickerToMp4(buf), gifPlayback: true })
      return ctx.reply({ image: await M.stickerToPng(buf) })
    },
  },
  {
    name: 'togif', cat: 'figurinhas', lento: true, uso: 'togif (respondendo)', desc: 'figurinha animada vira GIF',
    run: async (ctx) => {
      const md = ctx.media(['stickerMessage'])
      if (!md) return ctx.reply('Responda uma figurinha animada com /togif')
      const buf = await ctx.download(md)
      if (!(await M.isAnimated(buf))) return ctx.reply('Essa figurinha não é animada. Use /toimg')
      return ctx.reply({ video: await M.stickerToMp4(buf), gifPlayback: true })
    },
  },
  {
    name: 'take', aliases: ['roubar', 'rename'], cat: 'figurinhas', uso: 'take Pacote | Autor', desc: 'renomeia a figurinha',
    run: async (ctx) => {
      const md = ctx.media(['stickerMessage'])
      if (!md) return ctx.reply('Responda uma figurinha: /take Pacote | Autor')
      const [p, a] = ctx.text.split('|').map((s) => s.trim())
      return enviarFig(ctx, await ctx.download(md), [p || ctx.nome, a || config.autorPadrao])
    },
  },
  { name: 'ttp', cat: 'figurinhas', uso: 'ttp texto', desc: 'texto com contorno', run: async (ctx) => { const t = pedirTexto(ctx); if (t) return enviarFig(ctx, await M.ttp(t)) } },
  { name: 'attp', cat: 'figurinhas', lento: true, uso: 'attp texto', desc: 'texto animado colorido', run: async (ctx) => { const t = pedirTexto(ctx); if (t) return enviarFig(ctx, await M.attp(t)) } },
  ...Object.entries({ brat: 'estilo brat (verde)', bratbranco: 'brat branco', bratrosa: 'brat rosa', bratpreto: 'brat preto', bratvinho: 'brat vinho', bratazul: 'brat azul' }).map(([name, desc]) => ({
    name, cat: 'figurinhas', uso: `${name} texto`, desc,
    run: async (ctx) => { ctx.cmdName = name; const t = pedirTexto(ctx); if (t) return enviarFig(ctx, await M.brat(t, M.BRAT[name])) },
  })),
  { name: 'bratanimado', cat: 'figurinhas', lento: true, uso: 'bratanimado texto', desc: 'brat com palavras aparecendo', run: async (ctx) => { const t = pedirTexto(ctx); if (t) return enviarFig(ctx, await M.bratAnimado(t)) } },
  {
    name: 'sfundo', aliases: ['semfundo', 'removebg'], cat: 'figurinhas', lento: true, uso: 'sfundo (com foto)', desc: 'tira o fundo e vira figurinha',
    run: async (ctx) => {
      const md = ctx.media(['imageMessage'])
      if (!md) return ctx.reply('Mande ou responda uma foto com /sfundo')
      let removeBackground
      try { ({ removeBackground } = await import('@imgly/background-removal-node')) } catch { return ctx.reply('⚙️ Para usar /sfundo instale no servidor: npm i @imgly/background-removal-node') }
      const png = await M.imageToWebp(await ctx.download(md)).then((w) => M.stickerToPng(w))
      const out = Buffer.from(await (await removeBackground(new Blob([png], { type: 'image/png' }))).arrayBuffer())
      return enviarFig(ctx, await M.imageToWebp(out))
    },
  },
  {
    name: 'redonda', aliases: ['circulo'], cat: 'figurinhas', lento: true, uso: 'redonda (com foto/vídeo)', desc: 'figurinha redonda',
    run: async (ctx) => {
      const md = ctx.media(['imageMessage', 'videoMessage'])
      if (!md) return ctx.reply('Mande ou responda uma foto/vídeo com /redonda')
      const buf = await ctx.download(md)
      return enviarFig(ctx, md.type === 'imageMessage' ? await M.redondaImg(buf) : await M.redondaVideo(buf))
    },
  },
  {
    name: 'emojimix', aliases: ['mix'], cat: 'figurinhas', uso: 'emojimix 😀+🔥', desc: 'mistura dois emojis',
    run: async (ctx) => {
      if (!config.tenorKey) return ctx.reply('⚙️ /emojimix precisa da chave do Tenor no config.js (tenorKey).')
      const emojis = [...ctx.text.replace(/[+\s]/g, '').matchAll(/\p{Extended_Pictographic}(‍\p{Extended_Pictographic}|️)*/gu)].map((x) => x[0])
      if (emojis.length < 2) return ctx.reply('Use: /emojimix 😀+🔥')
      const url = `https://tenor.googleapis.com/v2/featured?key=${config.tenorKey}&contentfilter=high&media_filter=png_transparent&component=proactive&collection=emoji_kitchen_v5&q=${encodeURIComponent(emojis[0] + '_' + emojis[1])}`
      const r = await fetchJson(url)
      const png = r.results?.[0]?.media_formats?.png_transparent?.url || r.results?.[0]?.url
      if (!png) return ctx.reply('😕 Essa combinação não existe.')
      return enviarFig(ctx, await M.imageToWebp(await fetchBuffer(png)))
    },
  },
  {
    name: 'qc', aliases: ['print'], cat: 'figurinhas', uso: 'qc (respondendo)', desc: 'mensagem vira figurinha de print',
    run: async (ctx) => {
      const q = ctx.quoted
      const texto = q ? q.message?.conversation || q.message?.extendedTextMessage?.text || q.message?.imageMessage?.caption : ctx.text
      if (!texto) return ctx.reply('Responda uma mensagem de texto com /qc (ou /qc texto)')
      const quem = q ? q.sender : ctx.sender
      const nome = (ctx.g && ctx.g.membros[bare(quem)]?.nome) || (q ? '+' + num(quem) : ctx.nome)
      let avatar = null
      try { avatar = await fetchBuffer(await ctx.sock.profilePictureUrl(quem, 'image')) } catch {}
      return enviarFig(ctx, await M.qc(nome, texto.slice(0, 300), avatar))
    },
  },
  {
    name: 'addpacote', cat: 'figurinhas', uso: 'addpacote (respondendo)', desc: 'junta a figurinha no seu pacote',
    run: async (ctx) => {
      const md = ctx.media(['stickerMessage'])
      if (!md) return ctx.reply('Responda uma figurinha com /addpacote')
      const dir = pastaPacote(ctx.sender)
      fs.mkdirSync(dir, { recursive: true })
      const n = fs.readdirSync(dir).length
      if (n >= 30) return ctx.reply('📦 Seu pacote está cheio (30). Use /limparpacote')
      fs.writeFileSync(path.join(dir, `${Date.now()}.webp`), await ctx.download(md))
      return ctx.reply(`📦 Adicionada! (${n + 1}/30)`)
    },
  },
  {
    name: 'pacote', cat: 'figurinhas', uso: 'pacote [nome]', desc: 'manda suas figurinhas do pacote',
    run: async (ctx) => {
      const dir = pastaPacote(ctx.sender)
      const arqs = fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []
      if (!arqs.length) return ctx.reply('📦 Seu pacote está vazio. Responda figurinhas com /addpacote')
      const nome = ctx.text || `Pacote de ${ctx.nome}`
      await ctx.reply(`📦 *${nome}* — ${arqs.length} figurinhas`)
      for (const a of arqs) await ctx.sock.sendMessage(ctx.jid, { sticker: await M.addExif(fs.readFileSync(path.join(dir, a)), nome, ctx.nome) })
    },
  },
  {
    name: 'limparpacote', cat: 'figurinhas', desc: 'esvazia seu pacote',
    run: (ctx) => { fs.rmSync(pastaPacote(ctx.sender), { recursive: true, force: true }); return ctx.reply('🗑️ Pacote esvaziado.') },
  },
  ...M.FILTROS.map((f) => ({
    name: f, cat: 'figurinhas', lento: true, uso: `${f} (com foto) [fig]`,
    desc: { wasted: 'foto em preto e branco com WASTED', preso: 'foto atrás das grades', rip: 'foto num túmulo R.I.P.', procurado: 'cartaz de PROCURADO do faroeste', desfoque: 'foto desfocada', pixel: 'foto pixelada', inverter: 'cores invertidas', cinza: 'foto em preto e branco', sepia: 'foto antiga (sépia)', espelho: 'foto espelhada', triste: 'foto azulada e tristonha', brilho: 'foto mais clara', contraste: 'foto com mais contraste' }[f],
    run: async (ctx) => {
      const md = ctx.media(['imageMessage', 'stickerMessage'])
      if (!md) return ctx.reply(`Mande ou responda uma foto com /${f} (acrescente *fig* pra virar figurinha)`)
      const out = await M.filtro(await ctx.download(md), f)
      if (ctx.args.map(norm).some((a) => ['fig', 'f', 's', 'figurinha'].includes(a))) return enviarFig(ctx, await M.imageToWebp(out))
      return ctx.reply({ image: out })
    },
  })),
]

export default cmds
