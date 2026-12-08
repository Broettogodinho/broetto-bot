// /bot <ação> @pessoa → figurinha com a foto da pessoa + frase com contexto
// Figurinhas próprias: o dono responde uma figurinha com /addfigacao <ação> (ficam em data/acoes/<ação>/)
import fs from 'fs'
import path from 'path'
import config from '../../config.js'
import { save } from '../db.js'
import { pick, tag, norm, sameUser, fetchBuffer, bare } from '../lib/utils.js'
import { CANTADAS, RAGE } from '../lib/content.js'
import * as M from '../lib/media.js'

const PASTA = path.resolve('data', 'acoes')

// {alvo} = @pessoa, {autor} = quem pediu
const ACOES = {
  xingar: {
    titulo: 'XINGADO', cor: '#d00000', icone: 'raio', iconeTxt: '#@$%!', efeito: 'vermelho',
    frases: RAGE.map((f) => f.replaceAll('{nome}', '{alvo}')),
  },
  chutar: {
    titulo: 'TOMOU UMA BICA', cor: '#ff7a00', icone: 'pow', iconeTxt: 'PÁ!', efeito: 'girar',
    frases: [
      '🦶 {autor} pediu e eu cumpri: {alvo} levou uma bica tão forte que foi parar no grupo da família.',
      '🦶 Chute aplicado em {alvo}. Ainda tá voando, previsão de pouso: semana que vem.',
      '🦶 {alvo} foi chutado com sucesso. A FIFA já ligou querendo contratar meu pé.',
      '🦶 Bica de trivela em {alvo}! O VAR confirmou: foi merecido.',
      '🦶 {alvo} levou um chute que até o Google Maps perdeu a localização.',
      '🦶 Toma, {alvo}! Cortesia de {autor}.',
    ],
  },
  socar: {
    titulo: 'NOCAUTE', cor: '#e63946', icone: 'pow', iconeTxt: 'SOC!', efeito: 'girar',
    frases: [
      '👊 {alvo} tomou um soco e acordou em 2027.',
      '👊 Direto no queixo de {alvo}. O juiz parou a luta.',
      '👊 {autor} mandou e eu soquei: {alvo} tá contando estrelinha até agora.',
      '👊 K.O.! {alvo} foi pra lona no primeiro round.',
    ],
  },
  tapa: {
    titulo: 'TOMOU TAPA', cor: '#f72585', icone: 'pow', iconeTxt: 'PLAFT!', efeito: 'girar',
    frases: [
      '🖐️ Tapa estalado na cara de {alvo}! Ecoou no grupo inteiro.',
      '🖐️ {alvo} levou um tapa que até o Wi-Fi caiu.',
      '🖐️ PLAFT! {autor} mandou lembranças, {alvo}.',
      '🖐️ Tapa pedagógico aplicado em {alvo}. Agora aprende.',
    ],
  },
  elogiar: {
    titulo: 'ORGULHO DO GRUPO', cor: '#ffb703', icone: 'estrela', iconeTxt: '', efeito: null,
    frases: [
      '🌟 {alvo}, você é a pessoa mais brabíssima desse grupo e todo mundo sabe.',
      '🌟 Se existisse um troféu de pessoa incrível, {alvo} já tinha ganhado 3 seguidos.',
      '🌟 {alvo}, tua energia deixa o grupo 200% melhor. Fato científico.',
      '🌟 {autor} quer que todo mundo saiba: {alvo} é simplesmente o(a) melhor.',
      '🌟 {alvo}, você não é 10, você é 1000. Respeita.',
      '🌟 Inteligente, engraçado(a) e ainda bonito(a)? {alvo}, deixa um pouco pros outros.',
    ],
  },
  cantada: {
    titulo: 'CANTADA', cor: '#ff4d8d', icone: 'coracao', iconeTxt: '', efeito: null,
    frases: CANTADAS.map((c) => `😏 {alvo}, ${c.charAt(0).toLowerCase()}${c.slice(1)}`),
  },
  beijar: {
    titulo: 'BEIJADO', cor: '#ff006e', icone: 'coracao', iconeTxt: '', efeito: null,
    frases: [
      '💋 {alvo} ganhou um beijo de {autor}. O grupo inteiro viu, hein.',
      '💋 Beijo estalado em {alvo}! Casal do ano?',
      '💋 {alvo}, chegou um beijo encomendado por {autor}. Entrega feita.',
    ],
  },
  abracar: {
    titulo: 'ABRAÇO', cor: '#8338ec', icone: 'coracao', iconeTxt: '', efeito: null,
    frases: [
      '🤗 Abraço apertado em {alvo}, cortesia de {autor}.',
      '🤗 {alvo}, tô te mandando um abraço tão forte que estalou as costas.',
      '🤗 Abraço de urso pra {alvo}! Ninguém sai até eu soltar.',
    ],
  },
  zoar: {
    titulo: 'ZOADO', cor: '#06d6a0', icone: 'pow', iconeTxt: 'KKKK', efeito: null,
    frases: [
      '🤣 Olha a cara de {alvo}! Não aguento, KKKKK.',
      '🤣 {alvo} virou meme oficial do grupo. Parabéns, eu acho.',
      '🤣 {autor} pediu pra zoar {alvo}, mas a vida já fez isso por mim.',
      '🤣 {alvo}, tu é engraçado(a) até sem querer.',
    ],
  },
  parabens: {
    titulo: 'PARABÉNS', cor: '#3a86ff', icone: 'estrela', iconeTxt: '', efeito: null,
    frases: [
      '🎉 Parabéns, {alvo}! Muitos anos de vida e muita figurinha no grupo!',
      '🎉 {alvo}, hoje é seu dia! O grupo inteiro deseja tudo de bom 🥳',
      '🎉 Feliz aniversário, {alvo}! {autor} pediu pra eu avisar todo mundo.',
    ],
  },
  matar: {
    titulo: 'ELIMINADO', cor: '#495057', icone: 'pow', iconeTxt: 'R.I.P', efeito: 'cinza',
    frases: [
      '💀 {alvo} foi eliminado do grupo (de mentira). Descanse em paz.',
      '💀 {autor} mandou e eu apaguei {alvo}... do meu coração. Ainda tá vivo, relaxa.',
      '💀 Game over pra {alvo}. Insira uma ficha pra continuar.',
    ],
  },
}
const ATALHOS = { xinga: 'xingar', chuta: 'chutar', soco: 'socar', soca: 'socar', tapao: 'tapa', elogio: 'elogiar', elogia: 'elogiar', cantar: 'cantada', beijo: 'beijar', beija: 'beijar', abraco: 'abracar', abraca: 'abracar', zoa: 'zoar', zoeira: 'zoar', niver: 'parabens', mata: 'matar' }

const listaAcoes = (p = '/') => Object.keys(ACOES).map((a) => `• ${p}bot ${a} @`).join('\n')

function figurinhasProprias(acao) {
  const dir = path.join(PASTA, acao)
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.webp')).map((f) => path.join(dir, f)) : []
}

async function executar(ctx, acao) {
  const a = ACOES[acao]
  const alvo = ctx.alvo()
  if (!alvo) return ctx.reply(`Marque alguém ou responda a mensagem da pessoa: *${ctx.prefixo}bot ${acao} @pessoa*`)
  if (ctx.isGroup && !ctx.g.brincadeiras) return ctx.reply('🎮 Brincadeiras estão desligadas neste grupo.')
  const ehOBot = ctx.bot.ids().some((i) => sameUser(i, alvo))
  const nome = ctx.g?.membros?.[bare(alvo)]?.nome || ''

  // 1) figurinha: uma própria (se o dono cadastrou) ou gerada com a foto da pessoa
  let webp
  const proprias = figurinhasProprias(acao)
  if (proprias.length) webp = fs.readFileSync(pick(proprias))
  else {
    let avatar = null
    try { avatar = await fetchBuffer(await ctx.sock.profilePictureUrl(alvo, 'image')) } catch {}
    webp = await M.acaoSticker({ ...a, avatar, nome: nome || alvo })
  }
  await ctx.sock.sendMessage(ctx.jid, { sticker: await M.addExif(webp, ctx.g?.pacote || config.pacotePadrao, ctx.g?.autor || config.autorPadrao) }, { quoted: ctx.m })

  // 2) frase com contexto
  let frase = pick(a.frases)
  if (ehOBot && acao === 'xingar') frase = 'Vai xingar a tua mãe, {autor}. Eu sou um bot, porra 🙄'
  frase = frase.replaceAll('{alvo}', tag(alvo)).replaceAll('{autor}', tag(ctx.sender))
  return ctx.sock.sendMessage(ctx.jid, { text: frase, mentions: [alvo, ctx.sender] })
}

export default [
  {
    name: 'bot', cat: 'brincadeiras', uso: 'bot <ação> @', desc: 'o bot faz algo com a pessoa: figurinha com a foto dela + frase (xingar, chutar, elogiar, cantada…)',
    run: async (ctx) => {
      const sub = norm(ctx.args[0])
      // /bot on|off continua sendo o liga/desliga dos admins
      if (sub === 'on' || sub === 'off') {
        if (!ctx.isGroup) return ctx.reply('👥 /bot on|off só funciona em grupo.')
        if (!ctx.isAdmin) return ctx.reply('🛡️ Só admins podem ligar/desligar o bot.')
        ctx.g.bot = sub === 'on'
        save()
        return ctx.reply(`🤖 Bot ${sub === 'on' ? 'ligado ✅' : 'desligado ❌'}`)
      }
      const acao = ACOES[sub] ? sub : ATALHOS[sub]
      if (!acao) return ctx.reply(`🤖 *O que eu faço com a pessoa?*\n\n${listaAcoes(ctx.prefixo)}\n\nEx.: *${ctx.prefixo}bot chutar @fulano*\n🛡️ Admins: *${ctx.prefixo}bot on/off* liga e desliga o bot`)
      return executar(ctx, acao)
    },
  },
  {
    name: 'addfigacao', cat: 'admin', dono: true, uso: 'addfigacao <ação> (respondendo figurinha)', desc: 'usa uma figurinha sua no /bot <ação> (só dono)',
    run: async (ctx) => {
      const acao = ACOES[norm(ctx.args[0])] ? norm(ctx.args[0]) : ATALHOS[norm(ctx.args[0])]
      const md = ctx.media(['stickerMessage'])
      if (!acao || !md) return ctx.reply(`Responda uma figurinha com: /addfigacao <ação>\nAções: ${Object.keys(ACOES).join(', ')}`)
      const dir = path.join(PASTA, acao)
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, `${Date.now()}.webp`), await ctx.download(md))
      return ctx.reply(`✅ Figurinha adicionada ao */bot ${acao}* (${figurinhasProprias(acao).length} no total). Agora ela é sorteada no lugar da gerada.`)
    },
  },
  {
    name: 'limparfigacao', cat: 'admin', dono: true, uso: 'limparfigacao <ação>', desc: 'volta a usar a figurinha gerada com a foto (só dono)',
    run: (ctx) => {
      const acao = ACOES[norm(ctx.args[0])] ? norm(ctx.args[0]) : ATALHOS[norm(ctx.args[0])]
      if (!acao) return ctx.reply(`Use: /limparfigacao <ação>\nAções: ${Object.keys(ACOES).join(', ')}`)
      fs.rmSync(path.join(PASTA, acao), { recursive: true, force: true })
      return ctx.reply(`🗑️ Figurinhas próprias do /bot ${acao} removidas.`)
    },
  },
]
