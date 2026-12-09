// Alertas de jogos ao vivo: escalação, início, intervalo, 2º tempo, gols, expulsões e fim.
// /alerta Corinthians  → tudo dos jogos do Corinthians (qualquer campeonato)
// /alerta champions    → tudo dos jogos da competição
// Fonte: API pública de placares da ESPN (a mesma do /jogos).
import { data, save } from '../db.js'
import { sessions } from '../sessions.js'
import { fetchJson, norm, agora } from '../lib/utils.js'
import { API, LIGAS, acharLiga, acharTime } from './futebol.js'

const SCAN_MIN = 10 // a cada quantos minutos procura os jogos do dia
const ANTES_MIN = 75 // começa a acompanhar o jogo X minutos antes (escalação sai ~1h antes)

const alertasDo = (g) => (g.alertas ??= [])
const descr = (a) => (a.tipo === 'time' ? `⚽ ${a.nome}` : `🏆 ${LIGAS[a.liga]?.[1] || a.liga}`)
const dataAPI = (ts) => { const a = agora(ts); return `${a.ano}${String(a.mes).padStart(2, '0')}${String(a.dia).padStart(2, '0')}` }

// ---------------- comandos ----------------
async function cmdAlerta(ctx) {
  const lista = alertasDo(ctx.g)
  const args = ctx.args.map(norm)
  const off = args.at(-1) === 'off' || args.at(-1) === 'desligar'
  const on = args.at(-1) === 'on' || args.at(-1) === 'ligar'
  const alvoTxt = ctx.args.slice(0, on || off ? -1 : undefined).join(' ').trim()

  if (!alvoTxt && !off) {
    return ctx.reply(`🔔 *ALERTAS AO VIVO*\n\n${lista.length ? `Ligados neste grupo:\n${lista.map((a) => `• ${descr(a)}`).join('\n')}` : 'Nenhum alerta ligado.'}\n\n` +
      `*Como usar:*\n/alerta Corinthians — tudo dos jogos do time\n/alerta champions — tudo da competição\n/alerta Corinthians off — desliga um\n/alerta off — desliga todos\n\n` +
      `Avisos: 📋 escalação · 🟢 início · ⚽ gols · 🟥 expulsão · ⏸️ intervalo · ▶️ 2º tempo · 🏁 fim\n` +
      `Competições: ${Object.values(LIGAS).map((l) => l[1]).join(', ')}`)
  }
  if (off && !alvoTxt) {
    ctx.g.alertas = []
    save()
    return ctx.reply('🔕 Todos os alertas de jogos deste grupo foram desligados.')
  }

  // competição primeiro (champions, libertadores, brasileirão...), senão time
  let alvo = null
  const liga = acharLiga(alvoTxt)
  if (liga) alvo = { tipo: 'liga', liga }
  else {
    await ctx.react('🔎')
    const t = await acharTime(alvoTxt)
    if (t) alvo = { tipo: 'time', id: String(t.time.id), nome: t.time.shortDisplayName || t.time.displayName, liga: t.liga }
  }
  if (!alvo) return ctx.reply(`❓ Não achei time nem competição "${alvoTxt}".\nEx.: /alerta Corinthians · /alerta Flamengo · /alerta champions · /alerta libertadores`)

  const igual = (a) => a.tipo === alvo.tipo && (a.tipo === 'time' ? a.id === alvo.id : a.liga === alvo.liga)
  if (off) {
    const antes = lista.length
    ctx.g.alertas = lista.filter((a) => !igual(a))
    save()
    return ctx.reply(antes !== ctx.g.alertas.length ? `🔕 Alerta de ${descr(alvo)} desligado.` : `Não tinha alerta de ${descr(alvo)} ligado.`)
  }
  if (lista.some(igual)) return ctx.reply(`🔔 O alerta de ${descr(alvo)} já está ligado. Para desligar: /alerta ${alvoTxt} off`)
  if (lista.length >= 10) return ctx.reply('Limite de 10 alertas por grupo. Desligue algum com /alerta nome off')
  lista.push(alvo)
  save()
  proximoScan = 0 // procura os jogos de novo já
  return ctx.reply(`🔔 *Alerta ligado:* ${descr(alvo)}\nVou avisar aqui escalação, início, gols, intervalo e fim${alvo.tipo === 'time' ? ' de todos os jogos dele' : ' de todos os jogos da competição'}.\nDesligar: /alerta ${alvoTxt} off`)
}

// ---------------- motor ----------------
let proximoScan = 0
let jogos = new Map() // id do evento -> { liga, ts, casaId, foraId, nome }
let rodando = false

const estado = (id, ts = Date.now()) => ((data.alertasEv ??= {})[id] ??= { vistos: [], fases: {}, ts })

function inscritos(j) {
  const grupos = []
  for (const [jid, g] of Object.entries(data.groups || {})) {
    if (!g.alertas?.length || !g.bot || g.ativado === false) continue
    if (g.alertas.some((a) => (a.tipo === 'liga' ? a.liga === j.liga : a.id === j.casaId || a.id === j.foraId))) grupos.push([jid, g])
  }
  return grupos
}

async function procurarJogos() {
  const todos = Object.values(data.groups || {}).flatMap((g) => (g.bot && g.ativado !== false ? g.alertas || [] : []))
  if (!todos.length) { jogos = new Map(); return }
  // time: procura em todas as competições; competição: só nela
  const ligas = todos.some((a) => a.tipo === 'time') ? Object.keys(LIGAS) : [...new Set(todos.map((a) => a.liga))]
  const dias = [dataAPI(Date.now()), dataAPI(Date.now() + 86400e3)] // hoje e amanhã (jogos depois da meia-noite UTC)
  const novos = new Map()
  for (const liga of ligas) {
    for (const d of dias) {
      const r = await fetchJson(`${API}/${LIGAS[liga][0]}/scoreboard?dates=${d}&lang=pt&region=br`).catch(() => null)
      for (const e of r?.events || []) {
        const c = e.competitions?.[0]?.competitors || []
        const casa = c.find((x) => x.homeAway === 'home') || c[0], fora = c.find((x) => x.homeAway === 'away') || c[1]
        const j = { id: e.id, liga, ts: Date.parse(e.date), casaId: String(casa?.team?.id), foraId: String(fora?.team?.id), estadoApi: e.status?.type?.state }
        if (inscritos(j).length) novos.set(e.id, j)
      }
    }
  }
  jogos = novos
}

const nomeT = (c) => c?.team?.shortDisplayName || c?.team?.displayName || '?'
function placar(comp) {
  const c = comp?.competitors || []
  const casa = c.find((x) => x.homeAway === 'home') || c[0], fora = c.find((x) => x.homeAway === 'away') || c[1]
  const sc = (x) => (typeof x?.score === 'object' ? x.score?.displayValue : x?.score) ?? '0'
  return { casa, fora, txt: `${nomeT(casa)} *${sc(casa)} x ${sc(fora)}* ${nomeT(fora)}` }
}

// "Gol! Barcelona 1, Manchester City 0." / "Fim do primeiro tempo, Barcelona 1, Manchester City 0."
function placarDoTexto(t = '') {
  const m = t.match(/(?:Gol!|tempo,)\s*(.+?)\s(\d+),\s*(.+?)\s(\d+)\./)
  return m ? `${m[1]} *${m[2]} x ${m[4]}* ${m[3]}` : null
}

function textoEscalacao(s, titulo) {
  const blocos = (s.rosters || []).map((t) => {
    const tit = (t.roster || []).filter((p) => p.starter).sort((a, b) => (+a.formationPlace || 99) - (+b.formationPlace || 99))
    if (!tit.length) return null
    const nomes = tit.map((p) => `${p.jersey ? p.jersey + ' ' : ''}${p.athlete?.shortName || p.athlete?.displayName}`).join(', ')
    return `👕 *${t.team?.displayName}*${t.formation ? ` (${t.formation})` : ''}\n${nomes}`
  }).filter(Boolean)
  return blocos.length === 2 ? `📋 *ESCALAÇÕES* — ${titulo}\n\n${blocos.join('\n\n')}` : null
}

async function enviar(j, texto) {
  for (const [jid, g] of inscritos(j)) {
    const bot = sessions.get(g.ultimoBot)
    if (!bot?.ready) continue
    await bot.sock.sendMessage(jid, { text: texto }).catch((e) => console.error('alerta', jid, e.message))
    await new Promise((r) => setTimeout(r, 800))
  }
}

async function acompanhar(j) {
  const s = await fetchJson(`${API}/${LIGAS[j.liga][0]}/summary?event=${j.id}&lang=pt&region=br`).catch(() => null)
  if (!s) return
  const comp = s.header?.competitions?.[0]
  const st = comp?.status?.type || {}
  const p = placar(comp)
  const camp = LIGAS[j.liga][1]
  const hora = agora(j.ts).hm
  const titulo = `${nomeT(p.casa)} x ${nomeT(p.fora)} (${camp}, ${hora})`
  const E = estado(j.id, j.ts)
  const novo = !E.iniciado
  E.iniciado = true
  const eventos = s.keyEvents || []

  // bot ligou no meio do jogo: não despeja tudo que já aconteceu
  if (novo && st.state !== 'pre') {
    const clock = parseInt(comp?.status?.displayClock) || 0
    if (st.state === 'post' || clock > 10) {
      E.vistos = eventos.map((x) => x.id)
      Object.assign(E.fases, { escalacao: true, inicio: true, intervalo: /half|2nd|second/i.test(st.name) || clock > 45, segundo: clock > 46, fim: st.state === 'post' })
      save()
      return
    }
  }

  if (!E.fases.escalacao) {
    const t = textoEscalacao(s, titulo)
    if (t) { E.fases.escalacao = true; save(); await enviar(j, t) }
  }
  for (const ev of eventos) {
    if (E.vistos.includes(ev.id)) continue
    E.vistos.push(ev.id)
    const tipo = ev.type?.type || ''
    const min = ev.clock?.displayValue ? ` ${ev.clock.displayValue}` : ''
    let msg = null
    if (tipo === 'kickoff' && !E.fases.inicio) { E.fases.inicio = true; msg = `🟢 *COMEÇOU!*\n${p.txt.replace(/\*\d+ x \d+\*/, 'x')}\n🏆 ${camp}` }
    else if (ev.scoringPlay || /^goal/.test(tipo)) {
      const anotou = ev.participants?.[0]?.athlete?.displayName
      const assist = ev.participants?.[1]?.athlete?.displayName
      const placarGol = placarDoTexto(ev.text) || p.txt
      E.placar = placarGol
      const jeito = /header/.test(tipo) ? ' (de cabeça)' : /penalty/.test(tipo) ? ' (de pênalti)' : /own/.test(tipo) ? ' (contra)' : ''
      msg = `⚽ *GOOOL${ev.team?.displayName ? ` DO ${ev.team.displayName.toUpperCase()}` : ''}!*${min}\n${anotou ? `👟 ${anotou}${jeito}${assist ? ` · 🅰️ ${assist}` : ''}\n` : ''}\n${placarGol}`
    } else if (/red-card/.test(tipo)) {
      msg = `🟥 *EXPULSO!*${min} ${ev.participants?.[0]?.athlete?.displayName || ''}${ev.team?.displayName ? ` (${ev.team.displayName})` : ''}\n${p.txt}`
    } else if (tipo === 'halftime' && !E.fases.intervalo) { E.fases.intervalo = true; E.placar = placarDoTexto(ev.text) || E.placar; msg = `⏸️ *INTERVALO*\n${E.placar || p.txt}` }
    else if (tipo === 'start-2nd-half' && !E.fases.segundo) { E.fases.segundo = true; msg = `▶️ *COMEÇA O 2º TEMPO*\n${E.placar || p.txt.replace(/\*\d+ x \d+\*/, '*0 x 0*')}` }
    if (msg) { save(); await enviar(j, msg) }
  }
  if (st.state === 'post' && !E.fases.fim) {
    E.fases.fim = true
    save()
    await enviar(j, `🏁 *FIM DE JOGO*\n${p.txt}\n🏆 ${camp}${st.detail && !/final|finaliz/i.test(st.detail) ? ` · ${st.detail}` : ''}`)
  }
  save()
}

export async function checarAlertas() {
  if (rodando) return
  rodando = true
  try {
    if (Date.now() >= proximoScan) {
      proximoScan = Date.now() + SCAN_MIN * 60e3
      await procurarJogos()
      // limpa jogos antigos da memória
      const lim = Date.now() - 2 * 86400e3
      for (const [id, e] of Object.entries(data.alertasEv || {})) if ((e.ts || 0) < lim) delete data.alertasEv[id]
    }
    for (const j of jogos.values()) {
      const E = estado(j.id, j.ts)
      if (E.fases.fim) continue
      if (Date.now() < j.ts - ANTES_MIN * 60e3) continue // ainda longe
      if (Date.now() > j.ts + 5 * 3600e3) continue // muito velho
      await acompanhar(j).catch((e) => console.error('alerta jogo', j.id, e.message))
    }
  } finally { rodando = false }
}

export default [
  { name: 'alerta', aliases: ['alertas', 'avisojogo', 'aovivoalerta'], cat: 'futebol', grupo: true, admin: true, lento: true,
    uso: 'alerta <time|competição> [off]', desc: 'avisa escalação, início, gols, intervalo e fim dos jogos de um time ou competição', run: cmdAlerta },
]
