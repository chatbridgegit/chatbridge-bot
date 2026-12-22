import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { BRIDGE_CONFIG, cooldownRemaining, creditCoins, ensureBridgeProfile, formatCoins, formatDuration, setCooldown, withEconomyLock } from '../../lib/uc-engine.js'

const box = (title, rows) => pluginUi.box(`💠 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function checkin(m) {
  return withEconomyLock(() => {
    const profile = ensureBridgeProfile(m.sender)
    const wait = cooldownRemaining(profile, 'checkin', BRIDGE_CONFIG.cooldowns.checkin)
    if (wait) return m.reply(box('Presenza', [row('⏳', 'Riprova tra:', formatDuration(wait))]))
    setCooldown(profile, 'checkin')
    creditCoins(m.sender, BRIDGE_CONFIG.rewards.checkin, 'Presenza giornaliera')
    return m.reply(box('Presenza registrata', [row('✅', 'Premio:', `+${formatCoins(BRIDGE_CONFIG.rewards.checkin)} UC`), row('💳', 'Saldo:', `${formatCoins(profile.coins)} UC`)]))
  })
}

export default defineBridgeLifePlugin(checkin, { name: 'bridgelife-checkin', command: ['checkin', 'presenza'], category: 'economy', description: 'Registra la presenza giornaliera', icon: '✅', order: 25 })
