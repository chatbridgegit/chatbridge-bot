import fs from 'fs/promises'
import path from 'path'
import { definePlugin } from '../../lib/plugin-utils.js'
import { box, conStileChatBridge, footerChatBridge } from '../../lib/stile-chatbridge.js'

async function ds(m, extra) {
  const grezza = String(global.authFile || 'sessioni')
  const sicura = !path.isAbsolute(grezza) && !grezza.split(/[\\/]/).includes('..') && grezza !== '.' ? grezza : 'sessioni'
  const cartella = path.resolve(process.cwd(), sicura)
  let eliminati = 0
  let errore = null
  try {
    const nomi = (await fs.readdir(cartella, { withFileTypes: true })).filter(voce => voce.isFile() && voce.name !== 'creds.json' && /^app-state/.test(voce.name)).map(voce => voce.name)
    const esiti = await Promise.allSettled(nomi.map(nome => fs.rm(path.join(cartella, nome), { recursive: true, force: true })))
    eliminati = esiti.filter(esito => esito.status === 'fulfilled').length
    if (esiti.some(esito => esito.status === 'rejected')) errore = esiti.find(esito => esito.status === 'rejected').reason
  } catch (e) {
    errore = e
  }
  if (errore && !eliminati) return m.reply(`➤ errore ds: cartella sessione non leggibile (${String(errore.code || errore.message || errore).slice(0, 120)})`)
  const p = extra.usedPrefix || '.'
  return extra.conn.sendMessage(m.chat, await conStileChatBridge(extra.conn, {
    text: box('🧹', 'Delete Session', [`Eliminati ${eliminati} file app-state, sender-key e pre-key intatte per non bloccare il bot`, 'creds.json principale intatto']),
    footer: footerChatBridge(),
    buttons: [
      { buttonId: `${p}ping`, buttonText: { displayText: 'Ping' }, type: 1 },
      { buttonId: `${p}menu`, buttonText: { displayText: 'Menu' }, type: 1 }
    ],
    bottoniVeri: true,
    headerType: 1
  }), { quoted: m })
}

export default definePlugin(ds, {
  name: 'owner-ds',
  command: ['ds', 'deletesession'],
  category: 'owner',
  target: 'all',
  owner: true,
  roles: ['owner'],
  description: 'Elimina app-state senza rompere sessione',
  icon: '🧹',
  permissions: { roles: ['owner'] }
})
