import config from '../config.js'
import { startSession } from './bot.js'
import { startScheduler } from './scheduler.js'
import { lista } from './commands/index.js'

const principal = (process.argv[2] || config.numeroPrincipal || '').replace(/\D/g, '')
if (!principal) {
  console.log('Informe o número do bot: node src/index.js 5511999999999  (ou BOT_NUMERO no config/.env)')
  process.exit(1)
}

console.log(`🤖 ${config.nomeBot} iniciando — ${lista.length} comandos carregados`)

await startSession(principal, {
  principal: true,
  onCode: (code, err) => {
    if (err) return console.error('Erro ao gerar código:', err.message)
    console.log(`\n🔑 Código de pareamento: ${code}`)
    console.log('No celular do bot: WhatsApp → ⋮ → Dispositivos conectados → Conectar dispositivo → Conectar com número de telefone\n')
  },
})

// números reserva do próprio bot
for (const n of config.numerosExtras.map((x) => x.replace(/\D/g, '')).filter((x) => x && x !== principal)) {
  startSession(n, {
    principal: true,
    onCode: (code, err) => console.log(err ? `Erro (${n}): ${err.message}` : `🔑 Código para ${n}: ${code}`),
  }).catch((e) => console.error(n, e.message))
}

startScheduler()

process.on('unhandledRejection', (e) => console.error('unhandledRejection:', e?.message || e))
process.on('uncaughtException', (e) => console.error('uncaughtException:', e?.message || e))
