import { pluginUi } from '../../lib/plugin-font.js'
import { definePlugin } from '../../lib/plugin-utils.js'
import { phoneOf } from '../../lib/jid-tools.js'
import { creditCoins, ensureBridgeProfile, formatCoins, parseAmount, setCoins, withEconomyLock } from '../../lib/uc-engine.js'

const box = (title, rows) => pluginUi.box(title, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

const TITOLI = {
  addmoney: '💰 Add Money',
  removemoney: '💸 Remove Money',
  setmoney: '💳 Set Money',
  azzeramoney: '🧹 Azzera Money'
}

function targetOf(m, args, amountIndex) {
  const diretto = m.mentionedJid?.[0] || m.quoted?.senderPn || m.quoted?.sender || m.quoted?.participant
  if (diretto) {
    const phone = phoneOf(diretto)
    return phone ? `${phone}@s.whatsapp.net` : diretto
  }
  const token = args.find((value, index) => index !== amountIndex && /^\d{8,15}$/.test(value))
  return token ? `${token}@s.whatsapp.net` : null
}

function amountOf(args) {
  let index = -1
  for (let i = args.length - 1; i >= 0; i--) {
    if (/^[\d.,]+$/.test(args[i])) { index = i; break }
  }
  if (index < 0) return { index, amount: null }
  if (/^0+$/.test(args[index])) return { index, amount: 0 }
  const amount = parseAmount(args[index])
  return { index, amount: amount > 0 ? amount : null }
}

async function gestioneSoldi(m, extra) {
  const command = String(extra.command || 'addmoney').toLowerCase()
  const titolo = TITOLI[command] || TITOLI.addmoney
  const args = Array.isArray(extra.args) ? extra.args : []
  const { index, amount } = amountOf(args)
  const target = targetOf(m, args, index)
  const uso = command === 'azzeramoney' ? `.${command} @utente` : `.${command} @utente <quantita>`
  if (!target) return m.reply(box(titolo, [row('ℹ️', 'Uso:', uso)]))
  if (command !== 'azzeramoney' && (amount == null || (command !== 'setmoney' && amount === 0))) {
    return m.reply(box(titolo, [row('ℹ️', 'Uso:', uso), row('💠', 'Valuta:', 'UC BridgeLife, massimo 1.000.000.000 per operazione')]))
  }
  return withEconomyLock(() => {
    const prima = ensureBridgeProfile(target).coins
    let variazione = 0
    if (command === 'addmoney') {
      creditCoins(target, amount, 'Add Money owner', { by: m.sender })
      variazione = amount
    } else if (command === 'removemoney') {
      variazione = -Math.min(amount, prima)
      if (variazione < 0) setCoins(target, prima + variazione, 'Remove Money owner', { by: m.sender })
    } else if (command === 'setmoney') {
      setCoins(target, amount, 'Set Money owner', { by: m.sender })
      variazione = amount - prima
    } else {
      setCoins(target, 0, 'Azzera Money owner', { by: m.sender })
      variazione = -prima
    }
    const profile = ensureBridgeProfile(target)
    const segno = variazione < 0 ? '-' : '+'
    return m.reply(box(titolo, [
      row('👤', 'Utente:', `@${target.split('@')[0]}`),
      row('💠', 'Variazione:', `${segno}${formatCoins(Math.abs(variazione))} UC`),
      row('💳', 'Portafoglio:', `${formatCoins(profile.coins)} UC`),
      row('🏦', 'Banca:', `${formatCoins(profile.bank)} UC`)
    ]), null, { mentions: [target] })
  })
}

export default definePlugin(gestioneSoldi, {
  name: 'owner-gestione-soldi',
  command: ['addmoney', 'removemoney', 'setmoney', 'azzeramoney'],
  category: 'owner',
  target: 'all',
  owner: true,
  roles: ['owner'],
  description: 'Gestisce gli UC BridgeLife di un utente',
  icon: '💰',
  order: 21,
  permissions: { roles: ['owner'] }
})
