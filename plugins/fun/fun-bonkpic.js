import Jimp from 'jimp'; const jimp = { read: p => Jimp.read(p), MIME_PNG: 'image/png' };
import { fileURLToPath } from 'url';
import { definePlugin } from '../../lib/plugin-utils.js';

let handler = async (m, { conn }) => {
  const imagePath = fileURLToPath(new URL('../../media/image/bonk.png', import.meta.url));
  let img = await jimp.read(imagePath);
  let targetImage;

  if (m.quoted && m.quoted.mtype === 'imageMessage') {
    let media = await m.quoted.download();
    targetImage = await jimp.read(media);
  } else {
    let who = m.mentionedJid?.[0] || m.sender;
    let avatarUrl = await conn.profilePictureUrl(who, 'image').catch(() => imagePath);
    targetImage = await jimp.read(avatarUrl);
  }

  targetImage = targetImage.resize(128, 128);
  let bonkImage = await img.composite(targetImage, 120, 90, {
    mode: 'dstOver',
    opacitySource: 1,
    opacityDest: 1,
  });

  let buffer = await bonkImage.getBufferAsync('image/png');
  conn.sendMessage(m.chat, { image: buffer }, { quoted: m });
};

export default definePlugin(handler, {
  name: 'fun-bonkpic',
  command: ['bonkpic'],
  category: 'fun',
  target: 'all',
  roles: ['user', 'mod', 'admin', 'owner'],
  description: 'Crea un’immagine meme usando un’immagine o un avatar',
  icon: '🖼️',
  order: 5,
  permissions: { roles: ['user', 'mod', 'admin', 'owner'] }
});