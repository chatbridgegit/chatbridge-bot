import fs from 'fs'
import path from 'path'
import { definePlugin } from '../../lib/plugin-utils.js'
import { resolveTargets, phoneOf, menzioneNativa } from '../../lib/jid-tools.js'
import { box } from '../../lib/stile-chatbridge.js'
const file = () => path.join(process.cwd(), 'storage', 'owner.json')
const numero = v => String(v || '').replace(/\D/g, '')
function leggi() {
  try {
    const dati = JSON.parse(fs.readFileSync(file(), 'utf8'))
    return Array.isArray(dati) ? dati.map(numero).filter(n => n.length >= 8 && n.length <= 15) : null
  } catch (error) {
    return error?.code === 'ENOENT' ? [] : null
  }
}
function applica(lista) {
  if (!Array.isArray(global.__ownerBaseChatBridge)) {
    global.__ownerBaseChatBridge = (global.owner || []).map(o => numero(Array.isArray(o) ? o[0] : o)).filter(Boolean)
  }
  global.owner = [...new Set([...global.__ownerBaseChatBridge, ...lista])].map(n => [n, 'owner', true])
}
function salva(lista) {
  fs.mkdirSync(path.dirname(file()), { recursive: true })
  const tmp = `${file()}.tmp`
  fs.writeFileSync(tmp, JSON.stringify([...new Set(lista)], null, 2))
  fs.renameSync(tmp, file())
  applica(lista)
}
applica(leggi() || [])
const testo = (titolo, righe) => box('👑', titolo, righe)
async function handler(m, extra) {
  const cmd = String(extra.command || '').toLowerCase()
  const lista = leggi()
  if (!lista) return m.reply(testo('𝐆𝐞𝐬𝐭𝐢𝐨𝐧𝐞 𝐨𝐰𝐧𝐞𝐫', ['storage/owner.json non valido, non lo sovrascrivo']))
  if (cmd === 'listowner') {
    const tutti = (global.owner || []).map(o => numero(Array.isArray(o) ? o[0] : o)).filter(Boolean)
    return m.reply(testo('𝐋𝐢𝐬𝐭𝐚 𝐨𝐰𝐧𝐞𝐫', tutti.length ? tutti.map(n => '+' + n) : ['nessun owner']))
  }
  const participants = extra.groupMetadata?.participants || extra.metadata?.participants || []
  const targets = await resolveTargets(extra.conn, m, extra.mentionedJid, extra.args, participants)
  const targetJid = targets[0] || null
  const target = targetJid ? (phoneOf(targetJid) || '') : ''
  if (!target || target.length < 8 || target.length > 15) return m.reply(testo('𝐆𝐞𝐬𝐭𝐢𝐨𝐧𝐞 𝐨𝐰𝐧𝐞𝐫', [`uso: .${cmd} <numero> oppure tag/cita`, 'il tag deve risolvere il numero vero, non il LID']))
  if (cmd === 'addowner') {
    const tutti = (global.owner || []).map(o => numero(Array.isArray(o) ? o[0] : o)).filter(Boolean)
    if (tutti.includes(target)) return m.reply(testo('𝐆𝐞𝐬𝐭𝐢𝐨𝐧𝐞 𝐨𝐰𝐧𝐞𝐫', ['+' + target, 'è già owner']))
    lista.push(target)
    salva(lista)
    const menzione = menzioneNativa(targetJid); return extra.conn.sendMessage(m.chat, { text: testo('𝐎𝐰𝐧𝐞𝐫 𝐚𝐠𝐠𝐢𝐮𝐧𝐭𝐨', [menzione.token]), mentions: [menzione.jid] }, { quoted: m })
  }
  if (cmd === 'delowner') {
    const tutti = (global.owner || []).map(o => numero(Array.isArray(o) ? o[0] : o)).filter(Boolean)
    if (tutti.length <= 1 && tutti.includes(target)) return m.reply(testo('𝐆𝐞𝐬𝐭𝐢𝐨𝐧𝐞 𝐨𝐰𝐧𝐞𝐫', ['non rimuovo l unico owner rimasto']))
    if ((global.__ownerBaseChatBridge || []).includes(target) && !lista.includes(target)) return m.reply(testo('𝐆𝐞𝐬𝐭𝐢𝐨𝐧𝐞 𝐨𝐰𝐧𝐞𝐫', ['+' + target, 'è owner da .env: toglilo dal .env e riavvia']))
    const nuova = lista.filter(n => n !== target)
    salva(nuova)
    return m.reply(testo('𝐎𝐰𝐧𝐞𝐫 𝐫𝐢𝐦𝐨𝐬𝐬𝐨', ['+' + target, 'owner da .env resta finché non lo togli dal .env']))
  }
}
export default definePlugin(handler, {
  name: 'owner-manage',
  command: ['addowner', 'delowner', 'listowner'],
  category: 'owner',
  target: 'all',
  owner: true,
  roles: ['owner'],
  description: 'Aggiungi, rimuovi e lista owner',
  icon: '👑',
  permissions: { roles: ['owner'] }
})
