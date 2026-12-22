import { definePlugin, formatRuntime } from '../../lib/plugin-utils.js'
import { box, conStileChatBridge } from '../../lib/stile-chatbridge.js'
import { totalmem, freemem } from 'os'
async function ping(m, { conn }) {
  const rawTs = Number(m.messageTimestamp || 0)
  const ts = rawTs > 100000000000 ? rawTs : rawTs * 1000
  const diff = ts ? Date.now() - ts : 0
  const latency = diff > 0 && diff < 30000 ? Math.max(1, diff) : 1
  const ram = `${((totalmem() - freemem()) / 1048576).toFixed(0)} MB / ${(totalmem() / 1048576).toFixed(0)} MB`
  const text = box('⚡', 'Ping ChatBridge', [
    `𝐍𝐨𝐦𝐞: 𝐂𝐡𝐚𝐭𝐁𝐫𝐢𝐝𝐠𝐞 𝐁𝐨𝐭`,
    `𝐏𝐢𝐧𝐠: ${latency} ms`,
    `𝐔𝐩𝐭𝐢𝐦𝐞: ${formatRuntime()}`,
    `𝐑𝐀𝐌: ${ram}`,
    `𝐒𝐭𝐚𝐭𝐨: online`,
    `https://chatbridge.it`
  ])
  const payload = await conStileChatBridge(conn, { text }, { titoloAd: 'ChatBridge', descrizione: 'chatbridge.it' })
  try { return await conn.sendMessage(m.chat, payload, { quoted: m }) } catch { return conn.sendMessage(m.chat, { text, senzaStile: true }, { quoted: m }) }
}
export default definePlugin(ping, {
  name: 'info-ping',
  command: ['ping', 'speed', 'velocità'],
  customPrefix: /^\./,
  category: 'info',
  target: 'all',
  roles: ['user', 'mod', 'admin', 'owner'],
  description: 'Latenza reale e stato ChatBridge',
  icon: '⚡',
  order: 1,
  permissions: { roles: ['user', 'mod', 'admin', 'owner'] }
})
