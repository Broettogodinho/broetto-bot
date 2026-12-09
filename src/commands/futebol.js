// Futebol: jogos do dia, ao vivo, tabela e agenda do time (API pública de placares da ESPN, sem chave)
import config from '../../config.js'
import { fetchJson, fetchBuffer, norm, agora } from '../lib/utils.js'

export const API = 'https://site.api.espn.com/apis/site/v2/sports/soccer'
const API_TABELA = 'https://site.api.espn.com/apis/v2/sports/soccer'

export const LIGAS = {
  // Brasil
  brasileirao: ['bra.1', 'Brasileirão Série A', ['serie a', 'seriea', 'br', 'brasileiro', 'brasil']],
  serieb: ['bra.2', 'Brasileirão Série B', ['serie b', 'b']],
  seriec: ['bra.3', 'Brasileirão Série C', ['serie c', 'c']],
  copadobrasil: ['bra.copa_do_brazil', 'Copa do Brasil', ['copa do brasil', 'cdb']],
  nordeste: ['bra.copa_do_nordeste', 'Copa do Nordeste', ['copa do nordeste', 'nordestao']],
  paulistao: ['bra.camp.paulista', 'Paulistão', ['paulista']],
  carioca: ['bra.camp.carioca', 'Carioca', ['cariocao']],
  mineiro: ['bra.camp.mineiro', 'Campeonato Mineiro', ['campeonato mineiro']],
  gaucho: ['bra.camp.gaucho', 'Gauchão', ['gauchao', 'campeonato gaucho']],
  // América do Sul
  libertadores: ['conmebol.libertadores', 'Libertadores', ['liberta', 'lib']],
  sulamericana: ['conmebol.sudamericana', 'Sul-Americana', ['sula', 'sudamericana']],
  recopa: ['conmebol.recopa', 'Recopa Sul-Americana', ['recopa sul americana', 'recopa sulamericana']],
  copaamerica: ['conmebol.america', 'Copa América', ['copa america']],
  eliminatorias: ['fifa.worldq.conmebol', 'Eliminatórias Sul-Americanas', ['eliminatoria', 'eliminatorias da copa']],
  argentino: ['arg.1', 'Campeonato Argentino', ['argentina', 'liga argentina']],
  copaargentina: ['arg.copa', 'Copa Argentina', ['copa argentina']],
  colombiano: ['col.1', 'Campeonato Colombiano', ['colombia']],
  chileno: ['chi.1', 'Campeonato Chileno', ['chile']],
  uruguaio: ['uru.1', 'Campeonato Uruguaio', ['uruguai']],
  // Mundo / FIFA
  intercontinental: ['fifa.intercontinental_cup', 'Copa Intercontinental', ['copa intercontinental', 'intercontinental fifa', 'mundial fifa']],
  mundial: ['fifa.cwc', 'Mundial de Clubes', ['mundialdeclubes', 'mundial de clubes', 'cwc']],
  copadomundo: ['fifa.world', 'Copa do Mundo', ['copa', 'mundo', 'copa do mundo']],
  amistosos: ['fifa.friendly', 'Amistosos de Seleções', ['amistoso', 'amistosos', 'selecoes']],
  // Europa
  champions: ['uefa.champions', 'Champions League', ['ucl', 'liga dos campeoes']],
  europaleague: ['uefa.europa', 'Europa League', ['europa league', 'liga europa', 'uel']],
  conference: ['uefa.europa.conf', 'Conference League', ['conference league', 'uecl']],
  nations: ['uefa.nations', 'Liga das Nações', ['nations league', 'liga das nacoes']],
  supercopauefa: ['uefa.super_cup', 'Supercopa da UEFA', ['supercopa europeia', 'supercopa uefa']],
  premier: ['eng.1', 'Premier League', ['inglaterra', 'ingles', 'epl']],
  championship: ['eng.2', 'Championship (Inglaterra)', ['ingles 2', 'segunda inglesa']],
  facup: ['eng.fa', 'FA Cup', ['fa cup', 'copa da inglaterra']],
  copadaliga: ['eng.league_cup', 'Copa da Liga Inglesa', ['carabao', 'carabao cup', 'league cup']],
  laliga: ['esp.1', 'La Liga', ['espanha', 'espanhol']],
  copadorei: ['esp.copa_del_rey', 'Copa do Rei', ['copa del rey', 'copa do rei']],
  italiano: ['ita.1', 'Serie A Italiana', ['italia', 'calcio']],
  copaitalia: ['ita.coppa_italia', 'Copa da Itália', ['coppa italia', 'copa da italia']],
  bundesliga: ['ger.1', 'Bundesliga', ['alemanha', 'alemao']],
  copaalemanha: ['ger.dfb_pokal', 'Copa da Alemanha', ['dfb', 'dfb pokal', 'copa da alemanha']],
  frances: ['fra.1', 'Ligue 1', ['franca', 'ligue1']],
  copafranca: ['fra.coupe_de_france', 'Copa da França', ['coupe de france', 'copa da franca']],
  portugues: ['por.1', 'Liga Portugal', ['portugal', 'liga portugal']],
  holandes: ['ned.1', 'Eredivisie', ['holanda', 'eredivisie']],
  belga: ['bel.1', 'Campeonato Belga', ['belgica']],
  escoces: ['sco.1', 'Campeonato Escocês', ['escocia']],
  turco: ['tur.1', 'Campeonato Turco', ['turquia']],
  // Outros
  saudita: ['ksa.1', 'Liga Saudita', ['arabia', 'arabia saudita', 'saudi']],
  mexicano: ['mex.1', 'Liga MX', ['mexico', 'liga mx']],
  mls: ['usa.1', 'MLS', ['eua']],
  concachampions: ['concacaf.champions', 'Concacaf Champions Cup', ['concacaf']],
  japones: ['jpn.1', 'J-League', ['japao', 'j league']],
}
const GRUPOS_LIGAS = [['🇧🇷 Brasil', 'brasileirao'], ['🌎 América do Sul', 'libertadores'], ['🌍 Mundo / FIFA', 'intercontinental'], ['⭐ Europa', 'champions'], ['🌐 Outros', 'saudita']]
const PRINCIPAIS = ['brasileirao', 'serieb', 'copadobrasil', 'paulistao', 'carioca', 'libertadores', 'sulamericana', 'recopa', 'eliminatorias', 'copaamerica', 'intercontinental', 'mundial', 'copadomundo', 'amistosos', 'champions', 'europaleague', 'conference', 'premier', 'laliga', 'italiano', 'bundesliga', 'frances', 'portugues', 'argentino']

export function acharLiga(txt) {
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
const cacheTimes = new Map() // liga -> { ts, times }
async function timesDaLiga(liga) {
  const c = cacheTimes.get(liga)
  if (c && Date.now() - c.ts < 12 * 3600e3) return c.times
  const r = await fetchJson(`${API}/${LIGAS[liga][0]}/teams`).catch(() => null)
  const times = r?.sports?.[0]?.leagues?.[0]?.teams?.map((t) => t.team) || []
  if (times.length) cacheTimes.set(liga, { ts: Date.now(), times })
  return times
}
/** procura o time em todas as competições e devolve o mais provável.
 *  nome completo igual > apelido igual > contém. Empate: liga mais "principal" (ex.: Barcelona da Espanha antes do Barcelona SC). */
export async function acharTime(nome) {
  const alvo = norm(nome)
  const ordem = ['brasileirao', 'serieb', 'premier', 'laliga', 'italiano', 'bundesliga', 'frances', 'champions', 'portugues', 'holandes', 'libertadores', 'sulamericana', 'copadobrasil', 'seriec', 'argentino', 'mexicano', 'saudita', 'turco', 'mls', 'intercontinental']
  const listas = await Promise.all(ordem.map(timesDaLiga))
  let melhor = null
  listas.forEach((times, i) => {
    for (const t of times) {
      const nomes = [t.displayName, t.shortDisplayName, t.name, t.nickname, t.abbreviation].filter(Boolean).map(norm)
      const pts = norm(t.displayName) === alvo ? 3 : nomes.includes(alvo) ? 2 : nomes.slice(0, 3).some((n) => n.includes(alvo) || (n.length > 3 && alvo.includes(n))) ? 1 : 0
      if (pts && (!melhor || pts > melhor.pts || (pts === melhor.pts && i < melhor.i))) melhor = { pts, i, time: t, liga: ordem[i] }
    }
  })
  return melhor ? { time: melhor.time, liga: melhor.liga } : null
}

// ---------- agenda do dia ----------
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const EMOJI_LIGA = { brasileirao: '🇧🇷', serieb: '🇧🇷', copadobrasil: '🏆', libertadores: '🌎', sulamericana: '🌎', paulistao: '🇧🇷', carioca: '🇧🇷', champions: '⭐', premier: '🏴', laliga: '🇪🇸', italiano: '🇮🇹', bundesliga: '🇩🇪', frances: '🇫🇷', mls: '🇺🇸', mundial: '🌍', copadomundo: '🌍' , intercontinental: '🌍', amistosos: '🌍', eliminatorias: '🌎', recopa: '🌎', copaamerica: '🌎', seriec: '🇧🇷', nordeste: '🇧🇷', mineiro: '🇧🇷', gaucho: '🇧🇷', europaleague: '🟠', conference: '🟢', nations: '🇪🇺', portugues: '🇵🇹', holandes: '🇳🇱', argentino: '🇦🇷', mexicano: '🇲🇽', saudita: '🇸🇦'}
const LIGAS_AGENDA = PRINCIPAIS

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
  if (/sub-?\d+|jovem|youth/.test(n)) return '🌱'
  if (/mundial|intercontinental|copa do mundo|eliminatorias|amistoso/.test(n)) return '🌍'
  return '⚽'
}

/** texto da agenda do dia (dias: 0 hoje, 1 amanhã). Devolve null se não houver jogos. */
// ---------- todos os jogos do dia: placardefutebol.com.br (pega estaduais, base, feminino, ligas de fora...) ----------
const PLACAR = 'https://www.placardefutebol.com.br'
export async function jogosPlacar(dias = 0) {
  const caminho = dias === 1 ? '/jogos-de-amanha' : dias === -1 ? '/jogos-de-ontem' : '/jogos-de-hoje'
  const html = (await fetchBuffer(PLACAR + caminho)).toString('utf8')
  const out = [], vistos = new Set()
  let liga = ''
  for (const m of html.matchAll(/<h3 class="match-list_league-name">([^<]*)<\/h3>|<a href="(\/[^"]+\.html)">([\s\S]*?)<\/a>/g)) {
    if (m[1] !== undefined) { liga = limpa(m[1]); continue }
    const [, , href, b] = m
    if (/mais populares/i.test(liga)) continue // destaque do site (mistura dias); o jogo aparece de novo na liga dele
    if (vistos.has(href) || !b.includes('status-name')) continue
    vistos.add(href)
    const st = limpa((b.match(/status-name">([^<]*)/) || [])[1])
    const [casa, fora] = [...b.matchAll(/team_link">([^<]*)/g)].map((x) => limpa(x[1]))
    const gols = [...b.matchAll(/badge-default">([^<]*)/g)].map((x) => limpa(x[1]))
    const hora = ((st.match(/(\d{1,2}):(\d{2})/) || [])[0] || '').padStart(5, '0')
    out.push({
      liga: limpa((b.match(/match-card-league-name">([^<]*)/) || [])[1]) || liga,
      hora: hora === '00000' ? '' : hora, casa, fora, gc: gols[0], gf: gols[1], status: st,
      estado: /encerr|fim de jogo|finaliz/i.test(st) ? 'post' : /adiad|cancel|suspen|interromp/i.test(st) ? 'adiado' : /\d{1,2}:\d{2}/.test(st) ? 'pre' : 'in',
    })
  }
  return out.filter((j) => j.casa && j.fora)
}

// ordem dos campeonatos: Brasil e principais primeiro
function pesoLiga(nome) {
  const n = norm(nome)
  const ordem = [/brasileir.*serie a|brasileirao$/, /copa do brasil/, /libertadores/, /sul-?americana/, /brasileir.*serie b/, /mundial|intercontinental|copa do mundo/, /champions/, /europa league/, /conference/,
    /ingles|premier/, /espanhol|la liga/, /italiano/, /alemao|bundesliga/, /frances/, /portugues/, /argentin/, /paulista|carioca|mineiro|gaucho|baiano|pernambucano|cearense|paranaense|catarinense|goiano/,
    /brasileir/, /amistos|eliminator|selec/]
  const i = ordem.findIndex((r) => r.test(n))
  const base = i < 0 ? 100 : i
  return base + (/feminin/.test(n) ? 30 : 0) + (/sub-?\d+|juvenil|junior|base|jovem/.test(n) ? 40 : 0)
}
const linhaAgenda = (j, tvs = '') => {
  if (j.estado === 'in') return `🔴 ${j.casa} *${j.gc ?? 0} x ${j.gf ?? 0}* ${j.fora} _(${j.status || 'ao vivo'})_${tvs}`
  if (j.estado === 'post') return `✅ ${j.casa} *${j.gc ?? '-'} x ${j.gf ?? '-'}* ${j.fora}`
  if (j.estado === 'adiado') return `⛔ ${j.casa} x ${j.fora} _(${j.status.toLowerCase()})_`
  return `⏰ *${j.hora}* · ${j.casa} x ${j.fora}${tvs}`
}
const agrupaLiga = (js) => {
  const grupos = new Map()
  for (const j of js) { if (!grupos.has(j.liga)) grupos.set(j.liga, []); grupos.get(j.liga).push(j) }
  return [...grupos].sort((a, b) => pesoLiga(a[0]) - pesoLiga(b[0]) || a[0].localeCompare(b[0]))
}

/** agenda do dia: jogos com transmissão (com canais) + todos os outros jogos do dia.
 *  modo: 'tudo' (padrão) | 'tv' (só com transmissão confirmada) */
export async function textoAgenda(dias = 0, modo = 'tudo') {
  const [tvR, plR] = await Promise.allSettled([jogosNaTv(dias), jogosPlacar(dias)])
  const tv = tvR.status === 'fulfilled' ? tvR.value : []
  const todos = plR.status === 'fulfilled' ? plR.value : []
  if (tvR.status === 'rejected') console.error('futebolnatv:', tvR.reason?.message)
  if (plR.status === 'rejected') console.error('placardefutebol:', plR.reason?.message)
  if (!tv.length && !todos.length) return agendaEspn(dias)

  // placar ao vivo/final dos jogos da TV: do placardefutebol (ou ESPN)
  const ts = Date.now() + dias * 86400e3
  const espn = dias === 1 || todos.length ? [] : (await Promise.all(LIGAS_AGENDA.map((l) => jogosDaLiga(l, dataAPI(ts))))).flat()
  const cat = (t) => (/sub-?\d+|u-?\d{2}\b/i.test(t) ? 'base' : /feminin|women/i.test(t) ? 'fem' : 'prof')
  const usados = new Set()
  // 1º tenta casar os dois times; se não der, mesmo horário + um dos times (nunca reaproveita um jogo já casado)
  const casa = (j, lista) => {
    const ok = (e) => !usados.has(e) && cat(e.casa + e.liga) === cat(j.casa + j.liga)
    return lista.find((e) => ok(e) && mesmoTime(e.casa, j.casa) && mesmoTime(e.fora, j.fora)) ||
      lista.find((e) => ok(e) && e.hora === j.hora && (mesmoTime(e.casa, j.casa) || mesmoTime(e.fora, j.fora)))
  }
  const comTv = tv.map((j) => {
    const p = casa(j, todos) || casa(j, espn)
    if (p) usados.add(p)
    return { ...j, estado: p?.estado || (j.status === 'final' ? 'post' : j.status === 'live' ? 'in' : 'pre'), gc: p?.gc, gf: p?.gf, status: p?.status || p?.detalhe || '' }
  })
  const ehBase = (j) => /sub-?\d+|juvenil|junior|júnior|liga jovem|youth/i.test(j.liga + ' ' + j.casa)
  const outrosTodos = modo === 'tv' ? [] : todos.filter((j) => !usados.has(j))
  const outros = modo === 'completa' ? outrosTodos : outrosTodos.filter((j) => !ehBase(j))
  const base = outrosTodos.length - outros.length

  const a = agora(ts)
  const titulo = dias === 1 ? 'AGENDA DE AMANHÃ' : dias === -1 ? 'JOGOS DE ONTEM' : 'AGENDA DO DIA'
  const total = comTv.length + outrosTodos.length
  let txt = `⚽📅 *${titulo}* — ${SEMANA[a.semana]}, ${a.data}\n_${total} jogo${total !== 1 ? 's' : ''}${comTv.length ? ` · 📺 ${comTv.length} com transmissão` : ''} · horário de Brasília_`

  if (comTv.length) {
    txt += '\n\n━━━ 📺 *COM TRANSMISSÃO* ━━━\n\n' + agrupaLiga(comTv).map(([liga, js]) =>
      `${emojiLiga(liga)} *${liga.toUpperCase()}*\n${js.sort((x, y) => x.hora.localeCompare(y.hora)).map((j) => linhaAgenda(j, j.canais.length && j.estado !== 'post' ? `\n      📺 ${j.canais.join(', ')}` : '')).join('\n')}`).join('\n\n')
  }
  if (outros.length) {
    const LIM = modo === 'completa' ? 80 : 40
    const ordenados = agrupaLiga(outros)
    let n = 0
    const blocos = []
    for (const [liga, js] of ordenados) {
      if (n >= LIM) break
      const l = js.sort((x, y) => x.hora.localeCompare(y.hora)).slice(0, LIM - n)
      n += l.length
      blocos.push(`${emojiLiga(liga)} *${liga}*\n${l.map((j) => linhaAgenda(j)).join('\n')}`)
    }
    const sobra = outros.length - n
    txt += `\n\n━━━ 📋 *OUTROS JOGOS* ━━━\n_sem transmissão confirmada na TV_\n\n${blocos.join('\n\n')}${sobra > 0 ? `\n\n_…e mais ${sobra} jogo(s)._` : ''}${base > 0 ? `\n_+ ${base} jogo(s) de categorias de base: /agenda completa_` : ''}`
  }
  txt += `\n\n_📺 Fontes: futebolnatv.com.br e placardefutebol.com.br · só com TV: /agenda tv · placar ao vivo: /aovivo_`
  return txt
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
    uso: 'agenda [amanha|ontem] [tv|completa]', desc: 'agenda do dia: jogos com transmissão (canais) + todos os outros jogos',
    run: async (ctx) => {
      const args = ctx.args.map(norm)
      const dias = args.includes('amanha') ? 1 : args.includes('ontem') ? -1 : 0
      const modo = args.some((x) => ['tv', 'transmissao', 'canais'].includes(x)) ? 'tv' : args.some((x) => ['completa', 'tudo', 'todos', 'base'].includes(x)) ? 'completa' : 'tudo'
      const txt = await textoAgenda(dias, modo)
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
    name: 'ligas', aliases: ['campeonatos'], cat: 'futebol', desc: 'competições disponíveis para /jogos, /tabela e /alerta',
    run: (ctx) => {
      const ks = Object.keys(LIGAS)
      const blocos = GRUPOS_LIGAS.map(([titulo, ini], i) => {
        const de = ks.indexOf(ini), ate = i + 1 < GRUPOS_LIGAS.length ? ks.indexOf(GRUPOS_LIGAS[i + 1][1]) : ks.length
        return `*${titulo}*\n${ks.slice(de, ate).map((k) => `• ${k} — ${LIGAS[k][1]}`).join('\n')}`
      })
      return ctx.reply(`🏆 *COMPETIÇÕES* (${ks.length})\n\n${blocos.join('\n\n')}\n\nEx.: */jogos intercontinental* · */tabela premier* · */alerta libertadores*`)
    },
  },
]

