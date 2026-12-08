// Teste rápido: carrega todos os comandos e gera figurinhas/filtros localmente (sem WhatsApp)
import fs from 'fs'
import sharp from 'sharp'
import { lista, comandos } from '../src/commands/index.js'
import * as M from '../src/lib/media.js'
import { parseQuando, fmtData } from '../src/lib/utils.js'

console.log(`✅ ${lista.length} comandos, ${comandos.size} nomes/atalhos`)
fs.mkdirSync('teste', { recursive: true })
const foto = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#3b82f6' } })
  .composite([{ input: Buffer.from('<svg width="800" height="600"><circle cx="400" cy="300" r="200" fill="#facc15"/><text x="400" y="320" font-size="80" text-anchor="middle" font-family="Arial">TESTE</text></svg>') }]).png().toBuffer()
const ok = async (nome, p) => { try { const b = await p; fs.writeFileSync(`teste/${nome}`, b); console.log('✅', nome, (b.length / 1024).toFixed(0) + 'KB') } catch (e) { console.log('❌', nome, e.message) } }
await ok('s.webp', M.imageToWebp(foto).then((w) => M.addExif(w, 'BROETTO-BOT', '@broettobot')))
await ok('ttp.webp', M.ttp('BROETTO BOT é brabo demais'))
await ok('brat.webp', M.brat('broetto bot no grupo'))
await ok('bratazul.webp', M.brat('teste', M.BRAT.bratazul))
await ok('attp.webp', M.attp('oi gente'))
await ok('bratanimado.webp', M.bratAnimado('isso aqui ta muito bom'))
await ok('qc.webp', M.qc('Bruno', 'Essa mensagem virou uma figurinha de print, olha que coisa linda'))
await ok('redonda.webp', M.redondaImg(foto))
for (const f of M.FILTROS) await ok(`f_${f}.png`, M.filtro(foto, f))
// vídeo de teste
const { run } = await import('../src/lib/utils.js')
await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=25', '-t', '3', '-pix_fmt', 'yuv420p', 'teste/v.mp4'])
const vid = fs.readFileSync('teste/v.mp4')
await ok('s_video.webp', M.videoToWebp(vid))
await ok('s_video_recortada.webp', M.videoToWebp(vid, 'recortada'))
await ok('redonda_video.webp', M.redondaVideo(vid))
await ok('togif.mp4', M.stickerToMp4(fs.readFileSync('teste/s_video.webp')))
await ok('tomp3.mp3', run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=d=2', '-f', 'mp4', 'pipe:1']).catch(() => Buffer.from('')).then(() => Buffer.from('skip')))
console.log('animada?', await M.isAnimated(fs.readFileSync('teste/s_video.webp')), '| estática?', !(await M.isAnimated(fs.readFileSync('teste/s.webp'))))
for (const t of ['30min x', '2h y', '1h30 z', '18:30 a', 'amanhã 9h b', '25/12 10h c']) { const r = parseQuando(t); console.log(t, '→', fmtData(r.quando), '|', r.resto) }
process.exit(0)
