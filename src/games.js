// Jogos de grupo: um jogo ativo por conversa
import { save } from './db.js'
import { pick, shuffle, norm, tag, rand, sameUser } from './lib/utils.js'
import { FORCA, FORCA_DESENHO, QUIZ, BANDEIRAS, CHARADAS, TEMAS_ADEDONHA } from './lib/content.js'

export const games = new Map()

function encerrar(jid) {
  const gm = games.get(jid)
  if (gm?.timer) clearTimeout(gm.timer)
  games.delete(jid)
}
function pontuar(ctx, user, pts) {
  if (!ctx.g) return
  ctx.g.pontos[user] = (ctx.g.pontos[user] || 0) + pts
  save()
}
function ocupado(ctx) {
  if (games.has(ctx.jid)) { ctx.reply(`🎮 Já tem um jogo de *${games.get(ctx.jid).tipo}* rolando. Use */parar* pra encerrar.`); return true }
  return false
}
function comTempo(ctx, gm, seg, aoAcabar) {
  gm.timer = setTimeout(() => { if (games.get(ctx.jid) === gm) { encerrar(ctx.jid); aoAcabar() } }, seg * 1000)
}

/** pergunta com resposta livre: primeiro que acertar ganha */
function perguntaResposta(ctx, { tipo, pergunta, respostas, seg, pts, revelar }) {
  if (ocupado(ctx)) return
  const ok = respostas.map(norm)
  const gm = {
    tipo,
    onMsg: async (c) => {
      if (!ok.includes(norm(c.body))) return
      encerrar(c.jid)
      pontuar(c, c.sender, pts)
      await c.reply(`🏆 ${tag(c.sender)} acertou! Era *${revelar}*.\n+${pts} pontos`, { mentions: [c.sender] })
    },
  }
  games.set(ctx.jid, gm)
  comTempo(ctx, gm, seg, () => ctx.send(`⌛ Tempo esgotado! A resposta era *${revelar}*.`))
  return ctx.reply(`${pergunta}\n\n⏱️ ${seg}s · vale ${pts} pontos`)
}

const forca = async (ctx) => {
  if (ocupado(ctx)) return
  const [palavra, dica] = pick(FORCA)
  const alvo = norm(palavra)
  const certas = new Set(), erradas = new Set()
  const tela = () => palavra.split('').map((c) => (/[a-z]/i.test(c) ? (certas.has(norm(c)) ? c.toUpperCase() : '_') : c)).join(' ')
  const status = (extra = '') => `🎮 *FORCA* — dica: _${dica}_\n${FORCA_DESENHO[erradas.size]}\n\n*${tela()}*\n\n❌ ${[...erradas].join(' ') || '-'}${extra}\nMande uma letra ou chute a palavra.`
  const gm = {
    tipo: 'forca',
    onMsg: async (c) => {
      const t = norm(c.body)
      clearTimeout(gm.timer)
      comTempo(c, gm, 300, () => c.send(`⌛ Forca abandonada. A palavra era *${palavra}*.`))
      if (t === alvo) {
        encerrar(c.jid); pontuar(c, c.sender, 15)
        return c.reply(`🏆 ${tag(c.sender)} acertou a palavra *${palavra.toUpperCase()}*! +15 pontos`, { mentions: [c.sender] })
      }
      if (!/^[a-z]$/.test(t)) return
      if (certas.has(t) || erradas.has(t)) return c.reply(`A letra *${t.toUpperCase()}* já foi.`)
      if (alvo.includes(t)) {
        certas.add(t); pontuar(c, c.sender, 1)
        if ([...alvo].filter((x) => /[a-z]/.test(x)).every((x) => certas.has(x))) {
          encerrar(c.jid); pontuar(c, c.sender, 5)
          return c.reply(`🏆 ${tag(c.sender)} completou: *${palavra.toUpperCase()}*! +5 pontos`, { mentions: [c.sender] })
        }
      } else {
        erradas.add(t)
        if (erradas.size >= 6) { encerrar(c.jid); return c.reply(`${FORCA_DESENHO[6]}\n💀 Enforcado! A palavra era *${palavra.toUpperCase()}*.`) }
      }
      return c.reply(status())
    },
  }
  games.set(ctx.jid, gm)
  comTempo(ctx, gm, 300, () => ctx.send(`⌛ Forca abandonada. A palavra era *${palavra}*.`))
  return ctx.reply(status())
}

const quiz = async (ctx) => {
  if (ocupado(ctx)) return
  const q = pick(QUIZ)
  const tentaram = new Set()
  const gm = {
    tipo: 'quiz',
    onMsg: async (c) => {
      const t = norm(c.body)
      let idx = t.length === 1 ? 'abcd'.indexOf(t) : q.o.map(norm).indexOf(t)
      if (idx < 0 || tentaram.has(c.sender)) return
      tentaram.add(c.sender)
      if (idx === q.r) {
        encerrar(c.jid); pontuar(c, c.sender, 10)
        return c.reply(`🏆 ${tag(c.sender)} acertou: *${q.o[q.r]}*! +10 pontos`, { mentions: [c.sender] })
      }
      return c.react('❌')
    },
  }
  games.set(ctx.jid, gm)
  comTempo(ctx, gm, 30, () => ctx.send(`⌛ Ninguém acertou! Era *${q.o[q.r]}*.`))
  return ctx.reply(`❓ *QUIZ*\n${q.p}\n\n${q.o.map((o, i) => `*${'abcd'[i]})* ${o}`).join('\n')}\n\n⏱️ 30s · uma tentativa por pessoa · responda a letra`)
}

const anagrama = (ctx) => {
  const [p] = pick(FORCA.filter(([w]) => !w.includes('-')))
  let emb = p
  while (emb === p) emb = shuffle(p.split('')).join('')
  return perguntaResposta(ctx, { tipo: 'anagrama', pergunta: `🔀 *ANAGRAMA*\nDesembaralhe: *${emb.toUpperCase()}*`, respostas: [p], seg: 60, pts: 8, revelar: p.toUpperCase() })
}
const bandeira = (ctx) => {
  const [emoji, nomes] = pick(BANDEIRAS)
  return perguntaResposta(ctx, { tipo: 'bandeira', pergunta: `🏳️ *BANDEIRA*\nDe que país é essa?\n\n${emoji}`, respostas: nomes, seg: 30, pts: 5, revelar: nomes[0] })
}
const charada = (ctx) => {
  const c = pick(CHARADAS)
  return perguntaResposta(ctx, { tipo: 'charada', pergunta: `🧩 *CHARADA*\n${c.p}`, respostas: c.r, seg: 30, pts: 7, revelar: c.r[0] })
}
const matematica = (ctx) => {
  const dif = norm(ctx.args[0] || 'facil')
  let conta, res
  if (dif.startsWith('dif')) { const a = rand(12, 40), b = rand(6, 19), c = rand(10, 99); conta = `${a} × ${b} − ${c}`; res = a * b - c }
  else if (dif.startsWith('med')) { const a = rand(3, 15), b = rand(3, 12), c = rand(5, 60); conta = `${a} × ${b} + ${c}`; res = a * b + c }
  else { const a = rand(5, 60), b = rand(5, 40); const soma = Math.random() < 0.5; conta = soma ? `${a} + ${b}` : `${Math.max(a, b)} − ${Math.min(a, b)}`; res = soma ? a + b : Math.abs(a - b) }
  const pts = dif.startsWith('dif') ? 10 : dif.startsWith('med') ? 6 : 3
  return perguntaResposta(ctx, { tipo: 'matemática', pergunta: `🧮 *MATEMÁTICA*\nQuanto é *${conta}*?`, respostas: [String(res)], seg: 30, pts, revelar: String(res) })
}

const adedonha = async (ctx) => {
  if (ocupado(ctx)) return
  const letra = pick('ABCDEFGILMNOPRSTV'.split(''))
  const temas = shuffle(TEMAS_ADEDONHA).slice(0, 3)
  const gm = {
    tipo: 'adedonha',
    onMsg: async (c) => {
      const partes = c.body.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)
      if (partes.length !== 3) return
      if (!partes.every((p) => norm(p).startsWith(letra.toLowerCase()) && norm(p).length >= 2)) return c.react('❌')
      encerrar(c.jid); pontuar(c, c.sender, 10)
      return c.reply(`🏆 ${tag(c.sender)} fechou a adedonha!\n${temas.map((t, i) => `• ${t}: *${partes[i]}*`).join('\n')}\n+10 pontos`, { mentions: [c.sender] })
    },
  }
  games.set(ctx.jid, gm)
  comTempo(ctx, gm, 60, () => ctx.send('⌛ Tempo esgotado! Ninguém completou a adedonha.'))
  return ctx.reply(`✋ *ADEDONHA* — letra *${letra}*\n\nResponda numa mensagem só, separado por vírgula:\n${temas.map((t) => `• ${t}`).join('\n')}\n\nEx.: _${temas.map(() => letra + '...').join(', ')}_\n⏱️ 60s`)
}

const NUMS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣']
const LINHAS = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]]
const velha = async (ctx) => {
  const oponente = ctx.alvo()
  if (!oponente || sameUser(oponente, ctx.sender)) return ctx.reply('Use: /velha @pessoa')
  if (ocupado(ctx)) return
  const jog = [ctx.sender, oponente]
  const tab = Array(9).fill(null)
  let vez = 0
  const tela = () => [0, 3, 6].map((i) => tab.slice(i, i + 3).map((v, j) => v ?? NUMS[i + j]).join('')).join('\n')
  const gm = {
    tipo: 'jogo da velha',
    onMsg: async (c) => {
      if (!/^[1-9]$/.test(c.body.trim())) return
      if (!sameUser(c.sender, jog[vez])) return
      const pos = +c.body.trim() - 1
      if (tab[pos]) return c.reply('Essa casa já foi.')
      tab[pos] = vez === 0 ? '❌' : '⭕'
      clearTimeout(gm.timer)
      comTempo(c, gm, 120, () => c.send('⌛ Jogo da velha abandonado.'))
      if (LINHAS.some((l) => l.every((i) => tab[i] === tab[pos]))) {
        encerrar(c.jid); pontuar(c, c.sender, 10)
        return c.reply(`${tela()}\n\n🏆 ${tag(c.sender)} venceu! +10 pontos`, { mentions: [c.sender] })
      }
      if (tab.every(Boolean)) { encerrar(c.jid); return c.reply(`${tela()}\n\n🤝 Deu velha!`) }
      vez = 1 - vez
      return c.reply(`${tela()}\n\nVez de ${tag(jog[vez])} (${vez === 0 ? '❌' : '⭕'}) — mande o número da casa`, { mentions: [jog[vez]] })
    },
  }
  games.set(ctx.jid, gm)
  comTempo(ctx, gm, 120, () => ctx.send('⌛ Jogo da velha abandonado.'))
  return ctx.reply(`⭕❌ *JOGO DA VELHA*\n${tag(jog[0])} ❌  vs  ⭕ ${tag(jog[1])}\n\n${tela()}\n\nComeça ${tag(jog[0])} — mande o número da casa`, { mentions: jog })
}

const ppt = (ctx) => {
  const ops = { pedra: '🪨', papel: '📄', tesoura: '✂️' }
  const eu = norm(ctx.args[0])
  if (!ops[eu]) return ctx.reply('Use: /ppt pedra | papel | tesoura')
  const bot = pick(Object.keys(ops))
  const ganha = { pedra: 'tesoura', papel: 'pedra', tesoura: 'papel' }
  let r = '🤝 Empate!'
  if (ganha[eu] === bot) { r = '🏆 Você ganhou! +3 pontos'; pontuar(ctx, ctx.sender, 3) }
  else if (ganha[bot] === eu) r = '😈 Eu ganhei!'
  return ctx.reply(`Você: ${ops[eu]}  ×  ${ops[bot]} :Eu\n\n${r}`)
}

export default [
  { name: 'forca', cat: 'jogos', desc: 'jogo da forca', run: forca },
  { name: 'quiz', cat: 'jogos', desc: 'pergunta valendo pontos', run: quiz },
  { name: 'anagrama', cat: 'jogos', desc: 'desembaralhe a palavra', run: anagrama },
  { name: 'velha', aliases: ['jogodavelha', 'ttt'], cat: 'jogos', uso: 'velha @', desc: 'jogo da velha', grupo: true, run: velha },
  { name: 'ppt', cat: 'jogos', uso: 'ppt pedra|papel|tesoura', desc: 'contra o bot', run: ppt },
  { name: 'bandeira', cat: 'jogos', desc: 'adivinhe o país da bandeira', run: bandeira },
  { name: 'matematica', aliases: ['mat', 'conta'], cat: 'jogos', uso: 'matematica [fácil|médio|difícil]', desc: 'conta rápida: quem acertar primeiro ganha', run: matematica },
  { name: 'adedonha', aliases: ['stop'], cat: 'jogos', desc: 'letra sorteada + 3 temas em 60 s', run: adedonha },
  { name: 'charada', cat: 'brincadeiras', desc: 'charada (resposta em 30 s)', run: charada },
  {
    name: 'parar', cat: 'jogos', desc: 'encerra o jogo',
    run: (ctx) => { if (!games.has(ctx.jid)) return ctx.reply('Nenhum jogo rolando.'); encerrar(ctx.jid); return ctx.reply('🛑 Jogo encerrado.') },
  },
  {
    name: 'rankjogos', cat: 'jogos', desc: 'ranking dos jogos', grupo: true,
    run: (ctx) => {
      const top = Object.entries(ctx.g.pontos).sort((a, b) => b[1] - a[1]).slice(0, 10)
      if (!top.length) return ctx.reply('Ninguém pontuou ainda. Bora jogar? /quiz')
      const med = ['🥇', '🥈', '🥉']
      return ctx.reply(`🏆 *RANKING DOS JOGOS*\n\n${top.map(([u, p], i) => `${med[i] || `${i + 1}.`} ${tag(u)} — ${p} pts`).join('\n')}`, { mentions: top.map(([u]) => u) })
    },
  },
]
