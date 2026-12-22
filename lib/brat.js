import { spawn } from 'child_process'
import { mkdtemp, writeFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
const applicaWatermark = async b => b

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function frame(testo, { invertito = false, opacita = 1, dx = 0, scala = 1 } = {}) {
  const sfondo = invertito ? '#000' : '#fff'
  const colore = invertito ? '#fff' : '#111'
  const size = Math.max(30, Math.min(64, Math.floor(900 / Math.max(8, testo.length)))) * scala
  return Buffer.from(`<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg">
<rect width="512" height="512" fill="${sfondo}"/>
<text x="${256 + dx}" y="270" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="700" font-size="${size}" fill="${colore}" opacity="${opacita}">${esc(testo)}</text>
</svg>`)
}

function spezzaRighe(righe) {
  const out = []
  for (const riga of righe) {
    let corrente = ''
    for (const parola of String(riga).trim().split(/\s+/).filter(Boolean)) {
      if (corrente && (corrente.length + 1 + parola.length > 28 || corrente.split(' ').length >= 6)) {
        out.push(corrente)
        corrente = parola
      } else {
        corrente = corrente ? `${corrente} ${parola}` : parola
      }
    }
    if (corrente) out.push(corrente)
  }
  return out
}

export async function creaBratSticker(righe) {
  const pulite = spezzaRighe(righe).slice(0, 10)
  if (!pulite.length) return null
  const sharp = (await import('sharp')).default
  const frames = []
  const aggiungi = (svg, ms) => frames.push({ svg, ms })
  pulite.forEach((riga, i) => {
    const parole = riga.split(/\s+/).slice(0, 12)
    let corrente = ''
    for (const parola of parole) {
      corrente = corrente ? `${corrente} ${parola}` : parola
      aggiungi(frame(corrente, { opacita: 0.35, dx: 18 }), 70)
      aggiungi(frame(corrente, { opacita: 0.7, dx: 7 }), 70)
      aggiungi(frame(corrente), 260)
    }
    if (i % 2 === 1) aggiungi(frame(corrente, { invertito: true }), 320)
    aggiungi(frame(corrente), 420)
  })
  const ultima = pulite[pulite.length - 1]
  aggiungi(frame(ultima, { scala: 1.6 }), 180)
  aggiungi(frame(ultima, { invertito: true }), 320)
  aggiungi(frame(ultima), 700)
  const dir = await mkdtemp(join(tmpdir(), 'brat-'))
  try {
    const lista = []
    for (let i = 0; i < frames.length; i++) {
      const file = join(dir, `f${String(i).padStart(3, '0')}.png`)
      await writeFile(file, await sharp(frames[i].svg).png().toBuffer())
      lista.push(`file '${file}'\nduration ${(frames[i].ms / 1000).toFixed(3)}`)
    }
    lista.push(`file '${join(dir, `f${String(frames.length - 1).padStart(3, '0')}.png`)}'`)
    const listFile = join(dir, 'lista.txt')
    await writeFile(listFile, lista.join('\n'))
    const webp = await new Promise((resolve, reject) => {
      const proc = spawn('ffmpeg', [
        '-v', 'error', '-f', 'concat', '-safe', '0', '-i', listFile,
        '-loop', '0', '-c:v', 'libwebp', '-quality', '85', '-an', '-f', 'webp', 'pipe:1'
      ])
      const chunks = []
      const errori = []
      const timer = setTimeout(() => proc.kill('SIGKILL'), 30000)
      proc.stdout.on('data', c => chunks.push(c))
      proc.stderr.on('data', c => errori.push(c))
      proc.on('error', e => { clearTimeout(timer); reject(e) })
      proc.on('close', code => {
        clearTimeout(timer)
        if (code === 0 && chunks.length) resolve(Buffer.concat(chunks))
        else reject(new Error('ffmpeg brat: ' + Buffer.concat(errori).toString().slice(0, 200)))
      })
    })
    try { return applicaWatermark(webp, '𝟐𝟐𝟐 𝐁𝚯𝐓', '𝟐𝟐𝟐 𝐁𝚯𝐓') } catch { return webp }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

function pulisciQuery(testo) {
  return String(testo || '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/official|video|audio|lyrics|testo|prod\.?|feat\.?|ft\.?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export async function testoCanzone(titolo, autore, secondo = 0) {
  const titoloPulito = pulisciQuery(String(titolo || '').split('-').slice(1).join('-') || titolo)
  const autorePulito = pulisciQuery(autore || String(titolo || '').split('-')[0])
  const query = [autorePulito, titoloPulito].filter(Boolean).join(' ').trim() || pulisciQuery(titolo)
  try {
    const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`, {
      headers: { 'User-Agent': '222bot' },
      signal: AbortSignal.timeout(6000)
    })
    if (!res.ok) return null
    const risultati = await res.json()
    const scelto = (Array.isArray(risultati) ? risultati : []).find(r => r.syncedLyrics)
      || (Array.isArray(risultati) ? risultati : []).find(r => r.plainLyrics)
    if (!scelto) return null
    if (scelto.syncedLyrics) {
      const righe = scelto.syncedLyrics.split('\n').map(r => {
        const m = r.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/)
        if (!m) return null
        return { tempo: Number(m[1]) * 60 + Number(m[2]), testo: m[3].trim() }
      }).filter(r => r && r.testo && r.testo.length <= 80)
      const da = righe.filter(r => r.tempo >= Number(secondo || 0))
      const scelte = (da.length ? da : righe).map(r => r.testo)
      const uniche = [...new Set(scelte)]
      return uniche.length ? uniche.slice(0, 4) : null
    }
    const righe = scelto.plainLyrics.split('\n').map(r => r.trim()).filter(r => r && r.length <= 80)
    const uniche = [...new Set(righe)]
    return uniche.length ? uniche.slice(0, 4) : null
  } catch {
    return null
  }
}

export async function testoDaAudio(videoId, secondo = 0) {
  if (!videoId) return null
  const { readFileSync } = await import('fs')
  let chiave = String(process.env.GROQ_API_KEY || '').trim()
  if (!chiave) {
    try {
      const contenuto = readFileSync(new URL('../.env', import.meta.url), 'utf8')
      chiave = contenuto.match(/GROQ_API_KEY\s*=\s*(.+)/)?.[1]?.trim().replace(/^["']|["']$/g, '') || ''
    } catch {}
  }
  if (!chiave) return null
  const res = await fetch(`https://api.giusebot.xyz/youtube/mp3?id=${encodeURIComponent(videoId)}`, {
    signal: AbortSignal.timeout(120000)
  })
  if (!res.ok) return null
  const tipo = String(res.headers.get('content-type') || '')
  let audio
  if (tipo.includes('application/json')) {
    const meta = await res.json().catch(() => null)
    const link = meta?.downloadUrl || meta?.download_url || meta?.url || meta?.link || meta?.data?.downloadUrl || meta?.data?.url
    if (!link) return null
    const r2 = await fetch(new URL(link, res.url), { signal: AbortSignal.timeout(120000) })
    if (!r2.ok) return null
    audio = Buffer.from(await r2.arrayBuffer())
  } else {
    audio = Buffer.from(await res.arrayBuffer())
  }
  if (!audio.length) return null
  const segmento = await new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', [
      '-v', 'error', '-ss', String(Math.max(0, Number(secondo) || 0)), '-i', 'pipe:0',
      '-t', '25', '-vn', '-c:a', 'libmp3lame', '-b:a', '64k', '-f', 'mp3', 'pipe:1'
    ])
    const chunks = []
    const timer = setTimeout(() => proc.kill('SIGKILL'), 60000)
    proc.stdout.on('data', c => chunks.push(c))
    proc.on('error', e => { clearTimeout(timer); reject(e) })
    proc.on('close', code => {
      clearTimeout(timer)
      if (code === 0 && chunks.length) resolve(Buffer.concat(chunks))
      else reject(new Error('ffmpeg segmento'))
    })
    proc.stdin.on('error', () => {})
    proc.stdin.end(audio)
  }).catch(() => null)
  if (!segmento) return null
  const form = new FormData()
  form.append('file', new Blob([segmento], { type: 'audio/mpeg' }), 'segmento.mp3')
  form.append('model', 'whisper-large-v3-turbo')
  form.append('language', 'it')
  form.append('response_format', 'verbose_json')
  const trascrizione = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chiave}` },
    body: form,
    signal: AbortSignal.timeout(60000)
  }).catch(() => null)
  if (!trascrizione?.ok) return null
  const dati = await trascrizione.json().catch(() => null)
  const righe = (dati?.segments || []).map(s => String(s.text || '').trim()).filter(Boolean)
  const testo = righe.length ? righe : [String(dati?.text || '').trim()].filter(Boolean)
  const uniche = [...new Set(testo)]
  return uniche.length ? uniche.slice(0, 4) : null
}
