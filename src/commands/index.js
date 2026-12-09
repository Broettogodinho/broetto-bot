// Junta todos os comandos. Para criar um novo, adicione um objeto em qualquer arquivo desta pasta:
// { name, aliases?, cat, uso?, desc, grupo?, privado?, admin?, botAdmin?, dono?, lento?, escondido?, run: async (ctx) => {} }
import figurinhas from './figurinhas.js'
import brincadeiras from './brincadeiras.js'
import utilidades from './utilidades.js'
import admin from './admin.js'
import info from './info.js'
import acoes from './acoes.js'
import futebol from './futebol.js'
import noticias from './noticias.js'
import dono from './dono.js'
import youtube from './youtube.js'
import pesquisa from './pesquisa.js'
import alertas from './alertas.js'
import jogos from '../games.js'
import { norm } from '../lib/utils.js'

export const lista = [...figurinhas, ...brincadeiras, ...jogos, ...utilidades, ...admin, ...info, ...dono, ...acoes, ...futebol, ...noticias, ...youtube, ...pesquisa, ...alertas]
export const comandos = new Map()

for (const c of lista) {
  for (const n of [c.name, ...(c.aliases || [])].map(norm)) {
    if (comandos.has(n)) console.warn(`⚠️ comando duplicado: ${n} (${comandos.get(n).name} x ${c.name})`)
    else comandos.set(n, c)
  }
}
