import { membro, save } from '../db.js'
import { tag, num, bare, norm, sameUser, findParticipant, validaHora, fmtHora, phoneOf, dur, rand } from '../lib/utils.js'
import { TIPOS_ANTI, advertir } from '../guards.js'
import config from '../../config.js'
import { resumo, todas, esquecer, limpar, addGiria, removerGiria } from '../lib/aprender.js'

const onoff = (ctx, campo, rotulo, { extra } = {}) => {
  const v = norm(ctx.args[0])
  if (!['on', 'off'].includes(v)) return ctx.reply(`Use: /${ctx.cmd} on | off\nAgora: ${ctx.g[campo] ? 'on ✅' : 'off ❌'}`)
  ctx.g[campo] = v === 'on'
  save()
  return ctx.reply(`${rotulo} ${v === 'on' ? 'ligado ✅' : 'desligado ❌'}${extra && v === 'on' ? '\n' + extra : ''}`)
}
const A = (o) => ({ cat: 'admin', grupo: true, admin: true, ...o })
function zerarTodas(ctx) {
  const l = Object.values(ctx.g.membros).filter((m) => m.adv > 0)
  for (const m of l) m.adv = 0
  save()
  return ctx.reply(l.length ? `🕊️ *Anistia geral!* Zerei as advertências de ${l.length} pessoa(s). Todo mundo começa do zero.` : 'Ninguém tinha advertência 😇')
}
const alvos = (ctx) => [...new Set([...ctx.mentions, ctx.quoted?.sender].filter(Boolean))]
const banghostPendente = new Map()

const cmds = [
  A({ name: 'autosticker', uso: 'autosticker on|off', desc: 'toda foto/vídeo vira figurinha', run: (ctx) => onoff((ctx.cmd = 'autosticker', ctx), 'autosticker', '🖼️ Autosticker') }),
  A({
    name: 'setautor', uso: 'setautor Pacote | Autor', desc: 'nome das figurinhas do grupo',
    run: (ctx) => { const [p, a] = ctx.text.split('|').map((s) => s.trim()); if (!p) return ctx.reply('Use: /setautor Pacote | Autor'); ctx.g.pacote = p; ctx.g.autor = a || ''; save(); return ctx.reply(`✅ Figurinhas do grupo: *${p}* · ${a || ''}`) },
  }),
  A({
    name: 'ban', aliases: ['banir', 'kick', 'remover'], botAdmin: true, uso: 'ban @', desc: 'remove do grupo',
    run: async (ctx) => {
      const todos = alvos(ctx)
      if (todos.some((x) => ctx.bot.ids().some((i) => sameUser(i, x)))) return ctx.reply('😅 Não vou me remover. Se quiser que eu saia, um admin me tira do grupo.')
      const meta = await ctx.getMeta()
      if (todos.some((x) => findParticipant(meta, [x])?.admin === 'superadmin')) return ctx.reply('👑 Não dá pra remover o criador do grupo.')
      if (todos.some((x) => config.donos.includes(num(x)))) return ctx.reply('🙅 Esse é meu dono, não removo não.')
      const l = todos.filter((x) => findParticipant(meta, [x]))
      if (!todos.length) return ctx.reply('Marque ou responda quem remover: /ban @pessoa')
      if (!l.length) return ctx.reply('🤷 Essa pessoa nem está mais no grupo.')
      await ctx.sock.groupParticipantsUpdate(ctx.jid, l, 'remove')
      return ctx.reply(`🔨 Removido(s): ${l.map(tag).join(' ')}`, { mentions: l })
    },
  }),
  A({ name: 'promover', aliases: ['promote'], botAdmin: true, uso: 'promover @', desc: 'dá admin', run: async (ctx) => { const l = alvos(ctx); if (!l.length) return ctx.reply('Use: /promover @'); await ctx.sock.groupParticipantsUpdate(ctx.jid, l, 'promote'); return ctx.reply(`⬆️ Agora é admin: ${l.map(tag).join(' ')}`, { mentions: l }) } }),
  A({ name: 'rebaixar', aliases: ['demote'], botAdmin: true, uso: 'rebaixar @', desc: 'tira o admin', run: async (ctx) => { const l = alvos(ctx); if (!l.length) return ctx.reply('Use: /rebaixar @'); await ctx.sock.groupParticipantsUpdate(ctx.jid, l, 'demote'); return ctx.reply(`⬇️ Não é mais admin: ${l.map(tag).join(' ')}`, { mentions: l }) } }),
  A({
    name: 'marcar', aliases: ['todos', 'hidetag', 'everyone'], uso: 'marcar [texto]', desc: 'marca todo mundo',
    run: async (ctx) => {
      const meta = await ctx.getMeta()
      const ids = meta.participants.map((p) => p.id)
      return ctx.sock.sendMessage(ctx.jid, { text: `📢 ${ctx.text || ctx.quoted?.message?.conversation || 'Atenção, pessoal!'}`, mentions: ids })
    },
  }),
  A({ name: 'fechar', botAdmin: true, desc: 'só admins falam', run: async (ctx) => { await ctx.sock.groupSettingUpdate(ctx.jid, 'announcement'); return ctx.reply('🔒 Grupo fechado: só admins falam.') } }),
  A({ name: 'abrir', botAdmin: true, desc: 'todos falam', run: async (ctx) => { await ctx.sock.groupSettingUpdate(ctx.jid, 'not_announcement'); return ctx.reply('🔓 Grupo aberto: todos falam.') } }),
  A({
    name: 'grupo', botAdmin: true, uso: 'grupo a|f', desc: 'abre (a) ou fecha (f) o grupo',
    run: async (ctx) => { const v = norm(ctx.args[0]); if (!['a', 'f', 'abrir', 'fechar'].includes(v)) return ctx.reply('Use: /grupo a | f'); const fechar = v.startsWith('f'); await ctx.sock.groupSettingUpdate(ctx.jid, fechar ? 'announcement' : 'not_announcement'); return ctx.reply(fechar ? '🔒 Grupo fechado.' : '🔓 Grupo aberto.') },
  }),
  A({ name: 'link', botAdmin: true, desc: 'link do grupo', run: async (ctx) => ctx.reply(`🔗 https://chat.whatsapp.com/${await ctx.sock.groupInviteCode(ctx.jid)}`) }),
  A({ name: 'resetlink', aliases: ['revogar'], botAdmin: true, desc: 'cancela o link e gera outro', run: async (ctx) => ctx.reply(`♻️ Link novo: https://chat.whatsapp.com/${await ctx.sock.groupRevokeInvite(ctx.jid)}`) }),
  A({
    name: 'bemvindo', aliases: ['boasvindas', 'welcome'], uso: 'bemvindo on|off [texto]', desc: 'boas-vindas ({membro} {grupo})',
    run: (ctx) => {
      const v = norm(ctx.args[0])
      if (!['on', 'off'].includes(v)) return ctx.reply('Use: /bemvindo on Oi {membro}, bem-vindo ao {grupo}!\n/bemvindo off')
      ctx.g.bemvindo = { on: v === 'on', texto: ctx.args.slice(1).join(' ') || ctx.g.bemvindo.texto }
      save()
      return ctx.reply(`👋 Boas-vindas ${v === 'on' ? 'ligadas ✅' : 'desligadas ❌'}`)
    },
  }),
  A({
    name: 'saida', aliases: ['adeus'], uso: 'saida on|off [texto]', desc: 'aviso de quem sai',
    run: (ctx) => {
      const v = norm(ctx.args[0])
      if (!['on', 'off'].includes(v)) return ctx.reply('Use: /saida on {membro} saiu 😢\n/saida off')
      ctx.g.saida = { on: v === 'on', texto: ctx.args.slice(1).join(' ') || ctx.g.saida.texto }
      save()
      return ctx.reply(`🚪 Aviso de saída ${v === 'on' ? 'ligado ✅' : 'desligado ❌'}`)
    },
  }),
  A({
    name: 'antilink', uso: 'antilink on|off|todos|ban', desc: 'apaga links',
    run: (ctx) => {
      const v = norm(ctx.args[0])
      const ops = { on: 'só links de grupos do WhatsApp', todos: 'qualquer link (menos os de /permlink)', ban: 'qualquer link + remove quem mandar', off: 'desligado' }
      if (!ops[v]) return ctx.reply(`Use: /antilink on | todos | ban | off\nAgora: *${ctx.g.antilink}*`)
      ctx.g.antilink = v
      save()
      return ctx.reply(`🔗 Anti-link: *${v}* — ${ops[v]}${v !== 'off' && !ctx.isBotAdmin ? '\n⚠️ Me deixe admin pra eu conseguir apagar.' : ''}`)
    },
  }),
  A({ name: 'antifake', uso: 'antifake on|off', desc: 'remove números de fora do Brasil', run: (ctx) => onoff((ctx.cmd = 'antifake', ctx), 'antifake', '🌍 Anti-fake', { extra: `DDIs liberados: ${ctx.g.permddi.join(', ')} (/permddi)` }) }),
  { name: 'regras', cat: 'admin', grupo: true, desc: 'mostra as regras', run: (ctx) => ctx.reply(ctx.g.regras ? `📜 *REGRAS*\n\n${ctx.g.regras}` : 'Sem regras definidas. Admins: /setregras texto') },
  A({ name: 'setregras', uso: 'setregras texto', desc: 'define as regras', run: (ctx) => { if (!ctx.text) return ctx.reply('Use: /setregras 1. Respeito...'); ctx.g.regras = ctx.text; save(); return ctx.reply('📜 Regras salvas!') } }),
  A({
    name: 'adv', aliases: ['advertir', 'warn'], uso: 'adv @ [motivo]', desc: 'advertência (remove na 3ª)',
    run: async (ctx) => {
      const a = ctx.alvo()
      if (!a) return ctx.reply('Use: /adv @pessoa motivo')
      return advertir(ctx, a, ctx.args.filter((x) => !x.startsWith('@')).join(' '))
    },
  }),
  A({ name: 'rmadv', uso: 'rmadv @', desc: 'tira uma advertência', run: (ctx) => { const a = ctx.alvo(); if (!a) return ctx.reply('Use: /rmadv @'); const mb = membro(ctx.g, a); mb.adv = Math.max(0, mb.adv - 1); save(); return ctx.reply(`✅ ${tag(a)} agora tem ${mb.adv}/${ctx.g.maxadv}`, { mentions: [a] }) } }),
  A({ name: 'zeraradv', uso: 'zeraradv @ | todos', desc: 'zera as advertências de alguém (ou de todos)', run: (ctx) => { if (['todos', 'geral', 'all'].includes(norm(ctx.args[0]))) return zerarTodas(ctx); const a = ctx.alvo(); if (!a) return ctx.reply('Use: /zeraradv @pessoa\nou: /zeraradv todos'); membro(ctx.g, a).adv = 0; save(); return ctx.reply(`✅ Advertências de ${tag(a)} zeradas.`, { mentions: [a] }) } }),
  A({ name: 'advdiaria', aliases: ['zerardiario', 'zeraradvdiario'], uso: 'advdiaria on|off', desc: 'zera as advertências de todos todo dia à meia-noite', run: (ctx) => { const v = norm(ctx.args[0]); if (!['on', 'off'].includes(v)) return ctx.reply(`🕛 Zerar advertências à meia-noite: ${ctx.g.zerarAdvDiario !== false ? 'on' : 'off'}\n\nUse: /advdiaria on | off`); ctx.g.zerarAdvDiario = v === 'on'; save(); return ctx.reply(v === 'on' ? '🕛 Fechado: toda meia-noite as advertências de todo mundo são zeradas.' : '🕛 As advertências não zeram mais sozinhas (só com /zeraradvs).') } }),
  A({ name: 'zeraradvs', aliases: ['zerartodasadv', 'resetadvs', 'limparadvs', 'anistia'], uso: 'zeraradvs', desc: 'zera as advertências de todo mundo', run: (ctx) => zerarTodas(ctx) }),
  A({ name: 'advbot', uso: 'advbot on|off', desc: 'advertência pra quem ofender o bot (não vale com /rage)', run: (ctx) => { const v = norm(ctx.args[0]); if (!['on', 'off'].includes(v)) return ctx.reply(`Use: /advbot on | off\nAgora: ${ctx.g.advbot !== false ? 'on' : 'off'}\n\nQuem ofender o bot (marcando, respondendo ou chamando de bot/broetto/robô) leva advertência. Palavrão solto não conta. Com /rage ligado, xingar o bot é liberado.`); ctx.g.advbot = v === 'on'; save(); return ctx.reply(v === 'on' ? '🤖🛡️ Quem me ofender leva advertência.' : '🤖 Advertência por ofender o bot desligada.') } }),
  A({ name: 'interagir', aliases: ['conversar'], uso: 'interagir on|off', desc: 'bot também responde quando só falam "bot", "broetto" ou "robô"', run: (ctx) => { const v = norm(ctx.args[0]); if (!['on', 'off'].includes(v)) return ctx.reply(`Use: /interagir on | off\nAgora: ${ctx.g.interagir !== false ? 'on' : 'off'}\n\nQuem me marca ou responde minha mensagem eu respondo sempre. Com on, também respondo quando alguém só fala bot, broetto ou robô na conversa.`); ctx.g.interagir = v === 'on'; save(); return ctx.reply(v === 'on' ? '🤖 Fechou! Falou meu nome, eu apareço 👀' : '🤐 Beleza, só falar meu nome não me chama mais. Marcou ou respondeu, eu respondo.') } }),
  {
    name: 'advs', cat: 'admin', grupo: true, uso: 'advs [@]', desc: 'lista as advertências',
    run: (ctx) => {
      const a = ctx.alvo()
      if (a) return ctx.reply(`⚠️ ${tag(a)}: ${membro(ctx.g, a).adv}/${ctx.g.maxadv}`, { mentions: [a] })
      const l = Object.entries(ctx.g.membros).filter(([, m]) => m.adv > 0)
      return ctx.reply(l.length ? `⚠️ *ADVERTÊNCIAS*\n\n${l.map(([u, m]) => `${tag(u)} — ${m.adv}/${ctx.g.maxadv}`).join('\n')}` : 'Ninguém advertido 😇', { mentions: l.map(([u]) => u) })
    },
  },
  A({ name: 'maxadv', uso: 'maxadv 3', desc: 'quantas advertências até remover', run: (ctx) => { const n = +ctx.args[0]; if (!(n >= 1 && n <= 20)) return ctx.reply('Use: /maxadv 3'); ctx.g.maxadv = n; save(); return ctx.reply(`✅ Remove na ${n}ª advertência.`) } }),
  A({
    name: 'mute', aliases: ['mutar', 'silenciar'], uso: 'mute @', desc: 'apaga tudo que a pessoa mandar',
    run: (ctx) => { const l = alvos(ctx); if (!l.length) return ctx.reply('Use: /mute @'); for (const a of l) if (!ctx.g.mutados.some((x) => sameUser(x, a))) ctx.g.mutados.push(bare(a)); save(); return ctx.reply(`🔇 Silenciado(s): ${l.map(tag).join(' ')}${ctx.g.desmutarDiario !== false ? '\n🕛 Até a meia-noite (ou até um admin usar /desmute).' : ''}${ctx.isBotAdmin ? '' : '\n⚠️ Preciso ser admin pra apagar as mensagens.'}`, { mentions: l }) },
  }),
  A({
    name: 'desmute', aliases: ['desmutar'], uso: 'desmute @ | todos', desc: 'deixa falar de novo (uma pessoa ou todos)',
    run: (ctx) => {
      if (['todos', 'geral', 'all', 'tudo'].includes(norm(ctx.args[0]))) {
        const l = ctx.g.mutados
        if (!l.length) return ctx.reply('Ninguém está mutado 😇')
        ctx.g.mutados = []
        save()
        return ctx.reply(`🔊 *Todo mundo liberado!* Desmutei ${l.length} pessoa(s): ${l.map(tag).join(' ')}`, { mentions: l })
      }
      const l = alvos(ctx)
      if (!l.length) return ctx.reply(`Use: /desmute @pessoa (ou responda a mensagem dela)\nou: /desmute todos${ctx.g.mutados.length ? `\n\n🔇 Mutados agora: ${ctx.g.mutados.length} (veja com /mutados)` : ''}`)
      const antes = ctx.g.mutados.length
      ctx.g.mutados = ctx.g.mutados.filter((x) => !l.some((a) => sameUser(a, x)))
      save()
      if (antes === ctx.g.mutados.length) return ctx.reply(`${l.map(tag).join(' ')} não estava mutado.`, { mentions: l })
      return ctx.reply(`🔊 Pode falar: ${l.map(tag).join(' ')}`, { mentions: l })
    },
  }),
  A({ name: 'mutediario', aliases: ['desmutardiario'], uso: 'mutediario on|off', desc: 'desmuta todo mundo todo dia à meia-noite', run: (ctx) => { const v = norm(ctx.args[0]); if (!['on', 'off'].includes(v)) return ctx.reply(`🕛 Desmutar todos à meia-noite: ${ctx.g.desmutarDiario !== false ? 'on' : 'off'}\n\nUse: /mutediario on | off`); ctx.g.desmutarDiario = v === 'on'; save(); return ctx.reply(v === 'on' ? '🕛 Fechado: toda meia-noite todo mundo é desmutado.' : '🕛 Os mutes não acabam mais sozinhos à meia-noite.') } }),
  A({ name: 'mutados', desc: 'quem está silenciado', run: (ctx) => ctx.reply(ctx.g.mutados.length ? `🔇 *MUTADOS*\n${ctx.g.mutados.map(tag).join('\n')}` : 'Ninguém mutado.', { mentions: ctx.g.mutados }) }),
  A({
    name: 'del', aliases: ['apagar', 'd'], botAdmin: true, uso: 'del (respondendo)', desc: 'apaga a mensagem',
    run: async (ctx) => {
      if (!ctx.quoted) return ctx.reply('Responda a mensagem com /del')
      await ctx.sock.sendMessage(ctx.jid, { delete: ctx.quoted.key })
      await ctx.sock.sendMessage(ctx.jid, { delete: ctx.m.key }).catch(() => {})
    },
  }),
  A({
    name: 'limpar', botAdmin: true, uso: 'limpar @ [n]', desc: 'apaga as últimas mensagens de alguém',
    run: async (ctx) => {
      const a = ctx.alvo(), n = Math.min(+ctx.args.find((x) => /^\d+$/.test(x)) || 10, 50)
      if (!a) return ctx.reply('Use: /limpar @pessoa 10')
      const msgs = [...ctx.bot.cache.values()].filter((m) => m.key.remoteJid === ctx.jid && sameUser(m.key.participant, a)).slice(-n)
      for (const m of msgs) await ctx.sock.sendMessage(ctx.jid, { delete: m.key }).catch(() => {})
      return ctx.reply(`🧹 Apaguei ${msgs.length} mensagens de ${tag(a)} (só consigo as que vi desde que liguei).`, { mentions: [a] })
    },
  }),
  A({ name: 'antipalavra', aliases: ['antipalavrao'], uso: 'antipalavra on|off', desc: 'apaga palavrões', run: (ctx) => onoff((ctx.cmd = 'antipalavra', ctx), 'antipalavra', '🤬 Anti-palavrão') }),
  A({
    name: 'addpalavra', uso: 'addpalavra palavra, …', desc: 'proíbe palavras',
    run: (ctx) => { const l = ctx.text.split(',').map(norm).filter(Boolean); if (!l.length) return ctx.reply('Use: /addpalavra feio, chato'); ctx.g.palavras = [...new Set([...ctx.g.palavras, ...l])]; save(); return ctx.reply(`🚫 Proibidas: ${l.join(', ')}`) },
  }),
  A({ name: 'rmpalavra', uso: 'rmpalavra palavra, …', desc: 'libera palavras', run: (ctx) => { const l = ctx.text.split(',').map(norm); ctx.g.palavras = ctx.g.palavras.filter((p) => !l.includes(p)); save(); return ctx.reply('✅ Liberadas.') } }),
  A({ name: 'palavras', desc: 'palavras proibidas', run: (ctx) => ctx.reply(ctx.g.palavras.length ? `🚫 *Palavras proibidas:* ${ctx.g.palavras.join(', ')}\n(+ lista padrão de palavrões com /antipalavra on)` : 'Nenhuma palavra extra proibida.') }),
  A({ name: 'antiflood', uso: 'antiflood on|off', desc: 'advertência para flood', run: (ctx) => onoff((ctx.cmd = 'antiflood', ctx), 'antiflood', '🌊 Anti-flood') }),
  A({
    name: 'anti', uso: 'anti <tipo> on|off', desc: 'apaga áudio, imagem, vídeo, doc, figurinha, contato, localização, enquete, trava…',
    run: (ctx) => {
      const tipo = norm(ctx.args[0]).replace('localizacao', 'localizacao'), v = norm(ctx.args[1])
      if (!(tipo in TIPOS_ANTI) || !['on', 'off'].includes(v)) {
        return ctx.reply(`Use: /anti <tipo> on|off\nTipos: ${Object.keys(TIPOS_ANTI).join(', ')}\n\nLigados: ${Object.entries(ctx.g.anti).filter(([, x]) => x).map(([k]) => k).join(', ') || 'nenhum'}`)
      }
      ctx.g.anti[tipo] = v === 'on'
      save()
      return ctx.reply(`🚫 Anti-${tipo} ${v === 'on' ? 'ligado ✅' : 'desligado ❌'}`)
    },
  }),
  A({ name: 'captcha', uso: 'captcha on|off', desc: 'quem entra precisa digitar um código', run: (ctx) => onoff((ctx.cmd = 'captcha', ctx), 'captcha', '🔐 Captcha', { extra: 'Quem não digitar o código em 3 min é removido.' }) }),
  A({
    name: 'listanegra', aliases: ['blacklist'], uso: 'listanegra add|rm @/número', desc: 'expulsa ao entrar',
    run: async (ctx) => {
      const op = norm(ctx.args[0])
      if (!['add', 'rm'].includes(op)) return ctx.reply(`Use: /listanegra add|rm @ ou número\n\n${ctx.g.listanegra.map((x) => '• ' + num(x)).join('\n') || 'Lista vazia.'}`)
      const l = [...alvos(ctx), ...ctx.args.slice(1).filter((x) => /^\d{8,}$/.test(x)).map((x) => x + '@s.whatsapp.net')]
      if (!l.length) return ctx.reply('Marque alguém ou passe o número.')
      if (op === 'add') {
        ctx.g.listanegra = [...new Set([...ctx.g.listanegra, ...l.map(bare)])]
        const meta = await ctx.getMeta()
        const dentro = l.map((x) => findParticipant(meta, [x])?.id).filter(Boolean)
        if (dentro.length && ctx.isBotAdmin) await ctx.sock.groupParticipantsUpdate(ctx.jid, dentro, 'remove').catch(() => {})
      } else ctx.g.listanegra = ctx.g.listanegra.filter((x) => !l.some((a) => sameUser(a, x)))
      save()
      return ctx.reply(`⚫ Lista negra atualizada (${ctx.g.listanegra.length}).`)
    },
  }),
  A({
    name: 'listabranca', aliases: ['whitelist'], uso: 'listabranca add|rm @', desc: 'imunes às regras',
    run: (ctx) => {
      const op = norm(ctx.args[0]), l = alvos(ctx)
      if (!['add', 'rm'].includes(op) || !l.length) return ctx.reply(`Use: /listabranca add|rm @\n\n${ctx.g.listabranca.map(tag).join('\n') || 'Lista vazia.'}`, { mentions: ctx.g.listabranca })
      ctx.g.listabranca = op === 'add' ? [...new Set([...ctx.g.listabranca, ...l.map(bare)])] : ctx.g.listabranca.filter((x) => !l.some((a) => sameUser(a, x)))
      save()
      return ctx.reply(`⚪ Lista branca atualizada (${ctx.g.listabranca.length}).`)
    },
  }),
  A({
    name: 'permlink', uso: 'permlink add|rm site.com', desc: 'sites liberados no anti-link',
    run: (ctx) => {
      const op = norm(ctx.args[0]), s = (ctx.args[1] || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
      if (!['add', 'rm'].includes(op) || !s) return ctx.reply(`Use: /permlink add youtube.com\nLiberados: ${ctx.g.permlink.join(', ') || 'nenhum'}`)
      ctx.g.permlink = op === 'add' ? [...new Set([...ctx.g.permlink, s])] : ctx.g.permlink.filter((x) => x !== s)
      save()
      return ctx.reply(`✅ Liberados: ${ctx.g.permlink.join(', ') || 'nenhum'}`)
    },
  }),
  A({
    name: 'permddi', uso: 'permddi add|rm 351', desc: 'DDIs liberados no anti-fake',
    run: (ctx) => {
      const op = norm(ctx.args[0]), d = (ctx.args[1] || '').replace(/\D/g, '')
      if (!['add', 'rm'].includes(op) || !d) return ctx.reply(`Use: /permddi add 351\nLiberados: ${ctx.g.permddi.join(', ')}`)
      ctx.g.permddi = op === 'add' ? [...new Set([...ctx.g.permddi, d])] : ctx.g.permddi.filter((x) => x !== d)
      save()
      return ctx.reply(`✅ DDIs liberados: ${ctx.g.permddi.join(', ') || 'nenhum'}`)
    },
  }),
  A({
    name: 'bloqcmd', uso: 'bloqcmd comando', desc: 'desliga um comando no grupo',
    run: async (ctx) => {
      const { comandos } = await import('./index.js')
      const c = comandos.get(norm(ctx.args[0]).replace(/^[/!.]/, ''))
      if (!c) return ctx.reply(`Use: /bloqcmd play\nBloqueados: ${ctx.g.bloqcmd.join(', ') || 'nenhum'}`)
      if (c.cat === 'admin') return ctx.reply('Não dá pra bloquear comando de admin.')
      ctx.g.bloqcmd = [...new Set([...ctx.g.bloqcmd, c.name])]
      save()
      return ctx.reply(`🚫 /${c.name} desligado no grupo.`)
    },
  }),
  A({ name: 'desbloqcmd', uso: 'desbloqcmd comando', desc: 'religa um comando', run: (ctx) => { const n = norm(ctx.args[0]).replace(/^[/!.]/, ''); ctx.g.bloqcmd = ctx.g.bloqcmd.filter((x) => x !== n); save(); return ctx.reply(`✅ /${n} liberado.`) } }),
  A({ name: 'soadm', aliases: ['soadmin'], uso: 'soadm on|off', desc: 'só admins usam comandos', run: (ctx) => onoff((ctx.cmd = 'soadm', ctx), 'soadm', '🛡️ Modo só-admin') }),
  A({ name: 'modobrincadeira', aliases: ['brincadeiras'], uso: 'modobrincadeira on|off', desc: 'liga/desliga brincadeiras e jogos', run: (ctx) => onoff((ctx.cmd = 'modobrincadeira', ctx), 'brincadeiras', '🎉 Brincadeiras e jogos') }),
  A({ name: 'tempocmd', aliases: ['cooldown'], uso: 'tempocmd segundos', desc: 'intervalo entre comandos', run: (ctx) => { const s = +ctx.args[0]; if (!(s >= 0 && s <= 600)) return ctx.reply('Use: /tempocmd 10 (0 desliga)'); ctx.g.tempocmd = s; save(); return ctx.reply(s ? `⏱️ Cada membro só pode usar 1 comando a cada ${s}s.` : '⏱️ Sem intervalo.') } }),
  A({
    name: 'horariobot', aliases: ['horariodobot', 'bothorario', 'expediente'], uso: 'horariobot 08:00 23:00 | off',
    desc: 'liga e desliga o bot sozinho todo dia nesses horários',
    run: (ctx) => {
      const [x, y] = ctx.args.map((v) => (v || '').toLowerCase())
      if (x === 'off') { ctx.g.ligarbot = null; ctx.g.desligarbot = null; save(); return ctx.reply('⏰ Horário do bot desligado. Fico ligado direto (ou até alguém usar /bot off).') }
      if (!validaHora(x) || !validaHora(y)) {
        const agora = ctx.g.ligarbot || ctx.g.desligarbot ? `liga ${ctx.g.ligarbot || '-'} · desliga ${ctx.g.desligarbot || '-'}` : 'sem horário'
        return ctx.reply(`⏰ *Horário do bot*\nAgora: ${agora}\n\nUse: /horariobot 08:00 23:00\n(liga às 08:00 e desliga às 23:00, todo dia, horário de Brasília)\n/horariobot off — tira o horário\n\nDesligado, eu não respondo comandos nem zoeira. Admin pode me ligar antes com /bot on.`)
      }
      ctx.g.ligarbot = fmtHora(x); ctx.g.desligarbot = fmtHora(y)
      save()
      return ctx.reply(`⏰ Fechado! Todo dia eu *ligo às ${ctx.g.ligarbot}* e *desligo às ${ctx.g.desligarbot}* (horário de Brasília). 🤖`)
    },
  }),
  ...['abrirgp', 'fechargp'].map((name) => A({
    name, botAdmin: true, uso: `${name} ${name === 'abrirgp' ? '06:00' : '22:00'}|off`, desc: `${name === 'abrirgp' ? 'abre' : 'fecha'} todo dia nesse horário`,
    run: (ctx) => {
      const v = (ctx.args[0] || '').toLowerCase()
      if (v === 'off') { ctx.g[name] = null; save(); return ctx.reply('⏰ Desligado.') }
      if (!validaHora(v)) return ctx.reply(`Use: /${name} 07:00 | off\nAgora: ${ctx.g[name] || 'off'}`)
      ctx.g[name] = fmtHora(v)
      save()
      return ctx.reply(`⏰ Todo dia às *${ctx.g[name]}* eu ${name === 'abrirgp' ? 'abro' : 'fecho'} o grupo (horário de Brasília).`)
    },
  })),
  A({
    name: 'agendar', uso: 'agendar 08:00 texto', desc: 'mensagem todo dia',
    run: (ctx) => {
      const [h, ...r] = ctx.args
      if (!validaHora(h) || !r.length) return ctx.reply('Use: /agendar 08:00 Bom dia, grupo! ☀️')
      if (ctx.g.agendas.length >= 15) return ctx.reply('Máximo de 15 agendamentos.')
      ctx.g.agendas.push({ id: Date.now().toString(36) + rand(10, 99), hora: fmtHora(h), texto: r.join(' ') })
      save()
      return ctx.reply(`📅 Todo dia às *${fmtHora(h)}* eu mando: ${r.join(' ')}`)
    },
  }),
  A({ name: 'agendas', desc: 'o que está agendado', run: (ctx) => ctx.reply(ctx.g.agendas.length ? `📅 *AGENDAMENTOS*\n\n${ctx.g.agendas.map((a, i) => `${i + 1}. ${a.hora} — ${a.texto}`).join('\n')}${ctx.g.abrirgp ? `\n🔓 abre às ${ctx.g.abrirgp}` : ''}${ctx.g.fechargp ? `\n🔒 fecha às ${ctx.g.fechargp}` : ''}` : 'Nada agendado. /agendar 08:00 texto') }),
  A({ name: 'rmagenda', uso: 'rmagenda nº', desc: 'apaga um agendamento', run: (ctx) => { const i = +ctx.args[0] - 1; if (!ctx.g.agendas[i]) return ctx.reply('Número inválido. Veja /agendas'); ctx.g.agendas.splice(i, 1); save(); return ctx.reply('🗑️ Agendamento apagado.') } }),
  A({
    name: 'addresposta', uso: 'addresposta gatilho | resposta', desc: 'resposta automática',
    run: (ctx) => { const [k, v] = ctx.text.split('|').map((s) => s.trim()); if (!k || !v) return ctx.reply('Use: /addresposta bom dia | Bom dia, flor do dia! 🌻'); ctx.g.respostas[norm(k)] = v; save(); return ctx.reply(`💬 Quando alguém disser "${k}", eu respondo.`) },
  }),
  A({ name: 'rmresposta', uso: 'rmresposta gatilho', desc: 'apaga resposta automática', run: (ctx) => { delete ctx.g.respostas[norm(ctx.text)]; save(); return ctx.reply('🗑️ Resposta removida.') } }),
  A({ name: 'respostas', desc: 'respostas automáticas', run: (ctx) => { const l = Object.entries(ctx.g.respostas); return ctx.reply(l.length ? `💬 *RESPOSTAS AUTOMÁTICAS*\n\n${l.map(([k, v]) => `• "${k}" → ${v}`).join('\n')}` : 'Nenhuma. /addresposta gatilho | resposta') } }),
  A({
    name: 'inativos', uso: 'inativos [dias]', desc: 'quem não fala há dias',
    run: async (ctx) => {
      const dias = +ctx.args[0] || 7
      const meta = await ctx.getMeta()
      const lim = Date.now() - dias * 86400e3
      const l = meta.participants.filter((p) => !p.admin && !ctx.bot.ids().some((i) => sameUser(i, p.id)) && (ctx.g.membros[bare(p.id)]?.last || 0) < lim).map((p) => p.id)
      return ctx.reply(l.length ? `😴 *INATIVOS há ${dias}+ dias* (${l.length})\n\n${l.map((u) => `${tag(u)} — ${ctx.g.membros[bare(u)]?.last ? 'última: há ' + dur(Date.now() - ctx.g.membros[bare(u)].last) : 'nunca falou (desde que entrei)'}`).join('\n')}` : `Todo mundo falou nos últimos ${dias} dias 👏`, { mentions: l })
    },
  }),
  A({
    name: 'banghost', botAdmin: true, uso: 'banghost [dias]', desc: 'remove inativos (com confirmação)',
    run: async (ctx) => {
      const k = ctx.jid + ctx.sender
      if (norm(ctx.args[0]) === 'sim') {
        const p = banghostPendente.get(k)
        if (!p || Date.now() - p.t > 120e3) return ctx.reply('Nada pra confirmar. Rode /banghost 7 primeiro.')
        banghostPendente.delete(k)
        for (let i = 0; i < p.lista.length; i += 5) await ctx.sock.groupParticipantsUpdate(ctx.jid, p.lista.slice(i, i + 5), 'remove').catch(() => {})
        return ctx.reply(`👻 ${p.lista.length} inativos removidos.`)
      }
      const dias = +ctx.args[0] || 7
      const meta = await ctx.getMeta()
      const lim = Date.now() - dias * 86400e3
      const lista = meta.participants.filter((p) => !p.admin && !ctx.bot.ids().some((i) => sameUser(i, p.id)) && (ctx.g.membros[bare(p.id)]?.last || 0) < lim).map((p) => p.id)
      if (!lista.length) return ctx.reply('Nenhum inativo 🎉')
      banghostPendente.set(k, { lista, t: Date.now() })
      return ctx.reply(`👻 Vou remover *${lista.length}* pessoas inativas há ${dias}+ dias.\nConfirme em 2 min com */banghost sim*\n⚠️ Quem entrou antes do bot e nunca falou depois conta como inativo.`)
    },
  }),
  A({
    name: 'solicitacoes', aliases: ['pedidos'], botAdmin: true, desc: 'pedidos para entrar',
    run: async (ctx) => {
      const l = await ctx.sock.groupRequestParticipantsList(ctx.jid)
      if (!l?.length) return ctx.reply('Nenhum pedido pendente.')
      const ids = l.map((x) => x.jid || x.phone_number || x.lid)
      return ctx.reply(`📥 *PEDIDOS PARA ENTRAR* (${l.length})\n\n${ids.map(tag).join('\n')}\n\n/aprovar todos · /recusar todos`, { mentions: ids })
    },
  }),
  ...[['aprovar', 'approve', '✅ Aprovado(s)'], ['recusar', 'reject', '❌ Recusado(s)']].map(([name, acao, txt]) => A({
    name, botAdmin: true, uso: `${name} todos|@`, desc: `${name === 'aprovar' ? 'aprova' : 'recusa'} pedidos de entrada`,
    run: async (ctx) => {
      let ids = alvos(ctx)
      if (norm(ctx.args[0]) === 'todos') ids = (await ctx.sock.groupRequestParticipantsList(ctx.jid)).map((x) => x.jid || x.phone_number || x.lid)
      if (!ids.length) return ctx.reply(`Use: /${name} todos | @pessoa`)
      await ctx.sock.groupRequestParticipantsUpdate(ctx.jid, ids, acao)
      return ctx.reply(`${txt}: ${ids.length}`)
    },
  })),
  A({ name: 'nomegp', aliases: ['setnome'], botAdmin: true, uso: 'nomegp nome', desc: 'troca o nome do grupo', run: async (ctx) => { if (!ctx.text) return ctx.reply('Use: /nomegp Novo nome'); await ctx.sock.groupUpdateSubject(ctx.jid, ctx.text.slice(0, 100)); return ctx.reply('✏️ Nome alterado.') } }),
  A({ name: 'descgp', aliases: ['setdesc'], botAdmin: true, uso: 'descgp texto', desc: 'troca a descrição', run: async (ctx) => { await ctx.sock.groupUpdateDescription(ctx.jid, ctx.text); return ctx.reply('✏️ Descrição alterada.') } }),
  A({
    name: 'fotogp', aliases: ['setfoto'], botAdmin: true, uso: 'fotogp (com foto)', desc: 'troca a foto do grupo',
    run: async (ctx) => { const md = ctx.media(['imageMessage']); if (!md) return ctx.reply('Mande ou responda uma foto com /fotogp'); await ctx.sock.updateProfilePicture(ctx.jid, await ctx.download(md)); return ctx.reply('🖼️ Foto do grupo alterada.') },
  }),
  A({ name: 'anotar', uso: 'anotar texto', desc: 'anotação do grupo', run: (ctx) => { if (!ctx.text) return ctx.reply('Use: /anotar texto'); ctx.g.notas.push({ texto: ctx.text, por: ctx.sender, em: Date.now() }); save(); return ctx.reply(`📝 Nota ${ctx.g.notas.length} salva. Veja com /notas`) } }),
  A({ name: 'rmnota', uso: 'rmnota nº', desc: 'apaga anotação', run: (ctx) => { const i = +ctx.args[0] - 1; if (!ctx.g.notas[i]) return ctx.reply('Número inválido. Veja /notas'); ctx.g.notas.splice(i, 1); save(); return ctx.reply('🗑️ Nota apagada.') } }),
  {
    name: 'grupoinfo', aliases: ['infogp', 'status'], cat: 'admin', grupo: true, desc: 'resumo do grupo e das proteções',
    run: async (ctx) => {
      const g = ctx.g, meta = await ctx.getMeta()
      const s = (b) => (b ? '✅' : '❌')
      const antis = Object.entries(g.anti).filter(([, v]) => v).map(([k]) => k)
      return ctx.reply([
        `ℹ️ *${meta.subject}*`, `👥 ${meta.participants.length} membros · 🛡️ ${meta.participants.filter((p) => p.admin).length} admins`,
        `🤖 Sou admin: ${s(ctx.isBotAdmin)}`, '',
        `${s(g.bot)} bot ligado`, `${s(g.antilink !== 'off')} anti-link (${g.antilink})`, `${s(g.antifake)} anti-fake`, `${s(g.antipalavra)} anti-palavrão`,
        `${s(g.antiflood)} anti-flood`, `${s(g.antibot)} anti-bot`, `${s(g.loveadm)} love ADM`, `${s(g.lovebot)} love bot`, `${s(g.captcha)} captcha`, `${s(g.bemvindo.on)} boas-vindas`, `${s(g.saida.on)} aviso de saída`,
        `${s(g.autosticker)} autosticker`, `${s(g.antiapagar)} anti-apagar`, `${s(g.antieditar)} anti-editar`, `${s(g.soadm)} só admins`,
        `${s(g.brincadeiras)} brincadeiras`, `${s(g.rage)} modo rage${g.rage && g.rageExtra ? ` (+${g.rageExtra}%)` : ''}`, `${s(g.cute)} modo cute${g.cute && g.cuteExtra ? ` (+${g.cuteExtra}%)` : ''}`, `🚫 anti: ${antis.join(', ') || 'nada'}`,
        `⚠️ adv máx: ${g.maxadv} · ⏱️ intervalo: ${g.tempocmd}s · 🔇 mutados: ${g.mutados.length}`,
        `⏰ abre: ${g.abrirgp || '-'} · fecha: ${g.fechargp || '-'} · 📅 agendas: ${g.agendas.length} · ⚽ agenda do dia: ${g.agendaDiaria || 'off'}`,
      ].join('\n'))
    },
  },
  A({
    name: 'enquete', aliases: ['poll'], uso: 'enquete pergunta | a | b', desc: 'cria enquete',
    run: (ctx) => {
      const [p, ...o] = ctx.text.split('|').map((s) => s.trim()).filter(Boolean)
      if (!p || o.length < 2) return ctx.reply('Use: /enquete Pizza ou hambúrguer? | Pizza | Hambúrguer')
      return ctx.sock.sendMessage(ctx.jid, { poll: { name: p, values: o.slice(0, 12), selectableCount: 1 } })
    },
  }),
  A({
    name: 'rage', uso: 'rage on|off [chance%]', desc: 'modo agressivo: o bot age como gente e xinga quem marcar ou responder ele',
    run: (ctx) => {
      const v = norm(ctx.args[0])
      if (!['on', 'off'].includes(v)) return ctx.reply(`Use: */rage on* → xinga quem marcar ou responder o bot\n*/rage on 20* → e ainda se mete em 20% das outras mensagens\n*/rage off* → desliga\n\nAgora: ${ctx.g.rage ? `on${ctx.g.rageExtra ? ` (+${ctx.g.rageExtra}%)` : ''}` : 'off'}`)
      ctx.g.rage = v === 'on'
      if (v === 'on') ctx.g.cute = false
      if (v === 'on') { const c = parseInt(ctx.args[1]); ctx.g.rageExtra = c >= 1 && c <= 100 ? c : 0 }
      save()
      if (v === 'off') return ctx.reply('😇 Modo rage desligado. Voltei a ser educado.')
      return ctx.reply(`😡 *MODO RAGE LIGADO*\nMarca eu ou responde minha mensagem pra ver o que acontece. 🤬${ctx.g.rageExtra ? `\nE ainda vou me meter em ${ctx.g.rageExtra}% das conversas, caralho.` : ''}`)
    },
  }),
  A({ name: 'loveadm', uso: 'loveadm on|off', desc: 'apaga e dá advertência em quem xingar um admin', run: (ctx) => onoff((ctx.cmd = 'loveadm', ctx), 'loveadm', '🛡️💖 Love ADM', { extra: 'Quem xingar admin leva advertência e tem a mensagem apagada.' }) }),
  A({ name: 'lovebot', uso: 'lovebot on|off', desc: 'apaga e dá advertência em quem xingar o bot', run: (ctx) => onoff((ctx.cmd = 'lovebot', ctx), 'lovebot', '🤖💖 Love Bot', { extra: 'Quem xingar o bot leva advertência e tem a mensagem apagada.' }) }),
  A({ name: 'antibot', uso: 'antibot on|off', desc: 'remove do grupo qualquer outro bot que aparecer', run: (ctx) => onoff((ctx.cmd = 'antibot', ctx), 'antibot', '🤖🚫 Anti-bot', { extra: `Detecto bot por: mensagens com botões/lista, biblioteca de bot ou responder comandos dos outros na hora.${ctx.isBotAdmin ? '' : '\n⚠️ Preciso ser admin pra remover.'}` }) }),
  A({
    name: 'cute', aliases: ['modofofo', 'modocute'], uso: 'cute on|off [chance%]', desc: 'modo fofo: o bot age como gente e responde com carinho quem marcar ou responder ele',
    run: (ctx) => {
      const v = norm(ctx.args[0])
      if (!['on', 'off'].includes(v)) return ctx.reply(`Use: */cute on* → respondo com carinho quem me marcar ou responder 💖\n*/cute on 20* → e ainda mando amor em 20% das outras mensagens\n*/cute off* → desliga\n\nAgora: ${ctx.g.cute ? `on${ctx.g.cuteExtra ? ` (+${ctx.g.cuteExtra}%)` : ''}` : 'off'}`)
      ctx.g.cute = v === 'on'
      if (v === 'on') { ctx.g.rage = false; const c = parseInt(ctx.args[1]); ctx.g.cuteExtra = c >= 1 && c <= 100 ? c : 0 }
      save()
      if (v === 'off') return ctx.reply('Modo cute desligado 🥲 Vou sentir saudade!')
      return ctx.reply(`🥰💖 *MODO CUTE LIGADO* 💖🥰\nMe marca ou responde minha mensagem que eu te dou carinho ✨${ctx.g.cuteExtra ? `\nE vou espalhar amor em ${ctx.g.cuteExtra}% das conversas 🌸` : ''}`)
    },
  }),
  { name: 'ativarbot', cat: 'admin', grupo: true, escondido: true, desc: 'ativa o bot no grupo (marcando o bot)', run: (ctx) => ctx.reply('✅ Já estou ativo neste grupo. Mande */menu*.') },
]


const NOMES_TIPO = { xingou: 'xingou', elogio: 'elogio', risada: 'risada', saudacao: 'saudação', pergunta: 'pergunta', desculpa: 'desculpa', triste: 'triste', outro: 'outros' }
const modoArg = (a) => (['rage', 'cute', 'normal'].includes(norm(a)) ? norm(a) : null)
const G_ = (o) => ({ cat: 'admin', grupo: true, ...o })
const aprendizado = [
  A({
    name: 'aprender', aliases: ['aprendizado'], uso: 'aprender on|off', desc: 'liga/desliga o bot aprender com a conversa deste grupo',
    run: (ctx) => {
      const v = norm(ctx.args[0])
      const ligado = ctx.g.aprender !== false
      if (!['on', 'off'].includes(v)) return ctx.reply(`🧠 *Aprendizado*: ${ligado ? '✅ ligado' : '❌ desligado'}\n\nCada grupo ensina o seu próprio bot. Eu aprendo o tempo todo com a conversa daqui:\n• *frases* de quem fala comigo ou responde alguém (xingamentos, elogios, risadas...)\n• *gírias* novas de xingamento e de elogio (3 usos de 2 pessoas)\n• *bordões* que o grupo repete (4 usos de 3 pessoas)\n• e se vocês rirem do que eu falo, eu repito mais; se acharem sem graça, eu esqueço\n\nNão aprendo: links, números, preconceito, ameaça, nada sexual. Nomes viram o nome de quem fala comigo.\n\n/cerebro — o que eu já sei\n/aprender on | off`)
      ctx.g.aprender = v === 'on'
      save()
      return ctx.reply(v === 'on' ? '🧠 Pronto, tô de ouvido ligado. Vou aprender com vocês 👀' : '🙉 Beleza, não aprendo mais nada deste grupo.')
    },
  }),
  G_({
    name: 'cerebro', aliases: ['oqueaprendeu', 'qi'], uso: 'cerebro', desc: 'mostra o que o bot já aprendeu neste grupo',
    run: (ctx) => {
      const r = resumo(ctx.g)
      const dias = Math.max(1, Math.round((Date.now() - r.desde) / 86400e3))
      const barra = '🟩'.repeat(Math.min(10, r.nivel)) + '⬜'.repeat(Math.max(0, 10 - r.nivel))
      const gr = r.girias.filter((x) => x.tom === 'rage').map((x) => x.p), gc = r.girias.filter((x) => x.tom === 'cute').map((x) => x.p)
      return ctx.reply(`🧠 *CÉREBRO DO BOT NESTE GRUPO*\nNível ${r.nivel} ${barra}\n_${r.lidas} mensagens lidas em ${dias} dia(s)_\n\n` +
        `💬 *Frases:* 😡 ${r.frases.rage} rage · 🥰 ${r.frases.cute} cute · 🙂 ${r.frases.normal} normal\n` +
        `🗣️ *Gírias:* ${r.girias.length}${gr.length ? `\n   😡 ${gr.slice(0, 12).join(', ')}` : ''}${gc.length ? `\n   🥰 ${gc.slice(0, 12).join(', ')}` : ''}\n` +
        `🔁 *Bordões:* ${r.bordoes.length}${r.bordoes.length ? `\n${r.bordoes.slice(-8).map((x) => `   • "${x.d || x.e}"`).join('\n')}` : ''}` +
        `${r.quaseGirias.length || r.quaseBordoes.length ? `\n\n⏳ *Quase aprendendo:* ${[...r.quaseGirias.map(([w]) => w), ...r.quaseBordoes.map(([e, c]) => `"${c.d || e}"`)].slice(0, 8).join(', ')}` : ''}` +
        `\n\nVer frases: /aprendidos rage | cute | normal · Admin apaga com /esquecer trecho`)
    },
  }),
  G_({
    name: 'aprendidos', uso: 'aprendidos rage|cute|normal', desc: 'mostra as frases que o bot aprendeu neste grupo',
    run: (ctx) => {
      const modo = modoArg(ctx.args[0])
      if (!modo) return ctx.reply('Use: /aprendidos rage · /aprendidos cute · /aprendidos normal\nResumo de tudo: /cerebro')
      const l = todas(ctx.g, modo).slice(0, 25)
      if (!l.length) return ctx.reply(`Ainda não aprendi frases de ${modo} aqui. Conversem comigo 😏`)
      return ctx.reply(`🧠 *Últimas frases de ${modo}* (${l.length})\n\n${l.map((x, i) => `${i + 1}. ${x.t} _(${NOMES_TIPO[x.tipo] || x.tipo}${x.c > 1 ? `, ${x.c}x` : ''})_`).join('\n')}\n\n🗑️ Admin apaga com /esquecer trecho`)
    },
  }),
  G_({
    name: 'girias', aliases: ['giriasrage', 'giriasdogrupo'], uso: 'girias', desc: 'gírias que o bot aprendeu neste grupo',
    run: (ctx) => {
      const r = resumo(ctx.g)
      const lin = (tom) => r.girias.filter((x) => x.tom === tom).map((x) => `• ${x.p}`).join('\n') || '_nenhuma ainda_'
      return ctx.reply(`🗣️ *GÍRIAS DO GRUPO*\n\n😡 *Xingamento*\n${lin('rage')}\n\n🥰 *Elogio*\n${lin('cute')}${r.quaseGirias.length ? `\n\n⏳ *Quase lá*\n${r.quaseGirias.map(([w, c]) => `• ${w} — ${c.c} uso(s), ${c.quem.length} pessoa(s)`).join('\n')}` : ''}\n\nVira gíria com 3 usos de 2 pessoas ("fulano é desaguado", "tá muito brabo 🔥").\nAdmin: /addgiria palavra [elogio] · /esquecergiria palavra`)
    },
  }),
  A({
    name: 'addgiria', uso: 'addgiria palavra [elogio]', desc: 'ensina uma gíria na hora (xingamento ou elogio)',
    run: (ctx) => { const tom = /elogio|cute|fofo/.test(norm(ctx.args[1])) ? 'cute' : 'rage'; const w = addGiria(ctx.g, ctx.args[0] || '', tom); return ctx.reply(w ? `🗣️ Aprendi: *${w}* agora é ${tom === 'cute' ? 'elogio 🥰' : 'xingamento 😈'} neste grupo` : 'Use: /addgiria palavra  ou  /addgiria palavra elogio') },
  }),
  A({
    name: 'esquecergiria', uso: 'esquecergiria palavra', desc: 'apaga uma gíria e não aprende de novo',
    run: (ctx) => { if (!ctx.args[0]) return ctx.reply('Use: /esquecergiria palavra'); removerGiria(ctx.g, ctx.args[0]); return ctx.reply(`🗑️ Esqueci *${norm(ctx.args[0])}* e não aprendo mais aqui.`) },
  }),
  A({
    name: 'esquecer', uso: 'esquecer [rage|cute|normal] trecho', desc: 'apaga frases e bordões aprendidos que contêm o trecho',
    run: (ctx) => {
      let modo = modoArg(ctx.args[0])
      const trecho = (modo ? ctx.args.slice(1) : ctx.args).join(' ')
      if (trecho.length < 2) return ctx.reply('Use: /esquecer trecho da frase\nou só num modo: /esquecer rage trecho')
      const n = esquecer(ctx.g, modo, trecho)
      return ctx.reply(n ? `🗑️ Esqueci ${n} coisa(s) com "${trecho}".` : 'Não achei nada com esse trecho.')
    },
  }),
  A({
    name: 'limparaprendido', aliases: ['resetarcerebro'], uso: 'limparaprendido [rage|cute|normal|girias|bordoes]', desc: 'apaga o que o bot aprendeu neste grupo',
    run: (ctx) => { const a = norm(ctx.args[0]); const modo = modoArg(a) || (['girias', 'bordoes'].includes(a) ? a : null); limpar(ctx.g, modo); return ctx.reply(`🧹 Apaguei ${modo ? `o que eu tinha aprendido de ${modo}` : 'tudo que eu tinha aprendido'} neste grupo.`) },
  }),
]

export default [...cmds, ...aprendizado]
