import { definePlugin } from '../../lib/plugin-utils.js'
import { pluginUi } from '../../lib/plugin-font.js'

const activity = new Map()
const avvisati = new Map()
const WINDOW = 10000
function chatOf(m) { const chat = global.db.data.chats[m.chat] && typeof global.db.data.chats[m.chat] === 'object' && !Array.isArray(global.db.data.chats[m.chat]) ? global.db.data.chats[m.chat] : (global.db.data.chats[m.chat] = {}); if (typeof chat.antiFlood !== 'boolean') chat.antiFlood = false; return chat }
async function before(m, { conn, isAdmin, isBotAdmin, isOwner, isROwner, isModerator } = {}) {
  if (!m?.isGroup || m.isAuthenticatedSelf || isAdmin || isOwner || isROwner || isModerator || !isBotAdmin || m.isBaileys || !chatOf(m).antiFlood) return false
  if (['protocolMessage', 'reactionMessage', 'senderKeyDistributionMessage', 'pollUpdateMessage'].includes(m.mtype)) return false
  const key = `${m.chat}:${m.senderPn || m.sender}`; const now = Date.now(); const recent = (activity.get(key) || []).filter(time => now - time < WINDOW); recent.push(now); activity.set(key, recent)
  if (activity.size > 1000) for (const [k, tempi] of activity) if (!tempi.some(time => now - time < WINDOW)) activity.delete(k)
  if (recent.length < 8) return false
  m.commandBlocked = true
  if (Date.now() - (avvisati.get(key) || 0) > WINDOW) {
    avvisati.set(key, Date.now())
    const sender = m.senderPn || m.sender
    await conn.sendMessage(m.chat, { text: `➤ @${sender.split('@')[0]} rallenta: troppi messaggi in pochi secondi, li elimino finché non calmi il ritmo`, mentions: [sender] }).catch(() => {})
  }
  await conn.sendMessage(m.chat, { delete: { remoteJid: m.chat, fromMe: !!m.key.fromMe, id: m.key.id, participant: m.key.participant || m.senderPn || m.sender } }).catch(() => {})
  return true
}
async function toggle(m, extra) { if (!extra.isAdmin && !extra.isOwner && !extra.isROwner) return m.reply('➤ solo admin possono modificare antiflood'); const chat = chatOf(m); const value = String(extra.text || '').trim().toLowerCase(); if (!['on', 'off'].includes(value)) return m.reply(pluginUi.box('🌊 AntiFlood', [pluginUi.row(chat.antiFlood ? '✅' : '❌', 'Stato:', chat.antiFlood ? 'attivo' : 'disattivo'), pluginUi.row('ℹ️', 'Uso:', '.antiflood on|off')])); chat.antiFlood = value === 'on'; global.markDbDirty?.(); return m.reply(pluginUi.box('🌊 AntiFlood', [pluginUi.row(chat.antiFlood ? '✅' : '❌', 'Stato:', chat.antiFlood ? 'attivato' : 'disattivato')])) }
export default definePlugin(toggle, { name: 'feature-antiflood', command: 'antiflood', category: 'protection', target: 'group', roles: ['admin', 'owner'], description: 'Rileva raffiche anomale per utente', icon: '🌊', permissions: { roles: ['admin', 'owner'] } }, { group: true, before })
