import { definePlugin, getGroupMetadata } from '../../lib/plugin-utils.js'
import { pluginUi } from '../../lib/plugin-font.js'
import { adminTargetError, getGroupTarget, groupState, participantPhoneJids, protectedTargetError, recordAction } from '../../lib/group-moderation.js'
import { markDatabaseDirty } from '../../lib/group-state.js'
import { box, footerChatBridge, titolo } from '../../lib/stile-chatbridge.js'

async function mod(m, extra) {
  const command = String(extra.command || '').replace(/^[^a-z]+/i, '').toLowerCase()
  const chat = groupState(m.chat)
  if (!chat) return m.reply(pluginUi.box('🛡️ Warn Mod', [pluginUi.row('⚠️', 'Stato:', 'database gruppo non pronto')]))
  if (!chat.warnMod || typeof chat.warnMod !== 'object' || Array.isArray(chat.warnMod)) chat.warnMod = {}
  if (!chat.warnModPending || typeof chat.warnModPending !== 'object' || Array.isArray(chat.warnModPending)) chat.warnModPending = {}
  if (command === 'warnlistmod') {
    const righe = Object.entries(chat.warnMod).map(([jid, v]) => [jid, Number(v) || 0]).filter(([, v]) => v > 0)
    if (!righe.length) return m.reply(pluginUi.box('🛡️ Warn Mod', [pluginUi.row('ℹ️', 'Stato:', 'nessun warn mod')]))
    return extra.conn.sendMessage(m.chat, {
      text: box('🛡️', 'Warn Mod', righe.map(([jid, v]) => `@${jid.split('@')[0]} · ${v}/3`)),
      mentions: righe.map(([jid]) => jid)
    }, { quoted: m })
  }
  if (command === 'approvarimozione' || command === 'rifiutarimozione') {
    if (!extra.isAdmin && !extra.isOwner && !extra.isROwner) return m.reply('➤ solo admin possono approvare o rifiutare')
    const metadata0 = await getGroupMetadata(this, m.chat, extra.groupMetadata)
    const target0 = await getGroupTarget(this, m, metadata0.participants, extra.text).catch(() => null)
    const grezzo = String(extra.text || '').trim().split(/\s+/)[0] || ''
    const cifre = grezzo.replace(/\D/g, '')
    const jid = target0?.phoneJid || (grezzo.endsWith('@s.whatsapp.net') ? grezzo : cifre ? `${cifre}@s.whatsapp.net` : grezzo)
    const pendente = jid ? chat.warnModPending[jid] : null
    if (!pendente) return m.reply('➤ nessuna richiesta di rimozione in attesa per questo utente')
    if (Date.now() - Number(pendente.at || 0) > 24 * 60 * 60 * 1000) {
      delete chat.warnModPending[jid]
      chat.warnMod[jid] = Math.min(2, Number(chat.warnMod[jid]) || 0)
      markDatabaseDirty()
      return m.reply('➤ richiesta scaduta dopo 24 ore: warn mod scalati a 2/3')
    }
    if (command === 'rifiutarimozione') {
      delete chat.warnModPending[jid]
      chat.warnMod[jid] = Math.max(0, (Number(chat.warnMod[jid]) || 0) - 1)
      recordAction(chat, m.senderPn || m.sender, 'rifiutarimozione')
      markDatabaseDirty()
      return extra.conn.sendMessage(m.chat, { text: `➤ rimozione rifiutata per @${jid.split('@')[0]}\n➤ warn mod ora ${chat.warnMod[jid]}/3`, mentions: [jid] }, { quoted: m })
    }
    if (!extra.isBotAdmin) return m.reply('➤ devo essere admin per rimuovere')
    const metadata = await getGroupMetadata(this, m.chat, extra.groupMetadata)
    const target = await getGroupTarget(this, m, metadata.participants, '@' + jid.split('@')[0])
    const error = protectedTargetError(m, target, 'Warn Mod')
    if (error) return error
    if (target.isAdmin) return adminTargetError(m, 'Warn Mod')
    try {
      extra.setKickReason?.(m.chat, jid, { type: 'warnmod', reason: '3 warn mod approvati da admin', source: 'group-mod', messageId: m.id }, m.sender)
      await extra.conn.groupParticipantsUpdate(m.chat, [jid], 'remove')
      delete chat.warnModPending[jid]
      delete chat.warnMod[jid]
      recordAction(chat, m.senderPn || m.sender, 'approvarimozione')
      markDatabaseDirty()
      return extra.conn.sendMessage(m.chat, { text: `➤ @${jid.split('@')[0]} rimosso dopo approvazione admin\n➤ warn mod azzerati`, mentions: [jid] }, { quoted: m })
    } catch {
      return m.reply('➤ rimozione non riuscita: la richiesta resta in attesa, riprova')
    }
  }
  if (command === 'totag') {
    const metadata = await getGroupMetadata(this, m.chat, extra.groupMetadata)
    const botNumero = String(extra.conn?.user?.id || extra.conn?.user?.jid || '').split('@')[0].split(':')[0]
    const users = [...new Set((await participantPhoneJids(extra.conn, metadata.participants || [])).map(v => v.jid).filter(jid => String(jid).split('@')[0].split(':')[0] !== botNumero))]
    const testo = String(extra.text || '').trim() || titolo('🛡️', 'ChatBridge')
    return extra.conn.sendMessage(m.chat, { text: testo, mentions: users, contextInfo: { mentionedJid: users } })
  }
  const metadata = await getGroupMetadata(this, m.chat, extra.groupMetadata)
  const target = await getGroupTarget(this, m, metadata.participants, extra.text)
  const error = protectedTargetError(m, target, 'Warn Mod')
  if (error) return error
  if (target.isAdmin) return adminTargetError(m, 'Warn Mod')
  const jid = target.phoneJid || target.jid
  if (command === 'warnmod') {
    if (chat.warnModPending[jid] && Date.now() - Number(chat.warnModPending[jid].at || 0) > 24 * 60 * 60 * 1000) {
      delete chat.warnModPending[jid]
      chat.warnMod[jid] = Math.min(2, Number(chat.warnMod[jid]) || 0)
    }
    if (chat.warnModPending[jid]) return m.reply('➤ richiesta di rimozione già in attesa di approvazione admin')
    chat.warnMod[jid] = Math.min(3, (Number(chat.warnMod[jid]) || 0) + 1)
    recordAction(chat, m.senderPn || m.sender, 'warnmod')
    const count = chat.warnMod[jid]
    if (count >= 3) {
      chat.warnModPending[jid] = { at: Date.now(), by: m.senderPn || m.sender }
      markDatabaseDirty()
      const p = extra.usedPrefix || '.'
      return extra.conn.sendMessage(m.chat, {
        text: box('🛡️', 'Richiesta Rimozione', [`@${jid.split('@')[0]} ha 3/3 warn mod`, 'serve approvazione admin']),
        mentions: [jid],
        footer: footerChatBridge(),
        buttons: [
          { buttonId: `${p}approvarimozione ${jid}`, buttonText: { displayText: '𝐀𝐩𝐩𝐫𝐨𝐯𝐚' }, type: 1 },
          { buttonId: `${p}rifiutarimozione ${jid}`, buttonText: { displayText: '𝐑𝐢𝐟𝐢𝐮𝐭𝐚' }, type: 1 }
        ],
        bottoniVeri: true,
        headerType: 1
      }, { quoted: m })
    }
    return m.reply(pluginUi.box('🛡️ Warn Mod', [pluginUi.row('⚠️', 'Conteggio:', `${count}/3`), pluginUi.row('👤', 'Utente:', target.description.label)]))
  }
  if (command !== 'unwarnmod') return m.reply('➤ comando non riconosciuto')
  delete chat.warnModPending[jid]
  chat.warnMod[jid] = Math.max(0, (Number(chat.warnMod[jid]) || 0) - 1)
  markDatabaseDirty()
  recordAction(chat, m.senderPn || m.sender, 'unwarnmod')
  return m.reply(pluginUi.box('🛡️ Warn Mod', [pluginUi.row('✅', 'Conteggio:', `${chat.warnMod[jid]}/3`), pluginUi.row('👤', 'Utente:', target.description.label)]))
}

export default definePlugin(mod, {
  name: 'group-mod-tools',
  command: ['warnmod', 'unwarnmod', 'warnlistmod', 'totag', 'approvarimozione', 'rifiutarimozione'],
  category: 'group',
  target: 'group',
  roles: ['mod', 'admin', 'owner'],
  description: 'Warn moderatori e hidetag mod',
  icon: '🛡️',
  order: 66,
  permissions: { roles: ['mod', 'admin', 'owner'] }
}, { group: true })
