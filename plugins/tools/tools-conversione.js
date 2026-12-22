import { spawn } from 'child_process'
import ffmpegStatic from 'ffmpeg-static'
import { definePlugin } from '../../lib/plugin-utils.js'
import { box } from '../../lib/stile-chatbridge.js'

const MAX = 32 * 1024 * 1024

const ESTENSIONI = {
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/x-matroska': 'mkv', 'video/webm': 'webm',
  'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'application/pdf': 'pdf'
}

function ffmpegPipe(buffer, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegStatic || 'ffmpeg', args)
    const chunks = []
    const errori = []
    const timer = setTimeout(() => proc.kill('SIGKILL'), 120000)
    proc.stdout.on('data', c => chunks.push(c))
    proc.stderr.on('data', c => errori.push(c))
    proc.on('error', e => { clearTimeout(timer); reject(e) })
    proc.on('close', code => {
      clearTimeout(timer)
      if (code === 0 && chunks.length) resolve(Buffer.concat(chunks))
      else reject(new Error(Buffer.concat(errori).toString().slice(-300) || 'ffmpeg fallito'))
    })
    proc.stdin.on('error', () => {})
    proc.stdin.end(buffer)
  })
}

async function converti(buffer, args, argsIn = []) {
  const data = await ffmpegPipe(buffer, ['-v', 'error', ...argsIn, '-i', 'pipe:0', ...args, 'pipe:1'])
  if (!data.length) throw new Error('conversione vuota')
  if (data.length > MAX) throw new Error('file convertito troppo grande, massimo 32MB')
  return data
}

async function conversionePlugin(m, { command }) {
  const conn = this
  const q = m.quoted ? m.quoted : m
  const mime = String((q.msg || q).mimetype || q.mediaType || '').split(';')[0].trim()
  const tipo = mime.startsWith('video') ? 'video'
    : mime.startsWith('audio') ? 'audio'
    : mime.startsWith('image') ? (mime === 'image/webp' ? 'sticker' : 'image')
    : mime ? 'document' : null
  const rispondi = testo => conn.sendMessage(m.chat, { text: testo }, { quoted: m })
  const reagisci = emoji => conn.sendMessage(m.chat, { react: { text: emoji, key: m.key } }).catch(() => {})

  if (!tipo) {
    return rispondi(box('🔄', 'Conversione media', [
      'Rispondi a un media con:',
      '*.tomp3* video in audio MP3',
      '*.tomp4* video o sticker in MP4',
      '*.tovoice* audio o video in vocale',
      '*.todoc* media in documento'
    ]))
  }

  try {
    await reagisci('⏳')
    const buffer = await q.download?.()
    if (!buffer?.length) throw new Error('media vuoto')
    if (buffer.length > MAX) throw new Error('file troppo grande, massimo 32MB')
    const ext = ESTENSIONI[mime] || 'bin'

    if (command === 'tomp3' || command === 'toaudio') {
      if (!['video', 'audio', 'document'].includes(tipo)) return rispondi(box('🔄', 'Conversione media', ['Rispondi a un video o un audio']))
      const audio = await converti(buffer, ['-vn', '-map', '0:a:0', '-c:a', 'libmp3lame', '-q:a', '2', '-f', 'mp3'])
      await conn.sendMessage(m.chat, { audio, mimetype: 'audio/mpeg', fileName: `chatbridge-${Date.now()}.mp3` }, { quoted: m })
    } else if (command === 'tomp4' || command === 'tovideo') {
      if (!['video', 'sticker', 'image'].includes(tipo)) return rispondi(box('🔄', 'Conversione media', ['Rispondi a un video, uno sticker animato o una foto']))
      const args = tipo === 'image'
        ? ['-t', '5', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '25', '-preset', 'veryfast', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4']
        : ['-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '26', '-c:a', 'aac', '-b:a', '128k', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4']
      const video = await converti(buffer, args, tipo === 'image' ? ['-loop', '1'] : [])
      await conn.sendMessage(m.chat, { video, mimetype: 'video/mp4' }, { quoted: m })
    } else if (command === 'tovoice') {
      if (!['audio', 'video', 'document'].includes(tipo)) return rispondi(box('🔄', 'Conversione media', ['Rispondi a un audio, un vocale o un video']))
      const audio = await converti(buffer, ['-vn', '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '48k', '-f', 'ogg'])
      await conn.sendMessage(m.chat, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m })
    } else if (command === 'todoc') {
      await conn.sendMessage(m.chat, {
        document: buffer,
        mimetype: mime || 'application/octet-stream',
        fileName: `chatbridge-${Date.now()}.${ext}`
      }, { quoted: m })
    }
    await reagisci('✅')
  } catch (error) {
    console.error(`Errore ${command}:`, error)
    await reagisci('❌')
    const senzaAudio = /map|matches no streams|Output file does not contain/i.test(error.message || '')
    await rispondi(box('🔄', 'Conversione media', [
      senzaAudio ? 'Questo file non ha una traccia audio' : `Fallita: ${String(error.message || 'errore sconosciuto').slice(0, 160)}`
    ])).catch(() => {})
  }
}

export default definePlugin(conversionePlugin, {
  name: 'tools-conversione',
  command: ['tomp3', 'toaudio', 'tomp4', 'tovideo', 'tovoice', 'todoc'],
  category: 'tools',
  target: 'tools',
  roles: ['user', 'mod', 'admin', 'owner'],
  description: 'Converte media citati: MP3, MP4, vocale, documento',
  icon: '🔄',
  order: 3,
  permissions: { roles: ['user', 'mod', 'admin', 'owner'] }
})
