import { definePlugin } from '../../lib/plugin-utils.js'
import { pluginUi } from '../../lib/plugin-font.js'

const linkRegex = /(?:chat\.whatsapp\.com|whatsapp\.com\/channel)\/([0-9A-Za-z]{16,32})|wa\.me\/(\d{8,15})/i
const urlRegex = /(https?:\/\/[^\s]+)/gi

function normalizeInvisible(text = '') {
  return String(text)
    .replace(/[\u200b\u200c\u200d\uFEFF]/g, '')
    .replace(/hxxps?/gi, 'https')
    .replace(/\s*\[\.\]\s*|\s*\(\.\)\s*|\s+dot\s+/gi, '.')
    .replace(/\s*\.\s*/g, '.')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim()
}

function contestoRaid(rawMessage = {}) {
  const message = unwrapMessage(rawMessage)
  const contesti = [message.extendedTextMessage?.contextInfo, message.imageMessage?.contextInfo, message.videoMessage?.contextInfo, message.documentMessage?.contextInfo].filter(Boolean)
  const altriGruppi = contesti.flatMap(c => Array.isArray(c.groupMentions) ? c.groupMentions : [])
    .map(g => g?.groupJid || g?.jid || '').filter(jid => jid && jid.endsWith('@g.us'))
  const invitoNativo = message.groupInviteMessage?.groupJid
  if (typeof invitoNativo === 'string' && invitoNativo.endsWith('@g.us')) altriGruppi.push(invitoNativo)
  const daCanale = contesti.some(c => c.forwardedNewsletterMessageInfo?.newsletterJid || c.forwardedNewsletterMessageInfo?.newsletterName)
  return { altriGruppi, daCanale }
}

function unwrapMessage(message = {}) {
  let current = message
  for (let i = 0; i < 4; i++) {
    const inner = current?.ephemeralMessage?.message || current?.viewOnceMessage?.message || current?.viewOnceMessageV2?.message || current?.viewOnceMessageV2Extension?.message || current?.documentWithCaptionMessage?.message
    if (!inner) break
    current = inner
  }
  return current || {}
}

function extractRealMessageTextAndUrls(rawMessage = {}) {
  const message = unwrapMessage(rawMessage)
  const parts = []
  const pushText = value => {
    if (typeof value !== 'string') return
    const clean = normalizeInvisible(value)
    if (clean) parts.push(clean)
  }
  pushText(message.conversation)
  pushText(message.extendedTextMessage?.text)
  pushText(message.imageMessage?.caption)
  pushText(message.videoMessage?.caption)
  pushText(message.documentMessage?.caption)
  pushText(message.buttonsResponseMessage?.selectedDisplayText)
  pushText(message.listResponseMessage?.title)
  pushText(message.listResponseMessage?.description)
  pushText(message.templateButtonReplyMessage?.selectedDisplayText)
  pushText(message.groupInviteMessage?.inviteCode)
  pushText(message.groupInviteMessage?.caption)
  pushText(message.groupInviteMessage?.groupName)
  pushText(message.extendedTextMessage?.contextInfo?.externalAdReply?.sourceUrl)
  pushText(message.imageMessage?.contextInfo?.externalAdReply?.sourceUrl)
  pushText(message.videoMessage?.contextInfo?.externalAdReply?.sourceUrl)
  pushText(message.documentMessage?.contextInfo?.externalAdReply?.sourceUrl)
  const text = parts.join(' ').trim()
  return { text, urls: [...new Set((text.match(urlRegex) || []).map(url => url.trim()))] }
}

function containsWhatsAppLink(text = '', urls = []) {
  linkRegex.lastIndex = 0
  if (linkRegex.test(text)) return true
  return urls.some(url => {
    linkRegex.lastIndex = 0
    return linkRegex.test(url)
  })
}

function findDetectedWhatsAppLink(text = '', urls = []) {
  const detected = urls.find(url => {
    linkRegex.lastIndex = 0
    return linkRegex.test(url)
  })
  linkRegex.lastIndex = 0
  return detected || text.match(linkRegex)?.[0] || null
}

async function getCurrentGroupLinkSafe(conn, chatId) {
  try {
    const inviteCode = await conn.groupInviteCode(chatId)
    return inviteCode ? `https://chat.whatsapp.com/${inviteCode}` : null
  } catch {
    return null
  }
}

const avvisiNonAdmin = new Map()
const formatBox = (title, lines) => `╭═━ 〖 ${title} 〗═━⪩
${lines.map(line => `│❍ ${line}`).join('\n')}
╰━━━━━━━━━⪩`

function chatOf(m) {
  const chat = global.db.data.chats[m.chat] && typeof global.db.data.chats[m.chat] === 'object' && !Array.isArray(global.db.data.chats[m.chat]) ? global.db.data.chats[m.chat] : (global.db.data.chats[m.chat] = {})
  if (typeof chat.antiLink !== 'boolean') chat.antiLink = true
  return chat
}

async function before(m, { conn, isAdmin, isBotAdmin, isOwner, isROwner, isModerator, setKickReason } = {}) {
  if (!m?.isGroup || m.isAuthenticatedSelf || !m.message || isAdmin || isOwner || isROwner || isModerator || !chatOf(m).antiLink) return false
  const { text, urls } = extractRealMessageTextAndUrls(m.message)
  const { altriGruppi, daCanale } = contestoRaid(m.message)
  const menzioneAltroGruppo = altriGruppi.some(jid => jid !== m.chat)
  if (!containsWhatsAppLink(text, urls) && !menzioneAltroGruppo && !daCanale) return false

  const codici = [...text.matchAll(/(?:chat\.whatsapp\.com|whatsapp\.com\/channel)\/([0-9A-Za-z]{16,32})/gi)].map(match => match[1])
  const soloInvitiGruppo = codici.length && !daCanale && !menzioneAltroGruppo && !/whatsapp\.com\/channel\//i.test(text) && !/wa\.me\//i.test(text)
  if (soloInvitiGruppo) {
    const currentGroupLink = await getCurrentGroupLinkSafe(conn, m.chat)
    const codiceProprio = currentGroupLink?.split('/').pop()
    if (codiceProprio && codici.every(codice => codice === codiceProprio)) return false
  }
  m.commandBlocked = true

  if (!isBotAdmin) {
    if (Date.now() - (avvisiNonAdmin.get(m.chat) || 0) > 60000) {
      avvisiNonAdmin.set(m.chat, Date.now())
      await m.reply(formatBox('𓌹 🚫 𓌺 Antilink', ['Non posso intervenire.', 'Devo essere admin del gruppo.'])).catch(() => {})
    }
    return true
  }

  const senderJid = m.senderPn || m.sender
  const sender = `@${senderJid.split('@')[0]}`
  const detectedUrl = findDetectedWhatsAppLink(text, urls) || (daCanale ? 'inoltro da canale' : menzioneAltroGruppo ? 'menzione di altro gruppo' : 'link WhatsApp rilevato')
  const bot = global.db.data.settings[conn.user?.jid || conn.user?.id] || {}
  setKickReason?.(m.chat, senderJid, {
    type: 'antilink',
    reason: 'Link WhatsApp non consentito',
    details: `Contenuto rilevato: ${String(detectedUrl).slice(0, 500)}`,
    source: 'plugins/funzioni/anti-link.js',
    messageId: m.key.id,
    rawText: text
  }, conn.user?.jid || null)

  await conn.sendMessage(m.chat, { delete: { remoteJid: m.chat, fromMe: false, id: m.key.id, participant: m.key.participant || senderJid } }).catch(() => {})
  if (!bot.restrict) {
    await conn.sendMessage(m.chat, { text: formatBox('𓌹 ⚠️ 𓌺 Antilink', [`Ciao ${sender}`, 'Qui i link WhatsApp non sono ammessi, messaggio eliminato.', 'Restrict non attivo: niente rimozione.']), mentions: [senderJid] }, { quoted: m }).catch(() => {})
    return true
  }
  await conn.sendMessage(m.chat, {
    text: formatBox('𓌹 🚫 𓌺 Antilink', [`Ciao ${sender}`, 'Qui i link WhatsApp non sono ammessi.', 'Procedo con la rimozione.']),
    mentions: [senderJid]
  }, { quoted: m }).catch(() => {})
  await conn.groupParticipantsUpdate(m.chat, [senderJid], 'remove').catch(() => {})
  return true
}

async function toggle(m, extra) {
  if (!extra.isAdmin && !extra.isOwner && !extra.isROwner) return m.reply('➤ solo admin possono modificare antilink')
  const chat = chatOf(m)
  const value = String(extra.text || '').trim().toLowerCase()
  if (!['on', 'off'].includes(value)) return m.reply(pluginUi.box('🔗 Antilink', [pluginUi.row(chat.antiLink ? '✅' : '❌', 'Stato:', chat.antiLink ? 'attivo' : 'disattivo'), pluginUi.row('ℹ️', 'Uso:', '.antilink on|off')]))
  chat.antiLink = value === 'on'
  global.markDbDirty?.()
  return m.reply(pluginUi.box('🔗 Antilink', [pluginUi.row(chat.antiLink ? '✅' : '❌', 'Stato:', chat.antiLink ? 'attivato' : 'disattivato')]))
}

export default definePlugin(toggle, {
  name: 'feature-antilink', command: 'antilink', category: 'protection', target: 'group',
  roles: ['admin', 'owner'], description: 'Blocca link e inviti WhatsApp di altri gruppi e canali', icon: '🔗',
  permissions: { roles: ['admin', 'owner'] }
}, { group: true, before })
