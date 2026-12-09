// Aprendizado do rage/cute: o bot guarda frases que o pessoal usa nos grupos e reaproveita.
// Aprende de: (1) quem fala com o bot (marca ou responde) e (2) respostas entre membros.
// Banco único para todos os grupos (data.aprendido). Cada frase fica ligada ao "tipo" de
// mensagem que ela respondeu (xingou, elogio, risada, saudação, pergunta, triste, outro).
import { data, save } from '../db.js'
import crypto from 'crypto'
import { norm } from './utils.js'

const LIMITE = 150 // frases por modo e tipo
const CHANCE = 0.35 // chance de usar uma frase aprendida em vez das prontas

// ---- classificação (mesma lógica das respostas prontas) ----
export function tipoMsg(texto) {
  const t = ` ${norm(texto || '')} `
  if (/\b(triste|chatead[oa]|sozinh[oa]|cansad[oa]|chorando|deprimid[oa]|ansios[oa])\b/.test(t)) return 'triste'
  if (temGiria(t)) return 'xingou'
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


// ---------------- gírias novas (rage) ----------------
// Palavra desconhecida usada como "xingamento" (ex.: "fulano é desaguado") vira gíria do rage
// quando aparece MIN_USOS vezes, de pelo menos MIN_PESSOAS pessoas diferentes.
const MIN_USOS = 3
const MIN_PESSOAS = 2
// "é X", "tu é X", "seu X", "deixa de ser X", "que X", "mó X"... (texto já sem acento)
const RE_PADRAO = /\b(?:e|eh|es|tu e|vc e|voce e|ce e|ta|tah|ficou|virou|ser|sendo|seu|sua|que|deixa de ser|para de ser|pare de ser|o maior|a maior|mo|mo de)\s+(?:um |uma |mo |mt |mto |muito |muita |mais |tao |bem |meio |todo |toda |o |a |do |da )?([a-z]{4,20})\b/g
// palavras comuns que aparecem nesses padrões e NÃO são xingamento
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

const conhecidas = () => (data.girias ??= { ok: [], cand: {}, bloq: [] })
const quemHash = (jid) => crypto.createHash('sha1').update(String(jid || '')).digest('hex').slice(0, 10)

export function temGiria(textoNorm) {
  const ok = data.girias?.ok
  if (!ok?.length) return false
  const t = ` ${textoNorm.replace(/[^a-z0-9\s]/g, ' ')} `
  return ok.some((x) => t.includes(` ${x.p} `) || t.includes(` ${x.p}s `))
}

function candidatas(texto) {
  const n = norm(texto).replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ')
  const achadas = new Set()
  for (const [, w] of n.matchAll(RE_PADRAO)) {
    if (COMUNS.has(w) || /(ndo|ar|er|ir)$/.test(w) && w.length > 5 && !/(ado|ada|ido|ida)$/.test(w)) continue // verbos
    if (RE_RAGE.test(` ${w} `) || RE_CUTE.test(` ${w} `)) continue // já conhecida
    if (BLOQUEIO.some((r) => r.test(` ${w} `))) continue
    achadas.add(w)
  }
  return [...achadas]
}

function contarGirias(texto, sender) {
  const G = conhecidas()
  const quem = quemHash(sender)
  let virou = null
  for (const w of candidatas(texto)) {
    if (G.bloq.includes(w) || G.ok.some((x) => x.p === w)) continue
    const c = (G.cand[w] ??= { c: 0, quem: [], ts: 0 })
    c.c++
    c.ts = Date.now()
    if (!c.quem.includes(quem)) c.quem.push(quem)
    if (c.c >= MIN_USOS && c.quem.length >= MIN_PESSOAS) {
      G.ok.push({ p: w, ts: Date.now() })
      delete G.cand[w]
      virou = w
    }
  }
  // limpa candidatas velhas (30 dias) e segura o tamanho
  const lim = Date.now() - 30 * 86400e3
  for (const [w, c] of Object.entries(G.cand)) if (c.ts < lim) delete G.cand[w]
  const ks = Object.keys(G.cand)
  if (ks.length > 500) ks.sort((a, b) => G.cand[a].ts - G.cand[b].ts).slice(0, ks.length - 500).forEach((w) => delete G.cand[w])
  save()
  return virou
}

const MODELOS_GIRIA = [
  'Cala a boca, {nome}, seu {g}.', 'Olha quem fala, o maior {g} do grupo 🤡', '{nome} sendo {g} como sempre kkkkk',
  'Ninguém perguntou, {nome}. {G} demais.', 'Vai dormir, {nome}, seu {g} 😴', 'Que mensagem {g}, hein {nome}.',
  'Deixa de ser {g}, {nome}.', '{nome}, tu é muito {g}, impressionante.',
]
export function fraseGiria(nome) {
  const ok = data.girias?.ok
  if (!ok?.length) return null
  const g = ok[Math.floor(Math.random() * ok.length)].p
  const m = MODELOS_GIRIA[Math.floor(Math.random() * MODELOS_GIRIA.length)]
  return m.replaceAll('{g}', g).replaceAll('{G}', g[0].toUpperCase() + g.slice(1)).replaceAll('{nome}', (nome || 'otário').split(' ')[0])
}
export const listaGirias = () => conhecidas()
export function addGiria(p) {
  const w = norm(p).replace(/[^a-z]/g, '')
  if (w.length < 3) return null
  const G = conhecidas()
  G.bloq = G.bloq.filter((x) => x !== w)
  delete G.cand[w]
  if (!G.ok.some((x) => x.p === w)) G.ok.push({ p: w, ts: Date.now() })
  save()
  return w
}
export function removerGiria(p) {
  const w = norm(p).replace(/[^a-z]/g, '')
  const G = conhecidas()
  const tinha = G.ok.some((x) => x.p === w) || !!G.cand[w]
  G.ok = G.ok.filter((x) => x.p !== w)
  delete G.cand[w]
  if (!G.bloq.includes(w)) G.bloq.push(w) // não reaprende
  save()
  return tinha
}

const banco = () => (data.aprendido ??= { rage: {}, cute: {} })

// troca nomes de membros conhecidos por {nome} (não leva nome de ninguém pra outro grupo)
function anonimizar(texto, g) {
  let t = texto.replace(/@\S+/g, '').replace(/\s+/g, ' ').trim()
  // "bot lixo" vira "{nome} lixo": o bot devolve pra quem falou com ele
  t = t.replace(/\b(broetto[- ]?bot|broetto|bot|robo|robô)\b/gi, '{nome}')
  const nomes = new Set(Object.values(g?.membros || {}).map((m) => (m.nome || '').split(' ')[0]).filter((x) => x && x.length >= 3))
  for (const nome of nomes) {
    const esc = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    t = t.replace(new RegExp(`\\b${esc}\\b`, 'gi'), '{nome}')
  }
  return t
}

function guardar(modo, tipo, texto) {
  const b = banco()
  const lista = ((b[modo] ??= {})[tipo] ??= [])
  const chave = norm(texto)
  const ja = lista.find((x) => norm(x.t) === chave)
  if (ja) { ja.c++; ja.ts = Date.now() } else lista.push({ t: texto, c: 1, ts: Date.now() })
  if (lista.length > LIMITE) {
    // sai a menos usada e mais antiga
    lista.sort((a, b) => b.c - a.c || b.ts - a.ts)
    lista.length = LIMITE
  }
  save()
}

// Chamado em toda mensagem de texto de grupo (que não é comando)
export function aprender(ctx, { falouComigo }) {
  const { g, body } = ctx
  if (!g || g.aprender === false || ctx.m.key.fromMe || !body) return
  // aprende só de conversa: quem fala com o bot ou quem responde outra pessoa
  const respondeuAlguem = ctx.quoted && !ctx.quoted.key?.fromMe
  if (!falouComigo && !respondeuAlguem) return
  if (!podeAprender(body)) return
  const n = ` ${norm(body)} `
  const nova = contarGirias(body, ctx.sender)
  if (nova) console.log('🧠 gíria nova aprendida:', nova)
  const modo = RE_RAGE.test(n) || temGiria(norm(body)) ? 'rage' : RE_CUTE.test(body) || RE_CUTE.test(n) ? 'cute' : null
  if (!modo) return
  // tipo = do que essa frase foi resposta. Falando com o bot, vira resposta pro mesmo tipo
  // (xingou o bot -> o bot devolve esse xingamento pra quem xingar ele).
  const qm = ctx.quoted?.message || {}
  const origem = respondeuAlguem ? qm.conversation || qm.extendedTextMessage?.text || qm.imageMessage?.caption || '' : body
  const tipo = respondeuAlguem ? tipoMsg(origem) : tipoMsg(body)
  if (respondeuAlguem && tipo === 'pergunta') return // resposta de pergunta não serve fora de contexto
  guardar(modo, tipo, anonimizar(body, g))
}

// Devolve uma frase aprendida pro contexto, ou null (aí usa as prontas)
export function fraseAprendida(modo, texto, nome) {
  if (modo === 'rage' && Math.random() < 0.15) { const f = fraseGiria(nome); if (f) return f }
  if (Math.random() > CHANCE) return null
  const b = banco()[modo] || {}
  const tipo = tipoMsg(texto)
  const lista = b[tipo]?.length ? b[tipo] : tipo !== 'pergunta' && b.outro?.length ? b.outro : null
  if (!lista) return null
  // as mais usadas têm mais chance
  const total = lista.reduce((s, x) => s + Math.min(x.c, 5), 0)
  let r = Math.random() * total
  const f = lista.find((x) => (r -= Math.min(x.c, 5)) <= 0) || lista[0]
  return f.t.replaceAll('{nome}', (nome || (modo === 'rage' ? 'otário' : 'fofura')).split(' ')[0])
}

export function resumo(modo) {
  const b = banco()[modo] || {}
  return Object.entries(b).map(([tipo, l]) => [tipo, l.length]).filter(([, n]) => n)
}
export function todas(modo) {
  return Object.entries(banco()[modo] || {}).flatMap(([tipo, l]) => l.map((x) => ({ ...x, tipo })))
    .sort((a, b) => b.ts - a.ts)
}
export function esquecer(modo, trecho) {
  const b = banco()[modo] || {}
  const k = norm(trecho)
  let n = 0
  for (const tipo of Object.keys(b)) {
    const antes = b[tipo].length
    b[tipo] = b[tipo].filter((x) => !norm(x.t).includes(k))
    n += antes - b[tipo].length
  }
  save()
  return n
}
export function limpar(modo) {
  const b = banco()
  if (modo) b[modo] = {}
  else { b.rage = {}; b.cute = {} }
  save()
}
