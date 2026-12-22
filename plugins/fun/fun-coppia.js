import { definePlugin } from '../../lib/plugin-utils.js'
import { box } from '../../lib/stile-chatbridge.js'

let toM = (a) => '@' + a.split('@')[0];

function handler(m, { groupMetadata, conn }) {

    let ps = groupMetadata.participants
        .map(v => v.id || v.jid)
        .filter(id => id && id !== (conn.user?.jid || conn.user?.id));

    if (ps.length < 4) {
        return m.reply("𝐏𝐚𝐫𝐭𝐞𝐜𝐢𝐩𝐚𝐧𝐭𝐢 𝐢𝐧𝐬𝐮𝐟𝐟𝐢𝐜𝐢𝐞𝐧𝐭𝐢.");
    }

    let shuffled = ps.sort(() => Math.random() - 0.5);

    let coppia = shuffled.slice(0, 2);
    let geloso = shuffled[2];
    let amante = shuffled[3];

    const message = box('💘', 'Coppia del giorno', [
        `${toM(coppia[0])} e ${toM(coppia[1])} si sono fidanzati! 💍`,
        `${toM(geloso)} è geloso 🫢`,
        `${toM(amante)} è il possibile amante 😏`
    ]);

    conn.sendMessage(m.chat, {
        text: message,
        mentions: [...coppia, geloso, amante]
    }, { quoted: m });

}

export default definePlugin(handler, {
  name: 'fun-coppia',
  command: ['coppia'],
  category: 'fun',
  target: 'group',
  roles: ['user', 'mod', 'admin', 'owner'],
  description: 'Estrae una coppia casuale tra i partecipanti',
  icon: '💘',
  order: 7,
  permissions: { roles: ['user', 'mod', 'admin', 'owner'] }
}, { group: true });