import { pluginUi } from '../../lib/plugin-font.js'
import { definePlugin } from '../../lib/plugin-utils.js'
import { phoneOf, sameUser } from '../../lib/jid-tools.js'

function targetOf(m, text = '') {
  const diretto = m.mentionedJid?.[0] || m.quoted?.senderPn || m.quoted?.sender
  if (diretto) {
    const phone = phoneOf(diretto)
    return phone ? `${phone}@s.whatsapp.net` : diretto
  }
  const digits = String(text).replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15 ? `${digits}@s.whatsapp.net` : null
}

async function banuser(m, extra) {
  const target = targetOf(m, extra.text)
  if (!target || sameUser(target, m.sender)) return m.reply(pluginUi.box('⛔ Ban User', [pluginUi.row('ℹ️', 'Uso:', '.banuser @utente')]))
  const user = global.db.data.users[target] && typeof global.db.data.users[target] === 'object' && !Array.isArray(global.db.data.users[target]) ? global.db.data.users[target] : (global.db.data.users[target] = {})
  user.banned = true
  user.bannedAt = Date.now()
  user.bannedBy = m.sender
  global.markDbDirty?.()
  return m.reply(pluginUi.box('⛔ Utente bloccato', [pluginUi.row('✅', 'Stato:', 'comandi disabilitati'), pluginUi.row('👤', 'Utente:', `@${target.split('@')[0]}`)]))
}

export default definePlugin(banuser, {
  name: 'owner-banuser',
  command: ['banuser'],
  category: 'owner',
  target: 'all',
  owner: true,
  roles: ['owner'],
  description: 'Blocca i comandi a un utente',
  icon: '⛔',
  order: 10,
  permissions: { roles: ['owner'] }
})
