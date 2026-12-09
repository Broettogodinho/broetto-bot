// Pesquisas: Wikipédia (frase inteira), significado (Dicio + Wikcionário), gírias (dicionário do grupo + Dicio)
import crypto from 'crypto'
import { data, save } from '../db.js'
import { fetchJson, fetchBuffer, norm } from '../lib/utils.js'
import { textoProibido } from '../lib/aprender.js'

const UA = { 'User-Agent': 'BROETTO-BOT/1.0 (bot de WhatsApp)' }
const limpa = (s = '') => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim()
const slug = (t) => norm(t).replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-')

// ---------------- Wikipédia ----------------
const WIKI = 'https://pt.wikipedia.org'
async function wikiBusca(q, n = 6) {
  const u = `${WIKI}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=${n}&format=json&utf8=1`
  return (await fetchJson(u)).query?.search || []
}
async function wikiResumo(titulo) {
  return fetchJson(`${WIKI}/api/rest_v1/page/summary/${encodeURIComponent(titulo.replace(/ /g, '_'))}?redirect=true`)
}
/** procura a FRASE inteira: título exato (sem ligar pra maiúscula) → frase entre aspas → termos soltos */
export async function wiki(q) {
  const alvo = norm(q)
  let lista = await wikiBusca(`"${q}"`)
  const exato = lista.find((r) => norm(r.title) === alvo)
  if (!exato) {
    const solta = await wikiBusca(q)
    const ex2 = solta.find((r) => norm(r.title) === alvo)
    lista = ex2 ? [ex2, ...solta.filter((r) => r !== ex2)] : lista.length ? lista : solta
  } else lista = [exato, ...lista.filter((r) => r !== exato)]
  if (!lista.length) return null
  // título que contém a frase toda tem prioridade
  lista.sort((a, b) => (norm(b.title) === alvo) - (norm(a.title) === alvo) || norm(b.title).includes(alvo) - norm(a.title).includes(alvo))
  const r = await wikiResumo(lista[0].title)
  return { r, outros: lista.slice(1, 5).map((x) => x.title) }
}

// ---------------- Dicio (significado) ----------------
async function dicioPagina(termo) {
  const tentar = async (u) => { try { return (await fetchBuffer(u, { headers: UA })).toString('utf8') } catch { return null } }
  let html = await tentar(`https://www.dicio.com.br/${slug(termo)}/`)
  if (!html || !html.includes('significado textonovo')) {
    // não achou direto: usa a busca do próprio Dicio e abre o 1º resultado
    const busca = await tentar(`https://www.dicio.com.br/pesquisa.php?q=${encodeURIComponent(termo)}`)
    const link = busca?.match(/<a[^>]+class="_sugg"[^>]+href="(\/[^"]+\/)"/)?.[1] || busca?.match(/<ul class="resultados">[\s\S]*?<a href="(\/[^"]+\/)"/)?.[1]
    if (busca?.includes('significado textonovo')) html = busca
    else if (link) html = await tentar('https://www.dicio.com.br' + link)
  }
  if (!html?.includes('significado textonovo')) return null
  const titulo = limpa(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] || termo).replace(/^Significado de\s*/i, '')
  // a busca do Dicio às vezes devolve outra expressão (ex.: "dar uma luz"): só aceita se bater com o que foi pedido
  const pal = (x) => norm(x).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2)
  const pedidas = pal(termo), achadas = new Set(pal(titulo))
  if (pedidas.length && pedidas.filter((w) => achadas.has(w)).length / pedidas.length < 0.6) return null
  const bloco = html.slice(html.indexOf('<p class="significado textonovo"'), html.indexOf('</p>', html.indexOf('<p class="significado textonovo"')))
  const sentidos = []
  let classe = ''
  for (const m of bloco.matchAll(/<span class="cl">([\s\S]*?)<\/span>|<span>((?:(?!<span class="cl">)[\s\S])*?)<\/span>(?=<span|\s*$)/g)) {
    if (m[1]) { classe = limpa(m[1]); continue }
    const inner = m[2] || ''
    const tag = limpa(inner.match(/<span class="tag">([\s\S]*?)<\/span>/)?.[1] || '')
    const texto = limpa(inner.replace(/<span class="tag">[\s\S]*?<\/span>/, ''))
    if (texto && !/^etimologia/i.test(texto)) sentidos.push({ classe, tag, texto })
  }
  const sinonimos = limpa(html.match(/<p class="adicional sinonimos">([\s\S]*?)<\/p>/)?.[1] || '').replace(/^.*?sin[oô]nimos?[^:]*:\s*/i, '')
  return sentidos.length ? { titulo, sentidos, sinonimos } : null
}

// ---------------- Wikcionário (reserva) ----------------
async function wikcionario(termo) {
  const u = `https://pt.wiktionary.org/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&titles=${encodeURIComponent(termo.toLowerCase())}&format=json&utf8=1`
  const p = Object.values((await fetchJson(u)).query?.pages || {})[0]
  if (!p?.extract) return null
  const linhas = p.extract.split('\n').map((l) => l.trim()).filter((l) => /^\d+\.?\s|^#/.test(l) || (l.length > 25 && !/^=|Etimologia|Pronúncia|Tradução/i.test(l)))
  return linhas.length ? { titulo: p.title, sentidos: linhas.slice(0, 5).map((t) => ({ texto: t.replace(/^\d+\.?\s*/, '') })) } : null
}

const TAG_GIRIA = /g[ií]ria|informal|popular|pejorativo|regionalismo|chulo|figurado|coloquial/i
function textoSentidos(s, max = 6) {
  let ult = ''
  return s.slice(0, max).map((x, i) => {
    const cab = x.classe && x.classe !== ult ? `\n_${(ult = x.classe)}_\n` : ''
    return `${cab}*${i + 1}.* ${x.tag ? `${x.tag.startsWith('[') ? x.tag : `[${x.tag}]`} ` : ''}${x.texto}`
  }).join('\n').trim()
}

// ---------------- dicionário de gírias do bot (feito pelo pessoal) ----------------
const dic = () => (data.dicionario ??= {})
const hash = (j) => crypto.createHash('sha1').update(String(j)).digest('hex').slice(0, 10)

export default [
  {
    name: 'wiki', aliases: ['wikipedia', 'pesquisar', 'pesquisa'], cat: 'utilidades', lento: true, uso: 'wiki frase ou nome', desc: 'resumo da Wikipédia (procura a frase inteira)',
    run: async (ctx) => {
      if (!ctx.text) return ctx.reply('Use: /wiki De Sola  ·  /wiki Santos Dumont  ·  /wiki copa do mundo de 2002')
      const res = await wiki(ctx.text)
      if (!res) return ctx.reply(`📚 Não achei nada sobre "${ctx.text}" na Wikipédia. Tenta escrever de outro jeito ou /significado ${ctx.text}`)
      const { r, outros } = res
      if (r.type === 'disambiguation') {
        return ctx.reply(`📚 *${r.title}* pode ser várias coisas:\n\n${outros.map((t, i) => `${i + 1}. ${t}`).join('\n') || r.extract}\n\nSeja mais específico: /wiki ${outros[0] || r.title}`)
      }
      const txt = `📚 *${r.title}*${r.description ? `\n_${r.description.trim()}_` : ''}\n\n${(r.extract || '').trim().replace(/\n{3,}/g, '\n\n')}\n\n🔗 ${r.content_urls?.desktop?.page || ''}${outros.length ? `\n\n🔎 Veja também: ${outros.slice(0, 3).join(' · ')}` : ''}`
      return r.thumbnail?.source ? ctx.reply({ image: { url: r.thumbnail.source }, caption: txt }) : ctx.reply(txt)
    },
  },
  {
    name: 'significado', aliases: ['dicionario', 'dicio', 'definicao'], cat: 'utilidades', lento: true, uso: 'significado palavra ou expressão', desc: 'significado no dicionário (aceita expressões)',
    run: async (ctx) => {
      if (!ctx.text) return ctx.reply('Use: /significado saudade  ·  /significado dar uma de joão sem braço')
      const d = (await dicioPagina(ctx.text).catch(() => null)) || (await wikcionario(ctx.text).catch(() => null))
      const nosso = dic()[norm(ctx.text)]
      if (!d && !nosso?.length) return ctx.reply(`📖 Não achei "${ctx.text}" no dicionário.\nSe for gíria, tenta /giria ${ctx.text} (ou ensine com /novagiria ${ctx.text} = significado)`)
      let txt = d ? `📖 *${d.titulo}*\n\n${textoSentidos(d.sentidos)}${d.sinonimos ? `\n\n🔁 _Sinônimos:_ ${d.sinonimos.slice(0, 200)}` : ''}` : `📖 *${ctx.text}*`
      if (nosso?.length) txt += `\n\n🗣️ *No grupo:* ${nosso.slice(0, 2).map((x) => x.t).join(' / ')}`
      return ctx.reply(txt)
    },
  },
  {
    name: 'giria', aliases: ['significadogiria', 'oqsignifica'], cat: 'utilidades', lento: true, uso: 'giria palavra ou expressão', desc: 'o que significa uma gíria (dicionário do bot + Dicio)',
    run: async (ctx) => {
      if (!ctx.text) return ctx.reply('Use: /giria vacilão  ·  /giria de sola\nEnsine uma: /novagiria palavra = significado')
      const k = norm(ctx.text)
      const nosso = dic()[k] || []
      const d = await dicioPagina(ctx.text).catch(() => null)
      const informais = d?.sentidos.filter((x) => TAG_GIRIA.test(x.tag)) || []
      const partes = []
      if (nosso.length) partes.push(`🗣️ *Dicionário do bot*\n${nosso.slice(0, 4).map((x, i) => `*${i + 1}.* ${x.t}`).join('\n')}`)
      if (informais.length) partes.push(`📖 *Dicio (uso informal)*\n${textoSentidos(informais, 4)}`)
      else if (d && !nosso.length) partes.push(`📖 *Dicio*\n${textoSentidos(d.sentidos, 4)}`)
      if (!partes.length) return ctx.reply(`🤷 Ninguém me ensinou "${ctx.text}" ainda e não achei no dicionário.\nSabe o que é? Ensina: /novagiria ${ctx.text} = significado`)
      return ctx.reply(`🗣️ *${ctx.text}*\n\n${partes.join('\n\n')}\n\n➕ Ensine outro sentido: /novagiria ${ctx.text} = ...`)
    },
  },
  {
    name: 'novagiria', aliases: ['ensinargiria', 'addsignificado'], cat: 'utilidades', uso: 'novagiria palavra = significado', desc: 'ensina o significado de uma gíria pro bot',
    run: async (ctx) => {
      const [termo, ...resto] = ctx.text.split(/\s*[=:]\s*/)
      const sig = resto.join(': ').trim()
      if (!termo || sig.length < 3) return ctx.reply('Use: /novagiria desaguado = pessoa sem graça, desanimada')
      if (termo.length > 40 || sig.length > 200) return ctx.reply('Muito grande 😅 Palavra até 40 letras e significado até 200.')
      if (textoProibido(termo + ' ' + sig)) return ctx.reply('🚫 Não guardo isso (link, número, preconceito, ameaça ou conteúdo sexual).')
      const k = norm(termo)
      const l = (dic()[k] ??= [])
      if (l.some((x) => norm(x.t) === norm(sig))) return ctx.reply('Esse significado já tá anotado 👍')
      l.push({ t: sig, p: termo.trim(), por: hash(ctx.sender), ts: Date.now() })
      if (l.length > 5) l.shift()
      save()
      return ctx.reply(`📝 Anotado! *${termo.trim()}*: ${sig}\nQualquer um pode consultar com /giria ${termo.trim()}`)
    },
  },
  {
    name: 'esquecersignificado', aliases: ['rmgiria'], cat: 'utilidades', dono: true, uso: 'esquecersignificado palavra', desc: 'apaga os significados que o pessoal ensinou (só dono)',
    run: (ctx) => {
      const k = norm(ctx.text)
      if (!dic()[k]) return ctx.reply('Não tenho nada anotado com esse nome.')
      delete dic()[k]; save()
      return ctx.reply(`🗑️ Apaguei os significados de *${ctx.text}*.`)
    },
  },
]
