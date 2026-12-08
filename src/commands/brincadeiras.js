import config from '../../config.js'
import { save } from '../db.js'
import { pick, rand, shuffle, tag, bare, sameUser, agora, norm, num, findParticipant } from '../lib/utils.js'
import { PIADAS, CANTADAS, CONSELHOS, FATOS, FRASES, BOLA8, VERDADES, DESAFIOS, EUNUNCA, INTERACOES, MEDIDORES } from '../lib/content.js'

/** membros do grupo sem contar os bots */
async function humanos(ctx) {
  const meta = await ctx.getMeta()
  return meta.participants.filter((p) => !findParticipant({ participants: [p] }, ctx.bot.ids())).map((p) => p.id)
}
const barra = (p) => '▰'.repeat(Math.round(p / 10)) + '▱'.repeat(10 - Math.round(p / 10))

const cmds = [
  {
    name: 'ship', cat: 'brincadeiras', uso: 'ship @a @b', desc: 'compatibilidade',
    run: (ctx) => {
      let [a, b] = ctx.mentions
      if (a && !b) { b = a; a = ctx.sender }
      if (!a) return ctx.reply('Use: /ship @pessoa @pessoa')
      const seed = [bare(a), bare(b)].sort().join('') + agora().chaveDia
      const p = [...seed].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 101, 7)
      const veredito = p > 85 ? 'Casal perfeito 💍' : p > 60 ? 'Tem futuro 😍' : p > 35 ? 'Talvez com esforço 🤔' : p > 15 ? 'Melhor como amigos 🫂' : 'Fujam! 🏃'
      return ctx.reply(`💘 *SHIP*\n${tag(a)} + ${tag(b)}\n\n${barra(p)} *${p}%*\n${veredito}`, { mentions: [a, b] })
    },
  },
  {
    name: 'casal', cat: 'brincadeiras', grupo: true, desc: 'casal do dia',
    run: async (ctx) => {
      const dia = agora().chaveDia
      if (ctx.g.casal?.dia !== dia) {
        const [a, b] = shuffle(await humanos(ctx))
        if (!b) return ctx.reply('Precisa de mais gente no grupo 😅')
        ctx.g.casal = { dia, a, b }
        save()
      }
      const { a, b } = ctx.g.casal
      return ctx.reply(`💑 *CASAL DO DIA*\n\n${tag(a)} ❤️ ${tag(b)}\n\nFelicidades ao casal! 🥂`, { mentions: [a, b] })
    },
  },
  {
    name: 'sorteio', aliases: ['sortear'], cat: 'brincadeiras', grupo: true, uso: 'sorteio [prêmio]', desc: 'sorteia um membro',
    run: async (ctx) => {
      const v = pick(await humanos(ctx))
      return ctx.reply(`🎉 *SORTEIO*${ctx.text ? `\nPrêmio: *${ctx.text}*` : ''}\n\nO(a) sortudo(a) é... ${tag(v)}! 🥳`, { mentions: [v] })
    },
  },
  {
    name: 'rank', aliases: ['ranking', 'top'], cat: 'brincadeiras', grupo: true, desc: 'quem mais fala',
    run: (ctx) => {
      const top = Object.entries(ctx.g.membros).sort((a, b) => b[1].msgs - a[1].msgs).slice(0, 10)
      const med = ['🥇', '🥈', '🥉']
      return ctx.reply(`🗣️ *QUEM MAIS FALA*\n\n${top.map(([u, d], i) => `${med[i] || `${i + 1}.`} ${tag(u)} — ${d.msgs} msgs`).join('\n')}`, { mentions: top.map(([u]) => u) })
    },
  },
  {
    name: 'chance', cat: 'brincadeiras', uso: 'chance de …', desc: 'chance de algo',
    run: (ctx) => ctx.text ? ctx.reply(`🎲 A chance ${ctx.text.replace(/^de\s/i, 'de ')} é de *${rand(0, 100)}%*`) : ctx.reply('Use: /chance de chover hoje'),
  },
  { name: 'pergunta', aliases: ['bola8', '8ball'], cat: 'brincadeiras', uso: 'pergunta …', desc: 'bola 8 responde', run: (ctx) => (ctx.text ? ctx.reply(`🎱 ${pick(BOLA8)}`) : ctx.reply('Faça uma pergunta: /pergunta vou ficar rico?')) },
  { name: 'dado', cat: 'brincadeiras', desc: 'joga um dado', run: (ctx) => ctx.reply(`🎲 Caiu *${rand(1, 6)}*`) },
  { name: 'moeda', aliases: ['caracoroa'], cat: 'brincadeiras', desc: 'cara ou coroa', run: (ctx) => ctx.reply(`🪙 Deu *${pick(['CARA', 'COROA'])}*!`) },
  { name: 'piada', cat: 'brincadeiras', desc: 'piada ruim', run: (ctx) => ctx.reply(`😂 ${pick(PIADAS)}`) },
  {
    name: 'cantada', cat: 'brincadeiras', uso: 'cantada [@]', desc: 'cantada',
    run: (ctx) => { const a = ctx.alvo(); return ctx.reply(`😏 ${a ? tag(a) + ', ' : ''}${pick(CANTADAS)}`, { mentions: a ? [a] : [] }) },
  },
  { name: 'conselho', cat: 'brincadeiras', desc: 'conselho do dia', run: (ctx) => ctx.reply(`🧙 ${pick(CONSELHOS)}`) },
  { name: 'fato', cat: 'brincadeiras', desc: 'fato curioso', run: (ctx) => ctx.reply(`🤓 Você sabia? ${pick(FATOS)}`) },
  { name: 'frase', cat: 'brincadeiras', desc: 'frase motivacional', run: (ctx) => ctx.reply(`✨ _${pick(FRASES)}_`) },
  {
    name: 'escolher', cat: 'brincadeiras', uso: 'escolher a, b, c', desc: 'o bot escolhe',
    run: (ctx) => { const o = ctx.text.split(/,|\bou\b/).map((s) => s.trim()).filter(Boolean); return o.length < 2 ? ctx.reply('Use: /escolher pizza, hambúrguer, sushi') : ctx.reply(`🤔 Eu escolho: *${pick(o)}*`) },
  },
  {
    name: 'numero', cat: 'brincadeiras', uso: 'numero [min] [max]', desc: 'número aleatório',
    run: (ctx) => { let [a, b] = ctx.args.map(Number); if (isNaN(a)) [a, b] = [1, 100]; else if (isNaN(b)) [a, b] = [1, a]; if (a > b) [a, b] = [b, a]; return ctx.reply(`🔢 *${rand(a, b)}* (entre ${a} e ${b})`) },
  },
  {
    name: 'roleta', aliases: ['roletarussa'], cat: 'brincadeiras', desc: 'roleta-russa (de mentira)',
    run: (ctx) => ctx.reply(Math.random() < 1 / 6 ? `💥 *BANG!* ${tag(ctx.sender)} não sobreviveu (de mentira) ☠️` : `🔫 *click*... ${tag(ctx.sender)} sobreviveu! 😮‍💨`, { mentions: [ctx.sender] }),
  },
  {
    name: 'eununca', cat: 'brincadeiras', desc: 'enquete "eu nunca"',
    run: (ctx) => ctx.sock.sendMessage(ctx.jid, { poll: { name: pick(EUNUNCA), values: ['🙋 Eu já', '🙅 Eu nunca'], selectableCount: 1 } }),
  },
  {
    name: 'vod', aliases: ['garrafa'], cat: 'brincadeiras', grupo: true, uso: 'vod [@]', desc: 'gira a garrafa',
    run: async (ctx) => {
      const v = ctx.alvo() || pick(await humanos(ctx))
      return ctx.reply(`🍾 A garrafa girou e parou em... ${tag(v)}!\n\n*Verdade ou desafio?*\nResponda com /verdade ou /desafio`, { mentions: [v] })
    },
  },
  { name: 'verdade', cat: 'brincadeiras', uso: 'verdade [@]', desc: 'pergunta de verdade', run: (ctx) => { const a = ctx.alvo() || ctx.sender; return ctx.reply(`🗣️ ${tag(a)}, *VERDADE*:\n${pick(VERDADES)}`, { mentions: [a] }) } },
  { name: 'desafio', cat: 'brincadeiras', uso: 'desafio [@]', desc: 'desafio', run: (ctx) => { const a = ctx.alvo() || ctx.sender; return ctx.reply(`🔥 ${tag(a)}, *DESAFIO*:\n${pick(DESAFIOS)}`, { mentions: [a] }) } },

  // ---- casamento ----
  {
    name: 'casar', cat: 'brincadeiras', grupo: true, uso: 'casar @', desc: 'pede em casamento',
    run: (ctx) => {
      const a = ctx.alvo(), g = ctx.g, eu = bare(ctx.sender)
      if (!a || sameUser(a, eu)) return ctx.reply('Use: /casar @pessoa')
      if (g.casamentos[eu]) return ctx.reply(`💍 Você já é casado(a) com ${tag(g.casamentos[eu])}! Primeiro /divorciar 😏`, { mentions: [g.casamentos[eu]] })
      if (g.casamentos[bare(a)]) return ctx.reply('Essa pessoa já é casada 👀')
      g.pedidos[bare(a)] = eu
      save()
      return ctx.reply(`💍 ${tag(eu)} pediu ${tag(a)} em casamento!\n\n${tag(a)}, responda /aceito ou /recuso`, { mentions: [eu, a] })
    },
  },
  {
    name: 'aceito', cat: 'brincadeiras', grupo: true, desc: 'aceita o pedido de casamento',
    run: (ctx) => {
      const g = ctx.g, eu = bare(ctx.sender), quem = g.pedidos[eu]
      if (!quem) return ctx.reply('Ninguém te pediu em casamento 😢')
      delete g.pedidos[eu]
      g.casamentos[eu] = quem
      g.casamentos[quem] = eu
      g.casamentos[`_data_${[eu, quem].sort().join('|')}`] = agora().data + '/' + agora().ano
      save()
      return ctx.reply(`💒 *VIVAM OS NOIVOS!*\n${tag(quem)} 💍 ${tag(eu)}\n\n🎉🥂🎊`, { mentions: [quem, eu] })
    },
  },
  {
    name: 'recuso', cat: 'brincadeiras', grupo: true, desc: 'recusa o pedido',
    run: (ctx) => {
      const eu = bare(ctx.sender), quem = ctx.g.pedidos[eu]
      if (!quem) return ctx.reply('Não tem pedido pra recusar.')
      delete ctx.g.pedidos[eu]
      save()
      return ctx.reply(`💔 ${tag(eu)} recusou o pedido de ${tag(quem)}. F.`, { mentions: [eu, quem] })
    },
  },
  {
    name: 'divorciar', aliases: ['divorcio'], cat: 'brincadeiras', grupo: true, desc: 'divórcio',
    run: (ctx) => {
      const g = ctx.g, eu = bare(ctx.sender), par = g.casamentos[eu]
      if (!par) return ctx.reply('Você nem é casado(a) 😂')
      delete g.casamentos[eu]
      delete g.casamentos[par]
      delete g.casamentos[`_data_${[eu, par].sort().join('|')}`]
      save()
      return ctx.reply(`📄 ${tag(eu)} e ${tag(par)} estão oficialmente divorciados. Metade de tudo pra cada um.`, { mentions: [eu, par] })
    },
  },
  {
    name: 'casais', cat: 'brincadeiras', grupo: true, desc: 'casais do grupo',
    run: (ctx) => {
      const vistos = new Set(), pares = []
      for (const [a, b] of Object.entries(ctx.g.casamentos)) {
        if (a.startsWith('_') || vistos.has(a)) continue
        vistos.add(a); vistos.add(b); pares.push([a, b])
      }
      if (!pares.length) return ctx.reply('💔 Nenhum casal no grupo ainda. /casar @alguém')
      return ctx.reply(`💑 *CASAIS DO GRUPO*\n\n${pares.map(([a, b]) => `💍 ${tag(a)} + ${tag(b)} (desde ${ctx.g.casamentos[`_data_${[a, b].sort().join('|')}`] || '?'})`).join('\n')}`, { mentions: pares.flat() })
    },
  },

  // ---- amigo secreto ----
  {
    name: 'amigosecreto', aliases: ['amigooculto'], cat: 'brincadeiras', grupo: true, uso: 'amigosecreto criar|lista|sortear|cancelar', desc: 'amigo secreto do grupo (cada um vê quem tirou no privado)',
    run: async (ctx) => {
      const g = ctx.g, op = norm(ctx.args[0])
      if (op === 'criar') {
        if (g.amigo && g.amigo.status !== 'sorteado') return ctx.reply('Já existe um amigo secreto aberto. /amigosecreto lista')
        g.amigo = { status: 'aberto', dono: ctx.sender, part: [], pares: {} }
        save()
        return ctx.reply('🎁 *AMIGO SECRETO criado!*\nQuem quiser participar manda */participar*\nPra sortear: /amigosecreto sortear (quem criou ou admin)')
      }
      if (!g.amigo) return ctx.reply('Nenhum amigo secreto. Crie com /amigosecreto criar')
      const podeGerir = ctx.isAdmin || sameUser(g.amigo.dono, ctx.sender)
      if (op === 'lista' || !op) return ctx.reply(`🎁 *Amigo secreto* (${g.amigo.status})\n${g.amigo.part.map((p, i) => `${i + 1}. ${tag(p.id)}`).join('\n') || 'Ninguém ainda. /participar'}`, { mentions: g.amigo.part.map((p) => p.id) })
      if (op === 'cancelar') { if (!podeGerir) return ctx.reply('Só quem criou ou admin.'); g.amigo = null; save(); return ctx.reply('❌ Amigo secreto cancelado.') }
      if (op === 'sortear') {
        if (!podeGerir) return ctx.reply('Só quem criou ou admin.')
        if (g.amigo.status === 'sorteado') return ctx.reply('Já foi sorteado!')
        const ps = g.amigo.part
        if (ps.length < 3) return ctx.reply('Precisa de pelo menos 3 participantes.')
        const ordem = shuffle(ps)
        ordem.forEach((p, i) => { g.amigo.pares[bare(p.id)] = ordem[(i + 1) % ordem.length].id })
        g.amigo.status = 'sorteado'
        save()
        let falhou = []
        for (const p of ordem) {
          const tirou = g.amigo.pares[bare(p.id)]
          const nome = g.membros[bare(tirou)]?.nome || '+' + num(tirou)
          try { await ctx.sock.sendMessage(p.alt || p.id, { text: `🎁 *Amigo secreto* do grupo *${ctx.meta?.subject || ''}*\n\nVocê tirou: *${nome}* 🤫` }) } catch { falhou.push(p.id) }
        }
        return ctx.reply(`🎉 Sorteio feito! Cada um recebeu no privado quem tirou.\nNão chegou? Me mande */meuamigo* no privado.${falhou.length ? `\n⚠️ Não consegui avisar: ${falhou.map(tag).join(' ')}` : ''}`, { mentions: falhou })
      }
      return ctx.reply('Use: /amigosecreto criar | lista | sortear | cancelar')
    },
  },
  {
    name: 'participar', cat: 'brincadeiras', grupo: true, desc: 'entra no amigo secreto',
    run: (ctx) => {
      const a = ctx.g.amigo
      if (!a || a.status !== 'aberto') return ctx.reply('Não tem amigo secreto aberto.')
      if (a.part.some((p) => sameUser(p.id, ctx.sender))) return ctx.reply('Você já está participando 😉')
      a.part.push({ id: ctx.sender, alt: ctx.senderAlt })
      save()
      return ctx.reply(`✅ ${tag(ctx.sender)} entrou no amigo secreto! (${a.part.length} participantes)`, { mentions: [ctx.sender] })
    },
  },
  {
    name: 'sairamigo', cat: 'brincadeiras', grupo: true, desc: 'sai do amigo secreto (antes do sorteio)',
    run: (ctx) => {
      const a = ctx.g.amigo
      if (!a || a.status !== 'aberto') return ctx.reply('Não dá pra sair agora.')
      a.part = a.part.filter((p) => !sameUser(p.id, ctx.sender))
      save()
      return ctx.reply('👋 Você saiu do amigo secreto.')
    },
  },
  {
    name: 'meuamigo', cat: 'brincadeiras', privado: true, uso: 'meuamigo (no privado)', desc: 'quem você tirou no amigo secreto',
    run: async (ctx) => {
      const { data } = await import('../db.js')
      const achados = []
      for (const [gid, g] of Object.entries(data.groups)) {
        if (g.amigo?.status !== 'sorteado') continue
        const p = g.amigo.part.find((x) => [x.id, x.alt].some((i) => sameUser(i, ctx.sender) || sameUser(i, ctx.senderAlt)))
        if (p) { const t = g.amigo.pares[bare(p.id)]; achados.push(`• ${g.membros[bare(t)]?.nome || '+' + num(t)}`) }
      }
      return ctx.reply(achados.length ? `🎁 Você tirou:\n${achados.join('\n')}` : 'Não achei nenhum amigo secreto sorteado com você.')
    },
  },

  // ---- perfil e nível ----
  {
    name: 'level', aliases: ['nivel', 'lvl'], cat: 'brincadeiras', grupo: true, uso: 'level [@]', desc: 'nível por mensagens',
    run: (ctx) => {
      const a = ctx.alvo() || ctx.sender, mb = ctx.g.membros[bare(a)] || { msgs: 0 }
      const lvl = Math.floor(Math.sqrt(mb.msgs / 10))
      const prox = (lvl + 1) ** 2 * 10
      const p = Math.min(100, Math.round(((mb.msgs - lvl ** 2 * 10) / (prox - lvl ** 2 * 10)) * 100))
      return ctx.reply(`⭐ ${tag(a)}\nNível *${lvl}*\n${barra(p)} ${mb.msgs}/${prox} msgs`, { mentions: [a] })
    },
  },
  {
    name: 'perfil', aliases: ['me'], cat: 'brincadeiras', grupo: true, uso: 'perfil [@]', desc: 'perfil no grupo',
    run: async (ctx) => {
      const a = ctx.alvo() || ctx.sender, b = bare(a), g = ctx.g, mb = g.membros[b] || { msgs: 0, adv: 0 }
      const p = findParticipant(ctx.meta, [a])
      const linhas = [
        `👤 *PERFIL* — ${tag(a)}`, '',
        `💬 Mensagens: ${mb.msgs}`, `⭐ Nível: ${Math.floor(Math.sqrt(mb.msgs / 10))}`, `🎮 Pontos em jogos: ${g.pontos[b] || 0}`,
        `💍 Casado(a) com: ${g.casamentos[b] ? tag(g.casamentos[b]) : 'ninguém'}`, `🎂 Aniversário: ${g.nivers[b] || 'não cadastrado'}`,
        `⚠️ Advertências: ${mb.adv}/${g.maxadv}`, `🛡️ Cargo: ${p?.admin ? 'admin' : 'membro'}`,
      ]
      let foto = null
      try { foto = await ctx.sock.profilePictureUrl(a, 'image') } catch {}
      const ment = [a, g.casamentos[b]].filter(Boolean)
      return foto ? ctx.reply({ image: { url: foto }, caption: linhas.join('\n'), mentions: ment }) : ctx.reply(linhas.join('\n'), { mentions: ment })
    },
  },
  {
    name: 'medidores', cat: 'brincadeiras', desc: 'lista os medidores (gado, corno, rico…)',
    run: (ctx) => ctx.reply(`📏 *MEDIDORES*\n\n${Object.entries(MEDIDORES).map(([k, v]) => `/${k} [@] — ${v}`).join('\n')}`),
  },
  ...Object.entries(MEDIDORES).map(([k, v]) => ({
    name: k, cat: 'brincadeiras', escondido: true, desc: v,
    run: (ctx) => { const a = ctx.alvo() || ctx.sender; const p = rand(0, 100); return ctx.reply(`${v} de ${tag(a)}:\n${barra(p)} *${p}%*`, { mentions: [a] }) },
  })),
  {
    name: 'interacoes', cat: 'brincadeiras', desc: 'lista as interações (beijar, abraçar…)',
    run: (ctx) => ctx.reply(`🤝 *INTERAÇÕES*\n\n${Object.entries(INTERACOES).map(([k, [e]]) => `${e} /${k} @`).join('\n')}`),
  },
  ...Object.entries(INTERACOES).map(([k, [emoji, verbo]]) => ({
    name: k, cat: 'brincadeiras', escondido: true, desc: verbo,
    run: async (ctx) => {
      const a = ctx.alvo()
      if (!a) return ctx.reply(`Use: /${k} @pessoa`)
      const texto = `${emoji} ${tag(ctx.sender)} ${verbo} ${tag(a)}!`
      const gifs = config.gifs[k]
      if (gifs?.length) return ctx.reply({ video: { url: pick(gifs) }, gifPlayback: true, caption: texto, mentions: [ctx.sender, a] })
      return ctx.reply(texto, { mentions: [ctx.sender, a] })
    },
  })),
]

export default cmds
