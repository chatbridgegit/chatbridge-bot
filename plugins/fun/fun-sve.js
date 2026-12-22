
import fs from 'fs'
import { fileURLToPath } from 'url'

let handler = async (m, { conn }) => {

  const numero = m.sender

  const videoPath = fileURLToPath(new URL('../../media/image/svelto.mp4', import.meta.url))

  if (!fs.existsSync(videoPath)) {
    return m.reply('❌ Video non trovato.')
  }

  await conn.sendMessage(m.chat, {

    video: fs.readFileSync(videoPath),

    caption:
`lei è @${numero.split('@')[0]}, se dovete lavare i piatti, usatela`,

    mentions: [
      numero
    ]

  })

}

handler.command = /^(sve|svelto|sveva|svevo|svetlana)$/i

export default handler