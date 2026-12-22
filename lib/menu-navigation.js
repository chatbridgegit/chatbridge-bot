import fs from 'fs'
import { conStileChatBridge, footerChatBridge, stileTesto } from './stile-chatbridge.js'
const menuButtons = [
  ['🏠 Principale', '.menu-principale'],
  ['🎉 Divertimento', '.menu-divertimento'],
  ['🛠️ Tools', '.menu-tools'],
  ['🛡️ Protezioni', '.menuprotezioni'],
  ['💠 Economia', '.menu-economia'],
  ['🛡️ Admin/Mod', '.menu-adminmod', 'admin'],
  ['👑 Owner', '.menuowner', 'owner']
]
let immagineMenu
let immagineMenuProvata = false
export function getMenuImage() {
  if (!immagineMenuProvata) {
    immagineMenuProvata = true
    try { immagineMenu = fs.readFileSync(new URL('../media/principale.jpeg', import.meta.url)) } catch {}
  }
  return immagineMenu
}
export function getMenuButtons(current, extra = {}) {
  const normalize = command => String(command).toLowerCase().replace(/^\./, '').replace(/-/g, '')
  const currentCommand = normalize(current)
  const canSeeAdminMenu = extra.isAdmin || extra.isModerator || extra.isOwner || extra.isROwner || extra.isMods
  const canSeeOwnerMenu = extra.isOwner || extra.isROwner
  return menuButtons
    .filter(([, command]) => normalize(command) !== currentCommand)
    .filter(([, , role]) => role !== 'admin' || canSeeAdminMenu)
    .filter(([, , role]) => role !== 'owner' || canSeeOwnerMenu)
    .map(([label, command]) => [stileTesto(label), command])
}
export async function sendMenuMessage(conn, m, text, { image = getMenuImage(), footer = footerChatBridge(), buttons = [] } = {}) {
  const message = buttons.length > 3
    ? {
        text,
        footer,
        title: 'ChatBridge',
        buttonText: '✦ Menu',
        sections: [{ title: '⋆ 𝐌𝐄𝐍𝐔 ⋆', rows: buttons.map(([label, id]) => ({ title: label, rowId: id, description: id })) }]
      }
    : {
        ...(image ? { image: Buffer.isBuffer(image) ? image : { url: image }, caption: text, headerType: 2 } : { text, headerType: 1 }),
        footer,
        bottoniVeri: true,
        buttons: buttons.map(([label, id]) => ({
          buttonId: id,
          buttonText: { displayText: label },
          type: 1
        }))
      }
  try {
    return await conn.sendMessage(m.chat, await conStileChatBridge(conn, message), { quoted: m })
  } catch {
    return conn.sendMessage(m.chat, { text: text + '\n\n' + footer, senzaStile: true }, { quoted: m })
  }
}
