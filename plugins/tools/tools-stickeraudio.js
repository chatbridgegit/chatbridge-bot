import { definePlugin } from '../../lib/plugin-utils.js'
import { creaStickerAudio, inviaStickerAudio } from '../../lib/sticker-audio.js'
import { box } from '../../lib/stile-chatbridge.js'

async function stickerAudioPlugin(m, { text }) {
  const conn = this
  const q = m.quoted ? m.quoted : m
  const mime = (q.msg || q).mimetype || q.mediaType || ''
  if (!/video/g.test(mime)) {
    return conn.sendMessage(m.chat, {
      text: box('🔊', 'Sticker audio', [
        '『 🎥 』 Manda un video con didascalia *.saudio*',
        '『 ↩️ 』 Oppure rispondi a un video con *.saudio*',
        '『 🎧 』 Tocca l\'icona audio sullo sticker per sentire il suono'
      ])
    }, { quoted: m })
  }
  const reagisci = emoji => conn.sendMessage(m.chat, { react: { text: emoji, key: m.key } }).catch(() => {})
  try {
    await reagisci('⏳')
    const buffer = await q.download?.()
    if (!buffer?.length) throw new Error('video vuoto')
    if (buffer.length > 16 * 1024 * 1024) throw new Error('video troppo grande, massimo 16MB')
    const secondi = q.msg?.seconds || q.seconds || 6
    const pack = String(text || '').trim().substring(0, 30) || global.packname || 'ChatBridge'
    const creato = await creaStickerAudio(buffer, { pack, author: global.author || 'ChatBridge', secondi })
    try {
      await inviaStickerAudio(conn, m.chat, creato, m)
    } catch {
      await conn.sendMessage(m.chat, { sticker: creato.sticker }, { quoted: m })
      await conn.sendMessage(m.chat, { audio: creato.audio, mimetype: 'audio/ogg; codecs=opus', ptt: true, seconds: creato.secondi }, { quoted: m })
    }
    await reagisci('✅')
  } catch (error) {
    console.error('Errore sticker audio:', error)
    await reagisci('❌')
    const senzaAudio = /map|matches no streams|Output file does not contain/i.test(error.message || '')
    await conn.sendMessage(m.chat, {
      text: box('🔊', 'Sticker audio', [
        senzaAudio ? '『 ❌ 』 Questo video non ha una traccia audio' : `『 ❌ 』 Fallito: ${error.message || 'errore sconosciuto'}`
      ])
    }, { quoted: m }).catch(() => {})
  }
}

export default definePlugin(stickerAudioPlugin, {
  name: 'tools-stickeraudio',
  command: ['saudio', 'stickeraudio', 'audiosticker'],
  category: 'tools',
  target: 'tools',
  roles: ['user', 'mod', 'admin', 'owner'],
  description: 'Sticker animato con audio da un video',
  icon: '🔊',
  order: 2,
  permissions: { roles: ['user', 'mod', 'admin', 'owner'] }
})
