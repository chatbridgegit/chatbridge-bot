
let handler = async (m, { conn, participants }) => {
    if (m.isAuthenticatedSelf) return;

    let chat = global.db.data.chats[m.chat] || {};
    if (chat.antisbura) return;

    let sender = m.senderPn || m.sender;
    let groupMembers = participants.map(p => p.phoneNumber || p.id).filter(id => id && id !== sender && id !== (m.senderPn || '') && id !== conn.user.jid && !String(id).endsWith('@lid'));

    if (groupMembers.length === 0) {
        return m.reply("Non ci sono abbastanza membri nel gruppo per eseguire questo comando!");
    }

    let randomUser = groupMembers[Math.floor(Math.random() * groupMembers.length)];

    let message = `> 𝐌𝐨𝐦𝐞𝐧𝐭𝐨 𝐬𝐛𝐨𝐫𝐫𝐚𝐭𝐚 𝐝𝐢 @${sender.split('@')[0]} 😏 \n @${sender.split('@')[0]} 𝐬𝐭𝐚 𝐬𝐛𝐨𝐫𝐫𝐚𝐧𝐝𝐨 𝐧𝐞𝐥𝐥𝐚 𝐛𝐨𝐜𝐜𝐚 𝐝𝐢  @${randomUser.split('@')[0]}  💦 \n`;

    const buttons = [
        { buttonId: '.sborr', buttonText: { displayText: '𝐒𝐛𝐨𝐫𝐫𝐚 𝐝𝐢 𝐧𝐮𝐨𝐯𝐨 😏' }, type: 1 }
    ];

    await conn.sendMessage(m.chat, {
        text: message,
        mentions: [sender, randomUser],
        buttons: buttons,
        headerType: 1
    }, { quoted: m });
}

handler.customPrefix = /^[.!#]?/;
handler.command = /^(sborr|sburr)\w*$/i;
handler.group = true;
handler.fail = null
export default handler;
