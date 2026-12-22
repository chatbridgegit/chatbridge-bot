import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { BRIDGE_CONFIG, formatCoins } from '../../lib/uc-engine.js'

const box = (title, rows) => pluginUi.box(`💠 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function calendar(m) {
  return m.reply(box('Calendario ricompense', [row('📅', 'Daily:', `${formatCoins(BRIDGE_CONFIG.rewards.daily)} UC + serie`), row('🗓️', 'Weekly:', `${formatCoins(BRIDGE_CONFIG.rewards.weekly)} UC`), row('🌙', 'Monthly:', `${formatCoins(BRIDGE_CONFIG.rewards.monthly)} UC`), row('🎁', 'Bonus:', `${formatCoins(BRIDGE_CONFIG.rewards.bonusMin)}-${formatCoins(BRIDGE_CONFIG.rewards.bonusMax)} UC`), row('✅', 'Check-in:', `${formatCoins(BRIDGE_CONFIG.rewards.checkin)} UC`)]))
}

export default defineBridgeLifePlugin(calendar, { name: 'bridgelife-calendar', command: ['calendar', 'calendario'], category: 'economy', description: 'Mostra il calendario premi', icon: '🗓️', order: 26 })
