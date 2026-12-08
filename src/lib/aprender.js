// Aprendizado do rage/cute: o bot guarda frases que o pessoal usa nos grupos e reaproveita.
// Aprende de: (1) quem fala com o bot (marca ou responde) e (2) respostas entre membros.
// Banco único para todos os grupos (data.aprendido). Cada frase fica ligada ao "tipo" de
// mensagem que ela respondeu (xingou, elogio, risada, saudação, pergunta, triste, outro).
import { data, save } from '../db.js'
import { norm } from './utils.js'

const LIMITE = 150 // frases por modo e tipo
const CHANCE = 0.35 // chance de usar uma frase aprendida em vez das prontas

// ---- classificação (mesma lógica das respostas prontas) ----
export function tipoMsg(texto) {
  const t = ` ${norm(texto || '')} `
  if (/\b(triste|chatead[oa]|sozinh[oa]|cansad[oa]|chorando|deprimid[oa]|ansios[oa])\b/.test(t)) return 'triste'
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
  const modo = RE_RAGE.test(n) ? 'rage' : RE_CUTE.test(body) || RE_CUTE.test(n) ? 'cute' : null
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
