import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { BRIDGE_CONFIG, formatCoins } from '../../lib/uc-engine.js'

const box = (title, rows) => pluginUi.box(`🌍 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function shop(m) {
  return m.reply(box('BridgeLife Shop', BRIDGE_CONFIG.items.map(item => row('🛒', `${item.name} [${item.id}]`, `${item.type} | ${formatCoins(item.price)} UC`))))
}

export default defineBridgeLifePlugin(shop, { name: 'bridgelife-shop', command: ['shop', 'negozio'], category: 'world', description: 'Apre lo shop BridgeLife', icon: '🛒', order: 23 })
