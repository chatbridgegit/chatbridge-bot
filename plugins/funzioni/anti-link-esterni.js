import { definePlugin } from '../../lib/plugin-utils.js'
import { pluginUi } from '../../lib/plugin-font.js'

const pattern = /(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9-]+\.(?:com|net|org|it|io|gg|me|tv|xyz|top|site|online|link|click|info|biz|eu|co|app|dev|live|stream|shop|store|club|fun|pro|cc|ru|su|tk|ml|ga|cf|gq|pw|ws|mobi|name|tel|asia|jobs|travel|museum|int|gov|edu|mil|arpa|onion)\b(?:\/[^\s]*)?/gi
const consentiti = /(?:^|\.)(?:chatbridge\.it|whatsapp\.com|wa\.me)$/i
const avvisi = new Map()

function testoDi(m) {
  const grezzo = m.message?.ephemeralMessage?.message || m.message?.viewOnceMessage?.message || m.message?.viewOnceMessageV2?.message || m.message?.documentWithCaptionMessage?.message || m.message || {}
  return [m.text, grezzo.conversation, grezzo.extendedTextMessage?.text, grezzo.imageMessage?.caption, grezzo.videoMessage?.caption, grezzo.documentMessage?.caption]
    .filter(valore => typeof valore === 'string').join(' ')
    .replace(/[\u200b\u200c\u200d\uFEFF]/g, '')
    .replace(/hxxps?/gi, 'https')
    .replace(/\s*\[\.\]\s*|\s*\(\.\)\s*|\s+dot\s+/gi, '.')
}

function hostDi(trovato) {
  try {
    return new URL(/^https?:\/\//i.test(trovato) ? trovato : `https://${trovato}`).hostname.toLowerCase()
  } catch {
    return ''
  }
}

function chatDi(m) {
  const chat = global.db.data.chats[m.chat] && typeof global.db.data.chats[m.chat] === 'object' && !Array.isArray(global.db.data.chats[m.chat]) ? global.db.data.chats[m.chat] : (global.db.data.chats[m.chat] = {})
  if (typeof chat.antiLinkEsterni !== 'boolean') chat.antiLinkEsterni = false
  return chat
}

const box = righe => pluginUi.box('🌐 AntiLink Esterni', righe.map(riga => pluginUi.rawRow('🌐', riga)))

async function before(m, { conn, isAdmin, isBotAdmin, isOwner, isROwner, isModerator } = {}) {
  if (!m?.isGroup || m.isAuthenticatedSelf || isAdmin || isOwner || isROwner || isModerator || !isBotAdmin || !chatDi(m).antiLinkEsterni) return false
  const trovato = [...testoDi(m).matchAll(pattern)].map(match => match[0]).find(valore => !consentiti.test(hostDi(valore)))
  if (!trovato) return false
  m.commandBlocked = true
  await conn.sendMessage(m.chat, { delete: { remoteJid: m.chat, fromMe: !!m.key.fromMe, id: m.key.id, participant: m.key.participant || m.senderPn || m.sender } }).catch(() => {})
  const chiave = `${m.chat}|${m.senderPn || m.sender}`
  if (Date.now() - (avvisi.get(chiave) || 0) > 60000) {
    avvisi.set(chiave, Date.now())
    if (avvisi.size > 1000) for (const [k, t] of avvisi) if (Date.now() - t > 60000) avvisi.delete(k)
    const sender = m.senderPn || m.sender
    await conn.sendMessage(m.chat, { text: box([`@${sender.split('@')[0]} qui i link esterni non sono ammessi`, 'messaggio eliminato, nessuna rimozione']), mentions: [sender] }).catch(() => {})
  }
  return true
}

async function toggle(m, extra) {
  if (!extra.isAdmin && !extra.isOwner && !extra.isROwner) return m.reply('➤ solo admin possono modificare antilinkesterni')
  const chat = chatDi(m)
  const valore = String(extra.text || '').trim().toLowerCase()
  if (['on', 'off'].includes(valore)) {
    chat.antiLinkEsterni = valore === 'on'
    global.markDbDirty?.()
  }
  return m.reply(box([chat.antiLinkEsterni ? 'attivo' : 'disattivo', 'uso .antilinkesterni on oppure off', 'elimina solo il messaggio, non rimuove nessuno']))
}

export default definePlugin(toggle, {
  name: 'feature-antilinkesterni', command: ['antilinkesterni', 'antilinkesterno'], category: 'protection', target: 'group',
  roles: ['admin', 'owner'], description: 'Elimina link a siti esterni, senza rimozione', icon: '🌐', permissions: { roles: ['admin', 'owner'] }
}, { group: true, before })
