import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import ffmpegPath from 'ffmpeg-static'
import sharp from 'sharp'
import { definePlugin } from '../../lib/plugin-utils.js'
import { box, footerChatBridge, conStileChatBridge, inviaBottoniVeri } from '../../lib/stile-chatbridge.js'
import { menzioneNativa } from '../../lib/jid-tools.js'
import { bold } from '../../lib/bold.js'

const execFileAsync = promisify(execFile)
const STORE_DIR = path.join(process.cwd(), 'storage', 'file-json')
const STORE_FILE = path.join(STORE_DIR, 'funzioni-fighe.json')
const MAX_MEDIA = 16 * 1024 * 1024
const EFFETTI = {
  robot: 'afftfilt=real=\'hypot(re,im)*cos(0)\':imag=\'hypot(re,im)*sin(0)\':win_size=512:overlap=0.75,aresample=44100',
  scoiattolo: 'asetrate=44100*1.6,aresample=44100,atempo=0.85',
  mostro: 'asetrate=44100*0.62,aresample=44100,atempo=1.15,bass=g=8',
  eco: 'aecho=0.8:0.88:60:0.4',
  radio: 'highpass=f=300,lowpass=f=3400,acompressor',
  lento: 'atempo=0.65',
  veloce: 'atempo=1.6',
  alieno: 'asetrate=44100*1.25,aresample=44100,vibrato=f=9:d=0.6',
  nightcore: 'asetrate=44100*1.25,aresample=44100,atempo=1.06',
  profondo: 'asetrate=44100*0.75,aresample=44100,bass=g=10'
}

function loadStore() {
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true })
    const data = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'))
    if (data && typeof data === 'object') return { eventi: {}, sondaggi: {}, tornei: {}, classificaauto: {}, ...data }
  } catch {}
  return { eventi: {}, sondaggi: {}, tornei: {}, classificaauto: {} }
}

const store = global.__funzioniFigheStore || (global.__funzioniFigheStore = loadStore())

function saveStore() {
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true })
    const tmp = `${STORE_FILE}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(store))
    fs.renameSync(tmp, STORE_FILE)
  } catch (error) {
    console.error('[funzioni-fighe] salvataggio:', error?.message)
  }
}

const tag = jid => menzioneNativa(jid).token
const senderDi = m => m.senderPn || m.sender
const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

async function invia(m, conn, payload) {
  const mentions = payload.mentions?.length ? [...new Set(payload.mentions.filter(Boolean).map(jid => menzioneNativa(jid).jid))] : payload.mentions
  return conn.sendMessage(m.chat, await conStileChatBridge(conn, { ...payload, ...(mentions ? { mentions } : {}) }), { quoted: m })
}

const rispondi = (m, conn, icona, titolo, righe, extra = {}) => invia(m, conn, { text: box(icona, titolo, righe), ...extra })

async function mediaCitato(m) {
  const q = m.quoted || m
  const mime = (q.msg || q).mimetype || q.mediaType || ''
  if (typeof q.download !== 'function') return null
  const buffer = await q.download().catch(() => null)
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length > MAX_MEDIA) return null
  return { buffer, mime }
}

async function ffmpegBuffer(buffer, args, extIn, extOut) {
  const dir = fs.mkdtempSync(path.join(STORE_DIR, 'fx-'))
  const input = path.join(dir, `in.${extIn}`)
  const output = path.join(dir, `out.${extOut}`)
  try {
    fs.writeFileSync(input, buffer)
    await execFileAsync(ffmpegPath, ['-y', '-i', input, ...args, output], { timeout: 60000 })
    return fs.readFileSync(output)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

async function immagina(m, conn, text) {
  if (!text) return rispondi(m, conn, '🎨', 'Immagina AI', ['Uso: .immagina <descrizione>', 'Esempio: .immagina drago neon sopra una citta cyberpunk'])
  await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } }).catch(() => {})
  const url = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(text.slice(0, 500)) + '?width=1024&height=1024&nologo=true&seed=' + Math.floor(Math.random() * 1000000)
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 90000)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const image = Buffer.from(await res.arrayBuffer())
    if (image.length < 1000) throw new Error('immagine vuota')
    return invia(m, conn, { image, caption: box('🎨', 'Immagina AI', [text.slice(0, 200)]) })
  } finally {
    clearTimeout(timer)
  }
}

async function voce(m, conn, text) {
  const effetto = text.toLowerCase().split(/\s+/)[0]
  if (!EFFETTI[effetto]) return rispondi(m, conn, '🎙️', 'Effetti voce', ['Rispondi a un vocale con .voce <effetto>', `Effetti: ${Object.keys(EFFETTI).join(', ')}`])
  const media = await mediaCitato(m)
  if (!media || !/audio/.test(media.mime)) return rispondi(m, conn, '🎙️', 'Effetti voce', ['Rispondi a un messaggio vocale o audio'])
  const audio = await ffmpegBuffer(media.buffer, ['-af', EFFETTI[effetto], '-c:a', 'libopus', '-b:a', '32k'], 'ogg', 'ogg')
  return invia(m, conn, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true })
}

function testoMeme(testo, y, altezza) {
  if (!testo) return ''
  const parole = testo.toUpperCase().split(/\s+/)
  const righe = []
  let riga = ''
  for (const parola of parole) {
    if ((riga + ' ' + parola).trim().length > 22 && riga) { righe.push(riga); riga = parola } else riga = (riga + ' ' + parola).trim()
  }
  if (riga) righe.push(riga)
  return righe.slice(0, 3).map((r, i) => `<text x="50%" y="${y + i * altezza}" text-anchor="middle" font-family="Impact, Arial Black, sans-serif" font-size="64" font-weight="900" fill="white" stroke="black" stroke-width="8" paint-order="stroke">${esc(r)}</text>`).join('')
}

async function meme(m, conn, text) {
  if (!text) return rispondi(m, conn, '🖼️', 'Meme', ['Rispondi a una foto con .meme testo sopra | testo sotto'])
  const media = await mediaCitato(m)
  if (!media || !/image/.test(media.mime)) return rispondi(m, conn, '🖼️', 'Meme', ['Rispondi a una foto'])
  const [sopra, sotto] = text.split('|').map(s => (s || '').trim().slice(0, 90))
  const base = await sharp(media.buffer).resize(900, 900, { fit: 'inside' }).png().toBuffer()
  const meta = await sharp(base).metadata()
  const svg = `<svg width="${meta.width}" height="${meta.height}">${testoMeme(sopra, 80, 70)}${testoMeme(sotto, meta.height - 110, 70)}</svg>`
  const image = await sharp(base).composite([{ input: Buffer.from(svg), left: 0, top: 0 }]).jpeg({ quality: 88 }).toBuffer()
  return invia(m, conn, { image, caption: box('🖼️', 'Meme', ['Fatto dal gruppo, per il gruppo']) })
}

async function gif(m, conn) {
  const media = await mediaCitato(m)
  if (!media || !/video|webp/.test(media.mime)) return rispondi(m, conn, '🎞️', 'GIF', ['Rispondi a un video o sticker animato con .gif'])
  const video = await ffmpegBuffer(media.buffer, ['-t', '8', '-vf', 'fps=15,scale=480:-2:flags=lanczos', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'], /webp/.test(media.mime) ? 'webp' : 'mp4', 'mp4')
  return invia(m, conn, { video, gifPlayback: true, mimetype: 'video/mp4', caption: box('🎞️', 'GIF', ['Loop pronto']) })
}

async function ocr(m, conn) {
  const media = await mediaCitato(m)
  if (!media || !/image/.test(media.mime)) return rispondi(m, conn, '📝', 'OCR', ['Rispondi a una foto con .ocr per leggerne il testo'])
  const form = new FormData()
  form.append('apikey', process.env.OCR_SPACE_KEY || 'helloworld')
  form.append('language', 'ita')
  form.append('OCREngine', '2')
  form.append('base64Image', 'data:image/jpeg;base64,' + media.buffer.toString('base64'))
  const res = await fetch('https://api.ocr.space/parse/image', { method: 'POST', body: form, signal: AbortSignal.timeout(45000) })
  const data = await res.json().catch(() => null)
  const letto = data?.ParsedResults?.[0]?.ParsedText?.trim()
  return rispondi(m, conn, '📝', 'Testo letto', letto ? letto.slice(0, 3000).split('\n').filter(Boolean).slice(0, 40) : ['Nessun testo leggibile in questa foto'])
}

async function vcvideo(m, conn, text) {
  const supporta = ['offerCall', 'startCall', 'createCall', 'startVideoCall'].some(nome => typeof conn[nome] === 'function')
  if (!supporta) {
    return inviaBottoniVeri(conn, m.chat, {
      testo: box('📹', 'Videochiamata canzone', [
        'Su ChatBridge V14 non parte: il fork Baileys usato qui riceve e rifiuta chiamate, ma non crea offerte video ne trasmette audio/video',
        'Serve Baileys ufficiale con modulo VoIP, come su 222: migrazione da fare con prova dedicata, non un plugin',
        text ? `Intanto ascolta: ${text}` : 'Intanto usa .play <canzone>'
      ]),
      bottoni: text ? [[bold('Audio'), `.playaud ${text}`], [bold('Video'), `.playvid ${text}`]] : [[bold('Menu'), '.menu']],
      quoted: m
    })
  }
  return rispondi(m, conn, '📹', 'Videochiamata canzone', ['Supporto chiamata rilevato, ma trasmissione media non configurata su V14'])
}

function sondaggioVeloce(m, conn, text) {
  const parti = text.split('|').map(x => x.trim()).filter(Boolean)
  if (parti.length < 3 || parti.length > 5) return rispondi(m, conn, '📊', 'Sondaggio veloce', ['Uso: .sondaggioveloce domanda | opzione 1 | opzione 2', 'Da 2 a 4 opzioni, voto con bottoni', 'Per sondaggio nativo WhatsApp usa .sondaggio'])
  const [domanda, ...opzioni] = parti
  const id = Date.now().toString(36)
  store.sondaggi[id] = { chat: m.chat, domanda, opzioni, voti: {}, creatoDa: senderDi(m), at: Date.now() }
  saveStore()
  return inviaBottoniVeri(conn, m.chat, {
    testo: box('📊', domanda, opzioni.map((o, i) => `${i + 1}. ${o} · 0 voti`)),
    bottoni: opzioni.map((o, i) => [bold(o.slice(0, 20)), `.votosondaggio ${id} ${i}`]),
    quoted: m
  })
}

function votoSondaggio(m, conn, text) {
  const [id, indice] = text.split(/\s+/)
  const sondaggio = store.sondaggi[id]
  if (!sondaggio || sondaggio.chat !== m.chat || !sondaggio.opzioni[Number(indice)]) return rispondi(m, conn, '📊', 'Sondaggio', ['Sondaggio non trovato o scaduto'])
  sondaggio.voti[senderDi(m)] = Number(indice)
  saveStore()
  const conteggi = sondaggio.opzioni.map((o, i) => `${i + 1}. ${o} · ${Object.values(sondaggio.voti).filter(v => v === i).length} voti`)
  return rispondi(m, conn, '📊', sondaggio.domanda, [...conteggi, `${tag(senderDi(m))} ha votato`], { mentions: [senderDi(m)] })
}

function eventi(m, conn, text, command) {
  const chatEventi = store.eventi[m.chat] || (store.eventi[m.chat] = {})
  if (command === 'rsvp') {
    const [id, risposta] = text.split(/\s+/)
    const evento = chatEventi[id]
    if (!evento || !['si', 'forse', 'no'].includes(risposta)) return rispondi(m, conn, '🎟️', 'Evento', ['Evento non trovato'])
    evento.rsvp[senderDi(m)] = risposta
    saveStore()
    const conta = r => Object.values(evento.rsvp).filter(v => v === r).length
    return rispondi(m, conn, '🎟️', evento.titolo, [`Partecipo: ${conta('si')} · Forse: ${conta('forse')} · No: ${conta('no')}`, `${tag(senderDi(m))}: ${risposta}`], { mentions: [senderDi(m)] })
  }
  const parti = text.split('|').map(x => x.trim()).filter(Boolean)
  if (parti[0]?.toLowerCase() === 'lista' || !parti.length) {
    const lista = Object.entries(chatEventi).slice(-10)
    return rispondi(m, conn, '🎟️', 'Eventi gruppo', lista.length ? lista.map(([id, e]) => `${e.titolo} · ${e.quando} · si ${Object.values(e.rsvp).filter(v => v === 'si').length} · codice ${id}`) : ['Nessun evento', 'Crea: .eventigruppo titolo | quando | dove'])
  }
  if (parti.length < 2) return rispondi(m, conn, '🎟️', 'Eventi gruppo', ['Uso: .eventigruppo titolo | quando | dove', 'Esempio: .eventigruppo Cena gruppo | sabato 21:00 | pizzeria'])
  const id = Date.now().toString(36)
  chatEventi[id] = { titolo: parti[0].slice(0, 80), quando: parti[1].slice(0, 60), dove: (parti[2] || '').slice(0, 80), creatoDa: senderDi(m), rsvp: {}, at: Date.now() }
  saveStore()
  return inviaBottoniVeri(conn, m.chat, {
    testo: box('🎟️', parti[0], [`Quando: ${parti[1]}`, parti[2] ? `Dove: ${parti[2]}` : 'Dove: da decidere', `Organizza ${tag(senderDi(m))}`]),
    bottoni: [[bold('Partecipo'), `.rsvp ${id} si`], [bold('Forse'), `.rsvp ${id} forse`], [bold('Non posso'), `.rsvp ${id} no`]],
    quoted: m
  })
}

function torneoGiochi(m, conn, text) {
  const torneo = store.tornei[m.chat] || (store.tornei[m.chat] = { iscritti: {}, vittorie: {}, aperto: false })
  const azione = text.toLowerCase().split(/\s+/)[0]
  if (azione === 'apri') {
    torneo.aperto = true
    saveStore()
    return inviaBottoniVeri(conn, m.chat, {
      testo: box('🏆', 'Torneo giochi', ['Iscrizioni aperte', 'Premio simbolico del gruppo: gloria e punti giochi', `Iscritti: ${Object.keys(torneo.iscritti).length}`]),
      bottoni: [[bold('Iscriviti'), '.torneogiochi iscriviti'], [bold('Classifica'), '.torneogiochi classifica']],
      quoted: m
    })
  }
  if (azione === 'iscriviti') {
    if (!torneo.aperto) return rispondi(m, conn, '🏆', 'Torneo giochi', ['Iscrizioni chiuse, un admin apre con .torneogiochi apri'])
    torneo.iscritti[senderDi(m)] = Date.now()
    saveStore()
    return rispondi(m, conn, '🏆', 'Torneo giochi', [`${tag(senderDi(m))} iscritto`, `Iscritti totali: ${Object.keys(torneo.iscritti).length}`], { mentions: [senderDi(m)] })
  }
  if (azione === 'chiudi') {
    torneo.aperto = false
    saveStore()
    return rispondi(m, conn, '🏆', 'Torneo giochi', ['Iscrizioni chiuse', `Partecipanti: ${Object.keys(torneo.iscritti).length}`, 'Giocate con .quizbottoni .indovina .corsa e guardate .topgiochi'])
  }
  const punti = global.db?.data?.chats?.[m.chat]?.puntiGiochi || {}
  const righe = Object.keys(torneo.iscritti).map(jid => [jid, Number(punti[jid]) || 0]).sort((a, b) => b[1] - a[1]).slice(0, 10)
  return rispondi(m, conn, '🏆', 'Torneo giochi', righe.length ? righe.map(([jid, p], i) => `${i + 1}. ${tag(jid)} · ${p} punti giochi`) : ['Nessun iscritto', 'Apri con .torneogiochi apri'], { mentions: righe.map(([jid]) => jid) })
}

function classificaAuto(m, conn, text) {
  const parti = text.toLowerCase().split(/\s+/).filter(Boolean)
  const config = store.classificaauto[m.chat] || (store.classificaauto[m.chat] = { attiva: false, ora: '21:00', ultimo: '' })
  if (parti[0] === 'on' || parti[0] === 'off') {
    config.attiva = parti[0] === 'on'
    if (/^\d{1,2}:\d{2}$/.test(parti[1] || '')) config.ora = parti[1].padStart(5, '0')
    saveStore()
  }
  return rispondi(m, conn, '📈', 'Classifica automatica', [
    `Stato: ${config.attiva ? 'attiva' : 'spenta'}`,
    `Orario: ${config.ora} Europe/Rome`,
    'Uso: .classificaauto on 21:00 · .classificaauto off',
    'Invia la top messaggi del giorno nel gruppo'
  ])
}

async function inviaClassificheAuto(conn) {
  const ora = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())
  const oggi = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date())
  for (const [chat, config] of Object.entries(store.classificaauto)) {
    if (!config.attiva || config.ora !== ora || config.ultimo === oggi) continue
    config.ultimo = oggi
    saveStore()
    try {
      const dati = JSON.parse(fs.readFileSync(path.join(STORE_DIR, 'top-messaggi.json'), 'utf8'))
      const daily = dati.chats?.[chat]?.daily || {}
      const top = Object.entries(daily).sort((a, b) => b[1] - a[1]).slice(0, 5)
      if (!top.length) continue
      await conn.sendMessage(chat, await conStileChatBridge(conn, {
        text: box('📈', 'Top messaggi di oggi', top.map(([jid, n], i) => `${i + 1}. ${tag(jid)} · ${n} messaggi`)),
        mentions: top.map(([jid]) => menzioneNativa(jid).jid)
      }))
    } catch (error) {
      console.error('[classificaauto]', error?.message)
    }
  }
}

async function handler(m, extra) {
  const conn = extra.conn || this
  const command = String(extra.command || '').toLowerCase()
  const text = String(extra.text || '').trim()
  try {
    if (command === 'immagina') return await immagina(m, conn, text)
    if (command === 'voce') return await voce(m, conn, text)
    if (command === 'meme') return await meme(m, conn, text)
    if (command === 'gif') return await gif(m, conn)
    if (command === 'ocr') return await ocr(m, conn)
    if (command === 'vcvideo' || command === 'vcstop') return await vcvideo(m, conn, text)
    if (command === 'sondaggioveloce') return sondaggioVeloce(m, conn, text)
    if (command === 'votosondaggio') return votoSondaggio(m, conn, text)
    if (command === 'eventigruppo' || command === 'rsvp') return eventi(m, conn, text, command)
    if (command === 'torneogiochi') return torneoGiochi(m, conn, text)
    if (command === 'classificaauto') return classificaAuto(m, conn, text)
  } catch (error) {
    console.error('[funzioni-fighe]', command, error)
    return rispondi(m, conn, '⚠️', 'Funzione', [`${command} non riuscita, riprova tra poco`])
  }
}

handler.all = async function () {
  if (!global.__classificaAutoTimer) {
    const conn = this
    global.__classificaAutoTimer = setInterval(() => inviaClassificheAuto(conn).catch(() => {}), 60000)
    global.__classificaAutoTimer.unref?.()
  }
}

export default definePlugin(handler, {
  name: 'funzioni-fighe',
  command: ['immagina', 'voce', 'meme', 'gif', 'ocr', 'vcvideo', 'vcstop', 'sondaggioveloce', 'votosondaggio', 'eventigruppo', 'rsvp', 'torneogiochi', 'classificaauto'],
  category: 'fun',
  target: 'all',
  roles: ['user', 'mod', 'admin', 'owner'],
  description: 'Immagine AI, voce, meme, GIF, OCR, eventi RSVP, torneo e classifica auto',
  icon: '✨',
  order: 5,
  permissions: { roles: ['user', 'mod', 'admin', 'owner'] }
})
