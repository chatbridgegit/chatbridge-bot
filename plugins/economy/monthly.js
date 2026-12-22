import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { BRIDGE_CONFIG, cooldownRemaining, creditCoins, ensureBridgeProfile, formatCoins, formatDuration, setCooldown, withEconomyLock } from '../../lib/uc-engine.js'

const box = (title, rows) => pluginUi.box(`💠 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function monthly(m) {
  return withEconomyLock(() => {
    const profile = ensureBridgeProfile(m.sender)
    const wait = cooldownRemaining(profile, 'monthly', BRIDGE_CONFIG.cooldowns.monthly)
    if (wait) return m.reply(box('Monthly', [row('⏳', 'Riprova tra:', formatDuration(wait))]))
    setCooldown(profile, 'monthly')
    creditCoins(m.sender, BRIDGE_CONFIG.rewards.monthly, 'Monthly BridgeLife')
    return m.reply(box('Monthly riscattato', [row('💠', 'Ricompensa:', `+${formatCoins(BRIDGE_CONFIG.rewards.monthly)} UC`), row('💳', 'Saldo:', `${formatCoins(profile.coins)} UC`)]))
  })
}

export default defineBridgeLifePlugin(monthly, { name: 'bridgelife-monthly', command: ['monthly', 'mensile'], category: 'economy', description: 'Ricompensa mensile', icon: '🌙', order: 22 })
