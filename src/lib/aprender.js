// "Cérebro" do bot: cada GRUPO ensina o seu (g.cerebro). O bot aprende o tempo todo com a conversa:
//  • frases  — respostas que o pessoal usa (rage: xingamento/deboche · cute: carinho · normal: o resto),
//              ligadas ao tipo de mensagem que responderam (xingou, elogio, risada, saudação...)
//  • gírias  — palavras novas usadas como xingamento ("fulano é desaguado") ou elogio ("tá muito brabo 🔥")
//  • bordões — expressões que o grupo repete muito (de várias pessoas)
//  • reforço — quando alguém responde uma fala do bot rindo ou elogiando, a frase ganha peso;
//              se reclama ("sem graça", "nada a ver"), perde peso e some.
import { save } from '../db.js'
import crypto from 'crypto'
import { norm } from './utils.js'

const LIMITE = 80 // frases por modo e tipo (em cada grupo)
const CHANCE = 0.4 // chance de usar algo aprendido em vez das respostas prontas

// ---- classificação (mesma lógica das respostas prontas) ----
export function tipoMsg(texto, g) {
  const t = ` ${norm(texto || '')} `
  if (/\b(triste|chatead[oa]|sozinh[oa]|cansad[oa]|chorando|deprimid[oa]|ansios[oa])\b/.test(t)) return 'triste'
  const gi = giriaNoTexto(t, g)
  if (gi?.tom === 'rage') return 'xingou'
  if (gi?.tom === 'cute' && !RE_RAGE.test(t)) return 'elogio'
  if (/\b(burr[oa]|lixo|inutil|merda|bosta|otari[oa]|idiota|fdp|vsf|vtnc|porra|caralho|arrombad[oa]|vai se|vai tomar|cala a boca|chat[oa]|fei[oa]|corn[oa])\b/.test(t)) return 'xingou'
  if (/(obrigad|valeu|vlw|te amo|amo vc|lind[oa]|fof[oa]|gat[oa]|melhor bot|brabo|top demais|perfeit|parabens)/.test(t)) return 'elogio'
  if (/(desculpa|foi mal|perdao)/.test(t)) return 'desculpa'
  if (/(k{3,}|haha|hehe|rsrs)/.test(t)) return 'risada'
  if (/\?\s*$/.test(texto || '') || /^ (qual|quem|quando|onde|por que|porque|pq|como|o que|vc|voce|tu) /.test(t)) return 'pergunta'
  if (/\b(bom dia|boa tarde|boa noite|oi|ola|eae|e ai|salve|fala|opa)\b/.test(t)) return 'saudacao'
  return 'outro'
}

// Em que modo a frase serve: rage (tem xingamento/deboche) ou cute (tem carinho). Neutra: nenhum.
const RE_RAGE = /\b(porra|caralho|merda|bosta|fdp|vsf|vtnc|tnc|pqp|krl|crl|otari[oa]|idiota|burr[oa]|imbecil|babaca|lixo|inutil|arrombad[oa]|corn[oa]|trouxa|palhac[oa]|ridicul[oa]|vagabund[oa]|cala a boca|vai se fud|vai se fod|vai tomar|toma no|se fode|se fude|lerd[oa]|zé ruela|ze ruela|cuzao|desgracad[oa]|puta que|filho da puta|bagulho|mano do ceu|ta maluco|ta doido|nem fudendo)\b/
const RE_CUTE = /(❤|💖|💕|💗|🥰|😍|😘|🤗|🌸|✨|\b(te amo|amo voce|amo vc|lind[oa]|fofur|fof[oa]|querid[oa]|amor|amorzinho|xuxu|benzinho|migx|miga|migo|anjo|princes|abracao|abraço|beijo|beijinho|carinho|cora[cç][aã]o|meu bem|saudade|orgulho de voce|voce e demais|vc e demais|incrivel)\b)/

// O que NUNCA aprender, mesmo no rage: preconceito, ameaça, autoagressão, conteúdo sexual
// explícito, dados pessoais e links.
const BLOQUEIO = [
  /\b(macac[oa]|negrinh|crioul|pret[oa] imund|senzala|escrav|viad[oa]|viadinh|bichinh[ao]|bicha|boiol|traveco|sapatao|baitol|retardad|mongoloid|aleijad|judeu|nazi|hitler|favelad|paraiba|baiano burro|nordestin)/,
  /\b(vou te matar|te matar|vou matar|te pego|te pegar|te achar|sei onde (voce|vc|tu) mora|teu endereco|vou ai|te espancar|te furar|te esfaquear|tiro na|bala em|estupr)/,
  /\b(se mata|se matar|vai morrer|morre logo|morra|suicid|se corta|se cortar|se enforca|pula da ponte|toma veneno|kys)\b/,
  /\b(pau|rola|pica|buceta|xoxota|xereca|piroca|boquete|punheta|siririca|gozar|gozei|transar|sexo|nude|nudes|peito|bunda|cu de|pelad[oa])\b/,
  /\b(cpf|rg|senha|pix|cartao|endereco|rua |avenida|av\.|cep)\b/,
]
const RE_LINK = /(https?:\/\/|www\.|\.com\b|\.br\b|chat\.whatsapp)/i

// link, número/e-mail ou conteúdo bloqueado (preconceito, ameaça, autoagressão, sexual, dados pessoais)
export function textoProibido(texto) {
  const n = ` ${norm(texto || '')} `
  return RE_LINK.test(texto) || /\d{6,}|\S+@\S+\.\S+/.test(texto) || BLOQUEIO.some((r) => r.test(n))
}

export function podeAprender(texto) {
  if (!texto) return false
  const t = texto.trim()
  if (t.length < 4 || t.length > 140) return false
  if (t.split('\n').length > 3) return false
  if (/^[\/!.#$]/.test(t)) return false // comando
  if (RE_LINK.test(t) || /@\d|\d{4,}|\S+@\S+\.\S+/.test(t)) return false // link, menção, número, e-mail
  const n = ` ${norm(t)} `
  if (BLOQUEIO.some((r) => r.test(n))) return false
  if (!/[a-z]{3}/.test(n)) return false // só emoji/pontuação
  return true
}



// ---------------- memória do grupo ----------------
export const cerebro = (g) => {
  const c = (g.cerebro ??= {})
  c.frases ??= { rage: {}, cute: {}, normal: {} }
  c.girias ??= { ok: [], cand: {}, bloq: [] }
  c.bordoes ??= { ok: [], cand: {}, bloq: [] }
  c.stats ??= { lidas: 0, desde: Date.now() }
  return c
}
const quemHash = (jid) => crypto.createHash('sha1').update(String(jid || '')).digest('hex').slice(0, 10)
const sorteia = (l) => l[Math.floor(Math.random() * l.length)]
const tokens = (t) => norm(t).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean)

// ---------------- gírias (xingamento e elogio) ----------------
const MIN_USOS = 3
const MIN_PESSOAS = 2
// "é X", "tu é X", "seu X", "deixa de ser X", "que X", "mó X", "tá muito X"... (texto já sem acento)
const RE_PADRAO = /\b(?:e|eh|es|tu e|vc e|voce e|ce e|ta|tah|ficou|virou|ser|sendo|seu|sua|que|deixa de ser|para de ser|pare de ser|o maior|a maior|mo|mo de|muito|mt|mto|mo)\s+(?:um |uma |mo |mt |mto |muito |muita |mais |tao |bem |meio |todo |toda |o |a |do |da )?([a-z]{4,20})\b/g
const RE_POSITIVO = /(🔥|👏|💯|🙌|😍|🥰|❤|💪|👑|🤩|\b(top demais|brabo|braba|monstro|craque|lenda|genio|incrivel|perfeit[oa]|mito|rei|rainha|sensacional|maravilhos[oa]|show|fera|pica das galaxias)\b)/
const COMUNS = new Set(`
agora antes depois hoje ontem amanha sempre nunca tambem ainda assim aqui ali la isso isto aquilo esse essa este esta
muito muita pouco pouca mais menos bem mal melhor pior maior menor primeiro primeira ultimo ultima proximo proxima mesmo mesma
verdade mentira certo certa errado errada serio seria jeito tipo coisa coisas nada tudo todo toda todos todas alguem ninguem
cara mano mana mina mano velho veio pessoa gente galera grupo time jogo jogos gol gols pai mae irmao irma filho filha amigo amiga
namorado namorada esposa marido familia casa carro moto celular telefone nome numero hora horas dia dias semana mes ano anos vez vezes
trabalho escola faculdade dinheiro problema culpa vida mundo cidade bairro rua lugar comida agua cerveja fome sono frio calor
feliz felizes triste legal bonito bonita normal facil dificil possivel impossivel importante grande pequeno pequena novo nova velha
rapido rapida devagar cedo tarde noite manha domingo segunda terca quarta quinta sexta sabado janeiro fevereiro marco abril maio junho
julho agosto setembro outubro novembro dezembro brasil flamengo corinthians palmeiras santos vasco gremio inter cruzeiro botafogo
fluminense saopaulo atletico bahia sport fortaleza mesmo onde quando quanto quanta quantos quantas porque como qual quais quem
voce voces nosso nossa dele dela deles delas meu minha teu tua dele aquele aquela outro outra outros outras cada qualquer
fazer falar dizer ver olhar ficar estar sendo tendo indo vindo achar saber poder querer precisar gostar jogar comer beber dormir
pronto pronta ocupado ocupada livre cansado cansada doente atrasado atrasada sozinho sozinha bonzinho mesmo verdadeiro verdadeira
foda zoeira brincadeira piada video foto audio mensagem grupo bot robo broetto figurinha comando
`.split(/\s+/).filter(Boolean))


export function giriaNoTexto(textoNorm, g) {
  const ok = g?.cerebro?.girias?.ok
  if (!ok?.length) return null
  const t = ` ${textoNorm.replace(/[^a-z0-9\s]/g, ' ')} `
  return ok.find((x) => t.includes(` ${x.p} `) || t.includes(` ${x.p}s `)) || null
}
export const temGiria = (textoNorm, g) => giriaNoTexto(textoNorm, g)?.tom === 'rage'

function candidatas(texto) {
  const n = norm(texto).replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ')
  const achadas = new Set()
  for (const [, w] of n.matchAll(RE_PADRAO)) {
    if (COMUNS.has(w) || (/(ndo|ar|er|ir)$/.test(w) && w.length > 5 && !/(ado|ada|ido|ida)$/.test(w))) continue // verbos
    if (RE_RAGE.test(` ${w} `) || RE_CUTE.test(` ${w} `) || RE_POSITIVO.test(` ${w} `)) continue // já conhecida
    if (BLOQUEIO.some((r) => r.test(` ${w} `))) continue
    achadas.add(w)
  }
  return [...achadas]
}

function contarGirias(g, texto, sender) {
  const G = cerebro(g).girias
  const quem = quemHash(sender)
  const n = ` ${norm(texto)} `
  const tom = RE_POSITIVO.test(texto) || RE_POSITIVO.test(n) || RE_CUTE.test(texto) ? 'cute' : 'rage'
  const novas = []
  for (const w of candidatas(texto)) {
    if (G.bloq.includes(w) || G.ok.some((x) => x.p === w)) continue
    const c = (G.cand[w] ??= { c: 0, quem: [], ts: 0, rage: 0, cute: 0 })
    c.c++
    c[tom]++
    c.ts = Date.now()
    if (!c.quem.includes(quem)) c.quem.push(quem)
    if (c.c >= MIN_USOS && c.quem.length >= MIN_PESSOAS) {
      G.ok.push({ p: w, ts: Date.now(), tom: c.cute > c.rage ? 'cute' : 'rage' })
      delete G.cand[w]
      novas.push(w)
    }
  }
  podar(G.cand, 400, 30)
  return novas
}

// ---------------- bordões (expressões que o grupo repete) ----------------
const STOP = new Set(`de da do das dos que e o a os as eu vc voce tu ele ela eles elas nao sim pra para pro com um uma uns umas no na nos nas se mas ja so ta to tou foi vai vou tem ter ser era isso esse essa aqui la mais muito bem bom boa dia tarde noite oi ola eai opa me te lhe nem por pq porque como quando onde quem qual mano cara ai ae ne ok blz kk kkk kkkk rs haha sei acho tipo entao meu minha seu sua nosso nossa ate em ao aos sem sobre num numa`.split(/\s+/))
const MIN_BORDAO_USOS = 4
const MIN_BORDAO_PESSOAS = 3

function contarBordoes(g, texto, sender) {
  const tk = tokens(texto)
  if (tk.length < 2 || tk.length > 14) return []
  const orig = texto.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean)
  const mostra = (i, n) => (orig.length === tk.length ? orig : tk).slice(i, i + n).join(' ')
  const B = cerebro(g).bordoes
  const quem = quemHash(sender)
  const novos = []
  const vistos = new Set()
  for (let n = 2; n <= 4; n++) {
    for (let i = 0; i + n <= tk.length; i++) {
      const pal = tk.slice(i, i + n)
      if (!pal.some((w) => w.length >= 4 && !STOP.has(w) && !COMUNS.has(w))) continue // precisa de uma palavra "de verdade"
      if (STOP.has(pal[0]) || STOP.has(pal.at(-1))) continue // não começa nem termina com "o", "de", "é"...
      const e = pal.join(' ')
      if (vistos.has(e) || B.bloq.includes(e) || B.ok.some((x) => x.e === e)) continue
      vistos.add(e)
      if (BLOQUEIO.some((r) => r.test(` ${e} `))) continue
      const c = (B.cand[e] ??= { c: 0, quem: [], ts: 0 })
      c.c++
      c.ts = Date.now()
      if (!c.quem.includes(quem)) c.quem.push(quem)
      c.d = mostra(i, n)
      if (c.c >= MIN_BORDAO_USOS && c.quem.length >= MIN_BORDAO_PESSOAS) novos.push(e)
    }
  }
  // fica só a expressão mais longa (sem guardar os pedaços dela)
  novos.sort((a, b) => b.length - a.length)
  const aceitos = []
  for (const e of novos) {
    if (aceitos.some((x) => x.includes(e)) || B.ok.some((x) => x.e.includes(e))) { delete B.cand[e]; continue }
    B.ok = B.ok.filter((x) => !e.includes(x.e))
    B.ok.push({ e, d: B.cand[e]?.d || e, ts: Date.now(), c: B.cand[e]?.c || 0 })
    delete B.cand[e]
    aceitos.push(e)
  }
  if (aceitos.length) for (const k of Object.keys(B.cand)) if (aceitos.some((x) => x.includes(k))) delete B.cand[k]
  if (B.ok.length > 60) { B.ok.sort((a, b) => b.ts - a.ts); B.ok.length = 60 }
  podar(B.cand, 1500, 14)
  return aceitos
}
// tira candidatos velhos e segura o tamanho
function podar(cand, max, dias) {
  const lim = Date.now() - dias * 86400e3
  for (const [k, c] of Object.entries(cand)) if (c.ts < lim) delete cand[k]
  const ks = Object.keys(cand)
  if (ks.length > max) ks.sort((a, b) => cand[a].c - cand[b].c || cand[a].ts - cand[b].ts).slice(0, ks.length - max).forEach((k) => delete cand[k])
}

// ---------------- frases ----------------
// troca nomes de membros e o próprio bot por {nome} (a frase volta com o nome de quem falou com o bot)
function anonimizar(texto, g) {
  let t = texto.replace(/@\S+/g, '').replace(/\s+/g, ' ').trim()
  t = t.replace(/\b(broetto[- ]?bot|broetto|bot|robo|robô)\b/gi, '{nome}')
  const nomes = new Set(Object.values(g?.membros || {}).map((m) => (m.nome || '').split(' ')[0]).filter((x) => x && x.length >= 3))
  for (const nome of nomes) {
    const esc = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    t = t.replace(new RegExp(`\\b${esc}\\b`, 'gi'), '{nome}')
  }
  return t
}

function guardar(g, modo, tipo, texto) {
  const F = cerebro(g).frases
  const lista = ((F[modo] ??= {})[tipo] ??= [])
  const chave = norm(texto)
  const ja = lista.find((x) => norm(x.t) === chave)
  if (ja) { ja.c++; ja.ts = Date.now() } else lista.push({ t: texto, c: 1, ts: Date.now() })
  if (lista.length > LIMITE) { lista.sort((a, b) => b.c - a.c || b.ts - a.ts); lista.length = LIMITE }
  return !ja
}

// ---------------- reforço: reação do pessoal às falas do bot ----------------
const falasDoBot = new Map() // id da mensagem do bot -> { jid, modo, tipo, t }
export function registrarFala(jid, msgId, info) {
  if (!msgId || !info) return
  falasDoBot.set(msgId, { jid, ...info })
  if (falasDoBot.size > 500) falasDoBot.delete(falasDoBot.keys().next().value)
}
const RE_GOSTOU = /(k{3,}|haha|rsrs|😂|🤣|💀|\b(boa|brabo|top|mito|genio|kkk|morri|chorei|ri muito|melhor bot)\b)/
const RE_NAO_GOSTOU = /(🙄|😐|😑|\b(sem graca|nada a ver|chato|ruim|horrivel|que isso|para com isso|forcado|cringe|vergonha alheia|bot burro|nao entendi)\b)/
function reforco(ctx) {
  const id = ctx.quoted?.key?.fromMe && ctx.quoted?.key?.id
  const f = id && falasDoBot.get(id)
  if (!f || f.jid !== ctx.jid) return
  const n = ` ${norm(ctx.body)} `
  const delta = RE_GOSTOU.test(ctx.body) || RE_GOSTOU.test(n) ? 2 : RE_NAO_GOSTOU.test(ctx.body) || RE_NAO_GOSTOU.test(n) ? -2 : 0
  if (!delta) return
  const lista = cerebro(ctx.g).frases[f.modo]?.[f.tipo]
  const x = lista?.find((y) => y.t === f.t)
  if (!x) return
  x.c += delta
  if (x.c <= -2) lista.splice(lista.indexOf(x), 1) // o grupo não curtiu: esquece
  falasDoBot.delete(id) // conta uma reação por fala
}

// ---------------- aprender (toda mensagem de texto do grupo que não é comando) ----------------
export function aprender(ctx, { falouComigo }) {
  const { g, body } = ctx
  if (!g || g.aprender === false || ctx.m.key.fromMe || !body || body.startsWith('/')) return
  const C = cerebro(g)
  C.stats.lidas++
  if (!podeAprender(body)) return
  reforco(ctx)
  // bordões e gírias: de toda a conversa
  const bordoes = contarBordoes(g, body, ctx.sender)
  const girias = contarGirias(g, body, ctx.sender)
  if (bordoes.length || girias.length) console.log('🧠', g.nome || ctx.jid, 'aprendeu', [...girias.map((x) => `gíria "${x}"`), ...bordoes.map((x) => `bordão "${x}"`)].join(', '))
  // frases: só de quem fala com o bot ou responde outra pessoa (é o que tem contexto)
  const respondeuAlguem = ctx.quoted && !ctx.quoted.key?.fromMe
  if (!falouComigo && !respondeuAlguem) { save(); return }
  const n = ` ${norm(body)} `
  const gi = giriaNoTexto(norm(body), g)
  const modo = RE_RAGE.test(n) || gi?.tom === 'rage' ? 'rage' : RE_CUTE.test(body) || RE_CUTE.test(n) || gi?.tom === 'cute' ? 'cute' : 'normal'
  const qm = ctx.quoted?.message || {}
  const origem = respondeuAlguem ? qm.conversation || qm.extendedTextMessage?.text || qm.imageMessage?.caption || '' : body
  const tipo = tipoMsg(respondeuAlguem ? origem : body, g)
  if (tipo === 'pergunta' && respondeuAlguem) { save(); return } // resposta de pergunta não serve fora de contexto
  if (modo === 'normal' && (body.length > 80 || !['saudacao', 'risada', 'elogio', 'desculpa', 'xingou', 'triste'].includes(tipo))) { save(); return }
  if (guardar(g, modo, tipo, anonimizar(body, g))) C.stats.aprendidas = (C.stats.aprendidas || 0) + 1
  save()
}

// ---------------- usar o que aprendeu ----------------
const MODELOS_GIRIA = {
  rage: ['Cala a boca, {nome}, seu {g}.', 'Olha quem fala, o maior {g} do grupo 🤡', '{nome} sendo {g} como sempre kkkkk', 'Ninguém perguntou, {nome}. {G} demais.',
    'Vai dormir, {nome}, seu {g} 😴', 'Que mensagem {g}, hein {nome}.', 'Deixa de ser {g}, {nome}.', '{nome}, tu é muito {g}, impressionante.'],
  cute: ['{nome}, você é muito {g} 🥰', 'Aiii {nome}, que {g} 💖', '{G} demais, {nome}! ✨', 'Ninguém é tão {g} quanto você, {nome} 🌸'],
  normal: ['Tá {g} hoje, {nome}? 😏', '{nome} {g} como sempre 😂'],
}
function fraseGiria(g, modo, nome) {
  const tom = modo === 'cute' ? 'cute' : 'rage'
  const ok = (g?.cerebro?.girias?.ok || []).filter((x) => x.tom === tom)
  if (!ok.length) return null
  const w = sorteia(ok).p
  return sorteia(MODELOS_GIRIA[modo] || MODELOS_GIRIA.rage).replaceAll('{g}', w).replaceAll('{G}', w[0].toUpperCase() + w.slice(1)).replaceAll('{nome}', nome)
}
const MODELOS_BORDAO = ['{b}', '{b} kkkkk', 'Como diz o grupo: "{b}" 😂', '{b}, né {nome}?', 'Já dizia o grupo: {b}']

/** Resposta usando o que o grupo ensinou (frase, gíria ou bordão), ou null pra usar as prontas.
 *  Devolve { texto, ref } — ref serve pro reforço (registrarFala). */
export function respostaAprendida(g, modo, texto, nome) {
  if (!g?.cerebro || Math.random() > CHANCE) return null
  const C = g.cerebro
  const n = (nome || (modo === 'rage' ? 'otário' : modo === 'cute' ? 'fofura' : 'parça')).split(' ')[0]
  const tipo = tipoMsg(texto, g)
  const r = Math.random()
  if (r < 0.2 && modo !== 'normal') { const f = fraseGiria(g, modo, n); if (f) return { texto: f } }
  if (r < 0.32 && C.bordoes.ok.length && ['outro', 'risada', 'saudacao', 'elogio'].includes(tipo)) {
    const bo = sorteia(C.bordoes.ok); const b = bo.d || bo.e
    return { texto: sorteia(MODELOS_BORDAO).replace('{b}', b[0].toUpperCase() + b.slice(1)).replace('{nome}', n) }
  }
  const F = C.frases[modo] || {}
  const lista = (F[tipo]?.length ? F[tipo] : tipo !== 'pergunta' && modo !== 'normal' ? F.outro : null)?.filter((x) => x.c > 0)
  if (!lista?.length) return null
  // mais usadas / mais curtidas têm mais chance
  const total = lista.reduce((s, x) => s + Math.min(x.c, 8), 0)
  let k = Math.random() * total
  const f = lista.find((x) => (k -= Math.min(x.c, 8)) <= 0) || lista[0]
  return { texto: f.t.replaceAll('{nome}', n), ref: { modo, tipo: F[tipo]?.includes(f) ? tipo : 'outro', t: f.t } }
}

// ---------------- consulta / limpeza (por grupo) ----------------
export function resumo(g) {
  const C = cerebro(g)
  const conta = (m) => Object.values(C.frases[m] || {}).reduce((s, l) => s + l.length, 0)
  const frases = { rage: conta('rage'), cute: conta('cute'), normal: conta('normal') }
  const total = frases.rage + frases.cute + frases.normal + C.girias.ok.length * 3 + C.bordoes.ok.length * 2
  const nivel = Math.floor(Math.log2(total + 1))
  return { frases, girias: C.girias.ok, bordoes: C.bordoes.ok, lidas: C.stats.lidas, desde: C.stats.desde, nivel,
    quaseGirias: Object.entries(C.girias.cand).filter(([, c]) => c.c >= 2).sort((a, b) => b[1].c - a[1].c).slice(0, 8),
    quaseBordoes: Object.entries(C.bordoes.cand).filter(([, c]) => c.c >= 2 && c.quem.length >= 2).sort((a, b) => b[1].c - a[1].c).slice(0, 8) }
}
export function todas(g, modo) {
  return Object.entries(cerebro(g).frases[modo] || {}).flatMap(([tipo, l]) => l.map((x) => ({ ...x, tipo }))).sort((a, b) => b.ts - a.ts)
}
export function esquecer(g, modo, trecho) {
  const C = cerebro(g)
  const k = norm(trecho)
  let n = 0
  for (const m of modo ? [modo] : Object.keys(C.frases)) {
    for (const tipo of Object.keys(C.frases[m] || {})) {
      const antes = C.frases[m][tipo].length
      C.frases[m][tipo] = C.frases[m][tipo].filter((x) => !norm(x.t).includes(k))
      n += antes - C.frases[m][tipo].length
    }
  }
  // bordões com o trecho também saem (e não voltam)
  const B = C.bordoes
  for (const x of B.ok.filter((y) => y.e.includes(k))) { B.bloq.push(x.e); n++ }
  B.ok = B.ok.filter((y) => !y.e.includes(k))
  save()
  return n
}
export function limpar(g, modo) {
  const C = cerebro(g)
  if (modo === 'girias') C.girias = { ok: [], cand: {}, bloq: C.girias.bloq }
  else if (modo === 'bordoes') C.bordoes = { ok: [], cand: {}, bloq: C.bordoes.bloq }
  else if (modo) C.frases[modo] = {}
  else g.cerebro = { stats: { lidas: 0, desde: Date.now() } }
  save()
}
export function addGiria(g, p, tom = 'rage') {
  const w = norm(p).replace(/[^a-z]/g, '')
  if (w.length < 3) return null
  const G = cerebro(g).girias
  G.bloq = G.bloq.filter((x) => x !== w)
  delete G.cand[w]
  G.ok = G.ok.filter((x) => x.p !== w)
  G.ok.push({ p: w, ts: Date.now(), tom })
  save()
  return w
}
export function removerGiria(g, p) {
  const w = norm(p).replace(/[^a-z]/g, '')
  const G = cerebro(g).girias
  const tinha = G.ok.some((x) => x.p === w) || !!G.cand[w]
  G.ok = G.ok.filter((x) => x.p !== w)
  delete G.cand[w]
  if (!G.bloq.includes(w)) G.bloq.push(w) // não reaprende
  save()
  return tinha
}
