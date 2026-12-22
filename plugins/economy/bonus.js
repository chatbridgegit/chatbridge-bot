import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { BRIDGE_CONFIG, cooldownRemaining, creditCoins, ensureBridgeProfile, formatCoins, formatDuration, setCooldown, withEconomyLock } from '../../lib/uc-engine.js'

const box = (title, rows) => pluginUi.box(`💠 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function bonus(m) {
  return withEconomyLock(() => {
    const profile = ensureBridgeProfile(m.sender)
    const wait = cooldownRemaining(profile, 'bonus', BRIDGE_CONFIG.cooldowns.bonus)
    if (wait) return m.reply(box('Bonus', [row('⏳', 'Riprova tra:', formatDuration(wait))]))
    setCooldown(profile, 'bonus')
    const amount = Math.floor(Math.random() * (BRIDGE_CONFIG.rewards.bonusMax - BRIDGE_CONFIG.rewards.bonusMin + 1)) + BRIDGE_CONFIG.rewards.bonusMin
    creditCoins(m.sender, amount, 'Bonus BridgeLife')
    return m.reply(box('Bonus riscattato', [row('🎁', 'Ricompensa:', `+${formatCoins(amount)} UC`), row('💳', 'Saldo:', `${formatCoins(profile.coins)} UC`)]))
  })
}

export default defineBridgeLifePlugin(bonus, { name: 'bridgelife-bonus', command: ['bonus'], category: 'economy', description: 'Bonus UC periodico', icon: '🎁', order: 24 })
