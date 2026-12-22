import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { BRIDGE_CONFIG } from '../../lib/uc-engine.js'

const box = (title, rows) => pluginUi.box(`🌍 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function world(m) {
  return m.reply(box('BridgeLife World', [row('🏙️', 'Zone:', `${BRIDGE_CONFIG.zones.length} disponibili`), row('🏠', 'Proprieta:', `${BRIDGE_CONFIG.houses.length} modelli`), row('🚗', 'Veicoli:', `${BRIDGE_CONFIG.cars.length} categorie`), row('🛒', 'Marketplace:', `${BRIDGE_CONFIG.items.length} oggetti`), row('🎉', 'Eventi:', 'configurabili dagli amministratori'), row('🕵️', 'Missioni:', `${BRIDGE_CONFIG.missions.length} percorsi attivi`)]))
}

export default defineBridgeLifePlugin(world, { name: 'bridgelife-world', command: ['world', 'mondo'], category: 'world', description: 'Mostra il mondo virtuale BridgeLife', icon: '🌍', order: 10 })
