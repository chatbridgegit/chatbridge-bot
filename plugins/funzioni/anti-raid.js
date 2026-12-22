import { definePlugin } from '../../lib/plugin-utils.js'
import { box } from '../../lib/stile-chatbridge.js'

const tentativi = new Map()
const rimossi = new Map()
const eliminazioni = new Map()
const chiusure = new Map()

function chatOf(m) {
  const chat = global.db.data.chats[m.chat] && typeof global.db.data.chats[m.chat] === 'object' && !Array.isArray(global.db.data.chats[m.chat]) ? global.db.data.chats[m.chat] : (global.db.data.chats[m.chat] = {})
  if (typeof chat.antiraid !== 'boolean') chat.antiraid = false
  return chat
}

async function before(m, { conn, isAdmin, isBotAdmin, isOwner, isROwner, isModerator, setKickReason } = {}) {
  if (!m?.isGroup || isAdmin || isOwner || isROwner || isModerator || m.isAuthenticatedSelf || !chatOf(m).antiraid || !isBotAdmin) return false
  const contenuto = m.message?.ephemeralMessage?.message || m.message?.viewOnceMessage?.message || m.message?.viewOnceMessageV2?.message || m.message || {}
  const tipiRaid = ['groupStatusMessageV2', 'requestPaymentMessage', 'sendPaymentMessage']
  const tipo = [m.mtype, ...Object.keys(contenuto)].find(t => tipiRaid.includes(t)) || ''
  if (!tipiRaid.includes(tipo)) return false
  const ora = Date.now()
  if (tentativi.size > 1000) for (const [k, v] of tentativi) if (ora - v.ultimo > 600000) tentativi.delete(k)
  if (rimossi.size > 1000) for (const [k, t] of rimossi) if (ora - t > 600000) rimossi.delete(k)
  const lista = (eliminazioni.get(m.chat) || []).filter(t => ora - t < 60000)
  if (lista.length >= 20) {
    eliminazioni.set(m.chat, lista)
    m.commandBlocked = true
    if (ora - (chiusure.get(m.chat) || 0) > 600000) {
      chiusure.set(m.chat, ora)
      await conn.groupSettingUpdate(m.chat, 'announcement').catch(() => {})
      await conn.sendMessage(m.chat, { text: '➤ 𝐀𝐧𝐭𝐢 𝐑𝐚𝐢𝐝\n➤ raid in corso: gruppo chiuso agli admin, riapritelo con .aperto quando finisce' }).catch(() => {})
    }
    return true
  }
  lista.push(ora)
  eliminazioni.set(m.chat, lista)
  m.commandBlocked = true
  await conn.sendMessage(m.chat, { delete: m.key }).catch(() => {})
  const sender = m.senderPn || m.sender
  const chiave = `${m.chat}|${sender}`
  const precedente = tentativi.get(chiave)
  const conto = (precedente && ora - precedente.ultimo < 600000 ? precedente.conto : 0) + 1
  tentativi.set(chiave, { conto, ultimo: ora })
  if (conto >= 3 && ora - (rimossi.get(chiave) || 0) > 600000) {
    rimossi.set(chiave, ora)
    tentativi.delete(chiave)
    setKickReason?.(m.chat, sender, { type: 'raid', reason: 'raid stati gruppo o richieste payment', source: 'plugins/funzioni/anti-raid.js', messageId: m.key.id }, conn.user?.jid || null)
    await conn.groupParticipantsUpdate(m.chat, [sender], 'remove').catch(() => {})
  }
  return true
}

async function toggle(m, extra) {
  if (!extra.isAdmin && !extra.isOwner && !extra.isROwner) return m.reply('➤ solo admin possono modificare antiraid')
  const chat = chatOf(m)
  const valore = String(extra.text || '').trim().toLowerCase()
  if (['on', 'off'].includes(valore)) {
    chat.antiraid = valore === 'on'
    global.markDbDirty?.()
  }
  return m.reply(box('🛡️', 'Anti Raid', [chat.antiraid ? 'attivo' : 'disattivo', 'uso .antiraid on oppure off']))
}

export default definePlugin(toggle, {
  name: 'feature-antiraid', command: 'antiraid', category: 'protection', target: 'group', roles: ['admin', 'owner'],
  description: 'Blocca raid stati gruppo e richieste payment', icon: '🛡️', permissions: { roles: ['admin', 'owner'] }
}, { group: true, before })
