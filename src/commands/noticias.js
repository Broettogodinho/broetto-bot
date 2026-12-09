// Notícias: manchetes do Google Notícias (RSS, sem chave), com g1 de reserva
import { fetchBuffer, norm, dur } from '../lib/utils.js'

const GNEWS = 'https://news.google.com/rss'
const REGIAO = 'hl=pt-BR&gl=BR&ceid=BR:pt-419'
const TOPICOS = {
  brasil: 'NATION', mundo: 'WORLD', economia: 'BUSINESS', tecnologia: 'TECHNOLOGY', tech: 'TECHNOLOGY',
  esportes: 'SPORTS', esporte: 'SPORTS', saude: 'HEALTH', ciencia: 'SCIENCE', entretenimento: 'ENTERTAINMENT', famosos: 'ENTERTAINMENT',
}
const ultimas = new Map() // jid -> itens (para /link nº)

// Feeds RSS gratuitos. Se algum site mudar o endereço, é só editar aqui.
export const FONTES = {
  g1: ['g1', 'https://g1.globo.com/rss/g1/', 'geral'],
  uol: ['UOL', 'https://rss.uol.com.br/feed/noticias.xml', 'geral'],
  folha: ['Folha', 'https://feeds.folha.uol.com.br/emcimadahora/rss091.xml', 'geral'],
  cnn: ['CNN Brasil', 'https://www.cnnbrasil.com.br/feed/', 'geral'],
  bbc: ['BBC Brasil', 'https://feeds.bbci.co.uk/portuguese/rss.xml', 'geral'],
  agencia: ['Agência Brasil', 'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml', 'geral'],
  tecmundo: ['Tecmundo', 'https://rss.tecmundo.com.br/feed', 'tecnologia'],
  ge: ['ge', 'https://ge.globo.com/rss/ge/', 'futebol'],
  lance: ['Lance!', 'https://www.lance.com.br/feed', 'futebol'],
  espn: ['ESPN', 'https://www.espn.com.br/rss/futebol', 'futebol'],
}
async function lerFonte(chave) {
  const [nome, url] = FONTES[chave]
  try { return lerRss((await fetchBuffer(url)).toString('utf8')).map((i) => ({ ...i, fonte: i.fonte || nome })) } catch { return [] }
}
/** junta várias listas, tira repetidas e ordena da mais nova para a mais antiga */
function juntar(...listas) {
  const vistos = new Set()
  return listas.flat().filter((i) => {
    const k = norm(i.titulo).replace(/[^a-z0-9 ]/g, '').slice(0, 60)
    if (vistos.has(k)) return false
    vistos.add(k)
    return true
  }).sort((a, b) => (b.quando || 0) - (a.quando || 0))
}
const contem = (i, tema) => norm(i.titulo).includes(norm(tema))

const dec = (s) => (s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]+>/g, '').trim()

function lerRss(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => {
    const tagv = (t) => dec((it.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1])
    const fonte = tagv('source')
    let titulo = tagv('title')
    if (fonte && titulo.endsWith(` - ${fonte}`)) titulo = titulo.slice(0, -(fonte.length + 3))
    return { titulo, link: tagv('link'), fonte, quando: Date.parse(tagv('pubDate')) || null }
  }).filter((i) => i.titulo)
}

async function google(tema) {
  const t = norm(tema)
  let url = `${GNEWS}?${REGIAO}`
  if (TOPICOS[t]) url = `${GNEWS}/headlines/section/topic/${TOPICOS[t]}?${REGIAO}`
  else if (t) {
    // frase com mais de uma palavra: procura a frase exata ("de sola"); se vier pouco, completa com a busca solta
    const frase = tema.trim().split(/\s+/).length > 1
    const q = (x) => `${GNEWS}/search?q=${encodeURIComponent(x + ' when:3d')}&${REGIAO}`
    try {
      const exata = frase ? lerRss((await fetchBuffer(q(`"${tema.trim()}"`))).toString('utf8')) : []
      if (exata.length >= 5) return exata
      const solta = lerRss((await fetchBuffer(q(tema))).toString('utf8'))
      const vistos = new Set(exata.map((i) => i.titulo))
      return [...exata, ...solta.filter((i) => !vistos.has(i.titulo))]
    } catch { return [] }
  }
  try { return lerRss((await fetchBuffer(url)).toString('utf8')) } catch { return [] }
}

/** tema vazio = manchetes gerais; nome de fonte (g1, uol…) = só ela; categoria = Google + fontes dela; outro = busca */
async function buscar(tema, categoria = 'geral') {
  const t = norm(tema)
  if (FONTES[t]) return juntar(await lerFonte(t))
  const doTipo = Object.keys(FONTES).filter((k) => FONTES[k][2] === categoria || (TOPICOS[t] === 'TECHNOLOGY' && FONTES[k][2] === 'tecnologia'))
  const [g, ...rss] = await Promise.all([google(tema), ...doTipo.map(lerFonte)])
  const recentes = (lista) => lista.filter((i) => !i.quando || Date.now() - i.quando < 2 * 86400e3)
  if (!t || TOPICOS[t]) {
    // manchetes: intercala as fontes para não vir tudo do mesmo site
    const porFonte = [g.slice(0, 4), ...rss.map((r) => recentes(r).slice(0, 3))]
    return juntar(...porFonte)
  }
  const semFut = tema.split(/\s+/).filter((p) => !['futebol', 'brasileiro'].includes(norm(p))).join(' ').trim()
  const filtrados = rss.flat().filter((i) => (semFut ? contem(i, semFut) : true))
  return juntar(g, recentes(filtrados))
}

function montar(ctx, titulo, itens) {
  const top = itens.slice(0, 7)
  ultimas.set(ctx.jid, top)
  const linhas = top.map((i, n) => `*${n + 1}.* ${i.titulo}\n     _${[i.fonte, i.quando ? `há ${dur(Date.now() - i.quando)}` : ''].filter(Boolean).join(' · ')}_`)
  return `${titulo}\n\n${linhas.join('\n\n')}\n\n🔗 Para abrir uma: */ler número* (ex.: /ler 1)`
}

export default [
  {
    name: 'noticias', aliases: ['news', 'manchetes', 'noticia'], cat: 'noticias', lento: true,
    uso: 'noticias [tema|fonte]', desc: 'principais notícias agora, de um tema (economia, tecnologia, Corinthians…) ou de um site (g1, uol, folha…)',
    run: async (ctx) => {
      const itens = await buscar(ctx.text)
      if (!itens.length) return ctx.reply(`📰 Não achei notícias${ctx.text ? ` sobre "${ctx.text}"` : ''} agora.`)
      const titulo = ctx.text ? `📰 *NOTÍCIAS: ${ctx.text.toUpperCase()}*` : '📰 *PRINCIPAIS NOTÍCIAS*'
      return ctx.reply(montar(ctx, titulo, itens))
    },
  },
  {
    name: 'noticiasfutebol', aliases: ['futnews', 'noticiasfut', 'fut'], cat: 'futebol', lento: true,
    uso: 'noticiasfutebol [time]', desc: 'notícias de futebol (ou de um time)',
    run: async (ctx) => {
      const tema = ctx.text ? `${ctx.text} futebol` : 'futebol brasileiro'
      const itens = await buscar(tema, 'futebol')
      if (!itens.length) return ctx.reply('⚽ Não achei notícias de futebol agora.')
      return ctx.reply(montar(ctx, `⚽📰 *NOTÍCIAS${ctx.text ? ` DO ${ctx.text.toUpperCase()}` : ' DE FUTEBOL'}*`, itens))
    },
  },
  {
    name: 'fontes', cat: 'noticias', desc: 'sites de onde vêm as notícias',
    run: (ctx) => ctx.reply(`📰 *FONTES DE NOTÍCIAS*\n\n• Google Notícias (todas as fontes)\n${Object.entries(FONTES).map(([k, [n, , c]]) => `• *${k}* — ${n} (${c})`).join('\n')}\n\nSó de uma: */noticias g1*, */noticias ge*…\nPor tema: */noticias economia*, */noticias tecnologia*, */noticias Neymar*`),
  },
  {
    name: 'ler', aliases: ['lernoticia'], cat: 'noticias', uso: 'ler nº', desc: 'abre o link de uma notícia da última lista',
    run: (ctx) => {
      const i = ultimas.get(ctx.jid)?.[+ctx.args[0] - 1]
      if (!i) return ctx.reply('Primeiro peça as notícias com */noticias*, depois */ler 1*, */ler 2*…')
      return ctx.reply(`📰 *${i.titulo}*\n${i.link}`)
    },
  },
]
