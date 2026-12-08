// pm2 start ecosystem.config.cjs  →  mantém o bot rodando e reinicia se cair
module.exports = {
  apps: [{
    name: 'broetto-bot',
    script: 'src/index.js',
    node_args: '--env-file-if-exists=.env',
    env: { TZ: 'America/Sao_Paulo' },
    max_memory_restart: '700M',
    restart_delay: 5000,
    time: true,
  }],
}
