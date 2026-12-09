import * as tts from 'google-tts-api'
import { data, user, botCfg, save } from '../db.js'
import { tag, num, bare, norm, fetchJson, fetchBuffer, agora, parseQuando, fmtData, dur, rand, isPn } from '../lib/utils.js'
import * as M from '../lib/media.js'

const WMO = { 0: '☀️ céu limpo', 1: '🌤️ quase limpo', 2: '⛅ parcialmente nublado', 3: '☁️ nublado', 45: '🌫️ neblina', 48: '🌫️ neblina', 51: '🌦️ garoa', 53: '🌦️ garoa', 55: '🌧️ garoa forte', 61: '🌧️ chuva fraca', 63: '🌧️ chuva', 65: '🌧️ chuva forte', 71: '🌨️ neve', 80: '🌦️ pancadas', 81: '🌧️ pancadas', 82: '⛈️ pancadas fortes', 95: '⛈️ trovoadas', 96: '⛈️ trovoadas com granizo', 99: '⛈️ tempestade' }

const SIGNOS = [[20, 'Capricórnio ♑'], [19, 'Aquário ♒'], [20, 'Peixes ♓'], [20, 'Áries ♈'], [20, 'Touro ♉'], [20, 'Gêmeos ♊'], [22, 'Câncer ♋'], [22, 'Leão ♌'], [22, 'Virgem ♍'], [22, 'Libra ♎'], [21, 'Escorpião ♏'], [21, 'Sagitário ♐']]
function signo(d, m) {
  const [corte, nome] = SIGNOS[m - 1]
  return d <= corte ? nome : SIGNOS[m % 12][1]
}

// fontes do /fazernick
const faixa = (A, a) => (s) => [...s].map((c) => { const o = c.codePointAt(0); if (o >= 65 && o <= 90) return String.fromCodePoint(A + o - 65); if (o >= 97 && o <= 122) return String.fromCodePoint(a + o - 97); return c }).join('')
const SMALL = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ'
const FONTES = [
  faixa(0x1d400, 0x1d41a), faixa(0x1d468, 0x1d482), faixa(0x1d4d0, 0x1d4ea), faixa(0x1d56c, 0x1d586), faixa(0x1d5d4, 0x1d5ee),
  faixa(0x1d63c, 0x1d656), faixa(0x1d670, 0x1d68a), faixa(0x24b6, 0x24d0), faixa(0xff21, 0xff41), faixa(0x1f170, 0x1f170),
  (s) => [...s.toLowerCase()].map((c) => (c >= 'a' && c <= 'z' ? SMALL[c.charCodeAt(0) - 97] : c)).join(''),
  (s) => [...s].map((c) => c + '̶').join(''),
  (s) => [...s].map((c) => c + '̲').join(''),
]

const tiraAcento = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

const cmds = [
  {
    name: 'notas', cat: 'utilidades', grupo: true, desc: 'anotações do grupo',
    run: (ctx) => ctx.reply(ctx.g.notas.length ? `📝 *NOTAS DO GRUPO*\n\n${ctx.g.notas.map((n, i) => `${i + 1}. ${n.texto}`).join('\n')}\n\n/anotar texto · /rmnota nº` : '📝 Nenhuma nota. Admins usam /anotar texto'),
  },
  {
    name: 'afk', cat: 'utilidades', uso: 'afk [motivo]', desc: 'avisa que você saiu',
    run: (ctx) => { user(ctx.sender).afk = { desde: Date.now(), motivo: ctx.text }; save(); return ctx.reply(`💤 ${tag(ctx.sender)} agora está AFK${ctx.text ? `: ${ctx.text}` : ''}`, { mentions: [ctx.sender] }) },
  },
  {
    name: 'niver', aliases: ['aniversario'], cat: 'utilidades', grupo: true, uso: 'niver 25/12 [@]', desc: 'cadastra aniversário',
    run: (ctx) => {
      const m = (ctx.args[0] || '').match(/^(\d{1,2})\/(\d{1,2})$/)
      if (!m || +m[1] > 31 || +m[2] > 12) return ctx.reply('Use: /niver 25/12 (ou /niver 25/12 @pessoa)')
      const a = (ctx.isAdmin && ctx.alvo()) || ctx.sender
      ctx.g.nivers[bare(a)] = `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}`
      save()
      return ctx.reply(`🎂 Aniversário de ${tag(a)} salvo: *${ctx.g.nivers[bare(a)]}*. No dia eu dou os parabéns às 9h!`, { mentions: [a] })
    },
  },
  {
    name: 'aniversarios', aliases: ['nivers'], cat: 'utilidades', grupo: true, desc: 'aniversários do grupo',
    run: (ctx) => {
      const a = agora(), hoje = a.mes * 100 + a.dia
      const l = Object.entries(ctx.g.nivers).map(([u, d]) => { const [dd, mm] = d.split('/').map(Number); const v = mm * 100 + dd; return [u, d, v >= hoje ? v - hoje : v + 1300 - hoje] }).sort((x, y) => x[2] - y[2])
      if (!l.length) return ctx.reply('🎂 Ninguém cadastrou. Use /niver 25/12')
      return ctx.reply(`🎂 *ANIVERSÁRIOS*\n\n${l.map(([u, d]) => `${d} — ${tag(u)}`).join('\n')}`, { mentions: l.map(([u]) => u) })
    },
  },
  {
    name: 'baixar', aliases: ['dl', 'download', 'tiktok', 'insta', 'ig'], cat: 'utilidades', lento: true, uso: 'baixar <link>', desc: 'baixa vídeo (TikTok, Insta, X, Kwai…)',
    run: async (ctx) => {
      const link = ctx.args.find((a) => /^https?:\/\//.test(a))
      if (!link) return ctx.reply('Use: /baixar https://...')
      const { buf, ext } = await M.baixarLink(link)
      if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return ctx.reply({ image: buf })
      if (ext === 'gif') return ctx.reply({ video: buf, gifPlayback: true })
      if (['m4a', 'mp3', 'opus', 'ogg'].includes(ext)) return ctx.reply({ audio: buf, mimetype: ext === 'mp3' ? 'audio/mpeg' : 'audio/mp4' })
      return ctx.reply({ video: buf, mimetype: 'video/mp4' })
    },
  },
  {
    name: 'play', aliases: ['musica', 'p'], cat: 'utilidades', lento: true, uso: 'play nome ou link', desc: 'música do YouTube em áudio (até 20 min)',
    run: async (ctx) => {
      if (!ctx.text) return ctx.reply('Use: /play nome da música')
      await ctx.react('🔎')
      const r = await M.youtube(ctx.text, { audio: true })
      await ctx.reply(`🎵 *${r.titulo}*\n👤 ${r.canal} · ⏱️ ${r.duracao}`)
      return ctx.reply({ audio: r.buf, mimetype: r.ext === 'mp3' ? 'audio/mpeg' : 'audio/mp4', fileName: `${r.titulo}.${r.ext}` })
    },
  },
  {
    name: 'playvideo', aliases: ['video', 'pv'], cat: 'utilidades', lento: true, uso: 'playvideo nome ou link', desc: 'vídeo do YouTube (até 10 min)',
    run: async (ctx) => {
      if (!ctx.text) return ctx.reply('Use: /playvideo nome do vídeo')
      await ctx.react('🔎')
      const r = await M.youtube(ctx.text, { audio: false })
      return ctx.reply({ video: r.buf, mimetype: 'video/mp4', caption: `🎬 *${r.titulo}*\n👤 ${r.canal} · ⏱️ ${r.duracao}` })
    },
  },
  {
    name: 'ytsearch', aliases: ['yts'], cat: 'utilidades', lento: true, uso: 'ytsearch nome', desc: 'busca no YouTube',
    run: async (ctx) => {
      if (!ctx.text) return ctx.reply('Use: /ytsearch nome')
      const r = await M.ytSearch(ctx.text, 5)
      return ctx.reply(`🔎 *YouTube:* ${ctx.text}\n\n${r.map((v, i) => `${i + 1}. *${v.titulo}* (${v.dur || '?'})\n${v.url}`).join('\n\n')}\n\nBaixe com /play link`)
    },
  },
  {
    name: 'moedas', aliases: ['cotacao', 'dolar'], cat: 'utilidades', desc: 'dólar, euro, bitcoin…',
    run: async (ctx) => {
      const r = await fetchJson('https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,GBP-BRL,ARS-BRL,BTC-BRL,ETH-BRL')
      const f = (k, e, n) => { const x = r[k]; return x ? `${e} *${n}:* R$ ${(+x.bid).toLocaleString('pt-BR', { maximumFractionDigits: +x.bid < 1 ? 4 : 2 })} (${+x.pctChange > 0 ? '▲' : '▼'} ${x.pctChange}%)` : '' }
      return ctx.reply(['💱 *COTAÇÕES*', '', f('USDBRL', '🇺🇸', 'Dólar'), f('EURBRL', '🇪🇺', 'Euro'), f('GBPBRL', '🇬🇧', 'Libra'), f('ARSBRL', '🇦🇷', 'Peso arg.'), f('BTCBRL', '₿', 'Bitcoin'), f('ETHBRL', '⟠', 'Ethereum')].filter((x) => x !== '').join('\n'))
    },
  },
  {
    name: 'converter', cat: 'utilidades', uso: 'converter 100 usd brl', desc: 'converte moedas',
    run: async (ctx) => {
      const [v, de, para] = ctx.args
      const valor = parseFloat((v || '').replace(',', '.'))
      if (isNaN(valor) || !de || !para) return ctx.reply('Use: /converter 100 usd brl')
      const r = await fetchJson(`https://open.er-api.com/v6/latest/${de.toUpperCase()}`)
      const taxa = r.rates?.[para.toUpperCase()]
      if (!taxa) return ctx.reply('Moeda não encontrada. Use códigos como USD, BRL, EUR, JPY.')
      return ctx.reply(`💱 ${valor.toLocaleString('pt-BR')} ${de.toUpperCase()} = *${(valor * taxa).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} ${para.toUpperCase()}*`)
    },
  },
  {
    name: 'clima', aliases: ['tempo'], cat: 'utilidades', uso: 'clima cidade', desc: 'clima agora',
    run: async (ctx) => {
      if (!ctx.text) return ctx.reply('Use: /clima São Paulo')
      const geo = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(ctx.text)}&count=1&language=pt`)
      const c = geo.results?.[0]
      if (!c) return ctx.reply('Cidade não encontrada.')
      const w = await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${c.latitude}&longitude=${c.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`)
      const cur = w.current, d = w.daily
      return ctx.reply(`🌡️ *${c.name}${c.admin1 ? ' - ' + c.admin1 : ''}*\n\n${WMO[cur.weather_code] || '🌡️'}\nAgora: *${Math.round(cur.temperature_2m)}°C* (sensação ${Math.round(cur.apparent_temperature)}°C)\nMín ${Math.round(d.temperature_2m_min[0])}° · Máx ${Math.round(d.temperature_2m_max[0])}°\n💧 Umidade ${cur.relative_humidity_2m}% · 🌧️ Chuva ${d.precipitation_probability_max[0] ?? '?'}%\n💨 Vento ${Math.round(cur.wind_speed_10m)} km/h`)
    },
  },
  {
    name: 'cep', cat: 'utilidades', uso: 'cep 30130010', desc: 'endereço do CEP',
    run: async (ctx) => {
      const cep = (ctx.args[0] || '').replace(/\D/g, '')
      if (cep.length !== 8) return ctx.reply('Use: /cep 30130010')
      const r = await fetchJson(`https://viacep.com.br/ws/${cep}/json/`)
      if (r.erro) return ctx.reply('CEP não encontrado.')
      return ctx.reply(`📮 *CEP ${r.cep}*\n${r.logradouro || '-'}${r.complemento ? ', ' + r.complemento : ''}\n${r.bairro || '-'}\n${r.localidade} - ${r.uf}\nDDD ${r.ddd}`)
    },
  },
  {
    name: 'ddd', cat: 'utilidades', uso: 'ddd 31', desc: 'cidades do DDD',
    run: async (ctx) => {
      const d = (ctx.args[0] || '').replace(/\D/g, '')
      if (d.length !== 2) return ctx.reply('Use: /ddd 31')
      const r = await fetchJson(`https://brasilapi.com.br/api/ddd/v1/${d}`)
      const cid = r.cities || []
      return ctx.reply(`📞 *DDD ${d}* — ${r.state}\n${cid.length} cidades: ${cid.slice(0, 40).map((c) => c[0] + c.slice(1).toLowerCase()).join(', ')}${cid.length > 40 ? '…' : ''}`)
    },
  },
  {
    name: 'feriados', cat: 'utilidades', desc: 'próximos feriados',
    run: async (ctx) => {
      const a = agora()
      const hoje = a.chaveDia
      let l = (await fetchJson(`https://brasilapi.com.br/api/feriados/v1/${a.ano}`)).filter((f) => f.date >= hoje)
      if (l.length < 5) l = l.concat(await fetchJson(`https://brasilapi.com.br/api/feriados/v1/${a.ano + 1}`))
      const dias = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
      return ctx.reply(`📅 *PRÓXIMOS FERIADOS NACIONAIS*\n\n${l.slice(0, 6).map((f) => { const [y, m, d] = f.date.split('-'); return `${d}/${m} (${dias[new Date(f.date + 'T12:00:00Z').getUTCDay()]}) — ${f.name}` }).join('\n')}`)
    },
  },
  {
    name: 'wiki', aliases: ['wikipedia'], cat: 'utilidades', uso: 'wiki termo', desc: 'resumo da Wikipédia',
    run: async (ctx) => {
      if (!ctx.text) return ctx.reply('Use: /wiki Santos Dumont')
      let r
      try { r = await fetchJson(`https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(ctx.text.replace(/ /g, '_'))}`) } catch { return ctx.reply('Não achei esse termo na Wikipédia.') }
      const txt = `📚 *${r.title}*\n\n${r.extract}\n\n🔗 ${r.content_urls?.desktop?.page || ''}`
      return r.thumbnail?.source ? ctx.reply({ image: { url: r.thumbnail.source }, caption: txt }) : ctx.reply(txt)
    },
  },
  {
    name: 'encurtar', cat: 'utilidades', uso: 'encurtar link', desc: 'encurta link',
    run: async (ctx) => {
      const l = ctx.args.find((a) => /^https?:\/\//.test(a))
      if (!l) return ctx.reply('Use: /encurtar https://...')
      const r = await fetch(`https://is.gd/create.php?format=simple&url=${encodeURIComponent(l)}`).then((x) => x.text())
      return ctx.reply(r.startsWith('http') ? `🔗 ${r}` : 'Não consegui encurtar esse link.')
    },
  },
  {
    name: 'calc', aliases: ['calcular'], cat: 'utilidades', uso: 'calc conta', desc: 'calculadora',
    run: (ctx) => {
      const e = ctx.text.replace(/x|×/gi, '*').replace(/÷/g, '/').replace(/,/g, '.').replace(/\^/g, '**')
      if (!e || !/^[\d+\-*/().%\s]+$/.test(e)) return ctx.reply('Use: /calc (2+3)*4 — só números e + - × ÷ ^ %')
      let r
      try { r = Function(`"use strict"; return (${e})`)() } catch { return ctx.reply('Conta inválida.') }
      return ctx.reply(Number.isFinite(r) ? `🧮 ${ctx.text} = *${+r.toFixed(10)}*` : 'Resultado inválido (divisão por zero?).')
    },
  },
  {
    name: 'signo', cat: 'utilidades', uso: 'signo 25/12', desc: 'qual o signo',
    run: (ctx) => { const m = (ctx.args[0] || '').match(/^(\d{1,2})\/(\d{1,2})/); if (!m || +m[2] > 12 || +m[2] < 1) return ctx.reply('Use: /signo 25/12'); return ctx.reply(`🔮 Quem nasceu em ${ctx.args[0]} é de *${signo(+m[1], +m[2])}*`) },
  },
  {
    name: 'tomp3', aliases: ['mp3', 'audio'], cat: 'utilidades', lento: true, uso: 'tomp3 (respondendo vídeo)', desc: 'vídeo vira áudio',
    run: async (ctx) => {
      const md = ctx.media(['videoMessage', 'audioMessage'])
      if (!md) return ctx.reply('Responda um vídeo com /tomp3')
      return ctx.reply({ audio: await M.videoToMp3(await ctx.download(md)), mimetype: 'audio/mpeg' })
    },
  },
  {
    name: 'falar', aliases: ['tts', 'voz'], cat: 'utilidades', lento: true, uso: 'falar texto', desc: 'texto vira áudio de voz (ou responda uma mensagem)',
    run: async (ctx) => {
      const t = ctx.text || ctx.quoted?.message?.conversation || ctx.quoted?.message?.extendedTextMessage?.text
      if (!t) return ctx.reply('Use: /falar olá pessoal')
      const partes = tts.getAllAudioUrls(t.slice(0, 600), { lang: 'pt', slow: false, host: 'https://translate.google.com', splitPunct: ',.?!' })
      const mp3 = Buffer.concat(await Promise.all(partes.map((p) => fetchBuffer(p.url))))
      return ctx.reply({ audio: await M.toOpus(mp3), mimetype: 'audio/ogg; codecs=opus', ptt: true })
    },
  },
  {
    name: 'fazernick', aliases: ['nick', 'fonte'], cat: 'utilidades', uso: 'fazernick texto', desc: 'seu nome em letras diferentes',
    run: (ctx) => { const t = tiraAcento(ctx.text || ctx.nome).slice(0, 30); return ctx.reply(`✍️ *Nicks para "${t}"*\n\n${FONTES.map((f, i) => `${i + 1}. ${f(t)}`).join('\n')}`) },
  },
  { name: 'tagme', cat: 'utilidades', desc: 'o bot te marca', run: (ctx) => ctx.reply(`👋 ${tag(ctx.sender)}`, { mentions: [ctx.sender] }) },
  {
    name: 'wame', cat: 'utilidades', uso: 'wame [@]', desc: 'link wa.me do número',
    run: (ctx) => {
      const a = ctx.alvo()
      const tel = a ? (isPn(a) ? num(a) : null) : ctx.senderPhone
      return tel ? ctx.reply(`📱 https://wa.me/${tel}`) : ctx.reply('O WhatsApp escondeu o número dessa pessoa 🙈')
    },
  },
  {
    name: 'antiapagar', cat: 'utilidades', uso: 'antiapagar on|off', desc: 'reposta mensagem apagada (no grupo, ali mesmo; no privado, na sua conversa Você)',
    run: (ctx) => {
      const on = norm(ctx.args[0]) === 'on'
      if (!['on', 'off'].includes(norm(ctx.args[0]))) return ctx.reply('Use: /antiapagar on | off')
      if (ctx.isGroup) { if (!ctx.isAdmin) return ctx.reply('🛡️ No grupo, só admins.'); ctx.g.antiapagar = on }
      else { if (!ctx.isDono) return ctx.reply('No privado, só o dono do número do bot.'); botCfg(ctx.bot.numero).antiapagar = on }
      save()
      return ctx.reply(`🗑️ Anti-apagar ${on ? 'ligado ✅' : 'desligado ❌'}`)
    },
  },
  {
    name: 'antieditar', cat: 'utilidades', uso: 'antieditar on|off', desc: 'mostra como era a mensagem antes de ser editada',
    run: (ctx) => {
      const on = norm(ctx.args[0]) === 'on'
      if (!['on', 'off'].includes(norm(ctx.args[0]))) return ctx.reply('Use: /antieditar on | off')
      if (ctx.isGroup) { if (!ctx.isAdmin) return ctx.reply('🛡️ No grupo, só admins.'); ctx.g.antieditar = on }
      else { if (!ctx.isDono) return ctx.reply('No privado, só o dono do número do bot.'); botCfg(ctx.bot.numero).antieditar = on }
      save()
      return ctx.reply(`✏️ Anti-editar ${on ? 'ligado ✅' : 'desligado ❌'}`)
    },
  },
  {
    name: 'lembrete', aliases: ['lembrar', 'lembra'], cat: 'utilidades', uso: 'lembrete 30min texto', desc: 'te lembra na hora (30min, 2h, 18:30, amanhã 9h, 25/12 10h)',
    run: (ctx) => {
      const p = parseQuando(ctx.text)
      if (!p) return ctx.reply('Use: /lembrete 30min tirar o bolo\nFormatos: 30min · 2h · 1h30 · 18:30 · amanhã 9h · 25/12 10h')
      if (data.reminders.filter((r) => r.user === ctx.sender).length >= 20) return ctx.reply('Você já tem 20 lembretes. Apague algum com /cancelarlembrete')
      data.reminders.push({ id: Date.now().toString(36) + rand(10, 99), bot: ctx.bot.numero, chat: ctx.jid, user: ctx.sender, texto: p.resto, quando: p.quando })
      save()
      return ctx.reply(`⏰ Combinado! Te lembro em *${fmtData(p.quando)}* (daqui ${dur(p.quando - Date.now())}).`)
    },
  },
  {
    name: 'lembretes', cat: 'utilidades', desc: 'seus lembretes',
    run: (ctx) => {
      const l = data.reminders.filter((r) => r.user === ctx.sender).sort((a, b) => a.quando - b.quando)
      return ctx.reply(l.length ? `⏰ *SEUS LEMBRETES*\n\n${l.map((r, i) => `${i + 1}. ${fmtData(r.quando)} — ${r.texto || '(sem texto)'}`).join('\n')}\n\nApague com /cancelarlembrete nº` : 'Você não tem lembretes.')
    },
  },
  {
    name: 'cancelarlembrete', aliases: ['rmlembrete'], cat: 'utilidades', uso: 'cancelarlembrete nº', desc: 'apaga um lembrete',
    run: (ctx) => {
      const l = data.reminders.filter((r) => r.user === ctx.sender).sort((a, b) => a.quando - b.quando)
      const r = l[+ctx.args[0] - 1]
      if (!r) return ctx.reply('Número inválido. Veja em /lembretes')
      data.reminders = data.reminders.filter((x) => x !== r)
      save()
      return ctx.reply('🗑️ Lembrete apagado.')
    },
  },
  // ---- lista de presença ----
  {
    name: 'lista', cat: 'utilidades', grupo: true, uso: 'lista título [| vagas]', desc: 'lista de presença (futebol, churrasco…)',
    run: (ctx) => {
      const g = ctx.g
      if (!ctx.text) return g.lista ? ctx.reply(textoLista(g.lista), { mentions: g.lista.nomes }) : ctx.reply('Use: /lista Futebol sábado | 14')
      if (g.lista?.aberta && !ctx.isAdmin && !sameUserSafe(g.lista.dono, ctx.sender)) return ctx.reply('Já tem uma lista aberta. Quem criou ou admin pode /fecharlista')
      const [titulo, vagas] = ctx.text.split('|').map((s) => s.trim())
      g.lista = { titulo, vagas: +vagas || 0, nomes: [], aberta: true, dono: ctx.sender }
      save()
      return ctx.reply(`📋 *${titulo}*${g.lista.vagas ? ` (${g.lista.vagas} vagas)` : ''}\n\nMande /vou pra entrar ou /naovou pra sair.`)
    },
  },
  {
    name: 'vou', cat: 'utilidades', grupo: true, desc: 'entra na lista de presença',
    run: (ctx) => {
      const l = ctx.g.lista
      if (!l?.aberta) return ctx.reply('Nenhuma lista aberta.')
      if (!l.nomes.includes(bare(ctx.sender))) l.nomes.push(bare(ctx.sender))
      save()
      return ctx.reply(textoLista(l), { mentions: l.nomes })
    },
  },
  {
    name: 'naovou', cat: 'utilidades', grupo: true, desc: 'sai da lista de presença',
    run: (ctx) => {
      const l = ctx.g.lista
      if (!l?.aberta) return ctx.reply('Nenhuma lista aberta.')
      l.nomes = l.nomes.filter((n) => n !== bare(ctx.sender))
      save()
      return ctx.reply(textoLista(l), { mentions: l.nomes })
    },
  },
  {
    name: 'fecharlista', cat: 'utilidades', grupo: true, desc: 'fecha a lista (quem criou ou admin)',
    run: (ctx) => {
      const l = ctx.g.lista
      if (!l) return ctx.reply('Nenhuma lista.')
      if (!ctx.isAdmin && !sameUserSafe(l.dono, ctx.sender)) return ctx.reply('Só quem criou ou admin.')
      l.aberta = false
      save()
      return ctx.reply(`🔒 Lista fechada!\n\n${textoLista(l)}`, { mentions: l.nomes })
    },
  },
]

const sameUserSafe = (a, b) => bare(a) === bare(b)
function textoLista(l) {
  const conf = l.vagas ? l.nomes.slice(0, l.vagas) : l.nomes
  const espera = l.vagas ? l.nomes.slice(l.vagas) : []
  return `📋 *${l.titulo}*${l.vagas ? ` — ${conf.length}/${l.vagas}` : ` — ${conf.length} confirmados`}\n\n${conf.map((n, i) => `${i + 1}. ${tag(n)}`).join('\n') || 'Ninguém ainda.'}${espera.length ? `\n\n⏳ *Espera:*\n${espera.map((n, i) => `${i + 1}. ${tag(n)}`).join('\n')}` : ''}${l.aberta ? '' : '\n\n🔒 fechada'}`
}

export default cmds
