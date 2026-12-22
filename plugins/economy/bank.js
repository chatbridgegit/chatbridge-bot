import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { collectPassiveIncome, ensureBridgeProfile, formatCoins, netWorth } from '../../lib/uc-engine.js'

const box = (title, rows) => pluginUi.box(`💠 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function bank(m) {
  collectPassiveIncome(m.sender)
  const profile = ensureBridgeProfile(m.sender)
  return m.reply(box('Banca BridgeLife', [row('🏦', 'Saldo bancario:', `${formatCoins(profile.bank)} UC`), row('💳', 'Portafoglio:', `${formatCoins(profile.coins)} UC`), row('💰', 'Patrimonio:', `${formatCoins(netWorth(profile))} UC`), row('🔐', 'Sicurezza:', 'ledger UC attivo')]))
}

export default defineBridgeLifePlugin(bank, { name: 'bridgelife-bank', command: ['bank', 'banca'], category: 'economy', description: 'Mostra banca e patrimonio', icon: '🏦', order: 11 })
