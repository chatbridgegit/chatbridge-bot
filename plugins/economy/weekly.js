import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { BRIDGE_CONFIG, cooldownRemaining, creditCoins, ensureBridgeProfile, formatCoins, formatDuration, setCooldown, withEconomyLock } from '../../lib/uc-engine.js'

const box = (title, rows) => pluginUi.box(`💠 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function weekly(m) {
  return withEconomyLock(() => {
    const profile = ensureBridgeProfile(m.sender)
    const wait = cooldownRemaining(profile, 'weekly', BRIDGE_CONFIG.cooldowns.weekly)
    if (wait) return m.reply(box('Weekly', [row('⏳', 'Riprova tra:', formatDuration(wait))]))
    setCooldown(profile, 'weekly')
    creditCoins(m.sender, BRIDGE_CONFIG.rewards.weekly, 'Weekly BridgeLife')
    return m.reply(box('Weekly riscattato', [row('💠', 'Ricompensa:', `+${formatCoins(BRIDGE_CONFIG.rewards.weekly)} UC`), row('💳', 'Saldo:', `${formatCoins(profile.coins)} UC`)]))
  })
}

export default defineBridgeLifePlugin(weekly, { name: 'bridgelife-weekly', command: ['weekly', 'settimanale'], category: 'economy', description: 'Ricompensa settimanale', icon: '🗓️', order: 21 })
