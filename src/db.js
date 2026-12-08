// Banco de dados simples em JSON (data/db.json). Para muitos grupos, dá para trocar por SQLite depois.
import fs from 'fs'
import path from 'path'
import { bare } from './lib/utils.js'

const DIR = path.resolve('data')
fs.mkdirSync(DIR, { recursive: true })
const FILE = path.join(DIR, 'db.json')

export const data = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {}
for (const k of ['groups', 'users', 'bots']) data[k] ??= {}
for (const k of ['reminders', 'sessions']) data[k] ??= []

let timer = null
export function save() {
  if (timer) return
  timer = setTimeout(saveNow, 1500)
}
export function saveNow() {
  clearTimeout(timer)
  timer = null
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(data))
  fs.renameSync(FILE + '.tmp', FILE)
}

const fill = (o, d) => {
  for (const [k, v] of Object.entries(d)) if (!(k in o)) o[k] = v
  return o
}

const defGrupo = () => ({
  ativado: false, loveadm: false, lovebot: false, antibot: false, bot: true, soadm: false, brincadeiras: true, tempocmd: 0, rage: false, rageExtra: 0, cute: false, cuteExtra: 0,
  antilink: 'off', permlink: [], antifake: false, permddi: ['55'],
  antipalavra: false, palavras: [], antiflood: false, anti: {}, captcha: false,
  listanegra: [], listabranca: [], bloqcmd: [], mutados: [],
  autosticker: false, pacote: null, autor: null,
  bemvindo: { on: false, texto: '' }, saida: { on: false, texto: '' },
  regras: '', maxadv: 3,
  abrirgp: null, fechargp: null, agendas: [], respostas: {}, notas: [],
  membros: {}, casamentos: {}, pedidos: {}, nivers: {}, pontos: {},
  amigo: null, lista: null, casal: null,
  antiapagar: false, antieditar: false, principal: null, ultimoBot: null, _feito: {},
})

export const group = (jid) => {
  // grupos que já existiam antes da ativação por comando continuam ativos
  if (data.groups[jid] && !('ativado' in data.groups[jid])) data.groups[jid].ativado = true
  return fill((data.groups[jid] ??= {}), defGrupo())
}
export const user = (jid) => fill((data.users[bare(jid)] ??= {}), { afk: null })
export const membro = (g, jid) => fill((g.membros[bare(jid)] ??= {}), { msgs: 0, last: 0, adv: 0, nome: '' })
export const botCfg = (numero) => fill((data.bots[numero] ??= {}), { antiapagar: false, antieditar: false })

for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { saveNow(); process.exit(0) })
