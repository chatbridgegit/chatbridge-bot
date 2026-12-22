import { pluginUi } from '../../lib/plugin-font.js'
import { defineBridgeLifePlugin } from '../../lib/plugin-command.js'
import { BRIDGE_CONFIG } from '../../lib/uc-engine.js'

const box = (title, rows) => pluginUi.box(`🌍 ${title}`, rows)
const row = (icon, label, value) => pluginUi.row(icon, label, value == null ? '' : String(value))

async function locations(m) {
  return m.reply(box('Zone BridgeLife', BRIDGE_CONFIG.zones.map(zone => row('📍', zone.name, zone.description))))
}

export default defineBridgeLifePlugin(locations, { name: 'bridgelife-locations', command: ['locations', 'zone'], category: 'world', description: 'Mostra tutte le zone disponibili', icon: '🗺️', order: 11 })
