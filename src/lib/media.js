// Tudo de imagem/vídeo/áudio: figurinhas, textos, filtros, downloads
import sharp from 'sharp'
import fs from 'fs'
import path from 'path'
import webpmux from 'node-webpmux'
import config from '../../config.js'
import { run, tmp, rm, fetchBuffer } from './utils.js'

const TRANSP = { r: 0, g: 0, b: 0, alpha: 0 }
const MAX_STICKER = 1000 * 1024

// ---------------- figurinhas ----------------
export async function addExif(webp, pack = config.pacotePadrao, author = config.autorPadrao) {
  const img = new webpmux.Image()
  await img.load(webp)
  const json = { 'sticker-pack-id': 'zb-' + Date.now(), 'sticker-pack-name': pack, 'sticker-pack-publisher': author, emojis: ['🤖'] }
  const attr = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00])
  const jb = Buffer.from(JSON.stringify(json), 'utf8')
  const exif = Buffer.concat([attr, jb])
  exif.writeUIntLE(jb.length, 14, 4)
  img.exif = exif
  return img.save(null)
}

const fitDe = (modo) => (modo === 'recortada' ? 'cover' : modo === 'esticada' ? 'fill' : 'contain')

export async function imageToWebp(buf, modo) {
  return sharp(buf, { animated: false }).rotate().resize(512, 512, { fit: fitDe(modo), background: TRANSP }).webp({ quality: 80 }).toBuffer()
}

export async function videoToWebp(buf, modo, ext = 'mp4', extraVf = '') {
  const i = tmp(ext), o = tmp('webp')
  fs.writeFileSync(i, buf)
  const sc =
    modo === 'recortada' ? 'scale=512:512:force_original_aspect_ratio=increase,crop=512:512,format=rgba'
    : modo === 'esticada' ? 'scale=512:512,format=rgba'
    : 'scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000'
  try {
    let out
    for (const [q, fps, t] of [[60, 15, 8], [40, 12, 7], [25, 10, 6], [15, 8, 5]]) {
      await run('ffmpeg', ['-y', '-i', i, '-t', String(t), '-an', '-vf', `fps=${fps},${sc}${extraVf}`, '-c:v', 'libwebp', '-loop', '0', '-q:v', String(q), '-compression_level', '4', o])
      out = fs.readFileSync(o)
      if (out.length < MAX_STICKER) break
    }
    return out
  } finally { rm(i, o) }
}

export async function isAnimated(webp) {
  const m = await sharp(webp, { animated: true }).metadata()
  return (m.pages || 1) > 1
}

export async function stickerToPng(webp) {
  return sharp(webp).png().toBuffer()
}

/** figurinha animada -> mp4 (para mandar como GIF) */
export async function stickerToMp4(webp) {
  const gif = await sharp(webp, { animated: true }).gif().toBuffer()
  return gifToMp4(gif, 'gif')
}
export async function gifToMp4(buf, ext = 'gif') {
  const i = tmp(ext), o = tmp('mp4')
  fs.writeFileSync(i, buf)
  try {
    await run('ffmpeg', ['-y', '-i', i, '-movflags', 'faststart', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', o])
    return fs.readFileSync(o)
  } finally { rm(i, o) }
}

export async function videoToMp3(buf) {
  const i = tmp('mp4'), o = tmp('mp3')
  fs.writeFileSync(i, buf)
  try {
    await run('ffmpeg', ['-y', '-i', i, '-vn', '-c:a', 'libmp3lame', '-q:a', '4', o])
    return fs.readFileSync(o)
  } finally { rm(i, o) }
}

/** extrai até `seg` segundos de áudio (de vídeo ou áudio) em opus. Devolve null se não houver som. */
export async function audioCurto(buf, ext = 'mp4', seg = 8) {
  const i = tmp(ext), o = tmp('ogg')
  fs.writeFileSync(i, buf)
  try {
    await run('ffmpeg', ['-y', '-i', i, '-t', String(seg), '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '48k', o])
    const out = fs.readFileSync(o)
    return out.length > 1500 ? out : null
  } catch { return null } finally { rm(i, o) }
}

export async function toOpus(buf) {
  return run('ffmpeg', ['-i', 'pipe:0', '-vn', '-c:a', 'libopus', '-b:a', '64k', '-f', 'ogg', 'pipe:1'], { input: buf })
}

// ---------------- texto em imagem ----------------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export function wrap(texto, max) {
  const linhas = []
  let atual = ''
  for (const p of texto.split(/\s+/).filter(Boolean)) {
    const palavras = p.length > max ? p.match(new RegExp(`.{1,${max}}`, 'g')) : [p]
    for (const w of palavras) {
      if ((atual + ' ' + w).trim().length > max) { if (atual) linhas.push(atual); atual = w }
      else atual = (atual + ' ' + w).trim()
    }
  }
  if (atual) linhas.push(atual)
  return linhas.length ? linhas : ['']
}
function blocoTexto(linhas, { w = 512, h = 512, fs, cor = '#fff', stroke = null, sw = 0, font = 'Arial Black, Arial, sans-serif', peso = 900, anchor = 'middle', x = w / 2 }) {
  const lh = fs * 1.12
  const y0 = h / 2 - (lh * (linhas.length - 1)) / 2 + fs * 0.35
  const st = stroke ? `stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" paint-order="stroke"` : ''
  return linhas.map((l, i) => `<text x="${x}" y="${y0 + i * lh}" font-family="${font}" font-weight="${peso}" font-size="${fs}" fill="${cor}" ${st} text-anchor="${anchor}">${esc(l)}</text>`).join('')
}
const tamanho = (linhas, larg = 470, alt = 460, max = 130, fator = 0.62) =>
  Math.floor(Math.min(max, larg / (Math.max(...linhas.map((l) => l.length), 1) * fator), alt / (linhas.length * 1.15)))

const svgPng = (svg) => sharp(Buffer.from(svg)).png().toBuffer()
const svgWebp = (svg) => sharp(Buffer.from(svg)).webp({ quality: 85 }).toBuffer()

export async function ttp(texto) {
  const linhas = wrap(texto, 12)
  const fs = tamanho(linhas, 460, 460, 130, 0.82)
  return svgWebp(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">${blocoTexto(linhas, { fs, stroke: '#000', sw: Math.max(6, fs / 9) })}</svg>`)
}

export const BRAT = {
  brat: ['#8ACE00', '#000'], bratbranco: ['#FFFFFF', '#000'], bratrosa: ['#F7A8C9', '#000'],
  bratpreto: ['#000000', '#fff'], bratvinho: ['#5B0F1F', '#fff'], bratazul: ['#2F6BFF', '#fff'],
}
function bratSvg(texto, [bg, cor]) {
  const linhas = wrap(texto.toLowerCase(), 10)
  const fs = tamanho(linhas, 460, 440, 120)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="${bg}"/>${blocoTexto(linhas, { fs, cor, font: 'Arial Narrow, Liberation Sans Narrow, Arial, sans-serif', peso: 500 })}</svg>`
}
export async function brat(texto, cores = BRAT.brat) {
  return sharp(Buffer.from(bratSvg(texto, cores))).blur(1.4).webp({ quality: 85 }).toBuffer()
}

async function framesParaWebp(frames, fps) {
  const dir = tmp()
  fs.mkdirSync(dir)
  const o = tmp('webp')
  try {
    for (let i = 0; i < frames.length; i++) fs.writeFileSync(path.join(dir, `f${String(i).padStart(3, '0')}.png`), frames[i])
    await run('ffmpeg', ['-y', '-framerate', String(fps), '-i', path.join(dir, 'f%03d.png'), '-c:v', 'libwebp', '-pix_fmt', 'yuva420p', '-loop', '0', '-q:v', '60', o])
    return fs.readFileSync(o)
  } finally { rm(dir, o) }
}

export async function attp(texto) {
  const linhas = wrap(texto, 12)
  const fs = tamanho(linhas, 460, 460, 130, 0.82)
  const frames = []
  for (let i = 0; i < 12; i++) {
    const cor = `hsl(${i * 30},100%,55%)`
    frames.push(await svgPng(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">${blocoTexto(linhas, { fs, cor, stroke: '#000', sw: Math.max(6, fs / 9) })}</svg>`))
  }
  return framesParaWebp(frames, 10)
}

export async function bratAnimado(texto, cores = BRAT.brat) {
  const palavras = texto.split(/\s+/).filter(Boolean).slice(0, 25)
  const frames = []
  for (let k = 1; k <= palavras.length; k++) {
    const png = await sharp(Buffer.from(bratSvg(palavras.slice(0, k).join(' '), cores))).blur(1.4).png().toBuffer()
    frames.push(png)
  }
  for (let i = 0; i < 4; i++) frames.push(frames[frames.length - 1])
  return framesParaWebp(frames, 3)
}

/** figurinha estilo print de mensagem */
export async function qc(nome, texto, avatar) {
  const linhas = wrap(texto, 26).slice(0, 12)
  const fs = 30, lh = 38
  const w = 512, bx = 96, bw = 400
  const bh = 70 + linhas.length * lh
  const h = Math.max(bh + 20, 120)
  const cores = ['#53bdeb', '#f15c6d', '#25d366', '#ffbc38', '#a78bfa', '#fb923c']
  const cor = cores[[...nome].reduce((a, c) => a + c.charCodeAt(0), 0) % cores.length]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <rect x="${bx}" y="10" width="${bw}" height="${bh}" rx="22" fill="#1f2c34"/>
    <text x="${bx + 20}" y="50" font-family="Arial, sans-serif" font-weight="700" font-size="26" fill="${cor}">${esc(nome.slice(0, 22))}</text>
    ${linhas.map((l, i) => `<text x="${bx + 20}" y="${92 + i * lh}" font-family="Arial, sans-serif" font-size="${fs}" fill="#e9edef">${esc(l)}</text>`).join('')}
    ${avatar ? '' : `<circle cx="44" cy="${h - 46}" r="38" fill="${cor}"/><text x="44" y="${h - 34}" font-family="Arial" font-weight="700" font-size="34" fill="#fff" text-anchor="middle">${esc((nome[0] || '?').toUpperCase())}</text>`}
  </svg>`
  let img = sharp(Buffer.from(svg))
  if (avatar) {
    const av = await sharp(avatar).resize(76, 76).composite([{ input: Buffer.from('<svg width="76" height="76"><circle cx="38" cy="38" r="38"/></svg>'), blend: 'dest-in' }]).png().toBuffer()
    img = sharp(await img.png().toBuffer()).composite([{ input: av, left: 6, top: h - 84 }])
  }
  return sharp(await img.png().toBuffer()).resize(512, 512, { fit: 'contain', background: TRANSP }).webp({ quality: 85 }).toBuffer()
}

// ---------------- filtros de foto ----------------
export const FILTROS = ['wasted', 'preso', 'rip', 'procurado', 'desfoque', 'pixel', 'inverter', 'cinza', 'sepia', 'espelho', 'triste', 'brilho', 'contraste']

export async function filtro(buf, nome) {
  const base = await sharp(buf).rotate().resize(640, 640, { fit: 'inside' }).png().toBuffer()
  const { width: w, height: h } = await sharp(base).metadata()
  const s = () => sharp(base)
  switch (nome) {
    case 'desfoque': return s().blur(12).png().toBuffer()
    case 'pixel': {
      const small = await s().resize(Math.max(8, Math.round(w / 22)), null, { kernel: 'nearest' }).toBuffer()
      return sharp(small).resize(w, h, { kernel: 'nearest' }).png().toBuffer()
    }
    case 'inverter': return s().negate({ alpha: false }).png().toBuffer()
    case 'cinza': return s().grayscale().png().toBuffer()
    case 'sepia': return s().recomb([[0.393, 0.769, 0.189], [0.349, 0.686, 0.168], [0.272, 0.534, 0.131]]).png().toBuffer()
    case 'espelho': return s().flop().png().toBuffer()
    case 'triste': return s().modulate({ saturation: 0.25, brightness: 0.85 }).tint('#7d9bd8').png().toBuffer()
    case 'brilho': return s().modulate({ brightness: 1.35 }).png().toBuffer()
    case 'contraste': return s().linear(1.5, -64).png().toBuffer()
    case 'wasted': {
      const band = Math.round(h * 0.18)
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
        <rect y="${h / 2 - band / 2}" width="${w}" height="${band}" fill="rgba(0,0,0,0.55)"/>
        <text x="${w / 2}" y="${h / 2 + band * 0.3}" font-family="Impact, Arial Black, sans-serif" font-size="${band * 0.85}" fill="#c8102e" stroke="#000" stroke-width="3" text-anchor="middle" letter-spacing="4">WASTED</text></svg>`
      return s().grayscale().modulate({ brightness: 0.8 }).composite([{ input: Buffer.from(svg) }]).png().toBuffer()
    }
    case 'preso': {
      const n = 7, bw = Math.max(8, w / 28)
      let bars = ''
      for (let i = 0; i <= n; i++) { const x = (i * w) / n - bw / 2; bars += `<rect x="${x}" y="0" width="${bw}" height="${h}" fill="url(#g)"/>` }
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g"><stop offset="0" stop-color="#222"/><stop offset=".5" stop-color="#9a9a9a"/><stop offset="1" stop-color="#222"/></linearGradient></defs>
        ${bars}<rect width="${w}" height="${bw * 1.2}" fill="#333"/><rect y="${h - bw * 1.2}" width="${w}" height="${bw * 1.2}" fill="#333"/></svg>`
      return s().modulate({ brightness: 0.75 }).composite([{ input: Buffer.from(svg) }]).png().toBuffer()
    }
    case 'rip': {
      const foto = await sharp(base).grayscale().resize(210, 210, { fit: 'cover' })
        .composite([{ input: Buffer.from('<svg width="210" height="210"><circle cx="105" cy="105" r="105"/></svg>'), blend: 'dest-in' }]).png().toBuffer()
      const bg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
        <defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b3a55"/><stop offset="1" stop-color="#0e1420"/></linearGradient></defs>
        <rect width="512" height="512" fill="url(#c)"/><rect y="440" width="512" height="72" fill="#2f4f2f"/>
        <path d="M106 470 V180 A150 150 0 0 1 406 180 V470 Z" fill="#8a8f98" stroke="#5c6068" stroke-width="8"/>
        <text x="256" y="372" font-family="Georgia, serif" font-weight="700" font-size="64" fill="#2b2e33" text-anchor="middle">R.I.P.</text>
        <text x="256" y="420" font-family="Georgia, serif" font-size="24" fill="#2b2e33" text-anchor="middle">descanse em paz</text></svg>`
      return sharp(Buffer.from(bg)).composite([{ input: foto, left: 151, top: 95 }]).png().toBuffer()
    }
    case 'procurado': {
      const foto = await sharp(base).recomb([[0.393, 0.769, 0.189], [0.349, 0.686, 0.168], [0.272, 0.534, 0.131]]).resize(400, 330, { fit: 'cover' }).png().toBuffer()
      const bg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="680">
        <rect width="512" height="680" fill="#e3c48d"/><rect x="14" y="14" width="484" height="652" fill="none" stroke="#6b4a2b" stroke-width="6"/>
        <text x="256" y="98" font-family="Rockwell, Georgia, serif" font-weight="900" font-size="72" fill="#3d2914" text-anchor="middle">PROCURADO</text>
        <rect x="52" y="128" width="408" height="338" fill="#3d2914"/>
        <text x="256" y="530" font-family="Georgia, serif" font-weight="700" font-size="40" fill="#3d2914" text-anchor="middle">VIVO OU MORTO</text>
        <text x="256" y="600" font-family="Georgia, serif" font-weight="900" font-size="46" fill="#7a1d0f" text-anchor="middle">$ 1.000.000</text></svg>`
      return sharp(Buffer.from(bg)).composite([{ input: foto, left: 56, top: 132 }]).png().toBuffer()
    }
    default: throw new Error('filtro desconhecido')
  }
}

export async function redondaImg(buf) {
  return sharp(buf).rotate().resize(512, 512, { fit: 'cover' })
    .composite([{ input: Buffer.from('<svg width="512" height="512"><circle cx="256" cy="256" r="256"/></svg>'), blend: 'dest-in' }])
    .webp({ quality: 85 }).toBuffer()
}
export async function redondaVideo(buf) {
  const mask = `,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(gt(hypot(X-256\\,Y-256)\\,256)\\,0\\,alpha(X\\,Y))'`
  return videoToWebp(buf, 'recortada', 'mp4', mask)
}

// ---------------- downloads (yt-dlp) ----------------
// --js-runtimes node: o YouTube exige resolver um desafio em JS; sem isso faltam formatos ("Requested format is not available")
const YT_BASE = () => ['--no-playlist', '--no-warnings', '--no-progress', '--js-runtimes', 'node', '--remote-components', 'ejs:github',
  '--retries', '3', '--fragment-retries', '3', '--extractor-retries', '2', '--socket-timeout', '20', '--max-filesize', `${config.maxDownloadMB}M`]
// 101 = parou no --max-downloads (achou o que queria), não é erro
const ytdlp = (args, timeout = 240000) => run('yt-dlp', [...YT_BASE(), ...args], { timeout, okCodes: [0, 101] })

function arquivoUnico(dir) {
  const f = fs.readdirSync(dir).filter((x) => !/\.(part|ytdl|temp|json)$/.test(x)).sort((a, b) => fs.statSync(path.join(dir, b)).size - fs.statSync(path.join(dir, a)).size)
  if (!f.length) throw new Error('não consegui baixar (link privado, removido, muito grande ou longo demais)')
  const p = path.join(dir, f[0])
  return { buf: fs.readFileSync(p), ext: path.extname(p).slice(1).toLowerCase(), nome: f[0] }
}

// garante vídeo que toca no WhatsApp (H.264 + AAC em mp4); só recodifica se precisar
async function videoCompativel({ buf, ext }) {
  const i = tmp(ext || 'mp4'), o = tmp('mp4')
  fs.writeFileSync(i, buf)
  try {
    const info = (await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name', '-of', 'csv=p=0', i]).catch(() => Buffer.from(''))).toString()
    const h264 = /h264,video|video,h264/.test(info.replace(/\s+/g, ','))
    const aacOuSem = !/audio/.test(info) || /aac,audio|audio,aac/.test(info.replace(/\s+/g, ','))
    if (ext === 'mp4' && h264 && aacOuSem) return { buf, ext: 'mp4' }
    await run('ffmpeg', ['-y', '-i', i, '-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-vf', 'scale=trunc(min(iw\\,1280)/2)*2:-2',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', o], { timeout: 240000 })
    return { buf: fs.readFileSync(o), ext: 'mp4' }
  } finally { rm(i, o) }
}

// post só de foto (Instagram/TikTok/X): pega a imagem de capa da página
async function imagemDoPost(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'Accept-Language': 'pt-BR' }, signal: AbortSignal.timeout(20000), redirect: 'follow' })
  const html = await r.text()
  const img = (html.match(/<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image/i) || [])[1]
  if (!img) throw new Error('não consegui baixar (post privado ou removido)')
  const buf = await fetchBuffer(img.replace(/&amp;/g, '&'))
  return { buf, ext: 'jpg', nome: 'foto.jpg', foto: true }
}

/** baixa vídeo/foto de TikTok, Instagram, X, Kwai, Pinterest, YouTube... */
export async function baixarLink(url, { audio = false } = {}) {
  const dir = tmp()
  fs.mkdirSync(dir)
  try {
    const fmt = audio
      ? ['-f', 'ba[ext=m4a]/ba/b', '-x', '--audio-format', 'm4a']
      : ['-f', 'bv*+ba/b', '-S', 'vcodec:h264,res:720,acodec:m4a,ext:mp4:m4a', '--merge-output-format', 'mp4']
    try {
      await ytdlp([...fmt, '-o', path.join(dir, '%(id).40s.%(ext)s'), url])
    } catch (e) {
      // post só com foto (ou carrossel de fotos): yt-dlp não baixa → pega a imagem do post
      if (!audio && /no video|There is no video|Unsupported URL|No video formats|requested format/i.test(e.message)) return await imagemDoPost(url)
      throw e
    }
    const r = arquivoUnico(dir)
    if (audio || ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(r.ext)) return r
    return { ...r, ...(await videoCompativel(r)) }
  } finally { rm(dir) }
}

/** YouTube: busca por nome ou link. Pula ao vivo e vídeos longos demais. */
export async function youtube(q, { audio = true, maxMin } = {}) {
  const link = /^https?:\/\//.test(q)
  const limite = (maxMin ?? (audio ? 20 : 10)) * 60
  const dir = tmp()
  fs.mkdirSync(dir)
  try {
    const fmt = audio
      ? ['-f', 'ba[ext=m4a]/ba/b', '-x', '--audio-format', 'm4a']
      : ['-f', 'bv*+ba/b', '-S', 'vcodec:h264,res:480,acodec:m4a,ext:mp4:m4a', '--merge-output-format', 'mp4']
    // na busca: olha os 5 primeiros e baixa o 1º que não for live nem longo demais
    const busca = link ? [q] : ['--max-downloads', '1', `ytsearch5:${q}`]
    const saida = (await ytdlp([...fmt, '--match-filters', `!is_live & duration < ${limite}`, '--print', 'after_move:%(title)s|%(duration_string)s|%(uploader)s',
      '-o', path.join(dir, '%(id)s.%(ext)s'), ...busca])).toString().trim().split('\n').filter(Boolean)
    if (!saida.length) throw new Error(link ? `vídeo longo demais (máx. ${limite / 60} min) ou ao vivo` : 'nada encontrado com até ' + limite / 60 + ' min')
    const [titulo, duracao, canal] = saida[0].split('|')
    let r = arquivoUnico(dir)
    if (!audio) r = { ...r, ...(await videoCompativel(r)) }
    return { ...r, titulo, duracao, canal }
  } finally { rm(dir) }
}

export async function ytSearch(q, n = 5) {
  const out = await run('yt-dlp', ['--flat-playlist', '--no-warnings', '--print', '%(title)s|%(duration_string)s|%(id)s', `ytsearch${n}:${q}`], { timeout: 60000 })
  return out.toString().trim().split('\n').filter(Boolean).map((l) => { const [titulo, dur, id] = l.split('|'); return { titulo, dur, url: `https://youtu.be/${id}` } })
}

export async function bufferDeUrl(url) { return fetchBuffer(url) }

// ---------------- figurinha de ação (/bot chutar @, /bot elogiar @...) ----------------
const ICONES = {
  pow: (txt, cor) => `<g transform="translate(400,400)"><polygon points="0,-105 26,-45 92,-72 58,-12 112,20 48,32 62,98 8,58 -34,108 -40,44 -104,52 -62,4 -110,-40 -44,-42 -58,-104 -8,-56" fill="${cor}" stroke="#000" stroke-width="7"/><text y="16" font-family="Impact, Arial Black, sans-serif" font-size="${txt.length > 4 ? 34 : 46}" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke" text-anchor="middle" transform="rotate(-10)">${txt}</text></g>`,
  coracao: (_, cor) => `<g transform="translate(408,400) scale(1.25)"><path d="M0,30 C-55,-5 -70,-45 -38,-62 C-18,-72 -4,-60 0,-48 C4,-60 18,-72 38,-62 C70,-45 55,-5 0,30 Z" transform="scale(1.4)" fill="${cor}" stroke="#000" stroke-width="5"/></g>`,
  estrela: (_, cor) => `<g transform="translate(405,405)"><polygon points="0,-95 26,-30 95,-30 40,12 60,82 0,42 -60,82 -40,12 -95,-30 -26,-30" fill="${cor}" stroke="#000" stroke-width="7"/></g>`,
  raio: (txt, cor) => `<g transform="translate(400,400)"><polygon points="-20,-110 55,-110 15,-25 70,-25 -40,110 -10,10 -60,10" fill="${cor}" stroke="#000" stroke-width="7"/><text x="-150" y="-60" font-family="Impact, Arial Black, sans-serif" font-size="56" fill="#fff" stroke="#000" stroke-width="4" paint-order="stroke" transform="rotate(-12)">${txt}</text></g>`,
}

/**
 * Figurinha com a foto da pessoa + faixa de título + ícone.
 * efeito: 'girar' | 'vermelho' | 'cinza' | null
 */
export async function acaoSticker({ avatar, nome = '?', titulo, cor = '#ff3b30', icone = 'pow', iconeTxt = 'PÁ!', efeito = null }) {
  const R = 175
  let foto
  if (avatar) {
    let img = sharp(avatar).resize(R * 2, R * 2, { fit: 'cover' })
    if (efeito === 'vermelho') img = img.tint('#ff4d4d')
    if (efeito === 'cinza') img = img.grayscale()
    foto = await img.png().toBuffer()
  } else {
    const ini = esc((nome.replace(/[^\p{L}\p{N}]/gu, '')[0] || '?').toUpperCase())
    foto = await svgPng(`<svg xmlns="http://www.w3.org/2000/svg" width="${R * 2}" height="${R * 2}"><rect width="100%" height="100%" fill="${cor}"/><text x="${R}" y="${R + 55}" font-family="Arial Black, Arial" font-weight="900" font-size="170" fill="#fff" text-anchor="middle">${ini}</text></svg>`)
  }
  const circulo = Buffer.from(`<svg width="${R * 2}" height="${R * 2}"><circle cx="${R}" cy="${R}" r="${R}"/></svg>`)
  foto = await sharp(foto).composite([{ input: circulo, blend: 'dest-in' }]).png().toBuffer()
  const borda = await svgPng(`<svg xmlns="http://www.w3.org/2000/svg" width="${R * 2 + 16}" height="${R * 2 + 16}"><circle cx="${R + 8}" cy="${R + 8}" r="${R + 4}" fill="none" stroke="${cor}" stroke-width="10"/></svg>`)
  let rosto = await sharp({ create: { width: R * 2 + 16, height: R * 2 + 16, channels: 4, background: TRANSP } })
    .composite([{ input: foto, left: 8, top: 8 }, { input: borda, left: 0, top: 0 }]).png().toBuffer()
  if (efeito === 'girar') {
    const lado = R * 2 + 16
    const g = await sharp(rosto).rotate(-18, { background: TRANSP }).png().toBuffer({ resolveWithObject: true })
    const off = Math.floor((g.info.width - lado) / 2)
    rosto = await sharp(g.data).extract({ left: off, top: off, width: lado, height: lado }).png().toBuffer()
  }

  const t = esc(titulo.toUpperCase().slice(0, 18))
  const fsz = Math.min(64, Math.floor(470 / (t.length * 0.62)))
  const camada = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
    <rect x="16" y="14" width="480" height="${fsz + 34}" rx="22" fill="${cor}" stroke="#000" stroke-width="6"/>
    <text x="256" y="${14 + fsz + 10}" font-family="Impact, Arial Black, sans-serif" font-size="${fsz}" fill="#fff" stroke="#000" stroke-width="5" paint-order="stroke" text-anchor="middle" letter-spacing="2">${t}</text>
    ${(ICONES[icone] || ICONES.pow)(esc(iconeTxt), cor)}
  </svg>`
  return sharp({ create: { width: 512, height: 512, channels: 4, background: TRANSP } })
    .composite([{ input: rosto, left: 256 - (R + 8), top: 118 }, { input: Buffer.from(camada), left: 0, top: 0 }])
    .webp({ quality: 85 }).toBuffer()
}
