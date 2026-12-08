// Todas as sessões (números) conectadas neste servidor
import { data } from './db.js'
import { findParticipant } from './lib/utils.js'

export const sessions = new Map() // numero -> bot

/** Se vários bots nossos estão no mesmo grupo, só um responde (o principal escolhido, ou o "mais antigo"). */
export async function electedBot(jid, viaBot) {
  const meta = await viaBot.getMeta(jid)
  const present = [...sessions.values()].filter((b) => b.ready && findParticipant(meta, b.ids()))
  if (present.length <= 1) return viaBot
  const principal = data.groups[jid]?.principal
  return (
    present.find((b) => b.numero === principal) ||
    present.sort((a, b) => a.numero.localeCompare(b.numero))[0]
  )
}

export function botsNoGrupo(meta) {
  return [...sessions.values()].filter((b) => b.ready && findParticipant(meta, b.ids()))
}
