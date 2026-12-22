import { pluginUi } from '../../lib/plugin-font.js'
import { definePlugin } from '../../lib/plugin-utils.js'

const API_BASE = 'https://baron0.com/api/v2'
const API_KEY = process.env.CHECKBAN_API_KEY || ''

async function checkBan(phone) {
  const url = `${API_BASE}/check`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      phone: phone,
      number: phone
    })
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(json.message || json.error || ('http ' + res.status))
  }
  return json.data || json.result || json
}

function fmtDate(v) {
  if (!v || v === '-') return '-'
  const d = new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : v)
  if (isNaN(d)) return String(v)
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)} - ${p(d.getHours())}:${p(d.getMinutes())}`
}

async function checkbanHandler(m, extra) {
  const { text, usedPrefix, command } = extra
  let jid = m.quoted?.sender || m.mentionedJid?.[0] || null
  if (!jid && text) {
    const num = text.replace(/[^0-9]/g, '')
    if (num.length >= 8 && num.length <= 15) jid = num + '@s.whatsapp.net'
  }
  if (!jid) {
    return m.reply(pluginUi.box('🔍 Check Ban', [
      pluginUi.row('❌', 'Errore:', 'inserisci o quota un numero valido'),
      pluginUi.row('ℹ️', 'Uso:', `${usedPrefix + command} <numero>`)
    ]))
  }
  const phone = jid.split('@')[0]
  try {
    await m.react('🔍')
    const d = await checkBan(phone)
    const rows = []
    rows.push(pluginUi.row('📱', 'Phone:', d.phone || d.number || phone))
    for (const [key, value] of Object.entries(d || {})) {
      if (key === 'phone' || key === 'number') continue
      let displayValue = value
      if (key.includes('date') || key.includes('time') || key.includes('at')) {
        displayValue = fmtDate(value)
      } else if (typeof value === 'boolean') {
        displayValue = value ? 'yes' : 'no'
      }
      const cleanKey = key.replace(/_/g, ' ')
      rows.push(pluginUi.row('🔹', `${cleanKey}:`, String(displayValue ?? '-')))
    }
    await m.react('✅')
    const textMsg = [
      pluginUi.header('🛡️ CHECK BAN RESULT'),
      pluginUi.sectionBox('Dettagli Verifica', rows),
      pluginUi.footer()
    ].join('\n\n')
    return m.reply(textMsg)
  } catch (e) {
    await m.react('❌')
    return m.reply(pluginUi.box('🔍 Check Ban', [
      pluginUi.row('❌', 'Errore:', e.message || e)
    ]))
  }
}

export default definePlugin(checkbanHandler, {
  name: 'owner-checkban',
  command: ['checkban', 'verifica', 'scan'],
  category: 'owner',
  target: 'all',
  owner: true,
  roles: ['owner'],
  description: 'Verifica lo stato di ban di un numero tramite API',
  icon: '🔍',
  order: 16,
  permissions: { roles: ['owner'] }
})