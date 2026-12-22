import { spawn } from 'child_process'
import ffmpegStatic from 'ffmpeg-static'
import { generateWAMessageFromContent, prepareWAMessageMedia, proto } from '@itsliaaa/baileys'
import webp from 'node-webpmux'
import crypto from 'crypto'

const MAX_BYTES = 950 * 1024

function ffmpegPipe(buffer, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegStatic || 'ffmpeg', args)
    const chunks = []
    const errori = []
    const timer = setTimeout(() => proc.kill('SIGKILL'), 30000)
    proc.stdout.on('data', c => chunks.push(c))
    proc.stderr.on('data', c => errori.push(c))
    proc.on('error', e => { clearTimeout(timer); reject(e) })
    proc.on('close', code => {
      clearTimeout(timer)
      if (code === 0 && chunks.length) resolve(Buffer.concat(chunks))
      else reject(new Error('ffmpeg: ' + Buffer.concat(errori).toString().slice(0, 200)))
    })
    proc.stdin.on('error', () => {})
    proc.stdin.end(buffer)
  })
}

export async function creaStickerAudio(bufferVideo, { pack = 'ChatBridge', author = 'ChatBridge', secondi = 6 } = {}) {
  const durata = Math.max(1, Math.min(10, Math.round(secondi) || 6))
  const audio = await ffmpegPipe(bufferVideo, [
    '-v', 'error', '-i', 'pipe:0', '-t', String(durata),
    '-vn', '-map', '0:a:0', '-ac', '1', '-ar', '48000',
    '-c:a', 'libopus', '-b:a', '32k', '-f', 'ogg', 'pipe:1'
  ])
  let stickerBuffer = null
  for (const [fps, quality] of [[15, 80], [12, 65], [10, 50], [8, 40]]) {
    stickerBuffer = await ffmpegPipe(bufferVideo, [
      '-v', 'error', '-i', 'pipe:0', '-t', String(durata),
      '-vf', `fps=${fps},scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000`,
      '-loop', '0', '-c:v', 'libwebp', '-quality', String(quality), '-an', '-f', 'webp', 'pipe:1'
    ])
    if (stickerBuffer.length <= MAX_BYTES) break
  }
  if (stickerBuffer.length > MAX_BYTES) throw new Error('sticker troppo pesante anche riducendo la qualità')
  try {
    const img = new webp.Image()
    await img.load(stickerBuffer)
    const json = Buffer.from(JSON.stringify({ 'sticker-pack-id': crypto.randomBytes(32).toString('hex'), 'sticker-pack-name': pack, 'sticker-pack-publisher': author, emojis: [''] }))
    const exif = Buffer.concat([Buffer.from([0x49,0x49,0x2A,0x00,0x08,0x00,0x00,0x00,0x01,0x00,0x41,0x57,0x07,0x00,0x00,0x00,0x00,0x00,0x16,0x00,0x00,0x00]), json])
    exif.writeUIntLE(json.length, 14, 4)
    img.exif = exif
    stickerBuffer = await img.save(null)
  } catch {}
  if (audio.length > MAX_BYTES) throw new Error('audio troppo pesante')
  return { sticker: stickerBuffer, audio, secondi: durata }
}

export async function inviaStickerAudio(conn, chat, { sticker: stickerBuffer, audio, secondi }, quoted = null) {
  const upload = { upload: conn.waUploadToServer }
  const [stickerMedia, audioMedia] = await Promise.all([
    prepareWAMessageMedia({ sticker: stickerBuffer }, upload),
    prepareWAMessageMedia({ audio, mimetype: 'audio/ogg; codecs=opus', ptt: false, seconds: Math.max(1, Math.round(secondi)) }, upload)
  ])
  const stickerMessage = {
    ...stickerMedia.stickerMessage,
    isAnimated: true,
    width: 512,
    height: 512,
    contextInfo: {
      mediaDomainInfo: { mediaKeyDomain: 1, e2EeMediaKey: stickerMedia.stickerMessage.mediaKey },
      experienceIds: [13001]
    },
    audioMessage: {
      ...audioMedia.audioMessage,
      mimetype: 'audio/ogg; codecs=opus',
      seconds: Math.max(1, Math.round(secondi)),
      ptt: false,
      waveform: audioMedia.audioMessage?.waveform?.length ? audioMedia.audioMessage.waveform : Buffer.from(Array.from({ length: 64 }, (_, i) => 24 + (audio[Math.floor(audio.length * i / 64)] % 72))),
      contextInfo: { mediaDomainInfo: { mediaKeyDomain: 1, e2EeMediaKey: audioMedia.audioMessage.mediaKey } }
    }
  }
  const content = {
    audioStickerMessage: proto.Message.FutureProofMessage.create({
      message: { stickerMessage }
    })
  }
  const msg = generateWAMessageFromContent(chat, content, { quoted, userJid: conn.user?.id })
  const roundtrip = proto.Message.decode(proto.Message.encode(msg.message).finish())
  const inner = roundtrip.audioStickerMessage?.message?.stickerMessage || roundtrip.stickerMessage
  if (inner?.audioMessage) {
    await conn.relayMessage(chat, msg.message, { messageId: msg.key.id })
    return msg
  }
  const varint = n => { const o = []; while (n > 127) { o.push((n % 128) | 128); n = Math.floor(n / 128) } o.push(n); return Buffer.from(o) }
  const ld = (f, body) => Buffer.concat([varint(f * 8 + 2), varint(body.length), body])
  const domain = key => ld(74, Buffer.concat([Buffer.from([0x08, 0x01]), ld(2, Buffer.from(key))]))
  const audioBytes = Buffer.concat([
    Buffer.from(proto.Message.AudioMessage.encode(proto.Message.AudioMessage.create(stickerMessage.audioMessage)).finish()),
    ld(17, domain(stickerMessage.audioMessage.mediaKey))
  ])
  const stickerBase = Buffer.concat([
    Buffer.from(proto.Message.StickerMessage.encode(proto.Message.StickerMessage.create({ ...stickerMessage, audioMessage: undefined, contextInfo: undefined })).finish()),
    ld(17, Buffer.concat([
      Buffer.from(proto.ContextInfo.encode(proto.ContextInfo.create({
        ...(inner?.contextInfo || {}),
        mediaDomainInfo: undefined,
        experienceIds: undefined
      })).finish()),
      domain(stickerMessage.mediaKey),
      ld(82, varint(13001))
    ]))
  ])
  const raw = Symbol('rawAudioSticker')
  const payload = proto.Message.create({ messageContextInfo: msg.message.messageContextInfo || {} })
  payload[raw] = ld(1, ld(26, Buffer.concat([stickerBase, ld(26, audioBytes)])))
  const originalEncode = proto.Message.encode
  proto.Message.encode = function (m, w) {
    const out = originalEncode.call(this, m, w)
    if (m?.[raw]) out.uint32(134 * 8 + 2).bytes(m[raw])
    return out
  }
  try {
    await conn.relayMessage(chat, payload, { messageId: msg.key.id })
  } finally {
    proto.Message.encode = originalEncode
  }
  return msg
}
