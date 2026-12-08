// Jogos de grupo: um jogo ativo por conversa
import { save } from './db.js'
import { pick, shuffle, norm, tag, rand, sameUser } from './lib/utils.js'
import { FORCA_DESENHO } from './lib/content.js'
import { FORCA, FORCA_CAT, FORCA_ALIAS, QUIZ, QUIZ_CAT, QUIZ_ALIAS, PAISES, CONTINENTES, CHARADAS, TEMAS_ADEDONHA } from './lib/jogosdata.js'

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

// escolhe categoria pelo argumento (aceita plural/sem acento)
function categoria(arg, CAT, ALIAS) {
  const a = norm(arg)
  if (!a) return null
  return Object.keys(CAT).find((k) => norm(k) === a) || ALIAS[a] || null
}
const nivelForca = (w) => { const n = norm(w).replace(/[^a-z]/g, '').length; return n <= 6 ? 'facil' : n <= 9 ? 'medio' : 'dificil' }
const NIVEIS = { facil: 'fácil', medio: 'médio', dificil: 'difícil' }

const forca = async (ctx) => {
  const arg = norm(ctx.args[0])
  if (['categorias', 'cats', 'temas', 'lista', 'ajuda'].includes(arg)) {
    return ctx.reply(`🎮 *FORCA — opções*\n\n/forca — palavra aleatória\n/forca <categoria>\n/forca fácil | médio | difícil\n/forca <categoria> <nível>\n\n*Categorias:*\n${Object.entries(FORCA_CAT).map(([k, v]) => `• ${k} (${v.length})`).join('\n')}\n\nDurante o jogo: mande uma letra, chute a palavra inteira ou mande *dica* (revela 1 letra, só 1 vez).`)
  }
  if (ocupado(ctx)) return
  let cat = null, nivel = null
  for (const x of ctx.args) { const n = norm(x); if (NIVEIS[n] || ['facil', 'medio', 'dificil'].includes(n)) nivel = n; else cat = categoria(x, FORCA_CAT, FORCA_ALIAS) || cat }
  if (ctx.args.length && !cat && !nivel) return ctx.reply('Não conheço essa categoria 🤔 Veja as opções com /forca categorias')
  let pool = FORCA.filter(([w, c]) => (!cat || c === cat) && (!nivel || nivelForca(w) === nivel))
  if (!pool.length) pool = FORCA.filter(([, c]) => !cat || c === cat)
  const [palavra, dica] = pick(pool)
  const alvo = norm(palavra)
  const letras = [...new Set(alvo.replace(/[^a-z]/g, ''))]
  const certas = new Set(), erradas = new Set()
  let dicaUsada = false
  const tela = () => [...palavra].map((c) => (c === ' ' ? '   ' : /[a-z]/.test(norm(c)) ? (certas.has(norm(c)) ? c.toUpperCase() : '_') : c)).join(' ')
  const status = (extra = '') => `🎮 *FORCA* — dica: _${dica}_ · ${NIVEIS[nivelForca(palavra)]}\n${FORCA_DESENHO[erradas.size]}\n\n*${tela()}*\n\n❌ ${[...erradas].join(' ') || '-'}${extra}\nMande uma letra, chute a palavra ou mande *dica*.`
  const sem = (t) => norm(t).replace(/[^a-z]/g, '')
  const gm = {
    tipo: 'forca',
    onMsg: async (c) => {
      const t = norm(c.body)
      clearTimeout(gm.timer)
      comTempo(c, gm, 300, () => c.send(`⌛ Forca abandonada. A palavra era *${palavra}*.`))
      if (t === alvo || (t.length > 2 && sem(t) === sem(palavra))) {
        encerrar(c.jid); pontuar(c, c.sender, 15)
        return c.reply(`🏆 ${tag(c.sender)} acertou a palavra *${palavra.toUpperCase()}*! +15 pontos`, { mentions: [c.sender] })
      }
      if (t === 'dica') {
        if (dicaUsada) return c.reply('A dica já foi usada nessa rodada 😬')
        const falta = letras.filter((l) => !certas.has(l))
        if (falta.length <= 1) return c.reply('Falta só uma letra, sem dica! 😏')
        dicaUsada = true
        certas.add(pick(falta))
        return c.reply(status('\n💡 Dica usada: revelei uma letra.'))
      }
      if (!/^[a-z]$/.test(t)) return
      if (certas.has(t) || erradas.has(t)) return c.reply(`A letra *${t.toUpperCase()}* já foi.`)
      if (letras.includes(t)) {
        certas.add(t); pontuar(c, c.sender, 1)
        if (letras.every((x) => certas.has(x))) {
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
  const arg = norm(ctx.args[0])
  if (['categorias', 'cats', 'temas', 'lista', 'ajuda'].includes(arg)) {
    return ctx.reply(`❓ *QUIZ — opções*\n\n/quiz — pergunta aleatória\n/quiz <categoria>\n/quiz rodada [3-10] — várias perguntas seguidas, com placar no fim\n/quiz <categoria> rodada 5\n\n*Categorias:*\n${Object.entries(QUIZ_CAT).map(([k, v]) => `• ${k} (${v.length})`).join('\n')}`)
  }
  if (ocupado(ctx)) return
  let cat = null, total = 1
  for (let i = 0; i < ctx.args.length; i++) {
    const n = norm(ctx.args[i])
    if (['rodada', 'rodadas', 'maratona'].includes(n)) { total = Math.min(10, Math.max(3, +ctx.args[i + 1] || 5)); if (+ctx.args[i + 1]) i++ }
    else if (/^\d+$/.test(n)) total = Math.min(10, Math.max(1, +n))
    else cat = categoria(n, QUIZ_CAT, QUIZ_ALIAS) || cat
  }
  if (ctx.args.length && !cat && total === 1) return ctx.reply('Não conheço essa categoria 🤔 Veja as opções com /quiz categorias')
  const perguntas = shuffle(cat ? QUIZ_CAT[cat] : QUIZ).slice(0, total)
  const placar = {}
  let i = 0, tentaram = new Set()
  const gm = { tipo: total > 1 ? 'quiz (rodada)' : 'quiz' }
  const proxima = async (c) => {
    i++
    if (i >= perguntas.length) {
      encerrar(c.jid)
      if (total === 1) return
      const top = Object.entries(placar).sort((a, b) => b[1] - a[1])
      return c.send(`🏁 *Fim da rodada de quiz!*\n\n${top.length ? top.map(([u, p], k) => `${['🥇', '🥈', '🥉'][k] || `${k + 1}.`} ${tag(u)} — ${p} acerto(s)`).join('\n') : 'Ninguém acertou nada 💀'}`, top.map(([u]) => u))
    }
    await new Promise((r) => setTimeout(r, 2000))
    if (games.get(c.jid) === gm) return mostrar(c)
  }
  const mostrar = (c) => {
    const q = perguntas[i]
    tentaram = new Set()
    clearTimeout(gm.timer)
    gm.timer = setTimeout(async () => { if (games.get(c.jid) !== gm) return; await c.send(`⌛ Ninguém acertou! Era *${q.o[q.r]}*.`); proxima(c) }, 30e3)
    const cab = total > 1 ? `❓ *QUIZ ${i + 1}/${total}*${cat ? ` · ${cat}` : ''}` : `❓ *QUIZ*${cat ? ` · ${cat}` : ''}`
    return c.send(`${cab}\n${q.p}\n\n${q.o.map((o, k) => `*${'abcd'[k]})* ${o}`).join('\n')}\n\n⏱️ 30s · uma tentativa por pessoa · responda a letra`)
  }
  gm.onMsg = async (c) => {
    const q = perguntas[i]
    const t = norm(c.body)
    const idx = t.length === 1 ? 'abcd'.indexOf(t) : q.o.map(norm).indexOf(t)
    if (idx < 0 || tentaram.has(c.sender)) return
    tentaram.add(c.sender)
    if (idx !== q.r) return c.react('❌')
    clearTimeout(gm.timer)
    pontuar(c, c.sender, 10)
    placar[c.sender] = (placar[c.sender] || 0) + 1
    await c.reply(`🏆 ${tag(c.sender)} acertou: *${q.o[q.r]}*! +10 pontos`, { mentions: [c.sender] })
    return proxima(c)
  }
  games.set(ctx.jid, gm)
  return mostrar(ctx)
}

const anagrama = (ctx) => {
  const cat = categoria(ctx.args[0], FORCA_CAT, FORCA_ALIAS)
  if (ctx.args[0] && !cat) return ctx.reply('Não conheço essa categoria 🤔 Veja com /forca categorias')
  const pool = FORCA.filter(([w, c]) => (!cat || c === cat) && /^[a-zà-ú]{5,10}$/i.test(w))
  const [p, c] = pick(pool)
  const base = norm(p)
  let emb = base
  while (emb === base) emb = shuffle(base.split('')).join('')
  return perguntaResposta(ctx, { tipo: 'anagrama', pergunta: `🔀 *ANAGRAMA* — dica: _${c}_\nDesembaralhe: *${emb.toUpperCase()}*`, respostas: [p], seg: 60, pts: 8, revelar: p.toUpperCase() })
}
const continente = (arg) => { const a = norm(arg).replace(/s$/, ''); return a === 'americ' ? 'america' : Object.keys(CONTINENTES).find((k) => k.startsWith(a)) }
const bandeira = (ctx) => {
  const cont = ctx.args[0] ? continente(ctx.args[0]) : null
  if (ctx.args[0] && !cont) return ctx.reply(`Use: /bandeira [continente]\nContinentes: ${Object.values(CONTINENTES).join(', ')}`)
  const [emoji, nomes, c] = pick(PAISES.filter((x) => !cont || x[2] === cont))
  return perguntaResposta(ctx, { tipo: 'bandeira', pergunta: `🏳️ *BANDEIRA*${cont ? ` · ${CONTINENTES[c]}` : ''}\nDe que país é essa?\n\n${emoji}`, respostas: nomes, seg: 30, pts: 5, revelar: nomes[0] })
}
const capital = (ctx) => {
  const inverso = ['inverso', 'pais', 'contrario'].includes(norm(ctx.args[0]))
  const resto = inverso ? ctx.args.slice(1) : ctx.args
  const cont = resto[0] ? continente(resto[0]) : null
  if (resto[0] && !cont) return ctx.reply(`Use: /capital [continente]\nou: /capital inverso [continente] (eu falo a capital, você diz o país)\nContinentes: ${Object.values(CONTINENTES).join(', ')}`)
  const [emoji, nomes, c, caps] = pick(PAISES.filter((x) => x[3] && (!cont || x[2] === cont)))
  const Nome = (x) => x.split(' ').map((w) => (['de', 'do', 'da', 'dos'].includes(w) ? w : w[0].toUpperCase() + w.slice(1))).join(' ')
  if (inverso) return perguntaResposta(ctx, { tipo: 'capital', pergunta: `🏛️ *CAPITAL (inverso)*${cont ? ` · ${CONTINENTES[c]}` : ''}\n*${Nome(caps[0])}* é capital de qual país?`, respostas: nomes, seg: 30, pts: 6, revelar: `${Nome(nomes[0])} ${emoji}` })
  return perguntaResposta(ctx, { tipo: 'capital', pergunta: `🏛️ *CAPITAL*${cont ? ` · ${CONTINENTES[c]}` : ''}\nQual é a capital de *${Nome(nomes[0])}* ${emoji}?`, respostas: caps, seg: 30, pts: 6, revelar: Nome(caps[0]) })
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
  let letra = pick('ABCDEFGILMNOPRSTV'.split('')), qtd = 3
  for (const x of ctx.args) { if (/^[a-z]$/i.test(x)) letra = x.toUpperCase(); else if (/^[3-6]$/.test(x)) qtd = +x }
  const temas = shuffle(TEMAS_ADEDONHA).slice(0, qtd)
  const seg = 40 + qtd * 10
  const gm = {
    tipo: 'adedonha',
    onMsg: async (c) => {
      const partes = c.body.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)
      if (partes.length !== temas.length) return
      if (!partes.every((p) => norm(p).startsWith(letra.toLowerCase()) && norm(p).length >= 2)) return c.react('❌')
      encerrar(c.jid); pontuar(c, c.sender, 10)
      return c.reply(`🏆 ${tag(c.sender)} fechou a adedonha!\n${temas.map((t, i) => `• ${t}: *${partes[i]}*`).join('\n')}\n+10 pontos`, { mentions: [c.sender] })
    },
  }
  games.set(ctx.jid, gm)
  comTempo(ctx, gm, seg, () => ctx.send('⌛ Tempo esgotado! Ninguém completou a adedonha.'))
  return ctx.reply(`✋ *ADEDONHA* — letra *${letra}*\n\nResponda numa mensagem só, separado por vírgula:\n${temas.map((t) => `• ${t}`).join('\n')}\n\nEx.: _${temas.map(() => letra + '...').join(', ')}_\n⏱️ ${seg}s`)
}

const NUMS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣']
const LINHAS = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]]
const velha = async (ctx) => {
  const contraBot = ['bot', 'eu', 'vs', 'cpu'].includes(norm(ctx.args[0])) || !ctx.alvo()
  const oponente = contraBot ? 'BOT' : ctx.alvo()
  if (!contraBot && sameUser(oponente, ctx.sender)) return ctx.reply('Use: /velha @pessoa ou /velha bot')
  if (ocupado(ctx)) return
  const jog = [ctx.sender, oponente]
  const nomeJ = (j) => (j === 'BOT' ? '🤖 eu' : tag(j))
  const ments = jog.filter((j) => j !== 'BOT')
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
        encerrar(c.jid); pontuar(c, c.sender, contraBot ? 5 : 10)
        return c.reply(`${tela()}\n\n🏆 ${tag(c.sender)} venceu${contraBot ? ' de mim' : ''}! +${contraBot ? 5 : 10} pontos`, { mentions: [c.sender] })
      }
      if (tab.every(Boolean)) { encerrar(c.jid); return c.reply(`${tela()}\n\n🤝 Deu velha!`) }
      vez = 1 - vez
      if (contraBot) {
        // jogada do bot: ganha se der, bloqueia, centro, canto, qualquer
        const livres = tab.map((v, k) => (v ? null : k)).filter((k) => k !== null)
        const fecha = (simb) => livres.find((k) => LINHAS.some((l) => l.includes(k) && l.filter((x) => x !== k).every((x) => tab[x] === simb)))
        const jogada = fecha('⭕') ?? (Math.random() < 0.85 ? fecha('❌') : undefined) ?? (livres.includes(4) ? 4 : undefined) ?? pick(livres.filter((k) => [0, 2, 6, 8].includes(k))) ?? pick(livres)
        tab[jogada] = '⭕'
        if (LINHAS.some((l) => l.every((k) => tab[k] === '⭕'))) { encerrar(c.jid); return c.reply(`${tela()}\n\n😈 Eu venci! Joguei na casa ${jogada + 1}. Tenta de novo: /velha bot`) }
        if (tab.every(Boolean)) { encerrar(c.jid); return c.reply(`${tela()}\n\n🤝 Deu velha!`) }
        vez = 0
        return c.reply(`${tela()}\n\n🤖 Joguei na casa ${jogada + 1}. Sua vez, ${tag(jog[0])} (❌)`, { mentions: [jog[0]] })
      }
      return c.reply(`${tela()}\n\nVez de ${tag(jog[vez])} (${vez === 0 ? '❌' : '⭕'}) — mande o número da casa`, { mentions: [jog[vez]] })
    },
  }
  games.set(ctx.jid, gm)
  comTempo(ctx, gm, 120, () => ctx.send('⌛ Jogo da velha abandonado.'))
  return ctx.reply(`⭕❌ *JOGO DA VELHA*\n${nomeJ(jog[0])} ❌  vs  ⭕ ${nomeJ(jog[1])}\n\n${tela()}\n\nComeça ${tag(jog[0])} — mande o número da casa`, { mentions: ments })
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
  { name: 'forca', cat: 'jogos', uso: 'forca [categoria] [fácil|médio|difícil]', desc: 'jogo da forca (690 palavras, 17 categorias) · /forca categorias', run: forca },
  { name: 'quiz', cat: 'jogos', uso: 'quiz [categoria] [rodada 5]', desc: 'perguntas valendo pontos (geral, ciência, história, geografia, futebol, esportes)', run: quiz },
  { name: 'anagrama', cat: 'jogos', uso: 'anagrama [categoria]', desc: 'desembaralhe a palavra', run: anagrama },
  { name: 'velha', aliases: ['jogodavelha', 'ttt'], cat: 'jogos', uso: 'velha @ | velha bot', desc: 'jogo da velha contra alguém ou contra mim', grupo: true, run: velha },
  { name: 'ppt', cat: 'jogos', uso: 'ppt pedra|papel|tesoura', desc: 'contra o bot', run: ppt },
  { name: 'bandeira', cat: 'jogos', uso: 'bandeira [continente]', desc: 'adivinhe o país da bandeira (81 países)', run: bandeira },
  { name: 'capital', aliases: ['capitais'], cat: 'jogos', uso: 'capital [inverso] [continente]', desc: 'adivinhe a capital do país (ou o país da capital)', run: capital },
  { name: 'matematica', aliases: ['mat', 'conta'], cat: 'jogos', uso: 'matematica [fácil|médio|difícil]', desc: 'conta rápida: quem acertar primeiro ganha', run: matematica },
  { name: 'adedonha', aliases: ['stop'], cat: 'jogos', uso: 'adedonha [letra] [3-6 temas]', desc: 'letra + temas: quem completar primeiro ganha', run: adedonha },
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
