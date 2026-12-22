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

async function unbanuser(m, extra) {
  const target = targetOf(m, extra.text)
  if (!target) return m.reply(pluginUi.box('✅ Unban User', [pluginUi.row('ℹ️', 'Uso:', '.unbanuser @utente')]))
  for (const key of Object.keys(global.db.data.users)) {
    if (sameUser(key, target) && global.db.data.users[key] && typeof global.db.data.users[key] === 'object') global.db.data.users[key].banned = false
  }
  const user = global.db.data.users[target] && typeof global.db.data.users[target] === 'object' && !Array.isArray(global.db.data.users[target]) ? global.db.data.users[target] : (global.db.data.users[target] = {})
  user.banned = false
  user.bannedAt = 0
  user.bannedBy = null
  global.markDbDirty?.()
  return m.reply(pluginUi.box('✅ Utente sbloccato', [pluginUi.row('✅', 'Stato:', 'comandi riabilitati'), pluginUi.row('👤', 'Utente:', `@${target.split('@')[0]}`)]))
}

export default definePlugin(unbanuser, {
  name: 'owner-unbanuser',
  command: ['unbanuser'],
  category: 'owner',
  target: 'all',
  owner: true,
  roles: ['owner'],
  description: 'Riabilita i comandi a un utente',
  icon: '✅',
  order: 11,
  permissions: { roles: ['owner'] }
})
