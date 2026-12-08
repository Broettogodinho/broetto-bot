// Futebol: jogos do dia, ao vivo, tabela e agenda do time (API pública de placares da ESPN, sem chave)
import config from '../../config.js'
import { fetchJson, fetchBuffer, norm, agora } from '../lib/utils.js'

const API = 'https://site.api.espn.com/apis/site/v2/sports/soccer'
const API_TABELA = 'https://site.api.espn.com/apis/v2/sports/soccer'

export const LIGAS = {
  brasileirao: ['bra.1', 'Brasileirão Série A', ['serie a', 'seriea', 'br', 'brasileiro', 'brasil']],
  serieb: ['bra.2', 'Brasileirão Série B', ['serie b', 'b']],
  copadobrasil: ['bra.copa_do_brazil', 'Copa do Brasil', ['copa do brasil', 'cdb']],
  libertadores: ['conmebol.libertadores', 'Libertadores', ['liberta', 'lib']],
  sulamericana: ['conmebol.sudamericana', 'Sul-Americana', ['sula', 'sudamericana']],
  paulistao: ['bra.camp.paulista', 'Paulistão', ['paulista']],
  carioca: ['bra.camp.carioca', 'Carioca', ['cariocao']],
  champions: ['uefa.champions', 'Champions League', ['ucl', 'liga dos campeoes']],
  premier: ['eng.1', 'Premier League', ['inglaterra', 'ingles', 'epl']],
  laliga: ['esp.1', 'La Liga', ['espanha', 'espanhol']],
  italiano: ['ita.1', 'Serie A Italiana', ['italia', 'calcio']],
  bundesliga: ['ger.1', 'Bundesliga', ['alemanha', 'alemao']],
  frances: ['fra.1', 'Ligue 1', ['franca', 'ligue1']],
  mls: ['usa.1', 'MLS', ['eua']],
  mundial: ['fifa.cwc', 'Mundial de Clubes', ['mundialdeclubes']],
  copadomundo: ['fifa.world', 'Copa do Mundo', ['copa', 'mundo']],
}
const PRINCIPAIS = ['brasileirao', 'serieb', 'copadobrasil', 'libertadores', 'sulamericana', 'champions', 'premier', 'laliga']

function acharLiga(txt) {
  const t = norm(txt).replace(/\s+/g, ' ')
  if (!t) return null
  for (const [k, [, , apelidos]] of Object.entries(LIGAS)) if (k === t.replace(/\s/g, '') || apelidos.includes(t)) return k
  return null
}
const dataAPI = (ts) => { const a = agora(ts); return `${a.ano}${String(a.mes).padStart(2, '0')}${String(a.dia).padStart(2, '0')}` }
const horaBR = (iso) => agora(new Date(iso).getTime()).hm

async function jogosDaLiga(liga, dia) {
  const [id, nome] = LIGAS[liga]
  const r = await fetchJson(`${API}/${id}/scoreboard?dates=${dia}&lang=pt&region=br`).catch(() => null)
  return (r?.events || []).map((e) => ({ ...resumoJogo(e), liga: nome }))
}

// placar pode vir como texto ("2") ou objeto ({ value: 2, displayValue: "2" }) dependendo do endpoint
const placarTxt = (x) => (x && typeof x === 'object' ? x.displayValue ?? (x.value != null ? String(Math.round(x.value)) : '') : x ?? '')
const nomeCampeonato = (e) => {
  const slug = e.league?.slug || e.season?.slug || ''
  const achada = Object.values(LIGAS).find(([id]) => id === slug)
  return achada ? achada[1] : (e.league?.name || e.season?.displayName || e.season?.name || '').replace(/^\d{4}(-\d{2,4})?\s*/, '').trim()
}

function resumoJogo(e) {
  const c = e.competitions?.[0] || {}
  const casa = c.competitors?.find((x) => x.homeAway === 'home') || c.competitors?.[0]
  const fora = c.competitors?.find((x) => x.homeAway === 'away') || c.competitors?.[1]
  const st = e.status?.type || c.status?.type || {}
  return {
    casa: casa?.team?.shortDisplayName || casa?.team?.displayName || '?',
    fora: fora?.team?.shortDisplayName || fora?.team?.displayName || '?',
    gc: placarTxt(casa?.score), gf: placarTxt(fora?.score),
    ts: Date.parse(e.date) || 0, id: e.id, campeonato: nomeCampeonato(e),
    estado: st.state, // pre | in | post
    detalhe: st.shortDetail || st.detail || '',
    hora: horaBR(e.date), data: agora(new Date(e.date).getTime()).data,
  }
}

function linhaJogo(j) {
  if (j.estado === 'in') return `🔴 ${j.casa} *${j.gc} x ${j.gf}* ${j.fora}  _${j.detalhe}_`
  if (j.estado === 'post') return `✅ ${j.casa} *${j.gc} x ${j.gf}* ${j.fora}`
  return `🕒 ${j.hora}  ${j.casa} x ${j.fora}`
}

function agrupar(jogos) {
  const por = {}
  for (const j of jogos) (por[j.liga] ??= []).push(j)
  return Object.entries(por).map(([l, js]) => `🏆 *${l}*\n${js.map(linhaJogo).join('\n')}`).join('\n\n')
}

async function jogosDoDia(ligas, dia) {
  const lista = await Promise.all(ligas.map((l) => jogosDaLiga(l, dia)))
  return lista.flat()
}

// ---------- agenda de um time ----------
async function acharTime(nome) {
  const alvo = norm(nome)
  for (const liga of ['brasileirao', 'serieb', 'libertadores', 'premier', 'laliga', 'italiano', 'bundesliga', 'frances', 'champions']) {
    const r = await fetchJson(`${API}/${LIGAS[liga][0]}/teams`).catch(() => null)
    const times = r?.sports?.[0]?.leagues?.[0]?.teams?.map((t) => t.team) || []
    const t = times.find((x) => [x.displayName, x.shortDisplayName, x.name, x.nickname, x.abbreviation].filter(Boolean).map(norm).some((n) => n === alvo))
      || times.find((x) => [x.displayName, x.shortDisplayName, x.name].filter(Boolean).map(norm).some((n) => n.includes(alvo) || alvo.includes(n)))
    if (t) return { time: t, liga }
  }
  return null
}

// ---------- agenda do dia ----------
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const EMOJI_LIGA = { brasileirao: '🇧🇷', serieb: '🇧🇷', copadobrasil: '🏆', libertadores: '🌎', sulamericana: '🌎', paulistao: '🇧🇷', carioca: '🇧🇷', champions: '⭐', premier: '🏴', laliga: '🇪🇸', italiano: '🇮🇹', bundesliga: '🇩🇪', frances: '🇫🇷', mls: '🇺🇸', mundial: '🌍', copadomundo: '🌍' }
const LIGAS_AGENDA = ['brasileirao', 'copadobrasil', 'libertadores', 'sulamericana', 'serieb', 'paulistao', 'carioca', 'champions', 'premier', 'laliga', 'italiano', 'bundesliga', 'frances', 'mundial', 'copadomundo']

/** texto da agenda do dia (dias: 0 hoje, 1 amanhã). Devolve null se não houver jogos. */
async function agendaEspn(dias = 0) {
  const ts = Date.now() + dias * 86400e3
  const a = agora(ts)
  const porLiga = await Promise.all(LIGAS_AGENDA.map(async (l) => [l, await jogosDaLiga(l, dataAPI(ts))]))
  const comJogos = porLiga.filter(([, js]) => js.length)
  if (!comJogos.length) return null
  const total = comJogos.reduce((n, [, js]) => n + js.length, 0)
  const blocos = comJogos.map(([l, js]) => {
    const canal = config.canais?.[l]
    const linhas = js.sort((x, y) => x.hora.localeCompare(y.hora)).map((j) => {
      if (j.estado === 'in') return `🔴 ${j.casa} *${j.gc} x ${j.gf}* ${j.fora} _(${j.detalhe})_`
      if (j.estado === 'post') return `✅ ${j.casa} *${j.gc} x ${j.gf}* ${j.fora}`
      return `⏰ *${j.hora}* · ${j.casa} x ${j.fora}`
    })
    return `${EMOJI_LIGA[l] || '🏆'} *${LIGAS[l][1].toUpperCase()}*\n${linhas.join('\n')}${canal ? `\n📺 _${canal}_` : ''}`
  })
  const titulo = dias === 1 ? 'AGENDA DE AMANHÃ' : 'AGENDA DO DIA'
  return `⚽📅 *${titulo}* — ${SEMANA[a.semana]}, ${a.data}\n_${total} jogo${total > 1 ? 's' : ''} · horário de Brasília_\n\n${blocos.join('\n\n')}\n\n_📺 canais por campeonato, podem mudar. Placar ao vivo: /aovivo_`
}

// ---------- onde passa cada jogo: futebolnatv.com.br (HTML público, robots liberado) ----------
const FNTV = 'https://www.futebolnatv.com.br'
const limpa = (h) => (h || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()

/** jogos do dia com canais, como aparecem no futebolnatv (dias: -1 ontem, 0 hoje, 1 amanhã) */
export async function jogosNaTv(dias = 0) {
  const caminho = dias === 1 ? '/jogos-amanha' : dias === -1 ? '/jogos-ontem' : '/'
  const html = (await fetchBuffer(FNTV + caminho)).toString('utf8')
  return html.split(/<article class="match[^"]*"/).slice(1).map((a) => {
    a = a.slice(0, a.indexOf('</article>'))
    const head = (a.match(/<div class="m-head">([\s\S]*?)<\/div>/) || [])[1] || ''
    const canaisHtml = (a.match(/<div class="m-channels">([\s\S]*?)<\/div>/) || [])[1] || ''
    const [casa, fora] = [...a.matchAll(/<span class="m-name">([\s\S]*?)<\/span>/g)].map((m) => limpa(m[1]))
    return {
      liga: limpa((head.match(/<b>([\s\S]*?)<\/b>/) || [])[1]),
      hora: limpa((a.match(/<div class="m-time">\s*<strong>([\s\S]*?)<\/strong>/) || [])[1]),
      casa, fora,
      canais: [...canaisHtml.matchAll(/<b>([\s\S]*?)<\/b>/g)].map((m) => limpa(m[1])).filter(Boolean),
      status: (a.match(/data-status="([^"]+)"/) || [])[1] || '',
    }
  }).filter((j) => j.casa && j.fora)
}

// compara nomes de times entre fontes ("Man City" x "Manchester City", "Villareal" x "Villarreal")
const nomeTime = (t) => norm(t).replace(/\bman\b/g, 'manchester').replace(/\butd\b/g, 'united').replace(/\b(fc|cf|sc|ec|ac|afc|club|clube|de|da|do)\b/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
function mesmoTime(a, b) {
  const x = nomeTime(a), y = nomeTime(b)
  if (!x || !y) return false
  if (x === y || x.includes(y) || y.includes(x)) return true
  const tx = x.split(' ').filter((p) => p.length >= 4), ty = y.split(' ').filter((p) => p.length >= 4)
  return tx.some((p) => ty.some((q) => p.slice(0, 5) === q.slice(0, 5)))
}

function emojiLiga(nome) {
  const n = norm(nome)
  if (/copa do brasil/.test(n)) return '🏆'
  if (/brasileir|paulista|carioca|mineiro|gaucho|baiano|pernambucano|cearense|paranaense/.test(n)) return '🇧🇷'
  if (/libertadores|sul-americana|sulamericana|conmebol/.test(n)) return '🌎'
  if (/champions|europa league|conference/.test(n)) return '⭐'
  if (/premier|ingles|inglaterra|fa cup/.test(n)) return '🏴'
  if (/la liga|espanhol|copa do rei/.test(n)) return '🇪🇸'
  if (/italian|serie a tim|coppa/.test(n)) return '🇮🇹'
  if (/bundesliga|alem/.test(n)) return '🇩🇪'
  if (/ligue 1|frances/.test(n)) return '🇫🇷'
  if (/portug/.test(n)) return '🇵🇹'
  if (/argentin/.test(n)) return '🇦🇷'
  if (/feminin/.test(n)) return '👩'
  if (/mundial|copa do mundo|eliminatorias|amistoso/.test(n)) return '🌍'
  return '⚽'
}

/** texto da agenda do dia (dias: 0 hoje, 1 amanhã). Devolve null se não houver jogos. */
export async function textoAgenda(dias = 0) {
  let tv = []
  try { tv = await jogosNaTv(dias) } catch (e) { console.error('futebolnatv:', e.message) }
  if (!tv.length) return agendaEspn(dias)

  // placar ao vivo/final vem da ESPN (quando der para casar o jogo)
  const ts = Date.now() + dias * 86400e3
  const espn = dias === 1 ? [] : (await Promise.all(LIGAS_AGENDA.map((l) => jogosDaLiga(l, dataAPI(ts))))).flat()
  const placar = (j) => espn.find((e) => e.hora === j.hora && (mesmoTime(e.casa, j.casa) || mesmoTime(e.fora, j.fora)))

  const grupos = new Map()
  for (const j of tv) {
    if (!grupos.has(j.liga)) grupos.set(j.liga, [])
    grupos.get(j.liga).push(j)
  }
  const blocos = [...grupos].map(([liga, js]) => {
    const linhas = js.sort((x, y) => x.hora.localeCompare(y.hora)).map((j) => {
      const e = placar(j)
      const tvs = j.canais.length ? `\n      📺 ${j.canais.join(', ')}` : ''
      if (e?.estado === 'in') return `🔴 ${j.casa} *${e.gc} x ${e.gf}* ${j.fora} _(${e.detalhe})_${tvs}`
      if (e?.estado === 'post') return `✅ ${j.casa} *${e.gc} x ${e.gf}* ${j.fora}`
      return `⏰ *${j.hora}* · ${j.casa} x ${j.fora}${tvs}`
    })
    return `${emojiLiga(liga)} *${liga.toUpperCase()}*\n${linhas.join('\n')}`
  })
  const a = agora(ts)
  const titulo = dias === 1 ? 'AGENDA DE AMANHÃ' : 'AGENDA DO DIA'
  return `⚽📅 *${titulo}* — ${SEMANA[a.semana]}, ${a.data}\n_${tv.length} jogo${tv.length > 1 ? 's' : ''} · horário de Brasília_\n\n${blocos.join('\n\n')}\n\n_📺 Onde assistir: futebolnatv.com.br · placar ao vivo: /aovivo_`
}

export default [
  {
    name: 'jogos', aliases: ['jogoshoje', 'placar', 'placares', 'futebol'], cat: 'futebol', lento: true,
    uso: 'jogos [liga] [amanha|ontem]', desc: 'jogos do dia com placar e horário (Brasileirão, Libertadores, Champions…)',
    run: async (ctx) => {
      let dias = 0
      const resto = ctx.args.filter((a) => {
        const n = norm(a)
        if (n === 'amanha') { dias = 1; return false }
        if (n === 'ontem') { dias = -1; return false }
        if (n === 'hoje') return false
        return true
      }).join(' ')
      const liga = acharLiga(resto)
      if (resto && !liga) return ctx.reply(`❓ Não conheço a liga "${resto}". Veja em */ligas*`)
      const ts = Date.now() + dias * 86400e3
      const jogos = await jogosDoDia(liga ? [liga] : PRINCIPAIS, dataAPI(ts))
      const quando = dias === 1 ? 'amanhã' : dias === -1 ? 'ontem' : 'hoje'
      if (!jogos.length) return ctx.reply(`⚽ Nenhum jogo ${quando}${liga ? ` no ${LIGAS[liga][1]}` : ' nas principais ligas'}.\nTente */jogos amanha* ou */jogos ${liga || 'champions'}*`)
      return ctx.reply(`⚽ *JOGOS DE ${quando.toUpperCase()}* (${agora(ts).data})\n_horário de Brasília_\n\n${agrupar(jogos)}`)
    },
  },
  {
    name: 'aovivo', aliases: ['live'], cat: 'futebol', lento: true, desc: 'jogos rolando agora',
    run: async (ctx) => {
      const jogos = (await jogosDoDia(Object.keys(LIGAS), dataAPI(Date.now()))).filter((j) => j.estado === 'in')
      if (!jogos.length) return ctx.reply('🔴 Nenhum jogo ao vivo agora. Veja */jogos* para os horários de hoje.')
      return ctx.reply(`🔴 *AO VIVO AGORA*\n\n${agrupar(jogos)}`)
    },
  },
  {
    name: 'tabela', aliases: ['classificacao'], cat: 'futebol', lento: true, uso: 'tabela [liga]', desc: 'classificação do campeonato (padrão: Brasileirão)',
    run: async (ctx) => {
      const liga = acharLiga(ctx.text) || (ctx.text ? null : 'brasileirao')
      if (!liga) return ctx.reply(`❓ Não conheço a liga "${ctx.text}". Veja em */ligas*`)
      const [id, nome] = LIGAS[liga]
      const r = await fetchJson(`${API_TABELA}/${id}/standings?lang=pt&region=br`)
      const grupos = (r.children?.length ? r.children : [r]).filter((g) => g.standings?.entries?.length)
      if (!grupos.length) return ctx.reply(`📊 Tabela do ${nome} indisponível agora (campeonato fora de temporada ou em mata-mata).`)
      const stat = (e, n) => e.stats?.find((s) => s.name === n)
      const blocos = grupos.slice(0, 8).map((g) => {
        const linhas = g.standings.entries
          .map((e) => ({ e, pos: stat(e, 'rank')?.value ?? 0 }))
          .sort((a, b) => a.pos - b.pos)
          .map(({ e }, i, arr) => {
            const pos = i + 1
            const icone = liga === 'brasileirao' ? (pos <= 4 ? '🟦' : pos <= 6 ? '🟩' : pos > arr.length - 4 ? '🟥' : '▫️') : '▫️'
            const nomeT = (e.team.shortDisplayName || e.team.displayName).slice(0, 14)
            return `${icone}${String(pos).padStart(2, ' ')}. ${nomeT} — *${stat(e, 'points')?.displayValue ?? '?'}* pts (${stat(e, 'gamesPlayed')?.displayValue ?? '?'}j, SG ${stat(e, 'pointDifferential')?.displayValue ?? '?'})`
          })
        return `${grupos.length > 1 ? `*${g.name || g.abbreviation}*\n` : ''}${linhas.join('\n')}`
      })
      const legenda = liga === 'brasileirao' ? '\n\n🟦 Libertadores  🟩 pré-Liberta  🟥 rebaixamento' : ''
      return ctx.reply(`📊 *${nome.toUpperCase()}*\n\n${blocos.join('\n\n')}${legenda}`)
    },
  },
  {
    name: 'time', aliases: ['proximojogo', 'agendatime'], cat: 'futebol', lento: true, uso: 'time nome', desc: 'últimos resultados e próximos jogos de um time',
    run: async (ctx) => {
      if (!ctx.text) return ctx.reply('Use: /time Corinthians')
      const achado = await acharTime(ctx.text)
      if (!achado) return ctx.reply(`❓ Não achei o time "${ctx.text}". Tente o nome como aparece na tabela (ex.: /time Palmeiras).`)
      const { time, liga } = achado
      const [id] = LIGAS[liga]
      // agenda do time em todas as competições + na liga dele (a ESPN às vezes só traz um pedaço em cada)
      const urls = [
        `${API}/all/teams/${time.id}/schedule?lang=pt&region=br`,
        `${API}/all/teams/${time.id}/schedule?fixture=true&lang=pt&region=br`,
        `${API}/${id}/teams/${time.id}/schedule?lang=pt&region=br`,
        `${API}/${id}/teams/${time.id}/schedule?fixture=true&lang=pt&region=br`,
      ]
      const respostas = await Promise.all(urls.map((u) => fetchJson(u).catch(() => null)))
      const vistos = new Set()
      const jogos = respostas.flatMap((r) => r?.events || []).map(resumoJogo)
        .filter((j) => j.ts && !vistos.has(j.id || j.ts + j.casa) && vistos.add(j.id || j.ts + j.casa))
        .sort((a, b) => a.ts - b.ts)
      const agoraTs = Date.now()
      const vivo = jogos.find((j) => j.estado === 'in')
      const ult = jogos.filter((j) => j.estado === 'post' && j.ts <= agoraTs).slice(-5).reverse()
      const prox = jogos.filter((j) => j.estado === 'pre' && j.ts > agoraTs).slice(0, 5)
      const anoAtual = agora().ano
      const dataJ = (j) => { const a = agora(j.ts); return a.ano !== anoAtual ? `${a.data}/${String(a.ano).slice(2)}` : a.data }
      const camp = (j) => (j.campeonato ? `\n      _${j.campeonato}_` : '')
      const fmtProx = (j) => `📅 *${dataJ(j)}* ${j.hora} · ${j.casa} x ${j.fora}${camp(j)}`
      const fmtUlt = (j) => {
        const meu = mesmoTime(j.casa, time.displayName) ? [j.gc, j.gf] : [j.gf, j.gc]
        const r = +meu[0] > +meu[1] ? '🟢' : +meu[0] < +meu[1] ? '🔴' : '⚪'
        return `${r} ${dataJ(j)} · ${j.casa} *${j.gc} x ${j.gf}* ${j.fora}${camp(j)}`
      }
      return ctx.reply([
        `⚽ *${time.displayName.toUpperCase()}*`,
        vivo ? `\n🔴 *AO VIVO:* ${vivo.casa} *${vivo.gc} x ${vivo.gf}* ${vivo.fora} _${vivo.detalhe}_` : '',
        prox.length ? `\n*Próximos jogos*\n${prox.map(fmtProx).join('\n')}` : '\n_Sem próximos jogos marcados ainda._',
        ult.length ? `\n*Últimos resultados*\n${ult.map(fmtUlt).join('\n')}\n_🟢 vitória · ⚪ empate · 🔴 derrota_` : '',
        '\n_horário de Brasília_',
      ].filter(Boolean).join('\n'))
    },
  },
  {
    name: 'agenda', aliases: ['agendadodia', 'agendafutebol', 'jogosnatv', 'ondeassistir'], cat: 'futebol', lento: true,
    uso: 'agenda [amanha]', desc: 'agenda do dia: todos os jogos em ordem de horário e onde costuma passar',
    run: async (ctx) => {
      const dias = norm(ctx.args[0]) === 'amanha' ? 1 : 0
      const txt = await textoAgenda(dias)
      return ctx.reply(txt || `📅 Não tem jogo das principais ligas ${dias ? 'amanhã' : 'hoje'} 😴\nTente */agenda amanha*`)
    },
  },
  {
    name: 'agendadiaria', aliases: ['autoagenda'], cat: 'futebol', grupo: true, admin: true,
    uso: 'agendadiaria 08:00|off', desc: 'o bot posta a agenda do dia sozinho todo dia nesse horário (admins)',
    run: async (ctx) => {
      const { validaHora, fmtHora } = await import('../lib/utils.js')
      const { save } = await import('../db.js')
      const v = (ctx.args[0] || '').toLowerCase()
      if (v === 'off') { ctx.g.agendaDiaria = null; save(); return ctx.reply('📅 Agenda diária desligada.') }
      if (!validaHora(v)) return ctx.reply(`Use: */agendadiaria 08:00* (ou off)\nAgora: ${ctx.g.agendaDiaria || 'desligada'}`)
      ctx.g.agendaDiaria = fmtHora(v)
      save()
      return ctx.reply(`📅 Combinado! Todo dia às *${ctx.g.agendaDiaria}* eu posto a agenda dos jogos aqui. ⚽`)
    },
  },
  {
    name: 'ligas', aliases: ['campeonatos'], cat: 'futebol', desc: 'ligas disponíveis para /jogos e /tabela',
    run: (ctx) => ctx.reply(`🏆 *LIGAS*\n\n${Object.entries(LIGAS).map(([k, [, n]]) => `• *${k}* — ${n}`).join('\n')}\n\nEx.: */jogos libertadores*, */tabela premier*, */jogos amanha*`),
  },
]

