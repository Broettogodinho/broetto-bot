import { spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import crypto from 'crypto'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const pick = (a) => a[Math.floor(Math.random() * a.length)]
export const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min
export const shuffle = (arr) => {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
export const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// ---------- JIDs ----------
export const num = (jid) => (jid || '').split('@')[0].split(':')[0]
export const tag = (jid) => '@' + num(jid)
export const bare = (jid) => (jid && jid.includes('@') ? num(jid) + '@' + jid.split('@')[1] : jid)
export const sameUser = (a, b) => !!a && !!b && bare(a) === bare(b)
export const isPn = (jid) => !!jid && jid.endsWith('@s.whatsapp.net')

/** acha o participante do grupo que corresponde a qualquer um dos ids (lid ou número) */
export function findParticipant(meta, ids) {
  ids = ids.filter(Boolean)
  return meta?.participants?.find((p) =>
    [p.id, p.lid, p.phoneNumber, p.jid].some((x) => x && ids.some((i) => sameUser(x, i)))
  )
}
/** número de telefone do participante, se o WhatsApp informar */
export function phoneOf(p) {
  if (!p) return null
  if (typeof p === 'string') return isPn(p) ? num(p) : null
  for (const x of [p.phoneNumber, p.id, p.jid]) if (isPn(x)) return num(x)
  return null
}

// ---------- arquivos/processos ----------
export const tmp = (ext = '') =>
  path.join(os.tmpdir(), 'zb_' + crypto.randomBytes(6).toString('hex') + (ext ? '.' + ext : ''))
export function rm(...files) {
  for (const f of files) try { fs.rmSync(f, { recursive: true, force: true }) } catch {}
}
export function run(cmd, args, { input, timeout = 180000, okCodes = [0] } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args)
    const out = []
    let err = ''
    const t = setTimeout(() => p.kill('SIGKILL'), timeout)
    p.stdout.on('data', (d) => out.push(d))
    p.stderr.on('data', (d) => (err += d))
    p.on('error', (e) => { clearTimeout(t); reject(e.code === 'ENOENT' ? new Error(`${cmd} não está instalado no servidor`) : e) })
    p.on('close', (c) => {
      clearTimeout(t)
      if (okCodes.includes(c)) return resolve(Buffer.concat(out))
      const e = new Error(c === null ? `${cmd}: demorou demais (timed out)` : err.trim().split('\n').filter((l) => !/^WARNING/.test(l)).slice(-2).join(' ').slice(0, 300) || `${cmd} saiu com código ${c}`)
      e.stderr = err
      reject(e)
    })
    if (input) p.stdin.end(input)
  })
}

// ---------- rede ----------
const UA = { 'User-Agent': 'Mozilla/5.0 (WhatsApp bot; +https://github.com)' }
export async function fetchJson(url, opts = {}) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000), ...opts })
  if (!r.ok) throw new Error('HTTP ' + r.status)
  return r.json()
}
export async function fetchBuffer(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) })
  if (!r.ok) throw new Error('HTTP ' + r.status)
  return Buffer.from(await r.arrayBuffer())
}

// ---------- tempo (fuso de Brasília, UTC-3 fixo) ----------
const pad = (n) => String(n).padStart(2, '0')
export function agora(ts = Date.now()) {
  const d = new Date(ts - 3 * 3600e3)
  const o = { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() }
  return { ...o, hm: `${pad(o.h)}:${pad(o.mi)}`, data: `${pad(o.dia)}/${pad(o.mes)}`, chaveDia: `${o.ano}-${pad(o.mes)}-${pad(o.dia)}`, semana: d.getUTCDay() }
}
export const tsBR = (ano, mes, dia, h = 0, mi = 0) => Date.UTC(ano, mes - 1, dia, h + 3, mi)
export function fmtData(ts) {
  const a = agora(ts)
  return `${a.data} às ${a.hm}`
}
export function dur(ms) {
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  if (d) return `${d}d ${h}h`
  if (h) return `${h}h ${m}min`
  if (m) return `${m}min`
  return `${s}s`
}
export const validaHora = (s) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(s || '')
export const fmtHora = (s) => s.split(':').map((x) => pad(+x)).join(':')

/** "30min texto" | "2h texto" | "1h30 texto" | "18:30 texto" | "amanhã 9h texto" | "25/12 10h texto" */
export function parseQuando(texto) {
  const t = texto.trim().split(/\s+/)
  const a = agora()
  const hora = (s) => {
    const r = (s || '').match(/^(\d{1,2})(?::(\d{2})|h(\d{2})?)$/i)
    if (!r) return null
    const h = +r[1], mi = +(r[2] || r[3] || 0)
    return h < 24 && mi < 60 ? [h, mi] : null
  }
  let m
  if ((m = t[0]?.match(/^(\d+)(min|m|minutos?)$/i))) return { quando: Date.now() + m[1] * 60e3, resto: t.slice(1).join(' ') }
  if ((m = t[0]?.match(/^(\d+)(d|dias?)$/i))) return { quando: Date.now() + m[1] * 86400e3, resto: t.slice(1).join(' ') }
  if ((m = t[0]?.match(/^(\d+)h(\d{1,2})?$/i))) return { quando: Date.now() + m[1] * 3600e3 + (+m[2] || 0) * 60e3, resto: t.slice(1).join(' ') }
  if (/^\d{1,2}:\d{2}$/.test(t[0] || '') && hora(t[0])) {
    const [h, mi] = hora(t[0])
    let q = tsBR(a.ano, a.mes, a.dia, h, mi)
    if (q <= Date.now()) q += 86400e3
    return { quando: q, resto: t.slice(1).join(' ') }
  }
  if (/^amanh[aã]$/i.test(t[0] || '')) {
    const hm = hora(t[1]) || [9, 0]
    const usados = hora(t[1]) ? 2 : 1
    return { quando: tsBR(a.ano, a.mes, a.dia, ...hm) + 86400e3, resto: t.slice(usados).join(' ') }
  }
  if ((m = t[0]?.match(/^(\d{1,2})\/(\d{1,2})$/))) {
    const hm = hora(t[1]) || [9, 0]
    const usados = hora(t[1]) ? 2 : 1
    let q = tsBR(a.ano, +m[2], +m[1], ...hm)
    if (q <= Date.now()) q = tsBR(a.ano + 1, +m[2], +m[1], ...hm)
    return { quando: q, resto: t.slice(usados).join(' ') }
  }
  return null
}
