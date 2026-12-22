import { bold } from './bold.js'
import { conInoltroCanale } from './canale.js'
import fs from 'fs'

export const SITO_CHATBRIDGE = 'https://chatbridge.it'
export const CANALE_CHATBRIDGE = 'https://whatsapp.com/channel/0029VaZVlJZHwXb8naJBQN0J'
const sito = () => String(global.sitoChatBridge || SITO_CHATBRIDGE)
const nomeBot = () => String(global.nomebot || 'ChatBridge')
const hostSito = () => sito().replace(/^https?:\/\//, '').replace(/\/.*$/, '')


const protetto = /(```[\s\S]*?```|`[^`\n]+`|\*\.[a-zA-Z][\w-]*\*|https?:\/\/[^\s]+|www\.[^\s]+|\b[a-z0-9-]+\.(?:it|com|net|org|io|xyz|me|gg)(?:\/[^\s]*)?|[\w.+-]+@[\w-]+\.[\w.-]+|@\d{5,}(?:@[a-z.]+)?|(?<=^|[\s(*])\.[a-zA-Z][\w-]*(?=$|[\s*.,;:!?)\]])|(?<=^|[\s(])\/[a-zA-Z][\w-]*(?:\s|$)|\b\d+(?:[.,:/-]\d+)*\b)/gm
const corsivoMap = {a:'𝒂',b:'𝒃',c:'𝒄',d:'𝒅',e:'𝒆',f:'𝒇',g:'𝒈',h:'𝒉',i:'𝒊',j:'𝒋',k:'𝒌',l:'𝒍',m:'𝒎',n:'𝒏',o:'𝒐',p:'𝒑',q:'𝒒',r:'𝒓',s:'𝒔',t:'𝒕',u:'𝒖',v:'𝒗',w:'𝒘',x:'𝒙',y:'𝒚',z:'𝒛',A:'𝒜',B:'𝐵',C:'𝒞',D:'𝒟',E:'𝐸',F:'𝐹',G:'𝒢',H:'𝐻',I:'𝐼',J:'𝒥',K:'𝒦',L:'𝐿',M:'𝑀',N:'𝒩',O:'𝒪',P:'𝒫',Q:'𝒬',R:'𝑅',S:'𝒮',T:'𝒯',U:'𝒰',V:'𝒱',W:'𝒲',X:'𝒳',Y:'𝒴',Z:'𝒵'}
function trasforma(testo, funzione) {
  return String(testo ?? '').split(protetto).map((parte, indice) => indice % 2 ? parte : funzione(parte)).join('')
}
const fontMatematico = testo => trasforma(testo, parte => bold(parte).replace(/[𝟎𝟏𝟐𝟑𝟒𝟓𝟔𝟕𝟖𝟗]/gu, cifra => String(Array.from('𝟎𝟏𝟐𝟑𝟒𝟓𝟔𝟕𝟖𝟗').indexOf(cifra))))
export const stileEtichetta = testo => fontMatematico(String(testo ?? '').trim())
const etichettaRiga = testo => fontMatematico(String(testo ?? ''))
export const stileTesto = testo => String(testo ?? '').split('\n').map(rigaTesto => {
  const valore = rigaTesto.trim()
  if (!valore) return ''
  if (/^>\s+.*(?:chatbridge\.it|𝒞𝒉𝒂𝒕)/iu.test(valore)) return footerChatBridge()
  if (/^>\s+/u.test(valore)) return valore
  if (/^╰♡꒷.*⪩$/u.test(valore) || /^𖧧❯\s*·\s*❮𖧧$/u.test(valore) || /^[★─\-—_·✦\s]{8,}$/u.test(valore)) return null
  if (/^[╭╰]★[─★]*$/u.test(valore)) return valore.startsWith('╭') ? aperturaBox() : chiusuraBox()
  const titoloVecchio = valore.match(/^(?:··✦|⋆\s*︵★|꒷꒦\s*✦)\s*(.+?)\s*(?:✦··|★︵\s*⋆|✦\s*꒷꒦)$/u)
  if (titoloVecchio) return titolo(titoloVecchio[1])
  const sezioneVecchia = valore.match(/^༺✦\s*(.+?)\s*✦༻$/u)
  if (sezioneVecchia) return sezione(sezioneVecchia[1])
  const rigaVecchia = valore.match(/^(?:➤|╰─\s*✦?)\s+(.+)$/u)
  if (rigaVecchia) return riga(rigaVecchia[1])
  const rigaBox = valore.match(/^[┊│]\s*(?:『\s*[^』]+\s*』\s*)?(.+)$/u)
  if (rigaBox) return `┊ ${etichettaRiga(rigaBox[1].trim())}`
  return etichettaRiga(rigaTesto)
}).filter(rigaTesto => rigaTesto !== null).join('\n').replace(/\n{3,}/g, '\n\n')
export const corsivo = testo => trasforma(testo, parte => parte.replace(/[a-zA-Z]/g, lettera => corsivoMap[lettera] || lettera))
export const citazione = testo => `> ${corsivo(testo)}`

export const grassettoCorsivo = testo => String(testo ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[a-zA-Z]/g, lettera => {
  const codice = lettera.charCodeAt(0)
  return String.fromCodePoint(codice >= 97 ? 0x1D482 + codice - 97 : 0x1D468 + codice - 65)
})
const separaIcona = testo => {
  const valore = String(testo ?? '').normalize('NFKC').trim()
  const match = valore.match(/^([^\p{L}\p{N}\s]+(?:\uFE0F)?)\s+(.+)$/u)
  return match ? [match[1], match[2]] : ['', valore]
}
export const titolo = (icona, testo) => {
  const [iconaTitolo, nome] = testo == null ? separaIcona(icona) : [String(icona || '').trim(), String(testo || '').normalize('NFKC').trim()]
  return `⋆ ${iconaTitolo ? `${iconaTitolo} ` : ''}${bold(nome.toUpperCase())} ⋆`
}
export const sezione = testo => {
  const [icona, nome] = separaIcona(testo)
  return `⋆ ${icona ? `${icona} ` : ''}${bold(nome.toUpperCase())} ⋆`
}
export const aperturaBox = () => '╭★'
export const chiusuraBox = () => '╰★'
export const riga = (testo, icona = '') => {
  const valore = String(testo ?? '').trim().replace(/^➤\s*/u, '')
  if (/^[┊│]/u.test(valore)) return stileTesto(valore)
  return `┊ ${icona && icona !== '✦' ? `${icona} ` : ''}${etichettaRiga(valore)}`
}
export const freccia = riga
export const onda = riga
export const vento = riga
export const formattaComandi = testo => String(testo ?? '').split(' / ').map(parte => {
  const valore = parte.trim()
  const match = valore.match(/^(\.[a-zA-Z][\w-]*)(.*)$/u)
  return match ? `*${match[1]}*${match[2]}` : valore
}).join(' / ')
export const rigaMenu = (icona, comando, descrizione = '') => `┊ ${icona && icona !== '✦' ? `${icona} ` : ''}${formattaComandi(comando)}${descrizione ? ` ${fontMatematico(descrizione)}` : ''}`
export const puntini = sezione
export const separatore = () => ''
export const cornice = testo => `${sezione(testo)}\n${aperturaBox()}`
export const footerChatBridge = () => citazione(nomeBot())

export function sezioneBox(nome, righe = [], conCitazione = false) {
  return [sezione(nome), aperturaBox(), ...righe.filter(Boolean).map(voce => riga(voce)), chiusuraBox(), ...(conCitazione ? [footerChatBridge()] : [])].join('\n')
}

export function box(icona, nome, righe = []) {
  return [titolo(icona, nome), aperturaBox(), ...righe.filter(Boolean).map(voce => riga(voce)), chiusuraBox(), footerChatBridge()].join('\n')
}

export function adReply({ titoloAd = nomeBot(), descrizione = `${hostSito()} · il bot WhatsApp della community`, thumbnail = null, thumbnailUrl = null } = {}) {
  return {
    title: titoloAd,
    body: descrizione,
    mediaType: thumbnail || thumbnailUrl ? 1 : 0,
    renderLargerThumbnail: false,
    showAdAttribution: false,
    sourceUrl: sito(),
    ...(thumbnail ? { thumbnail } : {}),
    ...(thumbnailUrl ? { thumbnailUrl } : {})
  }
}

export function conAdReply(payload, opzioni = {}) {
  if (!payload || typeof payload !== 'object') return payload
  const { externalAdReply, matchedText, canonicalUrl, ...contextInfo } = payload.contextInfo || {}
  const thumbnail = opzioni.thumbnail || externalAdReply?.thumbnail || null
  return {
    ...payload,
    ...(thumbnail ? { thumbnailAnteprima: thumbnail } : {}),
    ...(opzioni.thumbnailUrl ? { thumbnailAnteprimaUrl: opzioni.thumbnailUrl } : {}),
    ...(opzioni.titoloAd ? { thumbnailAnteprimaTitolo: opzioni.titoloAd } : {}),
    ...(opzioni.descrizione ? { thumbnailAnteprimaDescrizione: opzioni.descrizione } : {}),
    contextInfo
  }
}

const thumbnailCache = new Map()
const thumbnailInCorso = new Map()
const percorsoMedia = new URL('../media/principale.jpeg', import.meta.url)
async function riduciThumbnail(raw) {
  try {
    const sharp = (await import('sharp')).default
    return await sharp(raw).resize(300, 400, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer()
  } catch { return raw }
}
export async function preparaThumbnail(opzioni = {}) {
  if (Buffer.isBuffer(opzioni.thumbnail)) return riduciThumbnail(opzioni.thumbnail)
  const cacheKey = opzioni.thumbnailUrl || 'default'
  if (thumbnailCache.has(cacheKey)) return thumbnailCache.get(cacheKey)
  if (thumbnailInCorso.has(cacheKey)) return thumbnailInCorso.get(cacheKey)
  const lavoro = (async () => {
    try {
      let raw = null
      if (opzioni.thumbnailUrl) {
        try {
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 2500)
          const res = await fetch(opzioni.thumbnailUrl, { signal: controller.signal }).finally(() => clearTimeout(timer))
          const lunghezza = Number(res.headers.get('content-length') || 0)
          if (res.ok && (!lunghezza || lunghezza <= 2097152)) {
            const buffer = Buffer.from(await res.arrayBuffer())
            if (buffer.length <= 2097152) raw = buffer
          }
        } catch {}
      }
      if (!raw) raw = fs.readFileSync(percorsoMedia)
      const buffer = await riduciThumbnail(raw)
      if (thumbnailCache.size >= 20) thumbnailCache.delete(thumbnailCache.keys().next().value)
      thumbnailCache.set(cacheKey, buffer)
      return buffer
    } catch { return null } finally { thumbnailInCorso.delete(cacheKey) }
  })()
  thumbnailInCorso.set(cacheKey, lavoro)
  return lavoro
}

export async function conStileChatBridge(conn, payload, opzioni = {}) {
  const soloTesto = payload && typeof payload.text === 'string' && !payload.image && !payload.video && !payload.buttons?.length && !payload.sections?.length && !payload.listMessage && !payload.templateButtons?.length
  if (!soloTesto) return conInoltroCanale(conn, conAdReply(payload, opzioni))
  const thumbnail = await preparaThumbnail(opzioni)
  return conInoltroCanale(conn, conAdReply(payload, { ...opzioni, thumbnail }))
}

export async function messaggioAnteprimaArrotondata(conn, content = {}) {
  const { externalAdReply, matchedText, canonicalUrl, ...contextInfo } = content.contextInfo || {}
  const mentionedJid = [...new Set([...(contextInfo.mentionedJid || []), ...(content.mentions || [])].filter(Boolean))]
  const thumbnail = content.thumbnailAnteprima || externalAdReply?.thumbnail || await preparaThumbnail({ thumbnailUrl: content.thumbnailAnteprimaUrl || externalAdReply?.thumbnailUrl || null })
  const conCanale = await conInoltroCanale(conn, { contextInfo: { ...contextInfo, ...(mentionedJid.length ? { mentionedJid } : {}) } })
  return {
    extendedTextMessage: {
      text: String(content.text || ''),
      matchedText: sito(),
      canonicalUrl: sito(),
      title: content.thumbnailAnteprimaTitolo || 'ChatBridge Bot',
      description: content.thumbnailAnteprimaDescrizione || hostSito(),
      previewType: 0,
      ...(thumbnail ? { jpegThumbnail: thumbnail } : {}),
      contextInfo: conCanale.contextInfo || {}
    }
  }
}

export function bottoniVeri(bottoni = []) {
  return {
    bottoniVeri: true,
    buttons: bottoni.map(([testo, id]) => ({
      buttonId: id,
      buttonText: { displayText: fontMatematico(String(testo ?? '').replace(/^([^A-Za-z]*)([a-z])/, (_, prefisso, lettera) => prefisso + lettera.toUpperCase())) },
      type: 1
    }))
  }
}

export async function inviaBottoniVeri(conn, chat, { testo, footer = footerChatBridge(), bottoni = [], immagine = null, quoted = null, ad = {}, mentions = [] } = {}) {
  const payload = {
    ...(immagine ? { image: Buffer.isBuffer(immagine) ? immagine : { url: immagine }, caption: testo, headerType: 2 } : { text: testo, headerType: 1 }),
    footer,
    ...(mentions.length ? { mentions } : {}),
    ...bottoniVeri(bottoni)
  }
  try {
    return await conn.sendMessage(chat, await conStileChatBridge(conn, payload, ad), quoted ? { quoted } : {})
  } catch {
    return conn.sendMessage(chat, { text: String(testo || '').trimEnd().endsWith(String(footer || '').trim()) ? testo : `${testo}\n\n${footer}`, senzaStile: true }, quoted ? { quoted } : {})
  }
}

export async function inviaLista(conn, chat, { titoloLista = nomeBot(), testo, footer = footerChatBridge(), bottone = '📋 Scegli', sezioni = [], quoted = null, ad = {} } = {}) {
  const payload = {
    text: testo,
    footer,
    title: titoloLista,
    buttonText: bottone,
    sections: sezioni.map(sezione => ({
      title: sezione.titolo,
      rows: (sezione.righe || []).map(r => ({
        title: r.titolo,
        description: r.descrizione || '',
        rowId: r.id
      }))
    }))
  }
  try {
    return await conn.sendMessage(chat, await conStileChatBridge(conn, payload, ad), quoted ? { quoted } : {})
  } catch {
    return conn.sendMessage(chat, { text: String(testo || '').trimEnd().endsWith(String(footer || '').trim()) ? testo : `${testo}\n\n${footer}`, senzaStile: true }, quoted ? { quoted } : {})
  }
}

export default { stileTesto, stileEtichetta, corsivo, grassettoCorsivo, citazione, titolo, sezione, aperturaBox, chiusuraBox, riga, rigaMenu, formattaComandi, freccia, onda, vento, cornice, puntini, separatore, sezioneBox, box, adReply, conAdReply, conStileChatBridge, preparaThumbnail, messaggioAnteprimaArrotondata, bottoniVeri, inviaBottoniVeri, inviaLista, footerChatBridge, SITO_CHATBRIDGE, CANALE_CHATBRIDGE }
