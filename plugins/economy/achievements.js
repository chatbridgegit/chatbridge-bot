import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { BRIDGE_CONFIG, achievementComplete, ensureBridgeProfile, formatCoins } from '../../lib/uc-engine.js'

const box = (title, rows) => pluginUi.box(`💠 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function achievements(m) {
  const profile = ensureBridgeProfile(m.sender)
  return m.reply(box('Achievement', BRIDGE_CONFIG.achievements.map(item => row(profile.achievements.includes(item.id) ? '🏆' : achievementComplete(profile, item) ? '✅' : '▫️', `${item.name} [${item.id}]`, `${item.description} | ${formatCoins(item.reward)} UC`))))
}

export default defineBridgeLifePlugin(achievements, { name: 'bridgelife-achievements', command: ['achievements', 'obiettivi'], category: 'economy', description: 'Mostra gli achievement disponibili', icon: '🏆', order: 42 })
