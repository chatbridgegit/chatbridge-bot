
import { creaBratSticker, testoCanzone, testoDaAudio } from '../../lib/brat.js'

const API_BASE = 'https://api.giusebot.xyz/youtube'
const BOT_NAME = 'ChatBridge'
const TIMEOUT_MS = 300000
const MAX_MEDIA_BYTES = 100 * 1024 * 1024
let downloadAttivi = 0
const downloadInAttesa = []
async function conSlotDownload(fn) {
  if (downloadAttivi >= 3) await new Promise(resolve => downloadInAttesa.push(resolve))
  downloadAttivi++
  try {
    return await fn()
  } finally {
    downloadAttivi--
    downloadInAttesa.shift()?.()
  }
}
function linkSicuro(link, base) {
  const url = new URL(link, base)
  const host = url.hostname.toLowerCase()
  const privato = host === 'localhost' || host.endsWith('.local') || host === '::1' || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^169\.254\./.test(host) || host === '0.0.0.0'
  if (url.protocol !== 'https:' || privato) throw new Error('Link di download non valido')
  return url.toString()
}

const bold = s => [...String(s)].map(c => {
  const n = c.codePointAt(0)
  if (n >= 65 && n <= 90) return String.fromCodePoint(0x1D400 + n - 65)
  if (n >= 97 && n <= 122) return String.fromCodePoint(0x1D41A + n - 97)
  return c
}).join('')

function cleanFileName(name = 'file') {
  return String(name).replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 80) || 'file'
}

function isYouTubeUrl(text) {
  return /^https?:\/\/((www|m|music)\.)?(youtube\.com|youtu\.be)\//i.test(text)
}

function extractVideoId(text) {
  try {
    const url = new URL(text)
    const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '')
    let id = null
    if (host === 'youtu.be') id = url.pathname.split('/')[1]
    else if (host === 'youtube.com') {
      id = url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/)?.[1]
    }
    return /^[\w-]{11}$/.test(id || '') ? id : null
  } catch {
    return null
  }
}

function normalizeYtUrl(text) {
  try {
    if (!isYouTubeUrl(text)) return null
    const url = new URL(text)
    if (url.hostname.toLowerCase().includes('youtu.be')) {
      const id = url.pathname.replace(/^\//, '').trim()
      return id ? `https://www.youtube.com/watch?v=${id}` : null
    }
    return url.toString()
  } catch {
    return null
  }
}

async function resolveVideo(text) {
  const yts = (await import('yt-search')).default
  if (isYouTubeUrl(text)) {
    const url = normalizeYtUrl(text)
    const id = extractVideoId(text)
    if (!url || !id) return { vid: null, url: null, id: null }
    try {
      const vid = (await yts({ videoId: id })) || null
      return { vid, url: vid?.url || url, id }
    } catch {
      return { vid: null, url, id }
    }
  }

  const vid = (await yts(text))?.videos?.[0] || null
  return { vid, url: vid?.url || null, id: vid?.videoId || null }
}

async function fetchWith(url, accept, read, deadline = Date.now() + TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(1, deadline - Date.now()))
  try {
    const res = await fetch(url, { headers: { Accept: accept }, signal: controller.signal })
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status })
    return await read(res)
  } catch (err) {
    if (err.name === 'AbortError') throw Object.assign(new Error('Timeout'), { timeout: true })
    throw err
  } finally {
    clearTimeout(timer)
  }
}

async function readMedia(res) {
  const type = String(res.headers.get('content-type') || '').toLowerCase()
  if (type.includes('application/json') || type.includes('text/html')) {
    throw new Error('L\'API ha restituito JSON/HTML invece del file multimediale')
  }
  const dichiarata = Number(res.headers.get('content-length') || 0)
  if (dichiarata > MAX_MEDIA_BYTES) throw Object.assign(new Error('File troppo grande'), { status: 413 })
  const data = Buffer.from(await res.arrayBuffer())
  if (!data.length) throw new Error('File vuoto ricevuto dall\'API')
  if (data.length > MAX_MEDIA_BYTES) throw Object.assign(new Error('File troppo grande'), { status: 413 })
  return data
}

async function downloadFromApi(id, format) {
  const url = `${API_BASE}/${format}?id=${encodeURIComponent(id)}`
  const deadline = Date.now() + TIMEOUT_MS
  return conSlotDownload(() => fetchWith(url, '*/*', async res => {
    const type = String(res.headers.get('content-type') || '').toLowerCase()
    if (!type.includes('application/json')) return readMedia(res)
    const meta = await res.json().catch(() => null)
    const link = meta?.downloadUrl || meta?.download_url || meta?.url || meta?.link ||
      meta?.data?.downloadUrl || meta?.data?.url
    if (!link) throw new Error('Risposta API senza link di download')
    return fetchWith(linkSicuro(link, url), '*/*', readMedia, deadline)
  }, deadline))
}

function errorMessage(err) {
  if (err?.timeout) return 'Timeout API: il download ha impiegato troppo tempo.'
  if (err?.status === 404) return 'Video non trovato dall\'API.'
  if (err?.status === 429) return 'Troppe richieste all\'API, riprova tra poco.'
  if (err?.status === 413) return 'File troppo grande.'
  if (err?.status === 502) return 'API temporaneamente non raggiungibile.'
  return 'Server non raggiungibile.'
}

import { definePlugin } from '../../lib/plugin-utils.js'
import { box, footerChatBridge } from '../../lib/stile-chatbridge.js'

  async function play(m, { conn, args = [], text = '', usedPrefix, command }) {
    const prefix = usedPrefix || global.prefissoComandi || '.'
    const name = String(command || '').toLowerCase()
    const query = (text || args.join(' ')).trim()

    const send = content => conn.sendMessage(m.chat, content, { quoted: m })
    const react = async emoji => {
      try { await conn.sendMessage(m.chat, { react: { text: emoji, key: m.key } }) } catch {}
    }

    if (!query) {
      return send({ text: `💡 *${bold('Uso')}:* ${prefix}${name} nome canzone oppure URL YouTube` })
    }

    let resolved
    try {
      resolved = await resolveVideo(query)
    } catch (err) {
      console.error('[play error]', err?.message || err)
      return send({ text: `❌ *${bold('Errore Play')}:* ${errorMessage(err)}` })
    }

    const { vid, url, id } = resolved
    if (!url || !id) return send({ text: `⚠️ *${bold('Risultato non trovato')}*` })

    const title = vid?.title || query

    if (name === 'play') {
      const views = vid?.views ? Number(vid.views).toLocaleString('it-IT') : 'N/D'
      const caption =
        box('🎧', 'Play', [`Titolo: ${title}`, vid?.author?.name ? `Autore: ${vid.author.name}` : null, `Durata: ${vid?.timestamp || 'N/D'}`, `Views: ${views}`, 'Scegli il formato'])

      const buttons = [
        { buttonId: `${prefix}playaud ${url}`, buttonText: { displayText: '🎵 𝐀𝐮𝐝𝐢𝐨 𝐦𝐩𝟑' }, type: 1 },
        { buttonId: `${prefix}playvid ${url}`, buttonText: { displayText: '🎬 𝐕𝐢𝐝𝐞𝐨 𝐦𝐩𝟒' }, type: 1 },
        { buttonId: `${prefix}playbrat ${String(title).replace(/\s+/g, ' ').trim().slice(0, 60)}`, buttonText: { displayText: '🖤 𝐁𝐫𝐚𝐭 𝐭𝐞𝐬𝐭𝐨' }, type: 1 }
      ]
      const footer = footerChatBridge()

      if (vid?.thumbnail) {
        return send({ image: { url: vid.thumbnail }, caption, footer, buttons, headerType: 4 })
      }
      return send({ text: caption, footer, buttons, headerType: 1 })
    }

    if (name === 'playbrat') {
      await react('⏳')
      try {
        const righe = await testoCanzone(title, vid?.author?.name) || await testoDaAudio(id, 30)
        const sticker = await creaBratSticker(righe || [title])
        if (!sticker) {
          await react('❌')
          return send({ text: `❌ *${bold('Errore Play')}:* sticker brat non riuscito` })
        }
        await send({ sticker })
        await react('✅')
      } catch { await react('❌') }
      return
    }
    const isAudio = name === 'playaud'

    await send({
      text:
        `⏳ *${bold('Download avviato')}*\n` +
        `${isAudio ? '🎵' : '🎬'} ${title}\n\n` +
        `> ${bold('Puoi continuare a usare il bot')}`
    })

    void (async () => {
      try {
        await react('⚡')

        const media = await downloadFromApi(id, isAudio ? 'mp3' : 'mp4')

        if (isAudio) {
          await send({
            document: media,
            mimetype: 'audio/mpeg',
            fileName: `${cleanFileName(title)}.mp3`,
            caption: `✅ *${bold('Scaricabile')}:* ${title}`
          })
        } else {
          await send({
            video: media,
            mimetype: 'video/mp4',
            fileName: `${cleanFileName(title)}.mp4`,
            caption: `✅ *${bold('Scaricato')}:* ${title}`
          })
        }

        await react('✅')
      } catch (err) {
        console.error('[play error]', err?.status || '', err?.message || err)
        await react('❌')
        await send({ text: `❌ *${bold('Errore Play')}:* ${errorMessage(err)}` }).catch(() => {})
      }
    })()
  }

export default definePlugin(play, {
  name: 'play',
  command: ['play', 'playaud', 'playvid', 'playbrat'],
  category: 'tools',
  target: 'all',
  roles: ['user', 'mod', 'admin', 'owner'],
  description: 'Scarica audio MP3 o video MP4 da YouTube, sticker brat testo',
  icon: '🎵',
  order: 1,
  permissions: { roles: ['user', 'mod', 'admin', 'owner'] }
})
